import { createTestDatabase } from "@/test/database";
import { testFixtures } from "@/test/fixtures";
import {
  fixtureChecks,
  fixtureDependencies,
  fixtureDescriptionRole,
  fixtureTargets,
  set,
} from "@/test/ingestion";
import { nextJob, submitJobs } from "../ingestion/jobs/store";
import { normalizeScope, type ScopeDefinition } from "../ingestion/scope";
import { Mastra } from "@mastra/core/mastra";
import { createWorkflowStorage } from "../ingestion/runtime/workflow-storage";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DuckDBStore } from "@mastra/duckdb";
import { afterEach, expect, test, vi } from "vitest";
import { createStudioIngestionWorkflow } from "./ingestion";

const directories: string[] = [];
afterEach(() => {
  vi.unstubAllEnvs();
  for (const directory of directories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("graph inspection is lazy and execution never creates a missing catalog", async () => {
  const directory = mkdtempSync(join(tmpdir(), "eventroam-studio-lazy-"));
  directories.push(directory);
  const catalog = join(directory, "missing.sqlite");
  vi.stubEnv("DATABASE_PATH", catalog);
  vi.stubEnv("OPENROUTER_API_KEY", "");
  const store = new DuckDBStore({
    path: join(directory, "observability.duckdb"),
  });
  const workflow = createStudioIngestionWorkflow(store);
  const history = createWorkflowStorage({
    path: ":memory:",
    onFailure: workflow.historyControl.recoverHistory,
  });
  new Mastra({
    workflows: { "catalog-ingestion": workflow },
    storage: history,
    logger: false,
  });
  expect(Object.keys(workflow.steps)).toEqual([
    "initialize-run",
    "load-context",
    "read-initial-source",
    "collect-sources",
    "general-facts",
    "tickets",
    "classification",
    "location",
    "links",
    "assemble-proposals",
    "review-proposals",
    "prepare-catalog-plan",
    "apply-catalog-item",
    "build-report",
    "finalize-run",
  ]);
  expect(existsSync(catalog)).toBe(false);
  vi.stubEnv("OPENROUTER_API_KEY", "fixture-key");
  const run = await workflow.createRun();
  await expect(
    run.start({
      inputData: {
        mode: "add",
        input: "Fixture",
        dryRun: true,
        republish: false,
      },
    }),
  ).rejects.toThrow("Ingestion workflow failed");
  expect(existsSync(catalog)).toBe(false);
  await history.close();
});

test("queue dispatch after a host restart preserves custom scope and settings", async () => {
  const directory = mkdtempSync(
    join(tmpdir(), "eventroam-studio-scope-retry-"),
  );
  directories.push(directory);
  const { client } = createTestDatabase();
  const event = testFixtures(client).event();
  testFixtures(client).eventLink(event, {
    kind: "official_site",
    url: "https://example.org/",
  });
  const scope: ScopeDefinition = {
    version: 1,
    tasks: [
      {
        target: "event",
        fields: ["description"],
        instruction: " Keep the exact current format. ",
      },
      { target: "event", fields: ["shortDescription"], required: false },
    ],
  };
  submitJobs(client, { eventIds: [event.id], scope });
  const deps = fixtureDependencies({
    general: async (_role: string, prompt: string) => {
      const answer = fixtureTargets(event.id, scope);
      answer.currentOrNextEdition = null;
      answer.checks = fixtureChecks(JSON.parse(prompt).assignedChecks);
      return answer;
    },
    classification: fixtureDescriptionRole({
      description: set("An outdoor music festival."),
    }),
  });
  for (let attempt = 0; attempt < 2; attempt++) {
    const job = nextJob(client)!;
    const workflow = createStudioIngestionWorkflow(
      new DuckDBStore({ path: join(directory, `traces-${attempt}.duckdb`) }),
      async () => ({ deps: { ...deps, client, todayUtc: "2026-11-01" } }),
    );
    const history = createWorkflowStorage({
      path: ":memory:",
      onFailure: workflow.historyControl.recoverHistory,
    });
    const host = new Mastra({
      workflows: { "catalog-ingestion": workflow },
      storage: history,
      logger: false,
      loggerOptions: { export: false },
    });
    try {
      expect(
        await workflow.executeJob(job, new AbortController().signal),
      ).toEqual({ failed: false });
    } finally {
      await host.shutdown();
    }
    // A lost queue acknowledgement leaves this job running for the next host.
  }
  const rows = client
    .prepare(
      "SELECT id, input_json, report_json FROM ingestion_runs ORDER BY rowid",
    )
    .all() as { id: string; input_json: string; report_json: string }[];
  expect(rows).toHaveLength(2);
  expect(rows[0].id).not.toBe(rows[1].id);
  for (const row of rows) {
    expect(JSON.parse(row.input_json)).toMatchObject({
      scope,
      effectiveScope: normalizeScope(scope),
      dryRun: false,
      republish: false,
    });
    expect(JSON.parse(row.report_json)).toMatchObject({
      scope: "custom",
      errors: [],
      researchStatus: "success",
    });
  }
});
