import { expect, test } from "vitest";
import { testDatabase } from "@/test/database";
import { testFixtures } from "@/test/fixtures";
import { applyCatalogOperation } from "@/catalog/write/apply-operation";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { catalogChanges } from "@/db/schema";
import vocabulary from "@/catalog/taxonomy.json";
import { syncTaxonomy } from "@/catalog/write/sync-taxonomy";
import {
  readResearchCatalog,
  readResearchEvent,
  readResearchCountryBaseline,
  readResearchNames,
  readResearchOfficialLinks,
  readResearchTerms,
} from "@/catalog/read/research";

test("name lookup includes aliases and Events without Editions or links", () => {
  const client = testDatabase().client;
  const event = testFixtures(client).event({
    canonicalName: "Example Fest",
    aliases: ["Sample Party"],
  });
  expect(readResearchNames(client)).toEqual([
    { id: event.id, canonicalName: "Example Fest", aliases: ["Sample Party"] },
  ]);
});

test("private lookup defaults to Festivals and accepts IT explicitly", () => {
  const connection = testDatabase();
  const { client } = connection;
  const fx = testFixtures(client);
  syncTaxonomy(connection, vocabulary, true);
  const festival = fx.event({ canonicalName: "Example Conference" });
  const conference = fx.event({
    canonicalName: festival.canonicalName,
    homeScope: "it",
  });
  const festivalLink = fx.eventLink(festival);
  const conferenceLink = fx.eventLink(conference);

  expect(readResearchNames(client).map(({ id }) => id)).toEqual([festival.id]);
  expect(readResearchNames(client, "it").map(({ id }) => id)).toEqual([
    conference.id,
  ]);
  expect(readResearchOfficialLinks(client)).toEqual([
    { eventId: festival.id, url: festivalLink.url },
  ]);
  expect(readResearchOfficialLinks(client, "it")).toEqual([
    { eventId: conference.id, url: conferenceLink.url },
  ]);

  const festivalSlugs = readResearchTerms(client).map(({ slug }) => slug);
  expect(festivalSlugs).toContain("festival");
  expect(festivalSlugs).not.toContain("conference");
  const it = readResearchTerms(client, "it");
  expect(it.map(({ slug }) => slug)).not.toContain("festival");
  expect(it).toContainEqual(
    expect.objectContaining({
      facet: "technology",
      slug: "kubernetes",
      aliases: ["K8s"],
    }),
  );
});

test("country baseline distinguishes missing Events from empty ones and scopes saved countries to the target", () => {
  const client = testDatabase().client;
  const fx = testFixtures(client);
  const target = fx.event();
  const other = fx.event();
  const otherEdition = fx.edition(other, { countryCode: "IE" });

  expect(readResearchCountryBaseline(client, "missing-event")).toBeNull();
  expect(readResearchCountryBaseline(client, target.id)).toEqual([]);
  expect(readResearchCountryBaseline(client, other.id)).toEqual([
    { id: otherEdition.id, countryCode: "IE" },
  ]);

  const unknown = fx.edition(target, { countryCode: null });
  expect(readResearchCountryBaseline(client, target.id)).toEqual([
    { id: unknown.id, countryCode: null },
  ]);
});

test("private research context retains drafts, links, classification and variants while audit retains attribution", () => {
  const client = testDatabase().client;
  const fx = testFixtures(client);
  const event = fx.event({ canonicalName: "Private Festival" });
  const edition = fx.edition(event, { editionKey: "2028" });
  const festival = fx.existingTerm("event_type", "festival");
  fx.assignTerm(edition, festival);
  fx.eventLink(event, { url: "https://example.org", kind: "official_site" });
  const result = applyCatalogOperation(client, {
    kind: "replacePriceBlock",
    operationKey: "private:price",
    actor: "catalog-agent",
    initiatedBy: "owner",
    id: edition.id,
    expectedVersion: edition.version,
    priceDetails: [{ label: "Weekend", amount: 120, currency: "EUR" }],
    basePrice: {
      kind: "exact",
      minMinor: 12000,
      maxMinor: 12000,
      currency: "EUR",
      coverage: "full_programme",
    },
  });
  const context = readResearchEvent(client, event.id);
  expect(context?.publicationState).toBe("draft");
  expect(context?.links.map((link) => link.url)).toContain(
    "https://example.org",
  );
  expect(context?.editions[0].version).toBe(result.version);
  expect(context?.editions[0].terms.map((term) => term.id)).toContain(
    festival.id,
  );
  expect(context?.editions[0].priceDetails).toEqual([
    { label: "Weekend", amount: 120, currency: "EUR" },
  ]);
  expect(context).not.toHaveProperty("changes");
  expect(context?.editions[0]).not.toHaveProperty("changes");
  expect(
    drizzle(client)
      .select()
      .from(catalogChanges)
      .where(eq(catalogChanges.editionId, edition.id))
      .get(),
  ).toMatchObject({
    actor: "catalog-agent",
    initiatedBy: "owner",
    changedFields: expect.any(Array),
  });
  expect(readResearchCatalog(client).map((item) => item.id)).toContain(
    event.id,
  );
});
