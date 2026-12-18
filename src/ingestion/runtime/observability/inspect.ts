import type Database from "better-sqlite3";
import type { DuckDBStore } from "@mastra/duckdb";
import type { LogRecord, SpanRecord } from "@mastra/core/storage";
import { z } from "zod";
import { attemptSummary, type SavedAttempt } from "@/ingestion/jobs/read";
import { applicationSessionId } from "./application-events";
import { traceText } from "../tracing/labels";

export type LogPage = { page?: number; perPage?: number };
export type DiagnosticRequest = {
  ingestionRunId?: string;
  jobId?: string;
  logsPage?: LogPage;
};
// The domain is already open in Studio. Do not open a second DuckDB connection.
async function diagnosticDomain(store?: DuckDBStore) {
  return store?.getStore("observability");
}
type Domain = NonNullable<Awaited<ReturnType<typeof diagnosticDomain>>>;

const token = z.string().regex(/^[A-Za-z0-9_./:$-]{1,160}$/);
const fields = [
  "batchId",
  "jobId",
  "runId",
  "eventId",
  "engineRunId",
  "ingestionRunId",
  "mode",
  "stage",
  "role",
  "status",
  "outcome",
  "researchStatus",
  "editorStatus",
  "errorCode",
  "code",
  "provider",
  "tool",
  "finishReason",
  "durationMs",
  "httpStatus",
  "providerCode",
  "limit",
  "operationCount",
  "step",
  "attempt",
  "failed",
  "dryRun",
  "complete",
  "retryable",
] as const;

const failureFields = [
  "code",
  "stage",
  "role",
  "errorCode",
  "httpStatus",
  "providerCode",
  "retryable",
  "limit",
  "field",
] as const;

function safeFields(value: unknown, selected: readonly string[] = fields) {
  if (!value || typeof value !== "object") {
    return {};
  }
  const data = value as Record<string, unknown>;
  return Object.fromEntries(
    selected.flatMap((field) => {
      const item = data[field];
      return typeof item === "boolean" ||
        (typeof item === "number" && Number.isFinite(item)) ||
        token.safeParse(item).success
        ? [[field, item]]
        : [];
    }),
  );
}

function spanOwner(span: SpanRecord, id: string) {
  return (
    !span.parentSpanId &&
    span.name === "catalog-ingestion" &&
    (span.sessionId === id ||
      span.metadata?.ingestionRunId === id ||
      span.metadata?.sessionId === id)
  );
}

async function findTrace(
  domain: Domain,
  attempt: SavedAttempt,
  traceId?: string,
) {
  if (traceId) {
    const trace = await domain.getTrace({ traceId });
    if (trace?.spans.some((span) => spanOwner(span, attempt.id))) {
      return trace;
    }
  }
  for (const filters of [
    { sessionId: attempt.id },
    { metadata: { ingestionRunId: attempt.id } },
  ]) {
    const result = await domain.listTraces({
      filters,
      pagination: { page: 0, perPage: 5 },
    });
    const root = result.spans.find((span) => spanOwner(span, attempt.id));
    if (root) {
      const trace = await domain.getTrace({ traceId: root.traceId });
      if (trace?.spans.some((span) => spanOwner(span, attempt.id))) {
        return trace;
      }
    }
  }
  return null;
}

function timeline(spans: SpanRecord[]) {
  const steps = spans
    .filter((span) => !span.isEvent)
    .sort(
      (a, b) =>
        a.startedAt.getTime() - b.startedAt.getTime() ||
        a.spanId.localeCompare(b.spanId),
    );
  const items = [];
  let bytes = 0;
  for (const span of steps.slice(0, 50)) {
    const progress = span.endedAt ? "success" : "running";
    const item = {
      spanId: span.spanId,
      name: traceText(span.name, 160),
      type: span.spanType,
      startedAt: span.startedAt,
      durationMs: span.endedAt
        ? Math.max(0, span.endedAt.getTime() - span.startedAt.getTime())
        : null,
      status: span.error || span.metadata?.failure ? "error" : progress,
      failure: safeFields(span.metadata?.failure, failureFields),
    };
    bytes += Buffer.byteLength(JSON.stringify(item)) + 1;
    if (bytes > 16 * 1024) {
      break;
    }
    items.push(item);
  }
  return { shortened: items.length < steps.length, steps: items };
}

function projectLog(log: LogRecord, id: string, legacyTraceId?: string) {
  const applicationId = applicationSessionId(log.message, log.data);
  if (applicationId !== id) {
    return null;
  }
  if (
    log.sessionId !== id &&
    (!legacyTraceId || log.traceId !== legacyTraceId)
  ) {
    return null;
  }
  const diagnosticFields: Record<string, unknown> = {};
  let shortened = false;
  let bytes = 0;
  for (const [key, value] of Object.entries(safeFields(log.data))) {
    bytes += Buffer.byteLength(JSON.stringify({ [key]: value }));
    if (bytes > 1000) {
      shortened = true;
      break;
    }
    diagnosticFields[key] = value;
  }
  return {
    time: log.timestamp,
    level: log.level,
    event: log.message,
    ...diagnosticFields,
    ...(shortened && { shortened }),
  };
}

async function logs(
  domain: Domain,
  id: string,
  { page = 0, perPage = 20 }: LogPage = {},
  traceId?: string,
) {
  const pagination = { page, perPage };
  const query = (filters: { sessionId: string } | { traceId: string }) =>
    domain.listLogs({
      filters,
      pagination,
      orderBy: { field: "timestamp", direction: "ASC" },
    });
  let result = await query({ sessionId: id });
  let legacyTraceId: string | undefined;
  if (traceId && result.pagination?.total === 0) {
    legacyTraceId = traceId;
    result = await query({ traceId });
  }
  const items = result.logs.flatMap((log) => {
    const projected = projectLog(log, id, legacyTraceId);
    return projected ? [projected] : [];
  });
  return {
    state:
      result.pagination?.total || result.logs.length ? "available" : "missing",
    coverage: legacyTraceId ? "trace_only" : "session_id",
    incomplete: true,
    page,
    perPage,
    nextPage: result.pagination?.hasMore ? page + 1 : null,
    items,
  };
}

function reportEvidence(attempt: SavedAttempt) {
  const summary = attemptSummary(attempt);
  if (summary.report.state !== "available") {
    return summary;
  }
  const raw = JSON.parse(attempt.report_json!);
  const project = (value: unknown, key: string) =>
    Array.isArray(value)
      ? value
          .slice(0, 60)
          .map((entry) => token.safeParse(entry?.[key]))
          .flatMap((parsed) => (parsed.success ? [parsed.data] : []))
      : [];
  const changedFields = [...new Set(project(raw.changes, "field"))];
  const errors = Array.isArray(raw.errors)
    ? raw.errors
        .slice(0, 20)
        .map((error: unknown) => safeFields(error, ["code", "stage", "field"]))
    : [];
  return {
    ...summary,
    changedFields,
    errors,
    evidenceShortened:
      (raw.changes?.length ?? 0) > 60 || (raw.errors?.length ?? 0) > 20,
  };
}

export async function inspectIngestionRun(
  client: Database.Database,
  request: DiagnosticRequest,
  store?: DuckDBStore,
) {
  const id = request.ingestionRunId ?? request.jobId!;
  const recording = {
    traces: process.env.CATALOG_TRACING === "true",
    logs: process.env.CATALOG_LOGGING === "true",
  };
  const snapshot = client.transaction(() => {
    if (request.ingestionRunId) {
      const attempt = client
        .prepare("SELECT * FROM ingestion_runs WHERE id=?")
        .get(id) as SavedAttempt | undefined;
      if (!attempt) {
        throw new Error("ingestion_run_not_found");
      }
      return { attempt, evidence: reportEvidence(attempt) };
    }
    const job = client
      .prepare("SELECT id,batch_id,status FROM ingestion_jobs WHERE id=?")
      .get(id) as { id: string; batch_id: string; status: string } | undefined;
    if (!job) {
      throw new Error("job_not_found");
    }
    const attempts = client
      .prepare(
        "SELECT id FROM ingestion_runs WHERE job_id=? ORDER BY started_at,id LIMIT 101",
      )
      .all(id) as { id: string }[];
    return {
      job: {
        jobId: job.id,
        batchId: job.batch_id,
        status: job.status,
        ingestionRunIds: attempts.slice(0, 100).map(({ id }) => id),
        attemptsShortened: attempts.length > 100,
      },
    };
  })();
  const evidence = snapshot.attempt ? snapshot.evidence : snapshot.job;
  let domain: Domain | undefined | null;
  try {
    domain = await diagnosticDomain(store);
  } catch {
    /* Report evidence remains available. */
  }
  if (!domain) {
    return {
      ...evidence,
      recording,
      trace: { state: "storage_unavailable" },
      logs: { state: "storage_unavailable", incomplete: true },
    };
  }
  let trace: object = {
    state: snapshot.attempt ? "missing" : "not_applicable",
  };
  let logTraceId: string | undefined;
  if (snapshot.attempt) {
    const report = snapshot.evidence.report;
    if (report.state === "available") {
      logTraceId = report.traceId;
    }
    try {
      const result = await findTrace(
        domain,
        snapshot.attempt,
        report.state === "available" ? report.traceId : undefined,
      );
      if (result) {
        logTraceId = result.spans.find((span) => spanOwner(span, id))!.traceId;
        trace = {
          state: "available",
          traceId: logTraceId,
          ...timeline(result.spans),
        };
      }
    } catch {
      trace = { state: "storage_unavailable" };
    }
  }
  let applicationLogs: object;
  try {
    applicationLogs = await logs(domain, id, request.logsPage, logTraceId);
  } catch {
    applicationLogs = { state: "storage_unavailable", incomplete: true };
  }
  return { ...evidence, recording, trace, logs: applicationLogs };
}
