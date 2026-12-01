import { expect, test, vi } from "vitest";
import { Mastra } from "@mastra/core/mastra";
import { MastraCompositeStore } from "@mastra/core/storage";
import { createStep, createWorkflow } from "@mastra/core/workflows";
import { LibSQLStore } from "@mastra/libsql";
import type { DuckDBStore } from "@mastra/duckdb";
import { z } from "zod";
import { dirname, join } from "node:path";
import { linkSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import Database from "better-sqlite3";
import { testDatabase } from "@/test/database";
import {
  createWorkflowStorage,
  WorkflowHistoryError,
} from "./workflow-storage";
import { diagnosticStoragePaths } from "./storage-paths";
import { migrateWorkflowStorage } from "./migrate-workflow-storage";
import type { WorkflowRunState } from "@mastra/core/workflows";

export function pendingSnapshot(runId: string): WorkflowRunState {
  return {
    runId,
    status: "pending",
    value: {},
    context: {},
    activePaths: [],
    activeStepsPath: {},
    suspendedPaths: {},
    waitingPaths: {},
    resumeLabels: {},
    timestamp: Date.now(),
    serializedStepGraph: [],
  };
}

test("the pinned native adapter saves, closes and reopens only workflow tables", async () => {
  const path = join(dirname(testDatabase().path), "workflows.sqlite");
  let storage = createWorkflowStorage({ path });
  await storage.init();
  expect(await storage.getStore("observability")).toBeUndefined();
  expect(await storage.getStore("memory")).toBeUndefined();
  const snapshot = pendingSnapshot("saved-run");
  await (await storage.getStore("workflows"))!.persistWorkflowSnapshot({
    workflowName: "catalog-ingestion",
    runId: snapshot.runId,
    snapshot,
  });
  await storage.close();
  storage = createWorkflowStorage({ path });
  try {
    await storage.init();
    const workflows = (await storage.getStore("workflows"))!;
    expect(
      await workflows.loadWorkflowSnapshot({
        workflowName: "catalog-ingestion",
        runId: snapshot.runId,
      }),
    ).toEqual(snapshot);
    expect(
      (await workflows.listWorkflowRuns({ workflowName: "catalog-ingestion" }))
        .runs,
    ).toHaveLength(1);
    const client = new Database(path, { readonly: true });
    try {
      const tables = client
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name",
        )
        .all();
      expect(tables).toEqual([
        { name: "mastra_workflow_run_entries" },
        { name: "mastra_workflow_run_owners" },
        { name: "mastra_workflow_runs" },
        { name: "mastra_workflow_snapshot" },
      ]);
    } finally {
      client.close();
    }
  } finally {
    await storage.close();
  }
});

test("a stored cancellation stops a workflow before its next step starts", async () => {
  const storage = createWorkflowStorage({ path: ":memory:" });
  const inputSchema = z.object({});
  const execute = vi.fn(async () => ({}));
  const workflow = createWorkflow({
    id: "cancel-before-step",
    inputSchema,
    outputSchema: inputSchema,
    options: { storageVersion: 1 },
  })
    .then(
      createStep({
        id: "work",
        inputSchema,
        outputSchema: inputSchema,
        execute,
      }),
    )
    .commit();
  const host = new Mastra({
    storage,
    workflows: { [workflow.id]: workflow },
    logger: false,
  });
  try {
    await storage.init();
    const workflows = (await storage.getStore("workflows"))!;
    const persist = workflows.persistWorkflowSnapshot.bind(workflows);
    let guardedWrite: boolean | void = undefined;
    let canceled = false;
    vi.spyOn(workflows, "persistWorkflowSnapshot").mockImplementation(
      async (args) => {
        if (!canceled && args.snapshot.context.work?.status === "running") {
          canceled = true;
          // Save the cancellation after the engine checks the run, before the step starts.
          await workflows.updateWorkflowState({
            workflowName: args.workflowName,
            runId: args.runId,
            storageVersion: 1,
            opts: { status: "canceled" },
          });
          guardedWrite = await persist(args);
          return guardedWrite;
        }
        return persist(args);
      },
    );

    const run = await workflow.createRun();
    const result = await run.start({ inputData: {} });

    expect(guardedWrite).toBe(false);
    expect(result.status).toBe("canceled");
    expect(execute).not.toHaveBeenCalled();
  } finally {
    await host.shutdown();
  }
});

test.each([false, true])(
  "workflow index migration is repeatable with existing history %s",
  async (hasHistory) => {
    const path = join(dirname(testDatabase().path), "workflows.sqlite");
    const snapshot = pendingSnapshot("saved-run");
    if (hasHistory) {
      const storage = createWorkflowStorage({ path });
      try {
        await storage.init();
        await (await storage.getStore("workflows"))!.persistWorkflowSnapshot({
          workflowName: "catalog-ingestion",
          runId: snapshot.runId,
          snapshot,
        });
      } finally {
        await storage.close();
      }
    }

    await migrateWorkflowStorage(path);
    await migrateWorkflowStorage(path);

    const client = new Database(path, { readonly: true, fileMustExist: true });
    try {
      expect(
        client
          .prepare(
            "SELECT name FROM sqlite_schema WHERE type = 'index' AND tbl_name = 'mastra_workflow_snapshot'",
          )
          .pluck()
          .all(),
      ).toEqual(
        expect.arrayContaining([
          "eventroam_workflow_snapshot_status_idx",
          "eventroam_workflow_snapshot_recent_idx",
        ]),
      );
      const saved = client
        .prepare("SELECT json(snapshot) FROM mastra_workflow_snapshot")
        .pluck()
        .all() as string[];
      expect(saved.map((value) => JSON.parse(value))).toEqual(
        hasHistory ? [snapshot] : [],
      );
    } finally {
      client.close();
    }
  },
);

test("diagnostic preflight resolves relative paths and rejects sidecars and aliases before writes", () => {
  const catalog = testDatabase().path;
  const root = dirname(catalog);
  const workflow = join(root, "workflows.sqlite");
  const observability = join(root, "observability.duckdb");
  const chat = join(root, "chat.sqlite");
  const evals = join(root, "evals.sqlite");
  const env = {
    ...process.env,
    DATABASE_PATH: catalog,
    CATALOG_WORKFLOW_DATABASE_PATH: workflow,
    CATALOG_OBSERVABILITY_DATABASE_PATH: observability,
    CATALOG_CHAT_DATABASE_PATH: chat,
    CATALOG_EVAL_DATABASE_PATH: evals,
  };
  expect(
    diagnosticStoragePaths(
      { ...env, CATALOG_WORKFLOW_DATABASE_PATH: "workflows.sqlite" },
      root,
    ).workflow,
  ).toBe(workflow);
  const before = readFileSync(catalog);
  const symbolic = join(root, "symbolic");
  const hard = join(root, "hard");
  symlinkSync(catalog, symbolic);
  linkSync(catalog, hard);
  for (const path of [
    catalog,
    `${catalog}-wal`,
    `${catalog}-shm`,
    `${catalog}-journal`,
    symbolic,
    hard,
    observability,
    `${observability}.wal`,
    chat,
    `${chat}-wal`,
    `${chat}-shm`,
    `${chat}-journal`,
    evals,
    `${evals}-wal`,
  ]) {
    expect(() =>
      diagnosticStoragePaths(
        { ...env, CATALOG_WORKFLOW_DATABASE_PATH: path },
        root,
      ),
    ).toThrow("separate");
  }
  writeFileSync(workflow, "history sentinel");
  const report = join(root, "report.json");
  linkSync(workflow, report);
  expect(() => diagnosticStoragePaths(env, root, [report])).toThrow("separate");
  expect(readFileSync(catalog)).toEqual(before);
  expect(readFileSync(workflow, "utf8")).toBe("history sentinel");
});

test("provider initialization errors are content-free", async () => {
  const storage = createWorkflowStorage({ path: ":memory:" });
  const workflows = (await storage.getStore("workflows"))!;
  workflows.init = async () => {
    throw new Error("PRIVATE_DATABASE_PATH");
  };
  try {
    await expect(storage.init()).rejects.toThrow(WorkflowHistoryError);
  } finally {
    await storage.close();
  }
});

test.each([
  [true, false, false],
  [false, true, false],
  [false, false, true],
  [true, true, true],
])(
  "workflow close attempts every stage when failures are %s/%s/%s",
  async (compositeFails, providerFails, observationsFail) => {
    const calls: string[] = [];
    const originalClose = LibSQLStore.prototype.close;
    const composite = vi
      .spyOn(MastraCompositeStore.prototype, "close")
      .mockImplementation(async () => {
        calls.push("composite");
        if (compositeFails) {
          throw new Error("PRIVATE_COMPOSITE");
        }
      });
    const provider = vi
      .spyOn(LibSQLStore.prototype, "close")
      .mockImplementation(async function (this: LibSQLStore) {
        calls.push("provider");
        await originalClose.call(this);
        if (providerFails) {
          throw new Error("PRIVATE_PROVIDER");
        }
      });
    const observability = {
      close: async () => {
        calls.push("observations");
        if (observationsFail) {
          throw new Error("PRIVATE_OBSERVATIONS");
        }
      },
    } as unknown as DuckDBStore;
    try {
      const storage = createWorkflowStorage({
        path: ":memory:",
        observability,
      });
      if (compositeFails || providerFails) {
        await expect(storage.close()).rejects.toMatchObject({
          name: "WorkflowHistoryError",
          message: "workflow_history_failed",
        });
      } else {
        await expect(storage.close()).resolves.toBeUndefined();
      }
      expect(calls).toEqual(["composite", "provider", "observations"]);
    } finally {
      composite.mockRestore();
      provider.mockRestore();
    }
  },
);
