import type Database from "better-sqlite3";
import { jobWorkflowInput } from "@/ingestion/jobs/input";
import type { Filters } from "./filters";

function jobCatalog(
  row: Parameters<typeof jobWorkflowInput>[0],
  eventScope: Database.Statement<[string], { home_scope: string | null }>,
) {
  try {
    const target = jobWorkflowInput(row);
    if (target.mode === "add") {
      return target.homeScope ?? "festivals";
    }
    const event = eventScope.get(target.input.eventId);
    return event ? (event.home_scope ?? "festivals") : undefined;
  } catch {
    return undefined;
  }
}

export function countQueue(
  client: Database.Database,
  filters: Filters,
  now: Date,
) {
  const rows = client
    .prepare(
      "SELECT mode,input,dry_run,status,created_at FROM ingestion_jobs WHERE dry_run=0 AND status IN ('pending','running')",
    )
    .all() as {
    mode: string;
    input: string;
    dry_run: number;
    status: "pending" | "running";
    created_at: string;
  }[];
  const eventScope = client.prepare<[string], { home_scope: string | null }>(
    "SELECT home_scope FROM events WHERE id=?",
  );
  const result = { pending: 0, running: 0, delayed: 0, unknown: 0 };
  for (const row of rows) {
    const catalog = jobCatalog(row, eventScope);
    if (!catalog) {
      result.unknown++;
    }
    if (filters.catalog !== "all" && catalog !== filters.catalog) {
      continue;
    }
    result[row.status]++;
    if (
      row.status === "pending" &&
      now.getTime() - Date.parse(row.created_at) > 30 * 60_000
    ) {
      result.delayed++;
    }
  }
  return result;
}
