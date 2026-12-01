import Database from "better-sqlite3";
import { dirname, join } from "node:path";
import { existsSync } from "node:fs";
import { expect, test, vi } from "vitest";
import { Mastra } from "@mastra/core/mastra";
import { RequestContext } from "@mastra/core/request-context";
import { __hookHandlerCount } from "@mastra/core/hooks";
import {
  createFixtureIngestionWorkflow as createCatalogIngestionWorkflow,
  runFixtureResearch as runCatalogResearch,
} from "@/test/ingestion";
import {
  createWorkflowStorage,
  WorkflowHistoryError,
} from "./runtime/workflow-storage";
import { testDatabase } from "@/test/database";
import { testFixtures } from "@/test/fixtures";
import {
  fixtureDependencies,
  fixtureTargets,
  fixtureDescriptionRole,
  set,
  createFixtureIngestionWorkflow,
} from "@/test/ingestion";
import { closeFixtureWorkflowStores } from "@/test/workflow-stores";

function fixture() {
  const database = testDatabase();
  const event = testFixtures().event();
  const path = join(dirname(database.path), "workflows.sqlite");
  const deps = {
    client: database.client,
    ...fixtureDependencies(),
    generateRole: vi.fn(
      fixtureDependencies({
        classification: fixtureDescriptionRole({
          description: set("ALLOWED_MODEL_TEXT"),
        }),
        general: {
          ...fixtureTargets(event.id),
          observedEventName: event.canonicalName,
        },
      }).generateRole,
    ),
  };
  return {
    database,
    event,
    path,
    deps,
    input: {
      mode: "refresh" as const,
      eventId: event.id,
      actor: "catalog-research",
      dryRun: false,
    },
  };
}

test.each([false, true])(
  "injected storage stays open while host hooks are released (history failure: %s)",
  async (historyFailure) => {
    const f = fixture();
    const storage = createWorkflowStorage({ path: ":memory:" });
    const close = vi.spyOn(storage, "close");
    const before = __hookHandlerCount("onScorerRun");
    try {
      if (historyFailure) {
        const domain = (await storage.getStore("workflows"))!;
        vi.spyOn(domain, "persistWorkflowSnapshot").mockRejectedValue(
          new WorkflowHistoryError(),
        );
      }
      const result = runCatalogResearch(f.input, {
        ...f.deps,
        workflowStorage: storage,
      });
      if (historyFailure) {
        await expect(result).rejects.toBeInstanceOf(WorkflowHistoryError);
      } else {
        await result;
      }
      expect(__hookHandlerCount("onScorerRun")).toBe(before);
      expect(close).not.toHaveBeenCalled();
      expect(
        await (await storage.getStore("workflows"))!.listWorkflowRuns({
          workflowName: "catalog-ingestion",
        }),
      ).toBeDefined();
    } finally {
      await storage.close();
    }
  },
);

test("fixture cleanup releases its Mastra host hooks", async () => {
  const before = __hookHandlerCount("onScorerRun");
  createFixtureIngestionWorkflow(async () => ({ deps: fixture().deps }));
  expect(__hookHandlerCount("onScorerRun")).toBe(before + 1);
  await closeFixtureWorkflowStores();
  expect(__hookHandlerCount("onScorerRun")).toBe(before);
});

function failWrites(path: string, condition: string) {
  const client = new Database(path);
  client.exec(
    `CREATE TRIGGER fail_history BEFORE INSERT ON mastra_workflow_snapshot WHEN ${condition} BEGIN SELECT RAISE(FAIL, 'PRIVATE_HISTORY_ERROR'); END`,
  );
  client.close();
}

// These predicates select actual write boundaries, not a write-count assumption.
test.each([
  [
    "before work",
    "json_extract(NEW.snapshot, '$.status') = 'pending'",
    false,
    false,
  ],
  [
    "start transition",
    "json_extract(NEW.snapshot, '$.status') = 'running'",
    false,
    false,
  ],
  [
    "between steps",
    "json_extract(NEW.snapshot, '$.context.\"load-context\".status') = 'success'",
    false,
    true,
  ],
  [
    "after apply",
    "json_extract(NEW.snapshot, '$.value.data.applied') IS NOT NULL",
    true,
    true,
  ],
  [
    "after report",
    "json_extract(NEW.snapshot, '$.context.\"finalize-run\".status') = 'success'",
    true,
    true,
  ],
] as const)(
  "required history failure %s preserves confirmed work and returns a safe error",
  async (_stage, condition, applied, attempted) => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const f = fixture();
    vi.stubEnv("CATALOG_WORKFLOW_DATABASE_PATH", f.path);
    const storage = createWorkflowStorage({ path: f.path });
    await storage.init();
    failWrites(f.path, condition);
    try {
      const error = await runCatalogResearch(
        { ...f.input, dryRun: false },
        { ...f.deps, workflowStorage: storage },
      ).catch((reason: unknown) => reason);
      expect(error).toBeInstanceOf(WorkflowHistoryError);
      expect(error).toMatchObject({ message: "workflow_history_failed" });
      expect(JSON.stringify(error)).not.toContain("PRIVATE_HISTORY_ERROR");
      expect(JSON.stringify(errors.mock.calls)).not.toContain(
        "PRIVATE_HISTORY_ERROR",
      );
      expect(
        f.database.client
          .prepare("SELECT description FROM events WHERE id=?")
          .get(f.event.id),
      ).toEqual({ description: applied ? "ALLOWED_MODEL_TEXT" : null });
      const rows = f.database.client
        .prepare("SELECT * FROM ingestion_runs")
        .all() as { status: string; report_json: string }[];
      expect(rows).toHaveLength(attempted ? 1 : 0);
      if (attempted) {
        expect(rows[0].status).not.toBe("running");
        expect(JSON.parse(rows[0].report_json)).toEqual(
          (error as WorkflowHistoryError).report,
        );
      }
      if (!applied) {
        expect(f.deps.generateRole).not.toHaveBeenCalled();
      }
    } finally {
      await storage.close();
      errors.mockRestore();
    }
  },
);

test.each([
  [
    "before finalization",
    "json_extract(NEW.snapshot, '$.value.data.report.inputDuplicate.eventId') IS NOT NULL",
    false,
  ],
  [
    "after finalization",
    "json_extract(NEW.snapshot, '$.context.\"finalize-run\".status') = 'success'",
    true,
  ],
] as const)(
  "history failure %s preserves the correct early-match result",
  async (_stage, condition, finalized) => {
    const f = fixture();
    testFixtures(f.database.client).edition(f.event, { countryCode: "US" });
    const storage = createWorkflowStorage({ path: f.path });
    await storage.init();
    failWrites(f.path, condition);
    try {
      const error = await runCatalogResearch(
        {
          mode: "add",
          input: `${f.event.canonicalName}, us`,
          actor: "catalog-research",
          dryRun: false,
        },
        { ...f.deps, workflowStorage: storage },
      ).catch((reason: unknown) => reason);
      expect(error).toBeInstanceOf(WorkflowHistoryError);
      const rows = f.database.client
        .prepare("SELECT status, report_json FROM ingestion_runs")
        .all() as { status: string; report_json: string }[];
      expect(rows).toHaveLength(1);
      const report = JSON.parse(rows[0].report_json);
      expect(report).toEqual((error as WorkflowHistoryError).report);
      expect(rows[0].status).toBe(finalized ? "completed" : "failed");
      expect(report).toMatchObject({
        outcome: finalized ? "skipped" : "failed",
        researchStatus: finalized ? "success" : "failed",
      });
      if (finalized) {
        expect(report.inputDuplicate).toMatchObject({ eventId: f.event.id });
        expect(report.errors).toEqual([]);
      } else {
        expect(report.inputDuplicate).toBeUndefined();
        expect(report.errors).toContainEqual(
          expect.objectContaining({ code: "workflow_failed" }),
        );
      }
      expect(f.deps.generateRole).not.toHaveBeenCalled();
    } finally {
      await storage.close();
    }
  },
);

test("native snapshots retain input, IDs and model text while dropping separate request context", async () => {
  const f = fixture();
  const workflow = createCatalogIngestionWorkflow(async () => ({
    deps: f.deps,
  }));
  const storage = createWorkflowStorage({
    path: f.path,
    onFailure: workflow.historyControl.recoverHistory,
  });
  const host = new Mastra({
    workflows: { "catalog-ingestion": workflow },
    storage,
    logger: false,
  });
  try {
    const run = await workflow.createRun();
    const result = await run.start({
      inputData: {
        mode: "refresh",
        input: { eventId: f.event.id, scope: "full" },
      } as never,
      requestContext: new RequestContext([
        [
          "private",
          {
            credentials: "PRIVATE_CREDENTIAL",
            prompt: "PRIVATE_PROMPT",
            body: "PRIVATE_BODY",
            url: "https://user:pass@example.org/PRIVATE_URL",
            error: "PRIVATE_EXCEPTION",
          },
        ],
      ]),
    });
    expect(result.status).toBe("success");
    const domain = (await storage.getStore("workflows"))!;
    const snapshot = await domain.loadWorkflowSnapshot({
      workflowName: workflow.id,
      runId: run.runId,
    });
    expect(snapshot?.requestContext).toBeUndefined();
    expect(snapshot?.context.input).toMatchObject({
      dryRun: true,
      republish: false,
    });
    expect(snapshot?.context["initialize-run"]).toMatchObject({
      status: "success",
      output: { engineRunId: run.runId, ingestionRunId: expect.any(String) },
    });
    expect(JSON.stringify(snapshot)).toContain("ALLOWED_MODEL_TEXT");
    expect(JSON.stringify(snapshot)).not.toContain("PRIVATE_");
  } finally {
    await host.shutdown();
  }
});

test("reopened started IDs never allocate another attempt or change history", async () => {
  const f = fixture();
  let storage = createWorkflowStorage({ path: f.path });
  await runCatalogResearch(f.input, { ...f.deps, workflowStorage: storage });
  const domain = (await storage.getStore("workflows"))!;
  const entries = (
    await domain.listWorkflowRuns({ workflowName: "catalog-ingestion" })
  ).runs;
  const id = entries[0].runId;
  const before = await domain.loadWorkflowSnapshot({
    workflowName: "catalog-ingestion",
    runId: id,
  });
  await storage.close();
  storage = createWorkflowStorage({ path: f.path });
  const resolver = vi.fn(async () => ({ deps: f.deps }));
  const workflow = createCatalogIngestionWorkflow(resolver);
  const host = new Mastra({
    workflows: { "catalog-ingestion": workflow },
    storage,
    logger: false,
  });
  try {
    const run = await workflow.createRun({ runId: id });
    await run
      .start({
        inputData: {
          mode: "refresh",
          input: { eventId: f.event.id, scope: "full" },
          dryRun: true,
          republish: false,
        },
      })
      .catch(() => undefined);
    expect(resolver).not.toHaveBeenCalled();
    expect(
      f.database.client.prepare("SELECT * FROM ingestion_runs").all(),
    ).toHaveLength(1);
    expect(
      await (await storage.getStore("workflows"))!.loadWorkflowSnapshot({
        workflowName: workflow.id,
        runId: id,
      }),
    ).toEqual(before);
  } finally {
    await host.shutdown();
  }
});

test("a stopped start transition stays used even before attempt allocation", async () => {
  const f = fixture();
  const workflow = createCatalogIngestionWorkflow(async () => {
    throw new Error("Simulated stop before allocation");
  });
  let storage = createWorkflowStorage({ path: f.path });
  let host = new Mastra({
    workflows: { "catalog-ingestion": workflow },
    storage,
    logger: false,
  });
  const run = await workflow.createRun();
  await expect(
    run.start({
      inputData: {
        mode: "refresh",
        input: { eventId: f.event.id, scope: "full" },
        dryRun: true,
        republish: false,
      },
    }),
  ).rejects.toThrow("Ingestion workflow failed");
  await host.shutdown();
  storage = createWorkflowStorage({ path: f.path });
  const resolve = vi.fn(async () => ({ deps: f.deps }));
  const again = createCatalogIngestionWorkflow(resolve);
  host = new Mastra({
    workflows: { "catalog-ingestion": again },
    storage,
    logger: false,
  });
  try {
    await again.historyControl
      .assertCanStart((await storage.getStore("workflows"))!, run.runId)
      .catch((error) => expect(error.message).toContain("already started"));
    const old = await again.createRun({ runId: run.runId });
    await old
      .start({
        inputData: {
          mode: "refresh",
          input: { eventId: f.event.id, scope: "full" },
          dryRun: true,
          republish: false,
        },
      })
      .catch(() => undefined);
    expect(resolve).not.toHaveBeenCalled();
    expect(
      f.database.client.prepare("SELECT * FROM ingestion_runs").all(),
    ).toEqual([]);
  } finally {
    await host.shutdown();
  }
});

test("deleting a completed native run preserves catalog audit and reports", async () => {
  const f = fixture();
  const storage = createWorkflowStorage({ path: f.path });
  try {
    const report = await runCatalogResearch(f.input, {
      ...f.deps,
      workflowStorage: storage,
    });
    const read = () => [
      f.database.client.prepare("SELECT * FROM events").all(),
      f.database.client.prepare("SELECT * FROM catalog_changes").all(),
      f.database.client.prepare("SELECT * FROM ingestion_runs").all(),
    ];
    const before = read();
    const domain = (await storage.getStore("workflows"))!;
    const entries = (
      await domain.listWorkflowRuns({ workflowName: "catalog-ingestion" })
    ).runs;
    const snapshot = await domain.loadWorkflowSnapshot({
      workflowName: "catalog-ingestion",
      runId: entries[0].runId,
    });
    const prepare = snapshot?.context["prepare-catalog-plan"];
    const operationIndex = report.operations.findIndex(
      ({ kind }) => kind === "updateEvent",
    );
    const operation = report.operations[operationIndex];
    expect(operation).toBeDefined();
    const receipt = report.receipts[operationIndex];
    expect(receipt).toEqual({
      id: f.event.id,
      version: f.event.version + 1,
      changed: true,
    });
    expect(
      f.database.client
        .prepare(
          "SELECT run_id, event_id, subject_version FROM catalog_changes WHERE operation_key = ?",
        )
        .get(operation!.operationKey),
    ).toEqual({
      run_id: report.runId,
      event_id: receipt.id,
      subject_version: receipt.version,
    });
    const savedReport = f.database.client
      .prepare("SELECT report_json FROM ingestion_runs WHERE id = ?")
      .pluck()
      .get(report.runId) as string;
    expect(JSON.parse(savedReport)).toMatchObject({
      operations: report.operations.map(({ operationKey }) => ({
        operationKey,
      })),
      receipts: report.receipts,
    });
    expect(prepare).toMatchObject({
      status: "success",
      output: {
        value: {
          fieldMetadata: {
            [operation!.operationKey]: {
              description: { evidenceIds: ["s1-e1"] },
            },
          },
        },
      },
    });
    expect(JSON.stringify(prepare)).not.toContain("sourceUrls");
    const apply = snapshot?.context["apply-catalog-item"];
    expect(apply).toMatchObject({ status: "success" });
    expect(JSON.stringify(apply)).toContain("changedFields");
    expect(JSON.stringify(apply)).not.toMatch(/"sourceUrls"|"runId"/);
    await domain.deleteWorkflowRunById({
      workflowName: "catalog-ingestion",
      runId: entries[0].runId,
    });
    expect((await domain.listWorkflowRuns()).runs).toEqual([]);
    expect(read()).toEqual(before);
    expect(JSON.stringify(before)).toContain(report.runId);
  } finally {
    await storage.close();
  }
});

test("invalid native input starts no durable attempt and does not open owner storage", async () => {
  const f = fixture();
  const resolve = vi.fn(async () => ({ deps: f.deps }));
  const workflow = createCatalogIngestionWorkflow(resolve);
  const storage = createWorkflowStorage({ path: ":memory:" });
  const host = new Mastra({
    workflows: { "catalog-ingestion": workflow },
    storage,
    logger: false,
  });
  try {
    const run = await workflow.createRun();
    await expect(
      run.start({ inputData: { mode: "refresh" } as never }),
    ).rejects.toThrow();
    expect(resolve).not.toHaveBeenCalled();
    expect(
      f.database.client.prepare("SELECT * FROM ingestion_runs").all(),
    ).toEqual([]);
    expect(existsSync(f.path)).toBe(false);
  } finally {
    await host.shutdown();
  }
});

test.each(["first later snapshot", "start acknowledgment"] as const)(
  "%s failure keeps a saved start used after reopening",
  async (boundary) => {
    const f = fixture();
    const close = vi.fn();
    const resolve = vi.fn(async () => ({ deps: f.deps, close }));
    const workflow = createCatalogIngestionWorkflow(resolve);
    let storage = createWorkflowStorage({
      path: f.path,
      onFailure: workflow.historyControl.recoverHistory,
    });
    await storage.init();
    const domain = (await storage.getStore("workflows"))!;
    const persist = domain.persistWorkflowSnapshot.bind(domain);
    domain.persistWorkflowSnapshot = async (args) => {
      if (
        boundary === "first later snapshot" &&
        (args.snapshot.value as { data?: unknown })?.data
      ) {
        await workflow.historyControl.recoverHistory(args.runId);
        throw new WorkflowHistoryError(args.runId);
      }
      const saved = await persist(args);
      if (
        boundary === "start acknowledgment" &&
        args.snapshot.status === "running"
      ) {
        throw new WorkflowHistoryError(args.runId);
      }
      return saved;
    };
    let host = new Mastra({
      workflows: { "catalog-ingestion": workflow },
      storage,
      logger: false,
    });
    const run = await workflow.createRun();
    const failure = await run
      .start({
        inputData: {
          mode: "refresh",
          input: { eventId: f.event.id, scope: "full" },
          dryRun: true,
          republish: false,
        },
      })
      .catch((error: unknown) => error);
    expect(
      failure instanceof Error ? failure.message : JSON.stringify(failure),
    ).toContain("workflow_history_failed");
    const before = await (await storage.getStore(
      "workflows",
    ))!.loadWorkflowSnapshot({ workflowName: workflow.id, runId: run.runId });
    expect(before?.status).toBe("running");
    expect(close).toHaveBeenCalledTimes(
      boundary === "first later snapshot" ? 1 : 0,
    );
    const attempts = f.database.client
      .prepare("SELECT * FROM ingestion_runs")
      .all();
    expect(attempts).toHaveLength(boundary === "first later snapshot" ? 1 : 0);
    expect(f.deps.generateRole).not.toHaveBeenCalled();
    await host.shutdown();
    storage = createWorkflowStorage({ path: f.path });
    await storage.init();
    const reopenedResolve = vi.fn(async () => ({ deps: f.deps }));
    const reopened = createCatalogIngestionWorkflow(reopenedResolve);
    host = new Mastra({
      workflows: { "catalog-ingestion": reopened },
      storage,
      logger: false,
    });
    try {
      const old = await reopened.createRun({ runId: run.runId });
      await old
        .start({
          inputData: {
            mode: "refresh",
            input: { eventId: f.event.id, scope: "full" },
            dryRun: true,
            republish: false,
          },
        })
        .catch(() => undefined);
      expect(reopenedResolve).not.toHaveBeenCalled();
      expect(
        f.database.client.prepare("SELECT * FROM ingestion_runs").all(),
      ).toEqual(attempts);
      expect(
        await (await storage.getStore("workflows"))!.loadWorkflowSnapshot({
          workflowName: workflow.id,
          runId: run.runId,
        }),
      ).toEqual(before);
    } finally {
      await host.shutdown();
    }
  },
);
