import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDatabase } from "../db/connection";
import { testFixtures } from "./fixtures";

export type StudioScenario = "success" | "cancel" | "persistence" | "recording";
export const STUDIO_FIXTURE_EVENT_ID = "00000000-0000-4000-8000-000000000001";

export async function requestWorkflow(
  studio: { baseUrl: string },
  path: string,
  body?: Record<string, unknown>,
) {
  const response = await fetch(
    `${studio.baseUrl}/api/workflows/catalog-ingestion/${path}`,
    {
      method: body ? "POST" : "GET",
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    },
  );
  return { response, text: await response.text() };
}

export async function createWorkflowRun(studio: { baseUrl: string }) {
  const { response, text } = await requestWorkflow(studio, "create-run", {});
  if (response.status !== 200) {
    throw new Error(`Fixture run creation failed: ${text}`);
  }
  const { runId } = JSON.parse(text) as { runId: string };
  if (!runId) {
    throw new Error("Fixture run response has no ID");
  }
  return runId;
}

function freePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        reject(new Error("Could not allocate fixture port"));
        return;
      }
      server.close(() => resolvePort(address.port));
    });
  });
}

export async function startStudioFixture(
  scenario: StudioScenario = "success",
  options: {
    port?: number;
    root?: string;
    catalog?: boolean;
    ui?: boolean;
    directory?: string;
    mcpToken?: string;
    publicOrigins?: { apex: string; festivals: string; it: string };
    logging?: boolean;
    tracing?: boolean;
  } = {},
) {
  const root = options.root ?? process.cwd();
  const directory =
    options.directory ?? mkdtempSync(join(tmpdir(), "eventroam-studio-"));
  const catalogPath = join(
    directory,
    options.catalog === false ? "absent-catalog.sqlite" : "catalog.sqlite",
  );
  const tracePath = join(directory, "observability.duckdb");
  const workflowPath = join(directory, "workflows.sqlite");
  const maintenancePath = join(directory, "maintenance");
  if (options.catalog !== false && !options.directory) {
    const connection = openDatabase(catalogPath);
    try {
      migrate(connection.db, {
        migrationsFolder: resolve(root, "src/db/migrations"),
      });
      const fixtures = testFixtures(connection.client);
      const event = fixtures.event({
        id: STUDIO_FIXTURE_EVENT_ID,
        canonicalName: "Studio Fixture Festival",
      });
      fixtures.eventLink(event, { url: "https://example.org/studio-fixture" });
      if (scenario === "persistence") {
        connection.client.exec(
          "CREATE TRIGGER fail_studio_finalize BEFORE UPDATE ON ingestion_runs BEGIN SELECT RAISE(FAIL, 'PRIVATE_STUDIO_FIXTURE_SENTINEL'); END",
        );
      }
    } finally {
      connection.client.close();
    }
  }

  const port = options.port ?? (await freePort());
  const child = spawn(
    process.execPath,
    ["--import", "tsx", resolve(root, "src/test/studio-fixture/server.ts")],
    {
      cwd: root,
      env: {
        ...process.env,
        DATABASE_PATH: catalogPath,
        CATALOG_MCP_TOKEN: options.mcpToken ?? "",
        CATALOG_MAINTENANCE_FILE: maintenancePath,
        CATALOG_SOURCE_DIRECTORY: join(directory, "sources"),
        CATALOG_OBSERVABILITY_DATABASE_PATH: tracePath,
        CATALOG_CHAT_DATABASE_PATH: join(directory, "chat.sqlite"),
        STUDIO_FIXTURE_UI_PATH: options.ui
          ? resolve(root, ".mastra/output/studio")
          : "",
        CATALOG_WORKFLOW_DATABASE_PATH: workflowPath,
        ...(options.publicOrigins && {
          PUBLIC_APEX_ORIGIN: options.publicOrigins.apex,
          PUBLIC_FESTIVALS_ORIGIN: options.publicOrigins.festivals,
          PUBLIC_IT_ORIGIN: options.publicOrigins.it,
        }),
        CATALOG_TRACING: String(options.tracing ?? scenario === "recording"),
        CATALOG_LOGGING: String(options.logging ?? scenario === "recording"),
        STUDIO_FIXTURE_SCENARIO: scenario,
        STUDIO_FIXTURE_PORT: String(port),
        OPENROUTER_API_KEY:
          options.catalog === false ? "" : "OFFLINE_FIXTURE_ONLY",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let output = "";
  const append = (chunk: Buffer) => {
    output = (output + chunk.toString()).slice(-12_000);
  };
  child.stdout?.on("data", append);
  child.stderr?.on("data", append);
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    const deadline = Date.now() + 45_000;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) {
        throw new Error(`Fixture server exited: ${output}`);
      }
      try {
        const response = await fetch(
          `${baseUrl}/api/workflows/catalog-ingestion`,
        );
        if (response.ok) {
          return {
            baseUrl,
            catalogPath,
            tracePath,
            workflowPath,
            maintenancePath,
            directory,
            child,
            output: () => output,
            stop: (preserve = false) =>
              stopStudioFixture(child, directory, preserve),
          };
        }
      } catch {
        /* Wait for the actual HTTP server. */
      }
      await new Promise((resolveWait) => setTimeout(resolveWait, 200));
    }
    throw new Error(`Fixture server did not become ready: ${output}`);
  } catch (error) {
    await stopStudioFixture(child, directory);
    throw error;
  }
}

async function stopStudioFixture(
  child: ChildProcess,
  directory: string,
  preserve = false,
) {
  if (child.exitCode === null && child.signalCode === null) {
    const exited = new Promise<void>((resolveExit) =>
      child.once("exit", () => resolveExit()),
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    child.kill("SIGTERM");
    try {
      await Promise.race([
        exited,
        new Promise<void>((resolveWait) => {
          timer = setTimeout(resolveWait, 3_000);
        }),
      ]);
      if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGKILL");
        await exited;
      }
    } finally {
      clearTimeout(timer);
    }
  }
  if (!preserve) {
    rmSync(directory, { recursive: true, force: true });
  }
}

if (process.argv[1]?.endsWith("studio-fixture.ts")) {
  const scenario = (process.argv[2] ?? "success") as StudioScenario;
  startStudioFixture(scenario, {
    port: Number(process.env.STUDIO_FIXTURE_PORT ?? 4111),
    ui: true,
    mcpToken: process.env.CATALOG_MCP_TOKEN,
  })
    .then((fixture) => {
      process.stdout.write(`Offline Studio fixture: ${fixture.baseUrl}\n`);
      process.stdout.write(`Event ID: ${STUDIO_FIXTURE_EVENT_ID}\n`);
      process.stdout.write(`Catalog: ${fixture.catalogPath}\n`);
      const stop = () => void fixture.stop().then(() => process.exit(0));
      process.on("SIGINT", stop);
      process.on("SIGTERM", stop);
    })
    .catch((error) => {
      process.stderr.write(`${error}\n`);
      process.exitCode = 1;
    });
}
