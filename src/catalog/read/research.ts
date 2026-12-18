import type Database from "better-sqlite3";
import { and, asc, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import {
  events,
  externalLinks,
  editionTerms,
  editions,
  taxonomyTerms,
} from "@/db/schema";
import type { HomeScope } from "@/catalog/domain/vocabulary";
import { readCatalogTerms } from "./taxonomy";

export type ResearchEvent = NonNullable<ReturnType<typeof readResearchEvent>>;

function inHomeScope(homeScope: HomeScope) {
  const explicitScope = eq(events.homeScope, homeScope);
  return homeScope === "festivals"
    ? or(explicitScope, isNull(events.homeScope))
    : explicitScope;
}

/** Private name lookup for add requests. */
export function readResearchNames(
  client: Database.Database,
  homeScope: HomeScope = "festivals",
) {
  return drizzle(client)
    .select({
      id: events.id,
      canonicalName: events.canonicalName,
      aliases: events.aliases,
    })
    .from(events)
    .where(inHomeScope(homeScope))
    .orderBy(asc(events.id))
    .all();
}

/** Only distinct known countries for the name candidates. */
export function readResearchCountries(
  client: Database.Database,
  eventIds: string[],
) {
  return drizzle(client)
    .selectDistinct({
      eventId: editions.eventId,
      countryCode: editions.countryCode,
    })
    .from(editions)
    .where(
      and(inArray(editions.eventId, eventIds), isNotNull(editions.countryCode)),
    )
    .all();
}

/** Includes all Events in this catalog to detect conflicting input URLs. */
export function readResearchOfficialLinks(
  client: Database.Database,
  homeScope: HomeScope = "festivals",
) {
  return drizzle(client)
    .select({ eventId: externalLinks.eventId, url: externalLinks.url })
    .from(externalLinks)
    .innerJoin(events, eq(events.id, externalLinks.eventId))
    .where(and(eq(externalLinks.official, true), inHomeScope(homeScope)))
    .all();
}

/** Only the fields used by the atomic refresh country guard; null means no Event. */
export function readResearchCountryBaseline(
  client: Database.Database,
  eventId: string,
) {
  const db = drizzle(client);
  if (
    !db
      .select({ id: events.id })
      .from(events)
      .where(eq(events.id, eventId))
      .get()
  ) {
    return null;
  }
  return db
    .select({ id: editions.id, countryCode: editions.countryCode })
    .from(editions)
    .where(eq(editions.eventId, eventId))
    .all();
}

/** Private management context; includes drafts and accepted facts. Never use in public routes. */
export function readResearchEvent(client: Database.Database, eventId: string) {
  const db = drizzle(client);
  const event = db.select().from(events).where(eq(events.id, eventId)).get();
  if (!event) {
    return null;
  }
  const savedEditions = db
    .select()
    .from(editions)
    .where(eq(editions.eventId, eventId))
    .orderBy(asc(editions.editionYear), asc(editions.id))
    .all();
  return {
    ...event,
    links: readOwnedLinks(client, { type: "event", id: event.id }),
    editions: savedEditions.map((edition) => readEditionFacts(client, edition)),
  };
}

export function readOwnedLinks(
  client: Database.Database,
  owner: { type: "event" | "edition"; id: string },
) {
  return drizzle(client)
    .select()
    .from(externalLinks)
    .where(
      owner.type === "event"
        ? eq(externalLinks.eventId, owner.id)
        : eq(externalLinks.editionId, owner.id),
    )
    .orderBy(asc(externalLinks.id))
    .all();
}

export function readEditionFacts(
  client: Database.Database,
  edition: typeof editions.$inferSelect,
) {
  return {
    ...edition,
    links: readOwnedLinks(client, { type: "edition", id: edition.id }),
    terms: drizzle(client)
      .select({
        id: taxonomyTerms.id,
        facet: taxonomyTerms.facet,
        slug: taxonomyTerms.slug,
        name: taxonomyTerms.name,
        parentId: taxonomyTerms.parentId,
      })
      .from(editionTerms)
      .innerJoin(taxonomyTerms, eq(taxonomyTerms.id, editionTerms.termId))
      .where(eq(editionTerms.editionId, edition.id))
      .orderBy(asc(taxonomyTerms.id))
      .all(),
  };
}

export function readResearchCatalog(client: Database.Database) {
  const ids = drizzle(client)
    .select({ id: events.id })
    .from(events)
    .orderBy(asc(events.canonicalName), asc(events.id))
    .all();
  return ids.map(({ id }) => readResearchEvent(client, id)!);
}

/** Taxonomy context for ingestion validation and ancestor normalization. */
export function readResearchTerms(
  client: Database.Database,
  homeScope: HomeScope = "festivals",
) {
  return readCatalogTerms(client, homeScope).map(
    ({ id, facet, slug, name, parentId, aliases, description }) => ({
      id,
      facet,
      slug,
      parentId,
      ...(description != null && { description }),
      ...(homeScope === "it" && { name }),
      ...(aliases && { aliases }),
    }),
  );
}
