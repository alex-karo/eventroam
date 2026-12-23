import { randomUUID } from "node:crypto";
import type { DuckDBStore } from "@mastra/duckdb";
import { inspectIngestionRun } from "@/ingestion/runtime/observability/inspect";
import type { MCPServer } from "@mastra/mcp";
import type { Database } from "better-sqlite3";
import { z } from "zod";
import { scopes } from "@/catalog/domain/vocabulary";
import { createEditionData } from "@/catalog/operations/operation";
import { getCatalogRecord, searchCatalog } from "@/catalog/read/management";
import { applyCatalogOperation } from "@/catalog/write/apply-operation";
import {
  previewRemoveCatalogRecord,
  removeCatalogRecord,
} from "@/catalog/write/remove-record";
import { catalogEditFailure } from "@/catalog/write/direct-edit";
import { openDatabase, openReadDatabase } from "@/db/connection";
import { getBatchStatus, listBatches } from "@/ingestion/jobs/read";
import { cancelPendingJobs } from "@/ingestion/jobs/store";

export const pageSchema = z.strictObject({
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(100).optional(),
});
export const recordId = z.string().min(1).max(500);
export const targetSchema = z.strictObject({
  kind: z.enum(["event", "edition"]),
  id: recordId,
});

type McpTool = NonNullable<
  ConstructorParameters<typeof MCPServer>[0]["tools"]
>[string];

export function catalogTool<T extends z.ZodType>(
  description: string,
  schema: T,
  apply: (client: Database, input: z.output<T>) => object | Promise<object>,
  readOnly = true,
  destructive = false,
): McpTool {
  const tool = {
    description,
    // Validate the original values, including explicit nulls and unknown fields.
    inputSchema: {
      "~standard": {
        ...schema["~standard"],
        validate: (value: unknown) => ({ value }),
      },
    },
    mcp: {
      annotations: { readOnlyHint: readOnly, destructiveHint: destructive },
    },
    execute: async (value: unknown) => {
      const input = schema.safeParse(value);
      if (!input.success) {
        throw new Error(
          "Invalid arguments: " +
            input.error.issues
              .map(({ path, message }) => `${path.join(".")}: ${message}`)
              .join("; ")
              .slice(0, 1000),
        );
      }
      let client;
      try {
        ({ client } = readOnly
          ? openReadDatabase()
          : openDatabase(undefined, { fileMustExist: true }));
        const result = await apply(client, input.data);
        if (Buffer.byteLength(JSON.stringify(result)) > 64 * 1024) {
          throw new Error(
            "Result exceeds the output limit. Use a smaller page or query_catalog for selected fields",
          );
        }
        return result;
      } catch (error) {
        throw new Error(catalogEditFailure(error).slice(0, 500));
      } finally {
        client?.close();
      }
    },
  };
  // The anonymous tool type omits Standard Schema and MCP metadata.
  return tool as unknown as McpTool;
}

export const catalogManagementTools = {
  mark_feedback_resolved: catalogTool(
    "Mark one visitor message as resolved by ID after the owner directs you to do so. A repeat call succeeds.",
    z.strictObject({ id: z.uuidv4() }),
    (client, { id }) => {
      const { changes } = client
        .prepare("UPDATE feedback SET status = 'resolved' WHERE id = ?")
        .run(id);
      if (changes === 0) {
        throw new Error("Feedback message not found");
      }
      return { id, status: "resolved" };
    },
    false,
  ),
  search_catalog: catalogTool(
    "Find Events and Edition owners by name, alias, slug, or URL. Use homeScope to filter and nextOffset to continue.",
    pageSchema.extend({
      query: z.string().trim().min(1).max(2000),
      homeScope: z.enum(scopes).optional(),
    }),
    searchCatalog,
  ),
  get_catalog_record: catalogTool(
    "Read saved facts, versions, links and public paths for an Event or Edition. Page Edition summaries on the Event card.",
    targetSchema.extend({ editionsPage: pageSchema.optional() }),
    getCatalogRecord,
  ),
  create_edition: catalogTool(
    "Create a draft Edition under an existing Event. Use a stable editionKey. Publish separately.",
    z.strictObject({ eventId: recordId, data: createEditionData }),
    (client, { eventId, data }) => ({
      ...applyCatalogOperation(client, {
        kind: "createEdition",
        eventId,
        data,
        actor: "catalog-mcp",
        operationKey: randomUUID(),
      }),
      publicationState: "draft",
    }),
    false,
  ),
};

export const catalogBatchTools = {
  list_batches: catalogTool(
    "Find recent saved ingestion batches, newest first. Use the receipt ID and inspect the saved request before submitting again.",
    pageSchema,
    listBatches,
  ),
  get_batch_status: catalogTool(
    "Read job counts and separate pages of saved jobs and attempts. Done means processing ended.",
    z.strictObject({
      batchId: z.uuid(),
      jobsPage: pageSchema.optional(),
      attemptsPage: pageSchema.optional(),
    }),
    getBatchStatus,
  ),
  cancel_batch: catalogTool(
    "Cancel pending jobs in a resolved batch only after an explicit owner request. Running and terminal jobs remain unchanged.",
    z.strictObject({ batchId: z.uuid() }),
    (client, { batchId }) => cancelPendingJobs(client, batchId),
    false,
  ),
};

const diagnosticSchema = z
  .strictObject({
    ingestionRunId: recordId.optional(),
    jobId: recordId.optional(),
    logsPage: z
      .strictObject({
        page: z.number().int().min(0).optional(),
        perPage: z.number().int().min(1).max(20).optional(),
      })
      .optional(),
  })
  .refine(
    ({ ingestionRunId, jobId }) => Boolean(ingestionRunId) !== Boolean(jobId),
    "Supply exactly one ingestionRunId or jobId",
  );

export function diagnosticTools(storage?: DuckDBStore) {
  return {
    inspect_ingestion_run: catalogTool(
      "Inspect a saved ingestion attempt by ingestionRunId or job-level logs by jobId. Supply exactly one ID. Use the native nextPage and the same perPage for log pages.",
      diagnosticSchema,
      (client, input) => inspectIngestionRun(client, input, storage),
    ),
  };
}

export const catalogRemovalTools = {
  preview_remove_catalog_record: catalogTool(
    "Read the complete impact of permanent removal. Show the full preview to the owner before requesting approval for the matching write.",
    targetSchema,
    previewRemoveCatalogRecord,
  ),
  remove_catalog_record: catalogTool(
    "Permanently remove exactly the target from an approved preview. Request manual Codex approval for each call. Stop if declined. Use the same digest to recover a committed receipt.",
    z.strictObject({
      target: targetSchema,
      previewDigest: z.string().regex(/^[a-f0-9]{64}$/),
    }),
    removeCatalogRecord,
    false,
    true,
  ),
};
