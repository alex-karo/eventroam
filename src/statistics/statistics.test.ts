import { expect, test } from "vitest";
import { randomUUID } from "node:crypto";
import { testDatabase } from "@/test/database";
import { testFixtures } from "@/test/fixtures";
import { applyCatalogOperation } from "@/catalog/write/apply-operation";
import { readActivity, countQueue, freshnessBuckets } from "./activity";
import { catalogHealth } from "./catalog";
import {
  lisbonDay,
  parseStatisticsFilters,
  periodStart,
  shiftDay,
} from "./filters";

const now = new Date("2026-10-25T13:00:00Z");
const filters = parseStatisticsFilters({});
function attempt(
  options: {
    id?: string;
    event?: string;
    job?: string;
    start?: string;
    finish?: string | null;
    status?: string;
    mode?: string;
    input?: object;
    report?: object | null;
  } = {},
) {
  const id = options.id ?? randomUUID();
  const start = options.start ?? "2026-10-25T10:00:00Z";
  const finish = options.finish === undefined ? start : options.finish;
  const report =
    options.report === undefined
      ? {
          schemaVersion: 9,
          researchStatus: "success",
          outcome: "unchanged",
          sources: [],
          budget: { searches: 0 },
          unresolved: [],
        }
      : options.report;
  // Saved history includes reports from several versions and unfinished attempts.
  testDatabase()
    .client.prepare(
      "INSERT INTO ingestion_runs(id,event_id,job_id,mode,status,started_at,finished_at,input_json,report_json,duration_ms) VALUES(?,?,?,?,?,?,?,?,?,?)",
    )
    .run(
      id,
      options.event ?? null,
      options.job ?? null,
      options.mode ?? "refresh",
      options.status ?? "completed",
      start,
      finish,
      JSON.stringify({
        dryRun: false,
        limits: { durationMs: 600000 },
        ...options.input,
      }),
      report === null ? null : JSON.stringify(report),
      finish ? 1200 : null,
    );
  return id;
}
function job(
  input: string,
  mode: string,
  created: string,
  status = "pending",
  dry = 0,
) {
  const id = randomUUID();
  testDatabase()
    .client.prepare(
      "INSERT INTO ingestion_jobs(id,batch_id,position,mode,input,dry_run,status,created_at) VALUES(?,?,0,?,?,?,?,?)",
    )
    .run(id, id, mode, input, dry, status, created);
  return id;
}

test("preset dates use Lisbon calendar days across a clock change", () => {
  expect(filters).toEqual({ catalog: "all", period: "7d", mode: "all" });
  expect(() => parseStatisticsFilters({ period: ["7d", "90d"] })).toThrow();
  expect(() => parseStatisticsFilters({ catalog: "other" })).toThrow();
  expect(lisbonDay("2026-10-24T23:30:00Z")).toBe("2026-10-25");
  expect(lisbonDay("2026-10-25T23:30:00Z")).toBe("2026-10-25");
  expect(periodStart("7d", "2026-10-25")).toBe("2026-10-19");
  expect(periodStart("today", "2026-10-25")).toBe("2026-10-25");
  expect(periodStart("all", "2026-10-25")).toBeNull();
});

test("counts queue jobs once and keeps current scope independent of activity filters", () => {
  const fx = testFixtures();
  const it = fx.event({ homeScope: "it" });
  job(JSON.stringify("historical note"), "add", "2026-10-25T12:29:59Z");
  job(
    JSON.stringify({ input: "IT note", homeScope: "it" }),
    "add",
    "2026-10-25T12:30:00Z",
  );
  job(
    JSON.stringify({ eventId: it.id, scope: "full" }),
    "refresh",
    "2026-10-25T12:00:00Z",
    "running",
  );
  job(JSON.stringify("Preview"), "add", "2026-10-25T11:00:00Z", "pending", 1);
  expect(
    countQueue(
      testDatabase().client,
      { ...filters, period: "today", mode: "refresh" },
      now,
    ),
  ).toMatchObject({ pending: 2, running: 1, delayed: 1 });
  expect(
    countQueue(testDatabase().client, { ...filters, catalog: "it" }, now),
  ).toMatchObject({ pending: 1, running: 1, delayed: 0 });
});

test("classifies attempts, retries and report coverage without counting Preview", async () => {
  const client = testDatabase().client;
  const retry = job(
    JSON.stringify("test"),
    "add",
    "2026-10-25T09:00:00Z",
    "done",
  );
  attempt({
    job: retry,
    mode: "add",
    start: "2026-10-25T09:00:00Z",
    finish: null,
    status: "running",
    report: null,
  });
  attempt({
    job: retry,
    mode: "add",
    report: {
      schemaVersion: 9,
      researchStatus: "partial",
      outcome: "updated",
      sources: [
        { outcome: "ok", finalUrl: "https://example.org/a" },
        { outcome: "ok", finalUrl: "https://example.org/a" },
        { outcome: "failed", finalUrl: "https://example.org/b" },
        { outcome: "unsupported", finalUrl: "https://example.org/c" },
      ],
      budget: { searches: 2 },
      unresolved: [{}],
    },
  });
  attempt({
    status: "failed",
    report: {
      schemaVersion: 8,
      researchStatus: "success",
      outcome: "updated",
      sources: [],
      budget: { searches: 0 },
      unresolved: [],
    },
  });
  attempt({
    report: {
      schemaVersion: 7,
      researchStatus: "success",
      outcome: "skipped",
      sources: [],
      budget: { searches: 0 },
      unresolved: [],
    },
  });
  attempt({
    report: { schemaVersion: 6, researchStatus: "success", outcome: "updated" },
  });
  attempt({
    start: "2026-10-25T12:57:00Z",
    finish: null,
    status: "running",
    report: null,
  });
  attempt({ input: { dryRun: true } });
  attempt({ input: { homeScope: "it" } });
  attempt({ start: "2026-10-18T22:30:00Z" });
  const a = await readActivity(
    client,
    { ...filters, catalog: "festivals" },
    now,
    new Set(),
  );
  expect(a.runs).toBe(6);
  expect(a.results).toEqual({
    successful: 0,
    partial: 1,
    failed: 1,
    skipped: 1,
    unknown: 2,
    unfinished: 1,
  });
  expect(a.missing).toBe(1);
  expect(a.unsupported).toBe(1);
  expect(a.pages).toEqual({ total: 1, measured: 3 });
  expect(a.failedReads).toEqual({ total: 1, measured: 3 });
  expect(a.searches).toEqual({ total: 2, measured: 3 });
  expect(a.questions).toEqual({ total: 1, measured: 3 });
  expect(a.days).toHaveLength(7);
});

test("uses confirmed audit rows and subject-specific legacy receipts", async () => {
  const client = testDatabase().client;
  const fx = testFixtures();
  const run = attempt({ mode: "add", report: null, status: "failed" });
  const event = applyCatalogOperation(
    client,
    {
      kind: "createEvent",
      operationKey: "create",
      actor: "owner",
      data: {
        canonicalName: "Test event",
        slug: "audit-test",
        homeScope: "festivals",
      },
    },
    { runId: run },
  );
  const edition = applyCatalogOperation(
    client,
    {
      kind: "createEdition",
      operationKey: "create-edition",
      actor: "owner",
      eventId: event.id,
      data: {
        editionKey: "2027",
        editionYear: 2027,
        startsOn: "2027-07-01",
        endsOn: "2027-07-01",
        dateState: "confirmed",
        scheduleStatus: "scheduled",
        countryCode: "PT",
      },
    },
    { runId: run },
  );
  const terms = applyCatalogOperation(
    client,
    {
      kind: "replaceTerms",
      operationKey: "terms",
      actor: "owner",
      id: edition.id,
      expectedVersion: edition.version,
      termIds: fx.festivalTerms().map((term) => term.id),
    },
    { runId: run },
  );
  const publishedEdition = applyCatalogOperation(
    client,
    {
      kind: "publishEdition",
      operationKey: "publish-edition",
      actor: "owner",
      id: edition.id,
      expectedVersion: terms.version,
    },
    { runId: run },
  );
  const publishedEvent = applyCatalogOperation(
    client,
    {
      kind: "publishEvent",
      operationKey: "publish-event",
      actor: "owner",
      id: event.id,
      expectedVersion: event.version,
    },
    { runId: run },
  );
  const second = attempt({ event: event.id });
  applyCatalogOperation(
    client,
    {
      kind: "updateEdition",
      operationKey: "later",
      actor: "owner",
      id: edition.id,
      expectedVersion: publishedEdition.version,
      data: { displayName: "Next edition" },
    },
    { runId: second },
  );
  const third = attempt({ event: event.id });
  applyCatalogOperation(
    client,
    {
      kind: "updateEvent",
      operationKey: "repeat",
      actor: "owner",
      id: event.id,
      expectedVersion: publishedEvent.version,
      data: { description: "Updated again" },
    },
    { runId: third },
  );
  const added = await readActivity(
    client,
    { ...filters, mode: "add" },
    now,
    new Set(),
  );
  expect(added.changes).toMatchObject({
    addedEvents: 1,
    addedEditions: 1,
    updatedEvents: 0,
    updatedEditions: 0,
    changed: 1,
  });
  const other = fx.event({ homeScope: "festivals" });
  const also = fx.event({ homeScope: "festivals" });
  const operation = {
    kind: "updateEvent" as const,
    operationKey: "legacy-shared",
    actor: "owner",
    expectedVersion: 1,
    data: { description: "Earlier edit" },
  };
  const saved = applyCatalogOperation(client, { ...operation, id: other.id });
  applyCatalogOperation(client, { ...operation, id: also.id });
  attempt({
    event: other.id,
    report: {
      schemaVersion: 7,
      outcome: "updated",
      researchStatus: "success",
      operations: [operation],
      receipts: [{ ...saved, changed: true }],
    },
  });
  attempt({ event: other.id });
  const a = await readActivity(client, filters, now, new Set());
  expect(a.changes).toEqual({
    addedEvents: 1,
    updatedEvents: 2,
    addedEditions: 1,
    updatedEditions: 1,
    changed: 4,
    unchanged: 1,
  });
});

test("freshness includes partial current refresh and excludes failed, custom and Preview attempts", async () => {
  const client = testDatabase().client;
  const ids = new Set(["checked", "unknown"]);
  attempt({
    event: "checked",
    start: "2026-09-25T10:00:00Z",
    input: { scope: "current" },
    report: {
      schemaVersion: 9,
      researchStatus: "partial",
      outcome: "unchanged",
    },
  });
  attempt({ event: "checked", input: { scope: { version: 1, tasks: [] } } });
  attempt({
    event: "checked",
    status: "failed",
    report: { schemaVersion: 9, researchStatus: "success", outcome: "updated" },
  });
  attempt({ event: "checked", input: { dryRun: true } });
  const a = await readActivity(
    client,
    { ...filters, period: "today", mode: "add" },
    now,
    ids,
  );
  expect(a.freshness.map((r) => r.count)).toEqual([0, 1, 0, 0, 0, 1]);
  const dates = new Map(
    [0, 7, 8, 30, 31, 60, 61, 89, 90, 120].map((n) => [
      String(n),
      shiftDay("2026-10-25", -n),
    ]),
  );
  expect(
    freshnessBuckets(
      new Set([...dates.keys(), "unknown"]),
      dates,
      "2026-10-25",
    ).map((r) => r.count),
  ).toEqual([2, 2, 2, 2, 2, 1]);
});

test("catalog health uses public upcoming editions, counts countries once per event and measures free price", () => {
  const client = testDatabase().client;
  const fx = testFixtures();
  const { event } = fx.publishedEvent({
    event: { homeScope: "festivals", description: "Festival overview" },
    editions: [
      {
        startsOn: "2026-10-24",
        endsOn: "2026-10-26",
        countryCode: "PT",
        locality: "Lisbon",
        priceKind: "free",
        priceMinMinor: 0,
        priceMaxMinor: 0,
        priceCoverage: "full_programme",
      },
      { startsOn: "2026-11-01", countryCode: "ES", locality: "Madrid" },
      {
        startsOn: "2026-11-03",
        countryCode: "PT",
        locality: "Lisbon",
        scheduleStatus: "cancelled",
      },
    ],
  });
  fx.eventLink(event);
  fx.eventLink(event, { kind: "instagram" });
  fx.eventLink(event, { kind: "facebook" });
  fx.event({ homeScope: null });
  fx.publishedEvent({
    event: { homeScope: "it" },
    editions: [{ attendanceMode: "online_only", startsOn: "2026-11-05" }],
  });
  const all = catalogHealth(client, "all", now);
  expect(all).toMatchObject({
    eventCount: 3,
    publishedEvents: 2,
    upcomingCount: 2,
    upcomingEvents: 1,
    withoutUpcoming: 1,
    completeness: {
      price: 1,
      classification: 2,
      website: 2,
      social: 2,
      description: 2,
    },
  });
  expect(all.geography.byCountry.find((r) => r.country === "PT")?.count).toBe(
    2,
  );
  const festivals = catalogHealth(client, "festivals", now);
  expect(festivals).toMatchObject({
    eventCount: 1,
    upcomingCount: 2,
    withoutUpcoming: 0,
    geography: { countries: 2, cities: 2 },
  });
});
