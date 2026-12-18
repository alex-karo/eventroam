import { expect, test } from "vitest";
import { randomUUID } from "node:crypto";
import { testDatabase } from "@/test/database";
import { testFixtures } from "@/test/fixtures";
import { applyCatalogOperation } from "@/catalog/write/apply-operation";
import {
  previewRemoveCatalogRecord,
  removeCatalogRecord,
} from "@/catalog/write/remove-record";
import type { CatalogOperation } from "@/catalog/operations/operation";
import { ingestionJobs, ingestionRuns } from "@/db/schema";
import { readActivity, freshnessBuckets } from "./activity";
import { countQueue } from "./queue";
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
  const id = randomUUID();
  const start = options.start ?? "2026-10-25T10:00:00Z";
  const finish = options.finish === undefined ? start : options.finish;
  const report =
    options.report === null
      ? null
      : {
          schemaVersion: 9,
          researchStatus: "success",
          outcome: "unchanged",
          sources: [],
          budget: { searches: 0 },
          unresolved: [],
          ...options.report,
        };
  // Saved history includes reports from several versions and unfinished attempts.
  testDatabase()
    .db.insert(ingestionRuns)
    .values({
      id,
      eventId: options.event,
      jobId: options.job,
      mode: options.mode ?? "refresh",
      status: options.status ?? "completed",
      startedAt: start,
      finishedAt: finish,
      inputJson: {
        dryRun: false,
        limits: { durationMs: 600000 },
        ...options.input,
      },
      reportJson: report,
      durationMs: finish ? 1200 : null,
    })
    .run();
  return id;
}
function job(
  input: unknown,
  mode: "add" | "refresh",
  createdAt: string,
  status: "pending" | "running" | "done" = "pending",
  dryRun = false,
) {
  const id = randomUUID();
  testDatabase()
    .db.insert(ingestionJobs)
    .values({
      id,
      batchId: id,
      position: 0,
      mode,
      input,
      dryRun,
      status,
      createdAt,
    })
    .run();
  return id;
}

test("preset dates use Lisbon calendar days across a clock change", () => {
  expect(filters).toEqual({ catalog: "all", period: "7d", mode: "all" });
  expect(() => parseStatisticsFilters({ period: ["7d", "90d"] })).toThrow();
  expect(lisbonDay("2026-10-24T23:30:00Z")).toBe("2026-10-25");
  expect(lisbonDay("2026-10-25T23:30:00Z")).toBe("2026-10-25");
  expect(periodStart("7d", "2026-10-25")).toBe("2026-10-19");
  expect(periodStart("today", "2026-10-25")).toBe("2026-10-25");
  expect(periodStart("all", "2026-10-25")).toBeNull();
});

test("counts queue jobs once and keeps current scope independent of activity filters", () => {
  const fx = testFixtures();
  const it = fx.event({ homeScope: "it" });
  job("historical note", "add", "2026-10-25T12:29:59Z");
  job({ input: "IT note", homeScope: "it" }, "add", "2026-10-25T12:30:00Z");
  job(
    { eventId: it.id, scope: "full" },
    "refresh",
    "2026-10-25T12:00:00Z",
    "running",
  );
  job("Preview", "add", "2026-10-25T11:00:00Z", "pending", true);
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
  const retry = job("test", "add", "2026-10-25T09:00:00Z", "done");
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
      outcome: "updated",
    },
  });
  attempt({
    report: {
      schemaVersion: 7,
      outcome: "skipped",
    },
  });
  attempt({
    report: { schemaVersion: 6 },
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
  expect(a).toMatchObject({
    runs: 6,
    results: {
      successful: 0,
      partial: 1,
      failed: 1,
      skipped: 1,
      unknown: 2,
      unfinished: 1,
    },
    missing: 1,
    unsupported: 1,
    pages: { total: 1, measured: 3 },
    failedReads: { total: 1, measured: 3 },
    searches: { total: 2, measured: 3 },
    questions: { total: 1, measured: 3 },
  });
  expect(a.days).toHaveLength(7);
});

test("uses confirmed audit rows and subject-specific legacy receipts", async () => {
  const client = testDatabase().client;
  const fx = testFixtures();
  const run = attempt({ mode: "add", report: null, status: "failed" });
  const save = (operation: CatalogOperation, runId = run) =>
    applyCatalogOperation(client, operation, { runId });
  const event = save({
    kind: "createEvent",
    operationKey: "create",
    actor: "owner",
    data: {
      canonicalName: "Test event",
      slug: "audit-test",
      homeScope: "festivals",
    },
  });
  const edition = save({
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
  });
  const terms = save({
    kind: "replaceTerms",
    operationKey: "terms",
    actor: "owner",
    id: edition.id,
    expectedVersion: edition.version,
    termIds: fx.festivalTerms().map((term) => term.id),
  });
  const publishedEdition = save({
    kind: "publishEdition",
    operationKey: "publish-edition",
    actor: "owner",
    id: edition.id,
    expectedVersion: terms.version,
  });
  const publishedEvent = save({
    kind: "publishEvent",
    operationKey: "publish-event",
    actor: "owner",
    id: event.id,
    expectedVersion: event.version,
  });
  const second = attempt({ event: event.id });
  save(
    {
      kind: "updateEdition",
      operationKey: "later",
      actor: "owner",
      id: edition.id,
      expectedVersion: publishedEdition.version,
      data: { displayName: "Next edition" },
    },
    second,
  );
  const third = attempt({ event: event.id });
  save(
    {
      kind: "updateEvent",
      operationKey: "repeat",
      actor: "owner",
      id: event.id,
      expectedVersion: publishedEvent.version,
      data: { description: "Updated again" },
    },
    third,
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

test("keeps historical Event and Edition change counts after removal", async () => {
  const { client } = testDatabase();
  const fx = testFixtures();
  const event = fx.event({ homeScope: "festivals" });
  const edition = fx.edition(event);
  const runId = attempt({ event: event.id, report: null });
  applyCatalogOperation(
    client,
    {
      kind: "updateEdition",
      operationKey: "update-before-removal",
      actor: "owner",
      id: edition.id,
      expectedVersion: edition.version,
      data: { displayName: "Updated Edition" },
    },
    { runId },
  );

  const before = await readActivity(client, filters, now, new Set());
  expect(before.changes).toMatchObject({
    updatedEvents: 1,
    updatedEditions: 1,
  });

  const target = { kind: "edition" as const, id: edition.id };
  const { previewDigest } = previewRemoveCatalogRecord(client, target);
  removeCatalogRecord(client, { target, previewDigest });

  const after = await readActivity(client, filters, now, new Set());
  expect(after.changes).toEqual(before.changes);
});

test("freshness includes partial current refresh and excludes failed, custom and Preview attempts", async () => {
  const client = testDatabase().client;
  const ids = new Set(["checked", "unknown"]);
  attempt({
    event: "checked",
    start: "2026-09-25T10:00:00Z",
    input: { scope: "current" },
    report: { researchStatus: "partial" },
  });
  attempt({ event: "checked", input: { scope: { version: 1, tasks: [] } } });
  attempt({
    event: "checked",
    status: "failed",
    report: { outcome: "updated" },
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
