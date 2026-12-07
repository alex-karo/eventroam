import { expect, test } from "vitest";
import {
  publicEditionById,
  resolvePublicPath,
} from "@/catalog/read/public-catalog";
import { catalogChanges, externalLinks } from "@/db/schema";
import { testDatabase } from "@/test/database";
import { testFixtures } from "@/test/fixtures";
import { editionRow, eventRow } from "./apply-operation";
import { patchFields, patchLinks, patchPublication } from "./catalog-patch";
import { editionTermIds } from "./validate-values";

test("a failed term change rolls back the field and price edits on the same Edition", () => {
  const { client, db } = testDatabase();
  const fx = testFixtures(client);
  const event = fx.event();
  const edition = fx.edition(event);
  const term = fx.existingTerm("topic", "music");
  const price = {
    basePrice: null,
    priceDetails: [{ label: "Pass", amount: 25, currency: "EUR" }],
  };
  const set = { displayName: "New name", locality: edition.locality, price };

  const result = patchFields(client, [
    {
      kind: "edition",
      id: edition.id,
      set: { ...set, termIds: ["missing-term"] },
    },
    {
      kind: "event",
      id: event.id,
      set: { description: "Updated description" },
    },
  ]);
  expect(result).toMatchObject([
    {
      status: "failed",
      error: { code: "invalid_change", message: "Unknown taxonomy term" },
    },
    { status: "changed", changedFields: ["description"] },
  ]);
  expect(editionRow(client, edition.id)).toEqual(edition);
  expect(db.select().from(catalogChanges).all()).toMatchObject([
    { actor: "catalog-mcp", eventId: event.id },
  ]);

  const target = {
    kind: "edition" as const,
    id: edition.id,
    set: { ...set, termIds: [term.id] },
  };
  expect(patchFields(client, [target])).toMatchObject([
    { status: "changed", changedFields: ["displayName", "price", "termIds"] },
  ]);
  expect(editionTermIds(client, edition.id)).toEqual([term.id]);
  const auditCount = db.select().from(catalogChanges).all().length;
  expect(patchFields(client, [target])).toMatchObject([
    { status: "unchanged", changedFields: [] },
  ]);
  expect(db.select().from(catalogChanges).all()).toHaveLength(auditCount);
});

test("a SQLite write failure rolls back its target and lets the next target commit", () => {
  const { client, db } = testDatabase();
  const fx = testFixtures(client);
  const blocked = fx.event({ id: "blocked-event" });
  const allowed = fx.event();
  client.exec(`
    CREATE TEMP TRIGGER fail_catalog_audit BEFORE INSERT ON catalog_changes
    WHEN NEW.event_id = 'blocked-event'
    BEGIN SELECT RAISE(FAIL, 'Injected audit write failure'); END
  `);

  expect(
    patchFields(
      client,
      [blocked, allowed].map(({ id }) => ({
        kind: "event",
        id,
        set: { description: "New description" },
      })),
    ),
  ).toMatchObject([
    {
      id: blocked.id,
      status: "failed",
      error: {
        code: "write_failed",
        message: "The catalog database could not complete the edit",
      },
    },
    { id: allowed.id, status: "changed", changedFields: ["description"] },
  ]);
  expect(eventRow(client, blocked.id)).toEqual(blocked);
  expect(db.select().from(catalogChanges).all()).toMatchObject([
    { eventId: allowed.id, actor: "catalog-mcp" },
  ]);
});

test("link operations report actual IDs and reject ownership and key conflicts", () => {
  const { client, db } = testDatabase();
  const fx = testFixtures(client);
  const event = fx.event();
  const edition = fx.edition(event);
  const inherited = fx.eventLink(event);
  const old = fx.editionLink(edition, { kind: "ticketing" });
  const keep = fx.editionLink(edition, { kind: "ticketing" });
  const target = { kind: "edition" as const, id: edition.id };
  const newSite = {
    kind: "official_site" as const,
    url: "https://EXAMPLE.org:443/new#passes",
    official: true,
  };
  const savedSiteUrl = "https://example.org/new";
  const correctedUrl = "https://example.org/passes";

  expect(
    patchLinks(client, [{ ...target, remove: [inherited.id] }]),
  ).toMatchObject([{ status: "failed", error: { code: "link_wrong_owner" } }]);
  expect(
    patchLinks(client, [
      {
        ...target,
        remove: [old.id],
        update: [{ id: keep.id, set: { url: old.url } }],
      },
    ]),
  ).toMatchObject([{ status: "failed", error: { code: "link_conflict" } }]);
  expect(db.select().from(catalogChanges).all()).toHaveLength(0);

  const [result] = patchLinks(client, [
    {
      ...target,
      add: [newSite],
      remove: [old.id],
      update: [{ id: keep.id, set: { url: correctedUrl } }],
    },
  ]);
  expect(result.status).toBe("changed");
  if (result.status !== "changed" || !result.links) {
    throw new Error("Missing link result");
  }
  expect(result.links).toEqual({
    add: [{ kind: newSite.kind, url: savedSiteUrl, id: expect.any(String) }],
    update: [{ previousId: keep.id, id: expect.any(String) }],
    removed: [old.id],
  });
  expect(result.links.update[0].id).not.toBe(keep.id);
  const saved = db.select().from(externalLinks).all();
  expect(saved).toHaveLength(3);
  expect(saved).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: inherited.id, eventId: event.id }),
      expect.objectContaining({
        ...newSite,
        id: result.links.add[0].id,
        editionId: edition.id,
        url: savedSiteUrl,
      }),
      expect.objectContaining({
        id: result.links.update[0].id,
        editionId: edition.id,
        url: correctedUrl,
        kind: keep.kind,
        label: keep.label,
        official: keep.official,
      }),
    ]),
  );
  expect(
    patchLinks(client, [
      { ...target, add: [{ ...newSite, url: savedSiteUrl }], remove: [old.id] },
    ]),
  ).toMatchObject([
    { status: "unchanged", links: { add: result.links.add, removed: [] } },
  ]);
  expect(
    patchLinks(client, [
      { ...target, update: [{ id: keep.id, set: { url: correctedUrl } }] },
    ]),
  ).toMatchObject([{ status: "failed", error: { code: "link_not_found" } }]);
  expect(db.select().from(catalogChanges).all()).toHaveLength(1);
});

test("a publish batch applies Editions first and withdrawal hides public aliases", () => {
  const { client } = testDatabase();
  const fx = testFixtures(client);
  const event = fx.event({ homeScope: "festivals" });
  const edition = fx.edition(event);
  for (const term of fx.festivalTerms()) {
    fx.assignTerm(edition, term);
  }
  const eventTarget = { kind: "event" as const, id: event.id };
  const editionTarget = { kind: "edition" as const, id: edition.id };
  expect(
    patchPublication(client, {
      action: "publish",
      targets: [eventTarget, { kind: "edition", id: "missing" }, editionTarget],
    }),
  ).toMatchObject([
    { ...eventTarget, status: "changed", publicationState: "published" },
    { id: "missing", status: "failed", error: { code: "target_not_found" } },
    { ...editionTarget, status: "changed", publicationState: "published" },
  ]);
  const path = `/events/${event.slug}/${edition.editionKey}`;
  expect(resolvePublicPath(client, path)?.edition?.id).toBe(edition.id);

  const withdrawal = { action: "withdraw" as const, targets: [eventTarget] };
  expect(patchPublication(client, withdrawal)).toMatchObject([
    { status: "changed", publicationState: "withdrawn" },
  ]);
  expect(resolvePublicPath(client, path)).toBeNull();
  expect(publicEditionById(client, edition.id)).toBeNull();
  expect(editionRow(client, edition.id).publicationState).toBe("published");
  expect(patchPublication(client, withdrawal)).toMatchObject([
    { status: "unchanged", publicationState: "withdrawn" },
  ]);
});
