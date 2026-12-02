import { expect, test } from "vitest";
import { catalogEditSchema } from "@/catalog/operations/direct-edit";
import { catalogOperationSchema } from "@/catalog/operations/operation";
import vocabulary from "@/catalog/taxonomy.json";
import {
  publicEditionById,
  resolvePublicPath,
} from "@/catalog/read/public-catalog";
import { testDatabase } from "@/test/database";
import { testFixtures } from "@/test/fixtures";
import { catalogChanges } from "@/db/schema";
import { applyCatalogEdit, verifyEditPreview } from "./direct-edit";
import { applyCatalogOperation, editionRow, eventRow } from "./apply-operation";
import { syncTaxonomy } from "./sync-taxonomy";
import { editionTermIds } from "./validate-values";

test("an IT draft keeps its home scope and audits edits to conference fields", () => {
  const { db, client } = testDatabase();
  const actor = "operator";
  const event = applyCatalogOperation(client, {
    kind: "createEvent",
    operationKey: "create-conference",
    actor,
    data: {
      slug: "test-conference",
      canonicalName: "Test Conference",
      homeScope: "it",
    },
  });
  expect(eventRow(client, event.id).homeScope).toBe("it");
  expect(db.select().from(catalogChanges).get()).toMatchObject({
    eventId: event.id,
    changedFields: expect.arrayContaining([
      {
        field: "home_scope",
        oldPresent: false,
        oldValue: null,
        newValue: "it",
      },
    ]),
  });
  expect(
    catalogOperationSchema.safeParse({
      kind: "updateEvent",
      operationKey: "change-catalog",
      actor,
      id: event.id,
      expectedVersion: event.version,
      data: { homeScope: "festivals" },
    }).success,
  ).toBe(false);
  const edition = applyCatalogOperation(client, {
    kind: "createEdition",
    operationKey: "create-conference-edition",
    actor,
    eventId: event.id,
    data: {
      editionKey: "2027",
      attendanceMode: "in_person",
      languages: ["en"],
    },
  });
  const initial = { attendanceMode: "in_person", languages: ["en"] };
  const hybrid = { attendanceMode: "hybrid", languages: ["pt", "en"] };
  const cleared = { attendanceMode: null, languages: [] };
  for (const [before, after] of [
    [initial, hybrid],
    [hybrid, cleared],
  ] as const) {
    const edit = catalogEditSchema.parse({
      auditMode: "record",
      targets: [
        {
          kind: "edition",
          id: edition.id,
          changes: {
            attendanceMode: {
              before: before.attendanceMode,
              after: after.attendanceMode,
            },
            languages: { before: before.languages, after: after.languages },
          },
        },
      ],
    });
    verifyEditPreview(client, edit);
    expect(editionRow(client, edition.id)).toMatchObject(before);
    expect(
      applyCatalogEdit(client, edit, {
        runId: "conference-edit",
        toolCallId: after.attendanceMode ?? "clear",
      })[0].status,
    ).toBe("changed");
    const updated = editionRow(client, edition.id);
    expect(updated).toMatchObject(after);
    const audit = db
      .select()
      .from(catalogChanges)
      .all()
      .find(
        (row) =>
          row.editionId === edition.id &&
          row.subjectVersion === updated.version,
      );
    expect(audit?.changedFields).toEqual([
      {
        field: "attendance_mode",
        oldPresent: true,
        oldValue: before.attendanceMode,
        newValue: after.attendanceMode,
      },
      {
        field: "languages",
        oldPresent: true,
        oldValue: before.languages,
        newValue: after.languages,
      },
    ]);
  }
});

test("a direct term edit applies the owning Event's catalog in preview and write", () => {
  const connection = testDatabase();
  const { client } = connection;
  const fx = testFixtures(client);
  syncTaxonomy(
    connection,
    vocabulary.filter(({ slug }) => slug !== "kubernetes"),
    true,
  );
  const qa = fx.existingTerm("topic", "testing-qa");
  const itsEvent = fx.event({ homeScope: "it" });
  const older = fx.edition(itsEvent, {
    startsOn: "2025-03-01",
    publicationState: "published",
  });
  fx.assignTerm(older, qa);
  const {
    editions: [festival],
  } = fx.publishedEvent();

  const edit = (id: string, addedId: string) => {
    const before = editionTermIds(client, id);
    return catalogEditSchema.parse({
      auditMode: "record",
      targets: [
        {
          kind: "edition",
          id,
          changes: { termIds: { before, after: [...before, addedId] } },
        },
      ],
    });
  };
  const festivalEdit = edit(festival.id, qa.id);
  expect(() => verifyEditPreview(client, festivalEdit)).toThrow(
    /festivals catalog/,
  );
  expect(
    applyCatalogEdit(client, festivalEdit, {
      runId: "terms",
      toolCallId: "wrong-catalog",
    })[0],
  ).toMatchObject({
    status: "failed",
    reason: expect.stringMatching(/festivals catalog/),
  });
  expect(() => fx.assignTerm(festival, qa)).toThrow(/festivals catalog/);

  syncTaxonomy(connection, vocabulary, true);
  const kubernetes = fx.existingTerm("technology", "kubernetes");
  const conferenceEdit = edit(older.id, kubernetes.id);
  verifyEditPreview(client, conferenceEdit);
  expect(
    applyCatalogEdit(client, conferenceEdit, {
      runId: "terms",
      toolCallId: "add-approved-term",
    })[0].status,
  ).toBe("changed");
  expect(editionTermIds(client, older.id)).toEqual([kubernetes.id, qa.id]);
});

test("an approved Edition edit records and clears a sell-out confirmation", () => {
  const { client } = testDatabase();
  const {
    editions: [edition],
  } = testFixtures(client).publishedEvent();
  const source = "https://festival.example/sold-out-announcement";
  const editInput = (before: string | null, after: string | null) => ({
    auditMode: "record",
    targets: [
      {
        kind: "edition",
        id: edition.id,
        changes: { soldOutSourceUrl: { before, after } },
      },
    ],
  });
  expect(
    catalogEditSchema.safeParse(editInput(null, "ftp://example.org")).success,
  ).toBe(false);
  const readPublic = () => publicEditionById(client, edition.id);
  expect(readPublic()?.soldOut).toBe(false);

  for (const [before, after] of [
    [null, source],
    [source, null],
  ] as const) {
    const edit = catalogEditSchema.parse(editInput(before, after));
    verifyEditPreview(client, edit);
    expect(
      applyCatalogEdit(client, edit, {
        runId: "sell-out",
        toolCallId: after ?? "clear",
      })[0].status,
    ).toBe("changed");
    expect(editionRow(client, edition.id)).toMatchObject({
      soldOutSourceUrl: after,
      scheduleStatus: edition.scheduleStatus,
      priceDetails: edition.priceDetails,
    });
    const detail = readPublic();
    expect(detail?.soldOut).toBe(after !== null);
    expect(JSON.stringify(detail)).not.toContain(source);
    expect(detail).not.toHaveProperty("soldOutSourceUrl");
  }
});

test("Edition dates can change with null links and no Edition links", () => {
  const { client } = testDatabase();
  const fixtures = testFixtures(client);
  const event = fixtures.event();
  fixtures.eventLink(event);
  const edition = fixtures.edition(event, {
    editionYear: null,
    startsOn: null,
    endsOn: null,
  });
  const savedLinks = client.prepare("SELECT * FROM external_links").all();
  const after = {
    editionYear: 2026,
    startsOn: "2026-07-07",
    endsOn: "2026-07-19",
    dateState: "confirmed",
    scheduleStatus: "scheduled",
  };
  const edit = catalogEditSchema.parse({
    auditMode: "record",
    targets: [
      {
        kind: "edition",
        id: edition.id,
        links: null,
        changes: {
          editionYear: { before: null, after: after.editionYear },
          startsOn: { before: null, after: after.startsOn },
          endsOn: { before: null, after: after.endsOn },
          dateState: { before: "unknown", after: after.dateState },
          scheduleStatus: {
            before: "announced",
            after: after.scheduleStatus,
          },
        },
      },
    ],
  });
  verifyEditPreview(client, edit);
  expect(
    applyCatalogEdit(client, edit, { runId: "dates", toolCallId: "dates" }),
  ).toEqual([{ kind: "edition", id: edition.id, status: "changed" }]);
  expect(editionRow(client, edition.id)).toMatchObject(after);
  expect(client.prepare("SELECT * FROM external_links").all()).toEqual(
    savedLinks,
  );
  expect(
    client.prepare("SELECT count(*) FROM catalog_changes").pluck().get(),
  ).toBe(1);
});

test("null links preserves links while a nullable field can be cleared", () => {
  const { client } = testDatabase();
  const fixtures = testFixtures(client);
  const event = fixtures.event({ shortDescription: "Old text" });
  const link = fixtures.eventLink(event);
  const edit = catalogEditSchema.parse({
    auditMode: "record",
    targets: [
      {
        kind: "event",
        id: event.id,
        links: null,
        changes: { shortDescription: { before: "Old text", after: null } },
      },
    ],
  });
  verifyEditPreview(client, edit);
  expect(
    applyCatalogEdit(client, edit, { runId: "clear", toolCallId: "clear" })[0]
      .status,
  ).toBe("changed");
  expect(eventRow(client, event.id).shortDescription).toBeNull();
  expect(client.prepare("SELECT id FROM external_links").all()).toEqual([
    { id: link.id },
  ]);
});

test("approved targets are independent and an unaudited slug edit keeps aliases", () => {
  const { client } = testDatabase();
  const fixtures = testFixtures(client);
  const { event } = fixtures.publishedEvent();
  const other = fixtures.event();
  const link = fixtures.eventLink(other);
  const edit = catalogEditSchema.parse({
    auditMode: "omit",
    targets: [
      {
        kind: "event",
        id: event.id,
        changes: { slug: { before: event.slug, after: "new-slug" } },
      },
      {
        kind: "event",
        id: other.id,
        changes: {
          description: {
            before: other.description,
            after: "Changed description",
          },
        },
        links: [
          {
            id: link.id,
            changes: { label: { before: link.label, after: "New label" } },
          },
        ],
      },
    ],
  });
  const pair = { runId: "run", toolCallId: "call" };
  verifyEditPreview(client, edit);
  client.prepare("DELETE FROM external_links WHERE id = ?").run(link.id);
  const results = applyCatalogEdit(client, edit, pair);
  expect(results.map(({ status }) => status)).toEqual(["changed", "failed"]);
  expect(eventRow(client, other.id)).toEqual(other);
  expect(resolvePublicPath(client, `/events/${event.slug}`)).toMatchObject({
    event: { id: event.id, slug: "new-slug" },
    redirect: true,
  });
  expect(client.prepare("SELECT 1 FROM catalog_changes").all()).toEqual([]);
  expect(eventRow(client, event.id).version).toBe(event.version + 1);
});
