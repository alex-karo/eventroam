import type Database from "better-sqlite3";
import { and, eq, gte, lte } from "drizzle-orm";
import { isAssignedCountryCode } from "@/catalog/domain/country-codes";
import { localTodayByZone } from "@/catalog/domain/dates";
import type { HomeScope } from "@/catalog/domain/vocabulary";
import {
  classifyDiscoveryRows,
  discoveryVocabulary,
  publicSummaries,
  publicSummaryRows,
} from "@/catalog/read/discovery";
import { editions } from "@/db/schema";
import {
  compareDiscoveryRows,
  discoveryPageSize,
  emptyFilters,
  filterSummaries,
  parseFilters,
  serializeFilters,
} from "@/features/discovery/model/discovery";
import {
  mapBounds,
  type InitialMapView,
  type MapArea,
} from "@/features/discovery/model/map-area";

const mainlandPortugal: MapArea = {
  west: -9.6,
  south: 36.9,
  east: -6.1,
  north: 42.2,
};

export function initialDiscovery(
  client: Database.Database,
  scope: HomeScope,
  params: URLSearchParams,
  countryHeader: string | null,
  now: Date,
) {
  return client.transaction(() => {
    const vocabulary = discoveryVocabulary(client, scope);
    let filters;
    try {
      filters = parseFilters(params, vocabulary);
    } catch (caught) {
      return {
        catalog: { ...vocabulary, summaries: [] },
        filters: emptyFilters(),
        error: caught instanceof Error ? caught.message : "Invalid filters.",
        mapView: { bounds: null, mode: "filtered" } satisfies InitialMapView,
      };
    }

    // Include the previous UTC date to cover time zones west of UTC.
    const earliestLocalDate = new Date(now.getTime() - 86_400_000)
      .toISOString()
      .slice(0, 10);
    const upcoming = gte(editions.endsOn, earliestLocalDate);

    if (serializeFilters(filters).size) {
      const dateCondition = filters.from
        ? and(
            gte(editions.endsOn, filters.from),
            lte(editions.startsOn, filters.to),
          )
        : upcoming;
      const rows = publicSummaries(client, scope, dateCondition);
      const summaries = filterSummaries(rows, filters, vocabulary, now).slice(
        0,
        discoveryPageSize,
      );
      return {
        catalog: { ...vocabulary, summaries },
        filters,
        error: null,
        mapView: {
          bounds: mapBounds(summaries),
          mode: "filtered",
        } satisfies InitialMapView,
      };
    }

    const country =
      countryHeader && isAssignedCountryCode(countryHeader)
        ? countryHeader
        : null;
    const todayInZone = localTodayByZone(now);
    function currentRows(rows: ReturnType<typeof publicSummaryRows>) {
      return rows
        .filter(({ endsOn, timeZone }) => endsOn >= todayInZone(timeZone))
        .sort(compareDiscoveryRows);
    }

    const local = country
      ? currentRows(
          publicSummaryRows(
            client,
            scope,
            and(upcoming, eq(editions.countryCode, country)),
          ),
        )
      : [];
    const rows = local.length
      ? local
      : currentRows(publicSummaryRows(client, scope, upcoming)).slice(
          0,
          discoveryPageSize,
        );
    const summaries = classifyDiscoveryRows(client, scope, rows);
    const countryBounds = country === "PT" ? mainlandPortugal : null;
    return {
      catalog: { ...vocabulary, summaries },
      filters,
      error: null,
      mapView: {
        bounds: countryBounds ?? (local.length ? mapBounds(summaries) : null),
        mode: "browse",
      } satisfies InitialMapView,
    };
  })();
}
