import { DuckDBStore } from "@mastra/duckdb";
import { SpanType } from "@mastra/core/observability";
import { expect, test } from "vitest";
import { testDatabase } from "@/test/database";
import { inspectIngestionRun } from "./inspect";

test("running attempt trace and native log pages use exact IDs and safe fields", async () => {
  const { client } = testDatabase();
  client.exec(
    "INSERT INTO ingestion_runs(id,mode,status,started_at,input_json) VALUES('attempt','refresh','running','2026-12-01','{}')",
  );
  client
    .prepare(
      "INSERT INTO ingestion_runs(id,mode,status,started_at,input_json,report_json) VALUES('legacy','refresh','completed','2026-12-01','{}',?)",
    )
    .run(
      JSON.stringify({
        schemaVersion: 9,
        outcome: "updated",
        researchStatus: "success",
        traceId: "old-trace",
      }),
    );
  client.exec(
    "INSERT INTO ingestion_runs(id,mode,status,started_at,input_json) VALUES('unindexed','refresh','failed','2026-12-01','{}')",
  );
  const storage = new DuckDBStore({ path: ":memory:" });
  await storage.init();
  try {
    const domain = (await storage.getStore("observability"))!;
    const startedAt = new Date("2026-12-01T12:00:00Z");
    await domain.createSpan({
      span: {
        traceId: "trace",
        spanId: "root",
        name: "catalog-ingestion",
        spanType: SpanType.WORKFLOW_RUN,
        isEvent: false,
        startedAt,
        metadata: {
          ingestionRunId: "attempt",
          failure: { code: "model_failed", raw: "PRIVATE BODY" },
        },
        input: { prompt: "PRIVATE PROMPT" },
        error: { message: "PRIVATE ERROR", stack: "PRIVATE STACK" },
      },
    });
    await domain.batchCreateLogs({
      logs: [
        {
          logId: "log-1",
          timestamp: startedAt,
          level: "info",
          sessionId: "attempt",
          message: "Native SDK message PRIVATE",
          data: { runId: "attempt" },
        },
        {
          logId: "log-2",
          timestamp: new Date(startedAt.getTime() + 1),
          level: "error",
          sessionId: "attempt",
          message: "Research finished",
          data: {
            runId: "attempt",
            errorCode: "model_failed",
            text: "PRIVATE BODY",
          },
        },
        {
          logId: "log-3",
          timestamp: new Date(startedAt.getTime() + 2),
          level: "error",
          sessionId: "unrelated",
          message: "Research finished",
          data: { runId: "unrelated" },
        },
        {
          logId: "legacy-log",
          timestamp: startedAt,
          level: "info",
          traceId: "old-trace",
          message: "Research finished",
          data: { runId: "legacy" },
        },
        {
          logId: "unindexed-log",
          timestamp: startedAt,
          level: "info",
          message: "Research finished",
          data: { runId: "unindexed" },
        },
      ],
    });
    const first = await inspectIngestionRun(
      client,
      { ingestionRunId: "attempt", logsPage: { perPage: 1 } },
      storage,
    );
    expect(first).toMatchObject({
      report: { state: "missing" },
      trace: {
        state: "available",
        traceId: "trace",
        steps: [
          {
            name: "catalog-ingestion",
            status: "error",
            failure: { code: "model_failed" },
          },
        ],
      },
      logs: { items: [], nextPage: 1 },
    });
    const next = await inspectIngestionRun(
      client,
      { ingestionRunId: "attempt", logsPage: { page: 1, perPage: 1 } },
      storage,
    );
    expect(next).toMatchObject({
      logs: {
        items: [
          {
            event: "Research finished",
            runId: "attempt",
            errorCode: "model_failed",
          },
        ],
        nextPage: null,
      },
    });
    expect(JSON.stringify([first, next])).not.toContain("PRIVATE");
    expect(
      await inspectIngestionRun(client, { ingestionRunId: "legacy" }, storage),
    ).toMatchObject({
      report: { state: "available" },
      trace: { state: "missing" },
      logs: {
        coverage: "trace_only",
        incomplete: true,
        items: [{ runId: "legacy" }],
      },
    });
    expect(
      await inspectIngestionRun(
        client,
        { ingestionRunId: "unindexed" },
        storage,
      ),
    ).toMatchObject({
      logs: { state: "missing", incomplete: true, items: [] },
    });
  } finally {
    await storage.close();
  }
});
