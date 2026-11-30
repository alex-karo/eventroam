import { writeFileSync, unlinkSync } from "node:fs";
import { Mastra } from "@mastra/core/mastra";
import Database from "better-sqlite3";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  startStudioFixture,
  STUDIO_FIXTURE_EVENT_ID,
} from "../test/studio-fixture";
import { createCatalogMcp } from "./catalog-mcp";

const path = "/api/mcp/catalog/mcp";
const token = "studio-fixture-token";
const authorization = `Bearer ${token}`;
const protocolVersion = "2025-11-25";
let studio: Awaited<ReturnType<typeof startStudioFixture>>;

function post(
  baseUrl: string,
  path: string,
  body: unknown,
  auth: string | null = authorization,
) {
  return fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: {
      accept: "application/json, text/event-stream",
      "content-type": "application/json",
      "mcp-protocol-version": protocolVersion,
      ...(auth !== null && { authorization: auth }),
    },
    body: JSON.stringify(body),
  });
}

function rpc(method: string, params: unknown = {}) {
  return { jsonrpc: "2.0", id: 1, method, params };
}

async function mcp(method: string, params?: unknown) {
  const response = await post(studio.baseUrl, path, rpc(method, params));
  const body = await response.text();
  expect(response.status, body).toBe(200);
  const message = body.match(/^data: (.*)$/m)?.[1] ?? body;
  return JSON.parse(message).result;
}

function call(name: string, args: unknown) {
  return mcp("tools/call", { name, arguments: args });
}

function jobs() {
  const db = new Database(studio.catalogPath, { readonly: true });
  try {
    return db
      .prepare(
        "SELECT batch_id, mode, input, dry_run FROM ingestion_jobs ORDER BY mode",
      )
      .all();
  } finally {
    db.close();
  }
}

beforeAll(async () => {
  studio = await startStudioFixture("success", { mcpToken: token });
}, 60_000);

afterAll(async () => {
  await studio?.stop();
}, 10_000);

test("Studio starts with the MCP endpoint disabled when the token is empty", async () => {
  const disabled = await startStudioFixture();
  try {
    const response = await post(disabled.baseUrl, path, rpc("tools/list"));
    expect(response.status).toBe(404);
  } finally {
    await disabled.stop();
  }
}, 60_000);

test("a Bearer client can initialize, discover the tools, and read an Event", async () => {
  for (const auth of [null, "Bearer invalid-token"]) {
    const rejected = await post(studio.baseUrl, path, rpc("tools/list"), auth);
    expect(rejected.status).toBe(401);
    expect(rejected.headers.get("www-authenticate")).toMatch(/^Bearer /);
  }
  const encodedPath = await post(
    studio.baseUrl,
    "/api/mcp/%63atalog/mcp",
    rpc("tools/list"),
    null,
  );
  expect(encodedPath.status).toBe(401);

  const initialized = await mcp("initialize", {
    protocolVersion,
    capabilities: {},
    clientInfo: { name: "catalog-mcp-test", version: "1.0.0" },
  });
  expect(initialized.instructions).toContain("Add and refresh apply changes");

  const listed = await mcp("tools/list");
  const tools = listed.tools as {
    name: string;
    inputSchema: { properties: Record<string, unknown> };
  }[];
  const toolNames = tools.map((tool) => tool.name).sort();
  expect(toolNames).toEqual(["add_events", "query_catalog", "refresh_events"]);
  for (const tool of tools) {
    expect(tool.inputSchema.properties).not.toHaveProperty("dryRun");
  }

  const { mcpServers } = createCatalogMcp(token);
  const mastra = new Mastra({ mcpServers, logger: false });
  for (const name of toolNames) {
    expect(mastra.listTools()?.[name]).toBeUndefined();
  }

  const read = await call("query_catalog", {
    sql: "SELECT id FROM events WHERE canonical_name=?",
    parameters: ["Studio Fixture Festival"],
  });
  expect(JSON.parse(read.content[0].text)).toMatchObject({
    ok: true,
    rows: [[STUDIO_FIXTURE_EVENT_ID]],
  });
});

test("only valid MCP submissions queue jobs and both write tools use apply", async () => {
  const note = "Studio Fixture Festival https://example.org/studio-fixture";
  const add = { inputs: [note] };
  const refresh = { eventIds: [STUDIO_FIXTURE_EVENT_ID] };
  for (const auth of [null, "Bearer invalid-token"]) {
    const rejected = await post(
      studio.baseUrl,
      path,
      rpc("tools/call", { name: "add_events", arguments: add }),
      auth,
    );
    expect(rejected.status).toBe(401);
  }
  expect(jobs()).toEqual([]);

  for (const [tool, data] of [
    ["add_events", add],
    ["refresh_events", refresh],
  ] as const) {
    const direct = await post(
      studio.baseUrl,
      `/api/mcp/catalog/tools/${tool}/execute`,
      { data },
    );
    expect(direct.status).toBe(404);
    const generic = await post(studio.baseUrl, `/api/tools/${tool}/execute`, {
      data,
    });
    expect(await generic.json()).toEqual({
      ok: false,
      error: "host_context_required",
    });
    expect(jobs()).toEqual([]);
  }

  const invalid = await call("refresh_events", {
    eventIds: [STUDIO_FIXTURE_EVENT_ID, "missing-event-id"],
  });
  expect(JSON.parse(invalid.content[0].text)).toEqual({
    ok: false,
    error: "invalid_selection",
  });
  const preview = await call("add_events", { ...add, dryRun: true });
  expect(preview.isError).toBe(true);
  expect(jobs()).toEqual([]);

  writeFileSync(studio.maintenancePath, "");
  try {
    const paused = await post(
      studio.baseUrl,
      path,
      rpc("tools/call", { name: "add_events", arguments: add }),
    );
    expect(paused.status).toBe(503);
    expect(jobs()).toEqual([]);
  } finally {
    unlinkSync(studio.maintenancePath);
  }

  const added = JSON.parse((await call("add_events", add)).content[0].text);
  const refreshed = JSON.parse(
    (await call("refresh_events", refresh)).content[0].text,
  );
  expect(added).toEqual({ batchId: expect.any(String), acceptedCount: 1 });
  expect(refreshed).toEqual({ batchId: expect.any(String), acceptedCount: 1 });
  expect(jobs()).toEqual([
    {
      batch_id: added.batchId,
      mode: "add",
      input: JSON.stringify(note),
      dry_run: 0,
    },
    {
      batch_id: refreshed.batchId,
      mode: "refresh",
      input: JSON.stringify({
        eventId: STUDIO_FIXTURE_EVENT_ID,
        scope: "full",
      }),
      dry_run: 0,
    },
  ]);
}, 10_000);
