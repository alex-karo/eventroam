import type Database from "better-sqlite3";
import { z } from "zod";
import { pageResult, type Page } from "@/db/read-page";
import { jobWorkflowInput, JobStorageError, type IngestionJob } from "./store";
import { shrinkText } from "../runtime/logging";

const reportSummarySchema = z.object({
  schemaVersion: z.number(),
  outcome: z.enum([
    "created",
    "updated",
    "published",
    "unchanged",
    "skipped",
    "failed",
  ]),
  researchStatus: z.enum(["success", "partial", "failed"]),
  traceId: z.string().max(500).optional(),
});

export function savedReport(raw: string | null) {
  if (raw === null) {
    return { state: "missing" as const };
  }
  try {
    const value: unknown = JSON.parse(raw);
    const version = z.object({ schemaVersion: z.number() }).safeParse(value);
    if (!version.success) {
      return { state: "invalid" as const };
    }
    if (![7, 8, 9].includes(version.data.schemaVersion)) {
      return {
        state: "unsupported" as const,
        schemaVersion: version.data.schemaVersion,
      };
    }
    const parsed = reportSummarySchema.parse(value);
    return { state: "available" as const, ...parsed };
  } catch {
    return { state: "invalid" as const };
  }
}

export type SavedAttempt = {
  id: string;
  job_id: string | null;
  event_id: string | null;
  mode: string;
  status: string;
  started_at: string;
  finished_at: string | null;
  duration_ms: number | null;
  report_json: string | null;
};

export function attemptSummary(row: SavedAttempt) {
  return {
    ingestionRunId: row.id,
    jobId: row.job_id,
    eventId: row.event_id,
    mode: row.mode,
    status: row.status,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    durationMs: row.duration_ms,
    report: savedReport(row.report_json),
  };
}

function jobSummary(row: IngestionJob) {
  const base = {
    jobId: row.id,
    position: row.position,
    status: row.status,
    mode: row.mode,
    dryRun: row.dry_run === 1,
  };
  try {
    const request = jobWorkflowInput(row);
    if (request.mode === "refresh") {
      const scope = request.input.scope;
      return {
        ...base,
        request: {
          state: "available",
          eventId: request.input.eventId,
          scope:
            typeof scope === "string"
              ? scope
              : {
                  version: scope.version,
                  tasks: scope.tasks.map(({ instruction, ...task }) => ({
                    ...task,
                    ...(instruction === undefined
                      ? {}
                      : {
                          instruction: shrinkText(instruction, 80),
                          instructionShortened:
                            Array.from(instruction).length > 80,
                        }),
                  })),
                },
        },
      };
    }
    const excerpt = shrinkText(request.input, 350);
    return {
      ...base,
      request: {
        state: "available",
        homeScope: request.homeScope ?? "festivals",
        noteExcerpt: excerpt,
        shortened: excerpt !== request.input,
      },
    };
  } catch {
    return { ...base, request: { state: "unreadable" } };
  }
}

type Batch = {
  batchId: string;
  createdAt: string;
  mode: string;
  dryRun: number;
  total: number;
  pending: number;
  running: number;
  done: number;
  cancelled: number;
};
const batchColumns = `batch_id AS batchId, min(created_at) AS createdAt, mode, dry_run AS dryRun, count(*) AS total,
  sum(status='pending') AS pending, sum(status='running') AS running, sum(status='done') AS done, sum(status='cancelled') AS cancelled`;

function batchSummary({ dryRun, ...row }: Batch) {
  return { ...row, dryRun: dryRun === 1 };
}

export function listBatches(
  client: Database.Database,
  { offset = 0, limit = 20 }: Page,
) {
  return client.transaction(() => {
    const total = client
      .prepare("SELECT count(DISTINCT batch_id) FROM ingestion_jobs")
      .pluck()
      .get() as number;
    const rows = client
      .prepare(
        `SELECT ${batchColumns} FROM ingestion_jobs GROUP BY batch_id ORDER BY createdAt DESC,batchId DESC LIMIT ? OFFSET ?`,
      )
      .all(limit, offset) as Batch[];
    return pageResult(rows.map(batchSummary), offset, total);
  })();
}

export function getBatchStatus(
  client: Database.Database,
  {
    batchId,
    jobsPage = {},
    attemptsPage = {},
  }: { batchId: string; jobsPage?: Page; attemptsPage?: Page },
) {
  return client.transaction(() => {
    const batch = client
      .prepare(
        `SELECT ${batchColumns} FROM ingestion_jobs WHERE batch_id=? GROUP BY batch_id`,
      )
      .get(batchId) as Batch | undefined;
    if (!batch) {
      throw new JobStorageError("batch_not_found");
    }
    const jobOffset = jobsPage.offset ?? 0;
    const attemptOffset = attemptsPage.offset ?? 0;
    const jobs = client
      .prepare(
        "SELECT * FROM ingestion_jobs WHERE batch_id=? ORDER BY position,id LIMIT ? OFFSET ?",
      )
      .all(batchId, jobsPage.limit ?? 20, jobOffset) as IngestionJob[];
    const attemptTotal = client
      .prepare(
        "SELECT count(*) FROM ingestion_runs r JOIN ingestion_jobs j ON j.id=r.job_id WHERE j.batch_id=?",
      )
      .pluck()
      .get(batchId) as number;
    const attempts = client
      .prepare(
        "SELECT r.* FROM ingestion_runs r JOIN ingestion_jobs j ON j.id=r.job_id WHERE j.batch_id=? ORDER BY j.position,r.started_at,r.id LIMIT ? OFFSET ?",
      )
      .all(batchId, attemptsPage.limit ?? 20, attemptOffset) as SavedAttempt[];
    return {
      ...batchSummary(batch),
      jobs: pageResult(jobs.map(jobSummary), jobOffset, batch.total),
      attempts: pageResult(
        attempts.map(attemptSummary),
        attemptOffset,
        attemptTotal,
      ),
    };
  })();
}
