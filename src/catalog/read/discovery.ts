import type Database from "better-sqlite3";
import {
  and,
  asc,
  eq,
  inArray,
  isNotNull,
  notInArray,
  sql,
  type SQL,
} from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { alias } from "drizzle-orm/sqlite-core";
import { events, editionTerms, editions, taxonomyTerms } from "@/db/schema";
import type {
  DiscoveryCatalog,
  DiscoverySummary,
  DiscoveryVocabulary,
} from "./contracts";

const fieldsByFacet = {
  genre: "genres",
  topic: "topics",
  format: "formats",
} as const;
type DiscoveryFacet = keyof typeof fieldsByFacet;
const discoveryFacets = Object.keys(fieldsByFacet) as DiscoveryFacet[];
type EditionClassifications = Pick<DiscoverySummary, keyof DiscoveryVocabulary>;
type SummaryRow = Omit<DiscoverySummary, keyof EditionClassifications>;

export function discoveryVocabulary(
  client: Database.Database,
  facets: readonly DiscoveryFacet[] = discoveryFacets,
): DiscoveryVocabulary {
  const parent = alias(taxonomyTerms, "parent");
  const rows = drizzle(client)
    .select({
      facet: taxonomyTerms.facet,
      slug: taxonomyTerms.slug,
      name: taxonomyTerms.name,
      parentSlug: parent.slug,
    })
    .from(taxonomyTerms)
    .leftJoin(parent, eq(parent.id, taxonomyTerms.parentId))
    .where(inArray(taxonomyTerms.facet, facets))
    .orderBy(asc(taxonomyTerms.name), asc(taxonomyTerms.slug))
    .all();
  const vocabulary: DiscoveryVocabulary = {
    genres: [],
    topics: [],
    formats: [],
  };
  for (const { facet, ...term } of rows) {
    vocabulary[fieldsByFacet[facet as DiscoveryFacet]].push(term);
  }
  return vocabulary;
}

export function publicSummaryRows(
  client: Database.Database,
  condition?: SQL,
): SummaryRow[] {
  return drizzle(client)
    .select({
      id: editions.id,
      eventSlug: events.slug,
      eventName: events.canonicalName,
      aliases: events.aliases,
      name: editions.displayName,
      year: editions.editionYear,
      key: editions.editionKey,
      startsOn: editions.startsOn,
      endsOn: editions.endsOn,
      dateState: editions.dateState,
      status: editions.scheduleStatus,
      countryCode: editions.countryCode,
      locality: editions.locality,
      administrativeArea: editions.administrativeArea,
      venueName: editions.venueName,
      latitude: editions.latitude,
      longitude: editions.longitude,
      coordinatePrecision: editions.coordinatePrecision,
      timeZone: editions.timeZone,
      sizeEstimate: editions.sizeEstimate,
    })
    .from(editions)
    .innerJoin(events, eq(events.id, editions.eventId))
    .where(
      and(
        eq(events.publicationState, "published"),
        eq(events.homeScope, "festivals"),
        eq(editions.publicationState, "published"),
        isNotNull(editions.startsOn),
        isNotNull(editions.endsOn),
        notInArray(editions.scheduleStatus, ["cancelled", "postponed"]),
        condition,
      ),
    )
    .orderBy(
      asc(editions.startsOn),
      asc(events.canonicalName),
      asc(editions.id),
    )
    .all() as SummaryRow[];
}

export function classificationSlugsByEdition(
  client: Database.Database,
  editionIds: string[],
  facets: readonly DiscoveryFacet[] = discoveryFacets,
): Map<string, EditionClassifications> {
  const byEdition = new Map<string, EditionClassifications>();
  if (!editionIds.length) {
    return byEdition;
  }
  const classifications = drizzle(client)
    .select({
      editionId: editionTerms.editionId,
      facet: taxonomyTerms.facet,
      slug: taxonomyTerms.slug,
    })
    .from(editionTerms)
    .innerJoin(taxonomyTerms, eq(taxonomyTerms.id, editionTerms.termId))
    .where(
      and(
        inArray(
          editionTerms.editionId,
          sql`(SELECT value FROM json_each(${JSON.stringify(editionIds)}))`,
        ),
        inArray(taxonomyTerms.facet, facets),
      ),
    )
    .orderBy(asc(taxonomyTerms.slug))
    .all();
  for (const { editionId, facet, slug } of classifications) {
    const terms = byEdition.get(editionId) ?? {
      genres: [],
      topics: [],
      formats: [],
    };
    terms[fieldsByFacet[facet as DiscoveryFacet]].push(slug);
    byEdition.set(editionId, terms);
  }
  return byEdition;
}

export function publicSummaries(client: Database.Database): DiscoverySummary[] {
  const rows = publicSummaryRows(client);
  const termsByEdition = classificationSlugsByEdition(
    client,
    rows.map((row) => row.id),
  );
  return rows.map((row) => {
    const terms = termsByEdition.get(row.id) ?? {
      genres: [],
      topics: [],
      formats: [],
    };
    return { ...row, ...terms };
  });
}

export function discoveryCatalog(client: Database.Database): DiscoveryCatalog {
  return client.transaction(() => ({
    ...discoveryVocabulary(client),
    summaries: publicSummaries(client),
  }))();
}
