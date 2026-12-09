import type Database from "better-sqlite3";
import { and, asc, eq, inArray, notInArray, sql, type SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { readCatalogTerms } from "./taxonomy";
import { publicEditionConditions } from "./public-catalog";
import type { HomeScope } from "@/catalog/domain/vocabulary";
import { taxonomyTermMetadata } from "@/catalog/domain/taxonomy";
import { events, editionTerms, editions, taxonomyTerms } from "@/db/schema";
import type {
  DiscoveryCatalog,
  DiscoveryFacets,
  DiscoverySummary,
  DiscoveryTerm,
  DiscoveryVocabulary,
} from "./contracts";

const fieldsByFacet = {
  genre: "genres",
  topic: "topics",
  format: "formats",
  technology: "technologies",
} as const;
type DiscoveryFacet = keyof typeof fieldsByFacet;
const discoveryFacets = {
  festivals: ["genre", "topic", "format"],
  it: ["topic", "technology"],
} as const;
type SummaryRow = Omit<DiscoverySummary, keyof DiscoveryVocabulary>;

function catalogFacets<T>(homeScope: HomeScope): DiscoveryFacets<T> {
  return homeScope === "it"
    ? { topics: [], technologies: [] }
    : { genres: [], topics: [], formats: [] };
}

export function discoveryVocabulary(
  client: Database.Database,
  homeScope: HomeScope = "festivals",
): DiscoveryVocabulary {
  const rows = readCatalogTerms(client, homeScope);
  const slugs = new Map(rows.map((term) => [term.id, term.slug]));
  const vocabulary = catalogFacets<DiscoveryTerm>(homeScope);
  for (const { facet, slug, name, parentId, aliases } of rows) {
    const field = fieldsByFacet[facet as DiscoveryFacet];
    vocabulary[field]?.push({
      slug,
      name,
      ...(facet !== "technology" && {
        parentSlug: parentId ? (slugs.get(parentId) ?? null) : null,
      }),
      ...(aliases && { aliases }),
    });
  }
  for (const terms of Object.values(vocabulary)) {
    terms.sort(
      (a, b) =>
        a.name.localeCompare(b.name, "en") ||
        a.slug.localeCompare(b.slug, "en"),
    );
  }
  return vocabulary;
}

export function publicSummaryRows(
  client: Database.Database,
  homeScope: HomeScope,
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
        publicEditionConditions(homeScope),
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
  homeScope: HomeScope,
  facets: readonly DiscoveryFacet[] = discoveryFacets[homeScope],
) {
  const byEdition = new Map<string, DiscoveryFacets<string>>();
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
    if (taxonomyTermMetadata({ facet, slug }).homeScope !== homeScope) {
      continue;
    }
    const terms = byEdition.get(editionId) ?? catalogFacets<string>(homeScope);
    terms[fieldsByFacet[facet as DiscoveryFacet]]?.push(slug);
    byEdition.set(editionId, terms);
  }
  return byEdition;
}

export function publicSummaries(
  client: Database.Database,
  homeScope: HomeScope = "festivals",
  condition?: SQL,
): DiscoverySummary[] {
  return classifyDiscoveryRows(
    client,
    homeScope,
    publicSummaryRows(client, homeScope, condition),
  );
}

export function classifyDiscoveryRows(
  client: Database.Database,
  homeScope: HomeScope,
  rows: SummaryRow[],
): DiscoverySummary[] {
  const termsByEdition = classificationSlugsByEdition(
    client,
    rows.map((row) => row.id),
    homeScope,
  );
  return rows.map((row) => ({
    ...row,
    ...(termsByEdition.get(row.id) ?? catalogFacets<string>(homeScope)),
  }));
}

export function discoveryCatalog(
  client: Database.Database,
  homeScope: HomeScope = "festivals",
): DiscoveryCatalog {
  return client.transaction(() => ({
    ...discoveryVocabulary(client, homeScope),
    summaries: publicSummaries(client, homeScope),
  }))();
}
