import { randomUUID } from "node:crypto";
import Database from "better-sqlite3";
import { z } from "zod";
import type { HomeScope } from "@/catalog/domain/vocabulary";
import { normalizeScope, scopeRequestSchema } from "../scope";
import { addInputSchema } from "../add-input";
import {
  addJobNoteSchema,
  eventIdSchema,
  homeScopeSchema,
  ingestionTargetSchema,
} from "../invocation";

export const refreshInputSchema = z.strictObject({
  eventIds: z
    .array(eventIdSchema)
    .min(1)
    .max(200)
    .refine(
      (ids) => new Set(ids).size === ids.length,
      "Event IDs must be distinct",
    ),
  scope: scopeRequestSchema.default("full"),
});
export const addJobsInputSchema = z.strictObject({
  homeScope: homeScopeSchema.optional(),
  inputs: z.array(addInputSchema).min(1).max(200),
});

type JobTarget = z.infer<typeof ingestionTargetSchema>;
const storedDryRun = z.literal([0, 1]);

/** Used at queue dispatch and again inside the attempt write transaction. */
export function jobWorkflowInput(
  row: Pick<IngestionJob, "mode" | "input" | "dry_run">,
) {
  const input = JSON.parse(row.input);
  const target = ingestionTargetSchema.parse(
    row.mode === "add" && input && typeof input === "object"
      ? { ...addJobNoteSchema.parse(input), mode: row.mode }
      : { mode: row.mode, input },
  );
  return {
    ...target,
    dryRun: storedDryRun.parse(row.dry_run) === 1,
    republish: false,
  };
}

export type IngestionJob = {
  id: string;
  batch_id: string;
  position: number;
  mode: JobTarget["mode"];
  input: string;
  dry_run: number;
  status: "pending" | "running" | "done" | "cancelled";
  created_at: string;
};
export class JobStorageError extends Error {
  constructor(
    readonly code:
      | "invalid_selection"
      | "selection_consumed"
      | "batch_not_found"
      | "job_storage_unavailable",
  ) {
    super(code);
  }
}

/** Open only existing, migrated catalog storage. Never create or migrate it. */
export function openJobCatalog(path: string) {
  let client: Database.Database | undefined;
  try {
    client = new Database(path, { fileMustExist: true });
    client.pragma("foreign_keys = ON");
    client.pragma("busy_timeout = 5000");
    probeJobCatalog(client);
    return client;
  } catch {
    client?.close();
    throw new JobStorageError("job_storage_unavailable");
  }
}

function probeJobCatalog(client: Database.Database) {
  client
    .prepare(
      "SELECT id,batch_id,position,mode,input,dry_run,status,created_at FROM ingestion_jobs LIMIT 0",
    )
    .all();
  client
    .prepare(
      "SELECT id,job_id,input_json,report_json FROM ingestion_runs LIMIT 0",
    )
    .all();
  client.prepare("SELECT id FROM events LIMIT 0").all();
}

function write<T>(client: Database.Database, operation: () => T): T {
  try {
    if (client.inTransaction) {
      throw new Error("Job writes need their own transaction");
    }
    return client.transaction(operation).immediate();
  } catch (error) {
    if (error instanceof JobStorageError) {
      throw error;
    }
    throw new JobStorageError("job_storage_unavailable");
  }
}

export function submitJobs(
  client: Database.Database,
  requested: z.input<typeof refreshInputSchema>,
  consume: () => void = () => {},
) {
  const parsed = refreshInputSchema.safeParse(requested);
  if (!parsed.success) {
    throw new JobStorageError("invalid_selection");
  }
  const { eventIds, scope } = parsed.data;
  return submitSelection(
    client,
    eventIds.map((eventId) => ({
      mode: "refresh",
      input: { eventId, scope },
    })),
    consume,
  );
}

export function submitAddJobs(
  client: Database.Database,
  requested: z.input<typeof addJobsInputSchema>,
  consume: () => void = () => {},
) {
  const parsed = addJobsInputSchema.safeParse(requested);
  if (!parsed.success) {
    throw new JobStorageError("invalid_selection");
  }
  return submitSelection(
    client,
    parsed.data.inputs.map((input) => ({
      mode: "add",
      input,
      ...(parsed.data.homeScope && { homeScope: parsed.data.homeScope }),
    })),
    consume,
  );
}

function submitSelection(
  client: Database.Database,
  targets: JobTarget[],
  consume: () => void,
) {
  return write(client, () => {
    probeJobCatalog(client);
    const lookup = client.prepare("SELECT home_scope FROM events WHERE id=?");
    for (const target of targets) {
      if (target.mode !== "refresh") {
        continue;
      }
      const event = lookup.get(target.input.eventId) as
        { home_scope: HomeScope | null } | undefined;
      if (!event) {
        throw new JobStorageError("invalid_selection");
      }
      if (typeof target.input.scope === "object") {
        try {
          normalizeScope(target.input.scope, event.home_scope ?? "festivals");
        } catch {
          throw new JobStorageError("invalid_selection");
        }
      }
    }
    // The host flag is acquired after validation. Rollback does not release it.
    consume();
    const batchId = randomUUID();
    const createdAt = new Date().toISOString();
    const insert = client.prepare(
      "INSERT INTO ingestion_jobs(id,batch_id,position,mode,input,dry_run,status,created_at) VALUES(?,?,?,?,?,?,'pending',?)",
    );
    targets.forEach((target, position) =>
      insert.run(
        randomUUID(),
        batchId,
        position,
        target.mode,
        JSON.stringify(
          target.mode === "add" && target.homeScope === "it"
            ? { input: target.input, homeScope: target.homeScope }
            : target.input,
        ),
        0,
        createdAt,
      ),
    );
    return { batchId, acceptedCount: targets.length };
  });
}

export function nextJob(
  client: Database.Database,
  activeIds: Iterable<string> = [],
): IngestionJob | undefined {
  return write(
    client,
    () =>
      client
        .prepare(
          `UPDATE ingestion_jobs SET status='running'
           WHERE id = (
             SELECT id FROM ingestion_jobs
             WHERE status IN ('pending','running')
               AND id NOT IN (SELECT value FROM json_each(?))
             ORDER BY created_at,batch_id,position LIMIT 1
           )
           RETURNING *`,
        )
        .get(JSON.stringify([...activeIds])) as IngestionJob | undefined,
  );
}

export function finishJob(client: Database.Database, jobId: string) {
  write(client, () => {
    if (
      client
        .prepare(
          "UPDATE ingestion_jobs SET status='done' WHERE id=? AND status='running'",
        )
        .run(jobId).changes !== 1
    ) {
      throw new Error("Job completion failed");
    }
  });
}

export function cancelPendingJobs(
  client: Database.Database,
  requested: string,
) {
  const batchId = z.uuid().parse(requested);
  return write(client, () => {
    if (
      !client
        .prepare("SELECT id FROM ingestion_jobs WHERE batch_id=? LIMIT 1")
        .get(batchId)
    ) {
      throw new JobStorageError("batch_not_found");
    }
    const cancelledCount = client
      .prepare(
        "UPDATE ingestion_jobs SET status='cancelled' WHERE batch_id=? AND status='pending'",
      )
      .run(batchId).changes;
    const counts = client
      .prepare(
        "SELECT status,count(*) AS count FROM ingestion_jobs WHERE batch_id=? GROUP BY status",
      )
      .all(batchId) as { status: string; count: number }[];
    return { batchId, cancelledCount, counts };
  });
}
