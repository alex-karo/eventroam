import type Database from "better-sqlite3";
import { publicSummaryRows } from "@/catalog/read/discovery";
import { localTodayByZone } from "@/catalog/domain/dates";
import { publicationStates, scopes } from "@/catalog/domain/vocabulary";
import type { Filters } from "./filters";

export function catalogHealth(
  client: Database.Database,
  catalog: Filters["catalog"],
  now: Date,
) {
  const scope = catalog === "all" ? null : catalog;
  const events = client
    .prepare(
      `SELECT id, home_scope, publication_state,
    length(trim(coalesce(description,''))) > 0 AS description,
    EXISTS(SELECT 1 FROM external_links l WHERE l.event_id=e.id AND l.kind='official_site' AND l.official=1) AS website,
    EXISTS(SELECT 1 FROM external_links l WHERE l.event_id=e.id AND l.kind IN ('instagram','facebook','youtube','tiktok','x')) AS social
    FROM events e WHERE (? IS NULL OR home_scope=?)`,
    )
    .all(scope, scope) as {
    id: string;
    home_scope: string | null;
    publication_state: string;
    description: number;
    website: number;
    social: number;
  }[];
  const editions = client
    .prepare(
      `SELECT d.id,d.event_id,d.publication_state,d.country_code,d.locality,
    d.latitude IS NOT NULL AND d.longitude IS NOT NULL AS coordinates,
    (d.price_kind IS NOT NULL OR EXISTS(SELECT 1 FROM json_each(d.price_details) p WHERE json_type(p.value,'$.amount') IN ('integer','real'))) AS price,
    EXISTS(SELECT 1 FROM edition_terms t WHERE t.edition_id=d.id) AS classification
    FROM editions d JOIN events e ON e.id=d.event_id WHERE (? IS NULL OR e.home_scope=?)`,
    )
    .all(scope, scope) as {
    id: string;
    event_id: string;
    publication_state: string;
    country_code: string | null;
    locality: string | null;
    coordinates: number;
    price: number;
    classification: number;
  }[];
  const published = new Map(
    events
      .filter((e) => e.publication_state === "published")
      .map((e) => [e.id, e]),
  );
  const todayInZone = localTodayByZone(now);
  const upcomingIds = new Set(
    scopes
      .filter((s) => !scope || s === scope)
      .flatMap((s) =>
        publicSummaryRows(client, s)
          .filter((e) => e.endsOn >= todayInZone(e.timeZone))
          .map((e) => e.id),
      ),
  );
  const upcomingEvents = new Set<string>();
  const countries = new Map<string, Set<string>>();
  const cities = new Set<string>();
  const completeness = {
    coordinates: 0,
    price: 0,
    classification: 0,
    website: 0,
    social: 0,
    description: 0,
  };
  for (const edition of editions) {
    const event = published.get(edition.event_id);
    if (!event) {
      continue;
    }
    if (edition.publication_state === "published" && edition.country_code) {
      const country = countries.get(edition.country_code) ?? new Set<string>();
      country.add(event.id);
      countries.set(edition.country_code, country);
      if (edition.locality) {
        cities.add(JSON.stringify([edition.country_code, edition.locality]));
      }
    }
    if (!upcomingIds.has(edition.id)) {
      continue;
    }
    upcomingEvents.add(event.id);
    completeness.coordinates += edition.coordinates;
    completeness.price += edition.price;
    completeness.classification += edition.classification;
    completeness.website += event.website;
    completeness.social += event.social;
    completeness.description += event.description;
  }
  function publication(rows: { publication_state: string }[]) {
    return publicationStates.map((state) => ({
      state,
      count: rows.filter((r) => r.publication_state === state).length,
    }));
  }
  return {
    publishedIds: new Set(published.keys()),
    eventCount: events.length,
    upcomingCount: upcomingIds.size,
    upcomingEvents: upcomingEvents.size,
    publishedEvents: published.size,
    withoutUpcoming: published.size - upcomingEvents.size,
    eventPublication: publication(events),
    editionPublication: publication(editions),
    completeness,
    geography: {
      countries: countries.size,
      cities: cities.size,
      byCountry: [...countries]
        .map(([country, ids]) => ({ country, count: ids.size }))
        .sort(
          (a, b) => b.count - a.count || a.country.localeCompare(b.country),
        ),
    },
  };
}
