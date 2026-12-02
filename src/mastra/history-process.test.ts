import { once } from "node:events";
import { existsSync, rmSync } from "node:fs";
import Database from "better-sqlite3";
import { expect, test } from "vitest";
import {
  createWorkflowRun,
  requestWorkflow,
  startStudioFixture,
  STUDIO_FIXTURE_EVENT_ID,
} from "../test/studio-fixture";

async function startRefresh(
  studio: Awaited<ReturnType<typeof startStudioFixture>>,
  route: "start" | "start-async",
) {
  const runId = await createWorkflowRun(studio);
  const { response, text } = await requestWorkflow(
    studio,
    `${route}?runId=${runId}`,
    {
      inputData: {
        mode: "refresh",
        input: { eventId: STUDIO_FIXTURE_EVENT_ID },
      },
    },
  );
  expect(response.status, text).toBe(200);
  return { runId, text };
}

test("Studio can reopen completed and interrupted runs after restart", async () => {
  const studio = await startStudioFixture();
  try {
    const { runId: completedId, text } = await startRefresh(
      studio,
      "start-async",
    );
    const { status, result } = JSON.parse(text);
    expect(status).toBe("success");
    expect(result).toMatchObject({
      eventId: STUDIO_FIXTURE_EVENT_ID,
      dryRun: true,
      outcome: "created",
      ingestionRunId: expect.any(String),
      engineRunId: completedId,
    });
    for (const field of [
      "changes",
      "savedEditionCount",
      "returnedEditionCount",
      "readCount",
      "searchCount",
      "operationCount",
      "changedCount",
    ]) {
      expect(result).not.toHaveProperty(field);
    }

    const catalog = new Database(studio.catalogPath, { readonly: true });
    try {
      const saved = catalog
        .prepare("SELECT status, report_json FROM ingestion_runs WHERE id=?")
        .get(result.ingestionRunId) as { status: string; report_json: string };
      expect(saved.status).toBe("completed");
      const savedRun = await requestWorkflow(studio, `runs/${completedId}`);
      const { steps } = JSON.parse(savedRun.text);
      expect(steps["finalize-run"].output).toEqual(result);
      const report = steps["build-report"].output;
      expect(report).toEqual(JSON.parse(saved.report_json));
      expect(report).not.toHaveProperty("workload");
      expect(report).toMatchObject({
        schemaVersion: 9,
        budget: { pages: expect.any(Number), searches: expect.any(Number) },
        operations: expect.any(Array),
        receipts: expect.any(Array),
      });
      expect(report.changes.length).toBeGreaterThan(0);
    } finally {
      catalog.close();
    }

    await studio.stop(true);
    const waiting = await startStudioFixture("cancel", {
      directory: studio.directory,
    });
    let interruptedId: string;
    try {
      ({ runId: interruptedId } = await startRefresh(waiting, "start"));
      await expect
        .poll(
          async () => {
            const current = await requestWorkflow(
              waiting,
              `runs/${interruptedId}`,
            );
            const snapshot = JSON.parse(current.text);
            return snapshot.status === "running"
              ? snapshot.steps?.["load-context"]?.status
              : undefined;
          },
          { timeout: 10_000 },
        )
        .toBe("success");
      const stopped = once(waiting.child, "exit");
      waiting.child.kill("SIGKILL");
      await stopped;
    } finally {
      await waiting.stop(true);
    }

    const inspected = await startStudioFixture("success", {
      directory: studio.directory,
      catalog: false,
    });
    try {
      for (const [runId, status] of [
        [completedId, "success"],
        [interruptedId, "running"],
      ]) {
        const { response, text } = await requestWorkflow(
          inspected,
          `runs/${runId}`,
        );
        expect(response.status, text).toBe(200);
        expect(JSON.parse(text)).toMatchObject({
          runId,
          status,
          steps: {
            "initialize-run": {
              status: "success",
              output: {
                engineRunId: runId,
                ingestionRunId: expect.any(String),
              },
            },
          },
        });
      }
      expect(existsSync(inspected.catalogPath)).toBe(false);
    } finally {
      await inspected.stop();
    }
  } finally {
    await studio.stop(true);
    rmSync(studio.directory, { recursive: true, force: true });
  }
}, 60_000);
