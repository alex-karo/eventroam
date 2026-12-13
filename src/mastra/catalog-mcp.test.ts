import { writeFileSync, unlinkSync } from "node:fs";
import { Mastra } from "@mastra/core/mastra";
import Database from "better-sqlite3";
import { afterAll, beforeAll, expect, test } from "vitest";
import { openDatabase } from "../db/connection";
import { testFixtures } from "../test/fixtures";
import {
  startStudioFixture,
  STUDIO_FIXTURE_EVENT_ID,
} from "../test/studio-fixture";
import { createCatalogMcp } from "./catalog-mcp";

const path = "/api/mcp/catalog/mcp";
const token = "studio-fixture-token";
const authorization = `Bearer ${token}`;
const protocolVersion = "2025-11-25";
const editingTools = [
  "edit_catalog_links",
  "set_catalog_publication",
  "update_catalog_fields",
];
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
    outputSchema?: { properties: Record<string, unknown> };
  }[];
  const toolNames = tools.map((tool) => tool.name).sort();
  expect(toolNames).toEqual([
    "add_events",
    "edit_catalog_links",
    "query_catalog",
    "refresh_events",
    "set_catalog_publication",
    "update_catalog_fields",
  ]);
  for (const tool of tools) {
    expect(tool.inputSchema.properties).not.toHaveProperty("dryRun");
    if (editingTools.includes(tool.name)) {
      expect(tool.inputSchema.properties).toHaveProperty("targets");
      expect(tool.outputSchema?.properties).toHaveProperty("targets");
    }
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

function editResult(
  result: {
    structuredContent: unknown;
    content: { text: string }[];
    isError: boolean;
  },
  isError = false,
) {
  expect(result.isError).toBe(isError);
  expect(result.structuredContent).toEqual(JSON.parse(result.content[0].text));
  return result.structuredContent;
}

test("direct field edits preserve explicit null and reject invalid arguments before any write", async () => {
  // The job submission test refreshes the shared Studio event.
  const { client } = openDatabase(studio.catalogPath, { fileMustExist: true });
  let eventId: string;
  try {
    eventId = testFixtures(client).event({ slug: "mcp-field-edit-fixture" }).id;
  } finally {
    client.close();
  }
  const target = { kind: "event", id: eventId };
  const original = "A description to clear";
  const setFields = (set: object, extraTargets: object[] = []) =>
    call("update_catalog_fields", {
      targets: [{ ...target, set }, ...extraTargets],
    });
  expect(editResult(await setFields({ description: original }))).toMatchObject({
    targets: [{ ...target, status: "changed", changedFields: ["description"] }],
  });

  const rejected = await setFields(
    { description: null, shortDescription: "Unexpected edit" },
    [
      {
        kind: "edition",
        id: "unknown-edition",
        set: { displayName: null, typo: null },
      },
    ],
  );
  expect(editResult(rejected, true)).toMatchObject({
    targets: [],
    error: {
      code: "invalid_arguments",
      issues: [
        { path: "targets.1.set", message: expect.stringContaining("typo") },
      ],
    },
  });
  const stored = await call("query_catalog", {
    sql: "SELECT description, short_description FROM events WHERE id=?",
    parameters: [target.id],
  });
  expect(JSON.parse(stored.content[0].text)).toMatchObject({
    rows: [[original, null]],
  });

  expect(
    editResult(
      await setFields({ description: null }, [
        {
          kind: "edition",
          id: "unknown-edition",
          set: { displayName: "New name" },
        },
      ]),
    ),
  ).toEqual({
    targets: [
      { ...target, status: "changed", changedFields: ["description"] },
      {
        kind: "edition",
        id: "unknown-edition",
        status: "failed",
        error: { code: "target_not_found", message: expect.any(String) },
      },
    ],
  });
  expect(editResult(await setFields({ description: null }))).toMatchObject({
    targets: [{ ...target, status: "unchanged", changedFields: [] }],
  });
});

test("direct edit tools use literal stored IDs and write only on the authenticated MCP route", async () => {
  const { client } = openDatabase(studio.catalogPath, { fileMustExist: true });
  let eventId: string;
  let linkId: string;
  try {
    const fixtures = testFixtures(client);
    const { event } = fixtures.publishedEvent({
      event: { id: "$saved-event", slug: "mcp-publication-fixture" },
    });
    eventId = event.id;
    linkId = fixtures.eventLink(event).id;
  } finally {
    client.close();
  }
  const target = { kind: "event", id: eventId };
  const actions = {
    edit_catalog_links: { targets: [{ ...target, remove: [linkId] }] },
    set_catalog_publication: { action: "withdraw", targets: [target] },
    update_catalog_fields: {
      targets: [{ ...target, set: { canonicalName: "Changed name" } }],
    },
  };
  for (const [name, data] of Object.entries(actions)) {
    const denied = await post(
      studio.baseUrl,
      path,
      rpc("tools/call", { name, arguments: data }),
      null,
    );
    expect(denied.status).toBe(401);
    const direct = await post(
      studio.baseUrl,
      `/api/mcp/catalog/tools/${name}/execute`,
      { data },
    );
    expect(direct.status).toBe(404);
    const generic = await post(studio.baseUrl, `/api/tools/${name}/execute`, {
      data,
    });
    expect(generic.ok).toBe(false);
  }

  const noAction = await call("edit_catalog_links", { targets: [target] });
  expect(editResult(noAction, true)).toMatchObject({
    targets: [],
    error: { code: "invalid_arguments", issues: [{ path: "targets.0" }] },
  });
  const duplicate = await call("edit_catalog_links", {
    targets: [
      {
        ...target,
        remove: [linkId],
        update: [{ id: linkId, set: { label: "New" } }],
      },
    ],
  });
  expect(editResult(duplicate, true)).toMatchObject({
    targets: [],
    error: { code: "invalid_arguments", issues: [{ path: "targets.0" }] },
  });
  expect(
    editResult(
      await call("update_catalog_fields", actions.update_catalog_fields),
    ),
  ).toMatchObject({
    targets: [
      { ...target, status: "changed", changedFields: ["canonicalName"] },
    ],
  });
  expect(
    editResult(await call("edit_catalog_links", actions.edit_catalog_links)),
  ).toMatchObject({
    targets: [{ ...target, status: "changed", links: { removed: [linkId] } }],
  });
  expect(
    editResult(
      await call("set_catalog_publication", actions.set_catalog_publication),
    ),
  ).toMatchObject({
    targets: [{ ...target, status: "changed", publicationState: "withdrawn" }],
  });
});

test("a valid edit reports a call error when catalog storage is absent", async () => {
  const absent = await startStudioFixture("success", {
    catalog: false,
    mcpToken: token,
  });
  try {
    const response = await post(
      absent.baseUrl,
      path,
      rpc("tools/call", {
        name: "update_catalog_fields",
        arguments: {
          targets: [
            { kind: "event", id: "missing-event", set: { description: null } },
          ],
        },
      }),
    );
    const body = await response.text();
    expect(response.status, body).toBe(200);
    const reply = JSON.parse(body.match(/^data: (.*)$/m)?.[1] ?? body);
    expect(editResult(reply.result, true)).toEqual({
      targets: [],
      error: {
        code: "catalog_unavailable",
        message: "The catalog could not be opened",
      },
    });
  } finally {
    await absent.stop();
  }
}, 60_000);
