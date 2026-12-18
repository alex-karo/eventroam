import type Database from "better-sqlite3";
import { setImmediate } from "node:timers/promises";
import { z } from "zod";
import { assignLegacy, loadAudit, summarizeChanges } from "./changes";
import { scopeLabel } from "@/ingestion/scope";
import {
  dayAge,
  lisbonDay,
  periodStart,
  shiftDay,
  type Filters,
} from "./filters";

const inputSchema = z.object({
  dryRun: z.literal(false),
  homeScope: z.enum(["festivals", "it"]).default("festivals"),
  scope: z.unknown().optional(),
  limits: z
    .object({ durationMs: z.number().nonnegative().optional() })
    .optional(),
});
const reportSchema = z.object({
  schemaVersion: z.literal([7, 8, 9]),
  outcome: z.string().optional(),
  researchStatus: z.string().optional(),
  sources: z.unknown().optional(),
  budget: z.unknown().optional(),
  unresolved: z.unknown().optional(),
  operations: z.unknown().optional(),
  receipts: z.unknown().optional(),
});
const sourceSchema = z.array(
  z.object({ outcome: z.string(), finalUrl: z.string() }),
);
type Report = z.infer<typeof reportSchema>;

type Run = {
  id: string;
  event_id: string | null;
  job_id: string | null;
  mode: string;
  status: string;
  started_at: string;
  finished_at: string | null;
  duration_ms: number | null;
  input_json: string;
  superseded: number;
  job_finished: number;
};
export type Result =
  "successful" | "partial" | "failed" | "skipped" | "unknown" | "unfinished";

function json(value: string | null): unknown {
  try {
    return value === null ? null : JSON.parse(value);
  } catch {
    return null;
  }
}

export function classifyRun(
  run: Pick<Run, "status" | "finished_at">,
  report: Report | undefined,
  ended = false,
): Result {
  if (
    run.status === "failed" ||
    report?.outcome === "failed" ||
    report?.researchStatus === "failed"
  ) {
    return "failed";
  }
  if (report?.outcome === "skipped") {
    return "skipped";
  }
  if (report?.researchStatus === "success") {
    return "successful";
  }
  if (report?.researchStatus === "partial") {
    return "partial";
  }
  return run.status === "running" && !run.finished_at && !ended
    ? "unfinished"
    : "unknown";
}

function qualifyingScope(mode: string, scope: unknown) {
  if (mode === "add") {
    return true;
  }
  if (scope !== undefined && scope !== "full" && scope !== "current") {
    return false;
  }
  return ["full", "current"].includes(scopeLabel({ mode, scope }) ?? "");
}

function readResearch(report: Report | undefined) {
  const sources = sourceSchema.safeParse(report?.sources);
  const searches = z
    .object({ searches: z.number().int().nonnegative() })
    .safeParse(report?.budget);
  return {
    pages: sources.success
      ? new Set(
          sources.data
            .filter((s) => s.outcome === "ok" && s.finalUrl)
            .map((s) => s.finalUrl),
        ).size
      : null,
    failedReads: sources.success
      ? sources.data.filter((s) => s.outcome === "failed").length
      : null,
    searches: searches.success ? searches.data.searches : null,
    questions: Array.isArray(report?.unresolved)
      ? report.unresolved.length
      : null,
  };
}

function tally() {
  return { total: 0, measured: 0 };
}
type Tally = ReturnType<typeof tally>;
function accumulate(metric: Tally, value: number | null) {
  if (value !== null) {
    metric.total += value;
    metric.measured++;
  }
}

export function freshnessBuckets(
  published: Set<string>,
  latest: Map<string, string>,
  today: string,
) {
  const counts = [0, 0, 0, 0, 0, 0];
  for (const id of published) {
    const date = latest.get(id);
    const age = date ? dayAge(today, date) : Infinity;
    const index = [7, 30, 60, 89, Number.MAX_SAFE_INTEGER, Infinity].findIndex(
      (limit) => age <= limit,
    );
    counts[index]++;
  }
  return [
    "0–7 days",
    "8–30 days",
    "31–60 days",
    "61–89 days",
    "90+ days",
    "Unknown",
  ].map((label, i) => ({ label, count: counts[i] }));
}

type Day = { runs: number; pages: Tally };
function emptyDay(): Day {
  return { runs: 0, pages: tally() };
}

function emptyActivity() {
  const results: Record<Result, number> = {
    successful: 0,
    partial: 0,
    failed: 0,
    skipped: 0,
    unknown: 0,
    unfinished: 0,
  };
  return {
    runs: 0,
    add: 0,
    refresh: 0,
    missing: 0,
    unsupported: 0,
    duration: tally(),
    pages: tally(),
    failedReads: tally(),
    searches: tally(),
    questions: tally(),
    results,
  };
}
type Activity = ReturnType<typeof emptyActivity>;
type RunInput = z.infer<typeof inputSchema>;
function isLate(run: Run, input: RunInput, now: Date) {
  return (
    run.status !== "running" ||
    run.finished_at !== null ||
    run.superseded ||
    run.job_finished ||
    (input.limits?.durationMs !== undefined &&
      now.getTime() - Date.parse(run.started_at) > input.limits.durationMs)
  );
}

function readAttempt(
  run: Run,
  fetch: Database.Statement<[string], { report_json: string | null }>,
  now: Date,
) {
  const input = inputSchema.safeParse(json(run.input_json));
  if (!input.success || !["add", "refresh"].includes(run.mode)) {
    return null;
  }
  const raw = fetch.get(run.id)?.report_json ?? null;
  const parsed = reportSchema.safeParse(json(raw));
  const report = parsed.success ? parsed.data : undefined;
  const ended = Boolean(isLate(run, input.data, now));
  return {
    input: input.data,
    day: lisbonDay(run.started_at),
    report,
    result: classifyRun(run, report, ended),
    missing: !raw && ended,
    unsupported: Boolean(raw && !report),
  };
}

function addAttempt(
  activity: Activity,
  bucket: Day,
  run: Run,
  report: Report | undefined,
  result: Result,
  missing: boolean,
  unsupported: boolean,
) {
  activity.runs++;
  bucket.runs++;
  if (run.mode === "add") {
    activity.add++;
  } else {
    activity.refresh++;
  }
  activity.results[result]++;
  if (missing) {
    activity.missing++;
  }
  if (unsupported) {
    activity.unsupported++;
  }
  accumulate(activity.duration, run.duration_ms);
  const research = readResearch(report);
  accumulate(activity.pages, research.pages);
  accumulate(bucket.pages, research.pages);
  accumulate(activity.failedReads, research.failedReads);
  accumulate(activity.searches, research.searches);
  accumulate(activity.questions, research.questions);
}
function recordFreshness(
  latest: Map<string, string>,
  published: Set<string>,
  run: Run,
  input: RunInput,
  result: Result,
  today: string,
) {
  if (
    !run.event_id ||
    !published.has(run.event_id) ||
    !run.finished_at ||
    !["successful", "partial"].includes(result) ||
    !qualifyingScope(run.mode, input.scope)
  ) {
    return;
  }
  const finish = lisbonDay(run.finished_at);
  if (finish <= today && finish > (latest.get(run.event_id) ?? "")) {
    latest.set(run.event_id, finish);
  }
}
function matches(
  filters: Filters,
  input: RunInput,
  run: Run,
  day: string,
  start: string | null,
  today: string,
) {
  return (
    (filters.catalog === "all" || filters.catalog === input.homeScope) &&
    (filters.mode === "all" || filters.mode === run.mode) &&
    (!start || day >= start) &&
    day <= today
  );
}
function dailyValues(
  daily: Map<string, Day>,
  start: string | null,
  today: string,
) {
  const firstDay =
    start ?? [...daily.keys()].sort((a, b) => a.localeCompare(b))[0] ?? today;
  const days = [];
  for (let day = firstDay; day <= today; day = shiftDay(day, 1)) {
    days.push({ day, ...(daily.get(day) ?? emptyDay()) });
  }
  return days;
}

export async function readActivity(
  client: Database.Database,
  filters: Filters,
  now: Date,
  published: Set<string>,
) {
  const today = lisbonDay(now);
  const start = periodStart(filters.period, today);
  const runs = client
    .prepare(
      `SELECT r.id,r.event_id,r.job_id,r.mode,r.status,r.started_at,r.finished_at,r.duration_ms,r.input_json,
    EXISTS(SELECT 1 FROM ingestion_runs newer WHERE newer.job_id=r.job_id AND (newer.started_at>r.started_at OR (newer.started_at=r.started_at AND newer.rowid>r.rowid))) AS superseded
    , EXISTS(SELECT 1 FROM ingestion_jobs j WHERE j.id=r.job_id AND j.status IN ('done','cancelled')) AS job_finished
    FROM ingestion_runs r WHERE r.started_at<=? ORDER BY r.started_at,r.id`,
    )
    .all(now.toISOString()) as Run[];
  const audit = loadAudit(client);
  const latest = new Map<string, string>();
  const selected = new Map<string, string | undefined>();
  const daily = new Map<string, Day>();
  const activity = emptyActivity();
  // Fetch only a bounded set of report payloads per turn of the event loop.
  const fetch = client.prepare<[string], { report_json: string | null }>(
    "SELECT report_json FROM ingestion_runs WHERE id=?",
  );
  for (let offset = 0; offset < runs.length; offset += 32) {
    for (const run of runs.slice(offset, offset + 32)) {
      const attempt = readAttempt(run, fetch, now);
      if (!attempt) {
        continue;
      }
      const { input, day, report, result, missing, unsupported } = attempt;
      if (report) {
        assignLegacy(audit, run.id, report);
      }
      recordFreshness(latest, published, run, input, result, today);
      if (!matches(filters, input, run, day, start, today)) {
        continue;
      }
      selected.set(run.id, report?.outcome);
      const bucket = daily.get(day) ?? emptyDay();
      daily.set(day, bucket);
      addAttempt(activity, bucket, run, report, result, missing, unsupported);
    }
    await setImmediate();
  }
  return {
    ...activity,
    days: dailyValues(daily, start, today),
    changes: summarizeChanges(audit, selected),
    freshness: freshnessBuckets(published, latest, today),
  };
}
