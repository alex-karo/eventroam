import { randomUUID } from "node:crypto";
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
import { getCatalogRecord } from "@/catalog/read/management";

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
  studio = await startStudioFixture("success", {
    mcpToken: token,
    publicOrigins: {
      apex: "https://eventroam.org",
      festivals: "https://festivals.eventroam.org",
      it: "",
    },
  });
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
    annotations?: { readOnlyHint: boolean; destructiveHint: boolean };
  }[];
  const toolNames = tools.map((tool) => tool.name).sort();
  expect(toolNames).toEqual([
    "add_events",
    "cancel_batch",
    "create_edition",
    "edit_catalog_links",
    "get_batch_status",
    "get_catalog_record",
    "inspect_ingestion_run",
    "list_batches",
    "mark_feedback_resolved",
    "preview_remove_catalog_record",
    "query_catalog",
    "refresh_events",
    "remove_catalog_record",
    "search_catalog",
    "set_catalog_publication",
    "update_catalog_fields",
  ]);
  for (const name of [
    "search_catalog",
    "get_catalog_record",
    "list_batches",
    "get_batch_status",
    "inspect_ingestion_run",
    "preview_remove_catalog_record",
  ]) {
    expect(tools.find((tool) => tool.name === name)?.annotations).toMatchObject(
      { readOnlyHint: true },
    );
  }
  expect(
    tools.find((tool) => tool.name === "remove_catalog_record")?.annotations,
  ).toMatchObject({ readOnlyHint: false, destructiveHint: true });
  expect(
    tools.find((tool) => tool.name === "mark_feedback_resolved")?.annotations,
  ).toMatchObject({ readOnlyHint: false, destructiveHint: false });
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

test("the owner can mark one visitor message as resolved", async () => {
  const id = randomUUID();
  const otherId = randomUUID();
  const { client } = openDatabase(studio.catalogPath);
  try {
    const insert = client.prepare(
      "INSERT INTO feedback (id, created_at, type, site, message) VALUES (?, ?, 'feedback', 'apex', 'Hello')",
    );
    for (const messageId of [id, otherId]) {
      insert.run(messageId, new Date().toISOString());
    }
  } finally {
    client.close();
  }

  const name = "mark_feedback_resolved";
  const args = { id };
  const request = rpc("tools/call", { name, arguments: args });
  expect((await post(studio.baseUrl, path, request, null)).status).toBe(401);
  expect(
    (
      await post(studio.baseUrl, `/api/mcp/catalog/tools/${name}/execute`, {
        data: args,
      })
    ).status,
  ).toBe(404);
  writeFileSync(studio.maintenancePath, "");
  try {
    expect((await post(studio.baseUrl, path, request)).status).toBe(503);
  } finally {
    unlinkSync(studio.maintenancePath);
  }

  const readStatuses = async () => {
    const result = await call("query_catalog", {
      sql: "SELECT id, status FROM feedback WHERE id IN (?, ?)",
      parameters: [id, otherId],
    });
    return Object.fromEntries(JSON.parse(result.content[0].text).rows);
  };
  expect(await readStatuses()).toEqual({ [id]: "new", [otherId]: "new" });

  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await call(name, args);
    expect(result.isError).toBeFalsy();
    expect(JSON.parse(result.content[0].text)).toEqual({
      id,
      status: "resolved",
    });
  }
  const missing = await call(name, { id: randomUUID() });
  expect(missing.isError).toBe(true);
  expect(missing.content[0].text).toContain("Feedback message not found");
  expect((await call(name, { id: "invalid" })).isError).toBe(true);
  expect(await readStatuses()).toEqual({
    [id]: "resolved",
    [otherId]: "new",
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

async function callData(name: string, args: unknown) {
  const result = await call(name, args);
  expect(result.isError, JSON.stringify(result)).toBeFalsy();
  return JSON.parse(result.content[0].text);
}

test("search and record cards identify both catalogs, current paths and inherited links", async () => {
  const { client } = openDatabase(studio.catalogPath, { fileMustExist: true });
  const fx = testFixtures(client);
  const official = "https://example.org/shared-mcp";
  let festival,
    cancelled,
    postponed,
    conference,
    itEdition,
    online,
    inherited,
    own;
  try {
    const saved = fx.publishedEvent({
      event: {
        canonicalName: "Fête d'été",
        slug: "mcp-fete",
        description: "é".repeat(1500),
      },
      editions: [
        { editionKey: "2027", scheduleStatus: "cancelled" },
        {
          editionKey: "2028",
          startsOn: "2028-07-01",
          scheduleStatus: "postponed",
        },
      ],
    });
    festival = saved.event;
    [cancelled, postponed] = saved.editions;
    const it = fx.publishedEvent({
      event: {
        canonicalName: "IT forum",
        aliases: ["FÊTE"],
        slug: "mcp-it-forum",
        homeScope: "it",
      },
      editions: [
        { attendanceMode: "in_person" },
        { attendanceMode: "online_only", editionKey: "online-2027" },
      ],
    });
    conference = it.event;
    [itEdition, online] = it.editions;
    expect(
      getCatalogRecord(
        client,
        { kind: "edition", id: itEdition.id },
        { it: "https://it.eventroam.org" },
      ),
    ).toMatchObject({
      publicUrl: "https://it.eventroam.org/events/mcp-it-forum/2027",
    });
    inherited = fx.eventLink(festival, { url: official });
    own = fx.editionLink(cancelled, { kind: "ticketing", url: official });
    fx.eventLink(conference, { url: official });
    fx.alias(festival, {
      path: "/events/mcp-old-fete/2027",
      edition: cancelled,
    });
    fx.event({ canonicalName: "Fête legacy", slug: "mcp-legacy" });
    for (let i = 0; i < 100; i++) {
      fx.event({
        canonicalName: "Wide MCP page " + "界".repeat(230),
        slug: `mcp-wide-page-${i}`,
      });
    }
  } finally {
    client.close();
  }
  const found = await callData("search_catalog", {
    query: "FE\u0302TE",
    limit: 1,
  });
  expect(found).toMatchObject({
    total: 3,
    nextOffset: 1,
    items: [expect.objectContaining({ kind: "event" })],
  });
  const widePage = await callData("search_catalog", {
    query: "Wide MCP page",
    limit: 40,
  });
  expect(widePage).toMatchObject({ total: 100, nextOffset: 40 });
  expect(widePage.items).toHaveLength(40);
  const oversized = await call("search_catalog", {
    query: "Wide MCP page",
    limit: 100,
  });
  expect(oversized.isError).toBe(true);
  expect(JSON.stringify(oversized)).toContain("Use a smaller page");
  expect(
    (
      await callData("search_catalog", {
        query: "fête",
        homeScope: "festivals",
      })
    ).total,
  ).toBe(2);
  expect(
    (await callData("search_catalog", { query: "fête", homeScope: "it" }))
      .items,
  ).toMatchObject([{ id: conference.id }]);
  expect(
    (await callData("search_catalog", { query: official + "#ref" })).items.map(
      (item: { id: string }) => item.id,
    ),
  ).toEqual(expect.arrayContaining([festival.id, cancelled.id, conference.id]));
  expect(
    (await callData("search_catalog", { query: official + "/" })).items,
  ).toEqual([]);
  for (const suffix of ["", "/"]) {
    expect(
      (
        await callData("search_catalog", {
          query: `https://eventroam.org/events/mcp-old-fete/2027${suffix}`,
          homeScope: "festivals",
        })
      ).items,
    ).toEqual([
      {
        kind: "edition",
        id: cancelled.id,
        eventId: festival.id,
        canonicalName: festival.canonicalName,
        slug: festival.slug,
        homeScope: festival.homeScope,
        editionKey: cancelled.editionKey,
        editionYear: cancelled.editionYear,
        displayName: cancelled.displayName,
        startsOn: cancelled.startsOn,
        endsOn: cancelled.endsOn,
        scheduleStatus: cancelled.scheduleStatus,
        publicationState: cancelled.publicationState,
        version: cancelled.version,
        publicPath: "/events/mcp-fete/2027",
        publicUrl: "https://festivals.eventroam.org/events/mcp-fete/2027",
      },
    ]);
  }
  expect(
    (
      await callData("search_catalog", {
        query: "https://festivals.eventroam.org/events/mcp-fete/",
      })
    ).items,
  ).toMatchObject([{ kind: "event", id: festival.id }]);
  expect(
    (
      await callData("search_catalog", {
        query: "https://eventroam.org/events/mcp-old-fete/2027",
        homeScope: "it",
      })
    ).items,
  ).toEqual([]);
  const card = await callData("get_catalog_record", {
    kind: "event",
    id: festival.id,
    editionsPage: { limit: 1 },
  });
  expect(card).toMatchObject({
    version: festival.version,
    description: "é".repeat(1500),
    editions: {
      total: 2,
      nextOffset: 1,
      items: [{ id: cancelled.id, scheduleStatus: "cancelled" }],
    },
  });
  expect(
    await callData("get_catalog_record", { kind: "edition", id: cancelled.id }),
  ).toMatchObject({
    parent: { id: festival.id },
    links: [{ id: own.id, editionId: cancelled.id }],
    inheritedLinks: [{ id: inherited.id, eventId: festival.id }],
    publicPath: "/events/mcp-fete/2027",
    version: cancelled.version,
  });
  expect(
    await callData("get_catalog_record", { kind: "edition", id: postponed.id }),
  ).toMatchObject({
    scheduleStatus: "postponed",
    publicPath: "/events/mcp-fete/2028",
  });
  expect(
    await callData("get_catalog_record", { kind: "edition", id: itEdition.id }),
  ).toMatchObject({ publicPath: "/events/mcp-it-forum/2027", publicUrl: null });
  expect(
    await callData("get_catalog_record", { kind: "edition", id: online.id }),
  ).toMatchObject({
    publicationState: "published",
    publicPath: null,
    publicUrl: null,
  });
});

test("create a draft and guard each direct edit with the saved version", async () => {
  const { client } = openDatabase(studio.catalogPath, { fileMustExist: true });
  let event;
  try {
    event = testFixtures(client).event({ slug: "mcp-create-fixture" });
  } finally {
    client.close();
  }
  const created = await callData("create_edition", {
    eventId: event.id,
    data: { editionKey: "2027", editionYear: 2027, countryCode: "PT" },
  });
  expect(created).toMatchObject({
    id: expect.any(String),
    version: 1,
    publicationState: "draft",
  });
  const target = { kind: "edition", id: created.id };
  expect(await callData("get_catalog_record", target)).toMatchObject({
    publicationState: "draft",
    parent: { id: event.id },
    publicPath: null,
  });
  for (const eventId of [event.id, "missing-parent"]) {
    expect(
      (await call("create_edition", { eventId, data: { editionKey: "2027" } }))
        .isError,
    ).toBe(true);
  }
  expect(
    await callData("update_catalog_fields", {
      targets: [
        {
          ...target,
          expectedVersion: 1,
          set: {
            displayName: "New edition",
            price: {
              basePrice: null,
              priceDetails: [{ label: "Pass", amount: 25, currency: "EUR" }],
            },
          },
        },
      ],
    }),
  ).toMatchObject({
    targets: [{ status: "changed", changedFields: ["displayName", "price"] }],
  });
  for (const [tool, args] of [
    [
      "update_catalog_fields",
      {
        targets: [
          {
            ...target,
            expectedVersion: 1,
            set: { displayName: "Old version" },
          },
        ],
      },
    ],
    [
      "edit_catalog_links",
      {
        targets: [
          {
            ...target,
            expectedVersion: 1,
            add: [
              {
                kind: "official_site",
                url: "https://example.org/create",
                official: true,
              },
            ],
          },
        ],
      },
    ],
    [
      "set_catalog_publication",
      { action: "withdraw", targets: [{ ...target, expectedVersion: 1 }] },
    ],
  ] as const) {
    expect(await callData(tool, args)).toMatchObject({
      targets: [{ status: "failed", error: { code: "stale_version" } }],
    });
  }
  expect(
    await callData("update_catalog_fields", {
      targets: [{ ...target, set: { displayName: "Version omitted" } }],
    }),
  ).toMatchObject({ targets: [{ status: "changed" }] });
});

test("batch counts survive unreadable saved requests and page every attempt", async () => {
  const batchId = randomUUID();
  const { client } = openDatabase(studio.catalogPath, { fileMustExist: true });
  const goodJob = randomUUID();
  const badJob = randomUUID();
  const runningId = randomUUID();
  try {
    // Use an explicit column list to support future schema changes.
    const save = client.prepare(
      "INSERT INTO ingestion_jobs(id,batch_id,position,dry_run,status,created_at,mode,input) VALUES(?,?,?,0,'done',?,'refresh',?)",
    );
    save.run(
      goodJob,
      batchId,
      0,
      "2026-12-17",
      JSON.stringify({ eventId: STUDIO_FIXTURE_EVENT_ID, scope: "full" }),
    );
    save.run(badJob, batchId, 1, "2026-12-17", "broken json");
    const attempt = client.prepare(
      "INSERT INTO ingestion_runs(id,job_id,mode,status,started_at,input_json,report_json) VALUES(?,?,'refresh',?,?,'{}',?)",
    );
    for (const [i, report] of [7, 8, 9, 10].map(
      (version, index) =>
        [
          index,
          JSON.stringify({
            schemaVersion: version,
            outcome: "updated",
            researchStatus: "success",
            changes: [
              { field: "description", newValue: "PRIVATE REPORT BODY" },
            ],
            errors: [
              {
                code: "model_failed",
                stage: "research",
                message: "PRIVATE ERROR",
              },
            ],
          }),
        ] as const,
    )) {
      attempt.run(
        randomUUID(),
        goodJob,
        "completed",
        `2026-12-17T00:00:0${i}Z`,
        report,
      );
    }
    attempt.run(
      randomUUID(),
      goodJob,
      "failed",
      "2026-12-17T00:00:05Z",
      "bad report",
    );
    attempt.run(runningId, goodJob, "running", "2026-12-17T00:00:06Z", null);
  } finally {
    client.close();
  }
  expect((await callData("list_batches", { limit: 100 })).items).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ batchId, total: 2, done: 2 }),
    ]),
  );
  const status = await callData("get_batch_status", {
    batchId,
    jobsPage: { limit: 1 },
    attemptsPage: { limit: 3 },
  });
  expect(status).toMatchObject({
    total: 2,
    done: 2,
    jobs: {
      nextOffset: 1,
      items: [
        {
          jobId: goodJob,
          request: { eventId: STUDIO_FIXTURE_EVENT_ID, scope: "full" },
        },
      ],
    },
    attempts: {
      total: 6,
      nextOffset: 3,
      items: [7, 8, 9].map((schemaVersion) => ({
        jobId: goodJob,
        report: { state: "available", schemaVersion, outcome: "updated" },
      })),
    },
  });
  const page = await callData("get_batch_status", {
    batchId,
    jobsPage: { offset: 1 },
    attemptsPage: { offset: 3 },
  });
  expect(page).toMatchObject({
    jobs: {
      items: [
        { jobId: badJob, status: "done", request: { state: "unreadable" } },
      ],
    },
    attempts: {
      nextOffset: null,
      items: [
        { report: { state: "unsupported" } },
        { report: { state: "invalid" } },
        { report: { state: "missing" } },
      ],
    },
  });
  expect(await callData("cancel_batch", { batchId })).toMatchObject({
    cancelledCount: 0,
  });
  expect(await callData("cancel_batch", { batchId })).toMatchObject({
    cancelledCount: 0,
  });
  expect(
    (await call("get_batch_status", { batchId: randomUUID() })).isError,
  ).toBe(true);
  expect((await call("cancel_batch", { batchId: randomUUID() })).isError).toBe(
    true,
  );
  expect(
    await callData("inspect_ingestion_run", { jobId: badJob }),
  ).toMatchObject({
    jobId: badJob,
    batchId,
    ingestionRunIds: [],
    logs: { incomplete: true },
  });
  expect(
    await callData("inspect_ingestion_run", { ingestionRunId: runningId }),
  ).toMatchObject({
    ingestionRunId: runningId,
    status: "running",
    report: { state: "missing" },
  });
  const evidence = await callData("inspect_ingestion_run", {
    ingestionRunId: status.attempts.items[0].ingestionRunId,
  });
  expect(evidence).toMatchObject({
    report: { outcome: "updated" },
    changedFields: ["description"],
    errors: [{ code: "model_failed", stage: "research" }],
    logs: { state: "missing", incomplete: true },
  });
  expect(JSON.stringify(evidence)).not.toContain("PRIVATE");
  for (const args of [{}, { jobId: badJob, ingestionRunId: runningId }]) {
    expect((await call("inspect_ingestion_run", args)).isError).toBe(true);
  }
});

test("removal is previewed, authenticated, audited and retryable", async () => {
  const { client } = openDatabase(studio.catalogPath, { fileMustExist: true });
  const {
    event,
    editions: [edition],
  } = testFixtures(client).publishedEvent({
    event: { slug: "mcp-remove-fixture" },
  });
  client.close();
  const target = { kind: "edition", id: edition.id };
  const preview = await callData("preview_remove_catalog_record", target);
  expect(preview).toMatchObject({
    target,
    event: { id: event.id, publicBefore: true, publicAfter: false },
    editionsToDelete: [{ id: edition.id, version: edition.version }],
    previewDigest: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
  expect(await callData("get_catalog_record", target)).toMatchObject({
    id: edition.id,
  });
  const data = { target, previewDigest: preview.previewDigest };
  expect(
    (
      await post(
        studio.baseUrl,
        path,
        rpc("tools/call", { name: "remove_catalog_record", arguments: data }),
        null,
      )
    ).status,
  ).toBe(401);
  expect(
    (
      await post(
        studio.baseUrl,
        "/api/mcp/catalog/tools/remove_catalog_record/execute",
        { data },
      )
    ).status,
  ).toBe(404);
  expect(
    (
      await post(studio.baseUrl, "/api/tools/remove_catalog_record/execute", {
        data,
      })
    ).ok,
  ).toBe(false);
  expect(
    (
      await call("remove_catalog_record", {
        target,
        previewDigest: "0".repeat(64),
      })
    ).isError,
  ).toBe(true);
  const receipt = await callData("remove_catalog_record", data);
  expect(receipt).toMatchObject({
    target,
    deletedEventId: null,
    deletedEditionIds: [edition.id],
    changes: [{ subjectId: edition.id, subjectVersion: edition.version + 1 }],
  });
  expect(await callData("remove_catalog_record", data)).toEqual(receipt);
  expect((await call("get_catalog_record", target)).isError).toBe(true);
  const card = await callData("get_catalog_record", {
    kind: "event",
    id: event.id,
  });
  expect(card).toMatchObject({
    id: event.id,
    publicationState: "published",
    publicPath: null,
    editions: { items: [] },
  });
  expect(
    (
      await call("create_edition", {
        eventId: event.id,
        data: { editionKey: edition.editionKey },
      })
    ).isError,
  ).toBe(true);
  expect(
    (
      await callData("search_catalog", {
        query: "https://eventroam.org/events/mcp-remove-fixture/2027",
      })
    ).items,
  ).toEqual([]);
});

test("job and attempt logs correlate with logging on and tracing off, including invalid input", async () => {
  const recording = await startStudioFixture("success", {
    mcpToken: token,
    logging: true,
    tracing: false,
  });
  const batchId = randomUUID();
  const goodJob = randomUUID();
  const badJob = randomUUID();
  async function localCall(name: string, args: object) {
    const response = await post(
      recording.baseUrl,
      path,
      rpc("tools/call", { name, arguments: args }),
    );
    const body = await response.text();
    const result = JSON.parse(body.match(/^data: (.*)$/m)?.[1] ?? body).result;
    expect(result.isError, body).toBeFalsy();
    return JSON.parse(result.content[0].text);
  }
  try {
    const { client } = openDatabase(recording.catalogPath, {
      fileMustExist: true,
    });
    try {
      const save = client.prepare(
        "INSERT INTO ingestion_jobs(id,batch_id,position,mode,input,dry_run,status,created_at) VALUES(?,?,?,'refresh',?,0,'pending',?)",
      );
      save.run(
        goodJob,
        batchId,
        0,
        JSON.stringify({ eventId: STUDIO_FIXTURE_EVENT_ID, scope: "current" }),
        new Date().toISOString(),
      );
      save.run(badJob, batchId, 1, "invalid JSON", new Date().toISOString());
    } finally {
      client.close();
    }
    let runId = "";
    await expect
      .poll(
        async () => {
          const status = await localCall("get_batch_status", { batchId });
          runId = status.attempts.items[0]?.ingestionRunId ?? "";
          return {
            done: status.done,
            bad: status.jobs.items[1]?.request.state,
            attemptCount: status.attempts.total,
          };
        },
        { timeout: 25_000, interval: 300 },
      )
      .toEqual({ done: 2, bad: "unreadable", attemptCount: 1 });
    await expect
      .poll(
        async () => {
          const job = await localCall("inspect_ingestion_run", {
            jobId: badJob,
          });
          return job.logs.items?.map((item: { event: string }) => item.event);
        },
        { timeout: 15_000, interval: 300 },
      )
      .toEqual(
        expect.arrayContaining([
          "Ingestion job started",
          "Ingestion job processing failed",
          "Ingestion job done",
        ]),
      );
    const job = await localCall("inspect_ingestion_run", { jobId: goodJob });
    expect(job).toMatchObject({
      ingestionRunIds: [runId],
      recording: { traces: false, logs: true },
    });
    expect(job.logs.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          event: "Ingestion job started",
          jobId: goodJob,
        }),
      ]),
    );
    expect(job.logs.items).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ event: "Research started" }),
      ]),
    );
    const run = await localCall("inspect_ingestion_run", {
      ingestionRunId: runId,
    });
    expect(run).toMatchObject({
      trace: { state: "missing" },
      report: { state: "available" },
      logs: { state: "available" },
    });
    expect(run.logs.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          event: "Research started",
          jobId: goodJob,
          runId,
        }),
      ]),
    );
    expect(JSON.stringify(run)).not.toContain(badJob);
  } finally {
    await recording.stop();
  }
}, 60_000);
