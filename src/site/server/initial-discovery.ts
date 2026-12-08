import type Database from "better-sqlite3";
import { and, eq, gte, lte } from "drizzle-orm";
import { isAssignedCountryCode } from "@/catalog/domain/country-codes";
import { localToday } from "@/catalog/domain/dates";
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
        country: null,
        worldOverview: true,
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
      return {
        catalog: {
          ...vocabulary,
          summaries: filterSummaries(rows, filters, vocabulary, now).slice(
            0,
            discoveryPageSize,
          ),
        },
        filters,
        error: null,
        country: null,
        worldOverview: false,
      };
    }

    const country =
      countryHeader && isAssignedCountryCode(countryHeader)
        ? countryHeader
        : null;
    const datesByZone = new Map<string | null, string>();
    function currentRows(rows: ReturnType<typeof publicSummaryRows>) {
      return rows
        .filter(({ endsOn, timeZone }) => {
          let today = datesByZone.get(timeZone);
          if (today === undefined) {
            today = localToday(timeZone, now);
            datesByZone.set(timeZone, today);
          }
          return endsOn >= today;
        })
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
    return {
      catalog: {
        ...vocabulary,
        summaries: classifyDiscoveryRows(client, scope, rows),
      },
      filters,
      error: null,
      country: local.length ? country : null,
      worldOverview: local.length === 0,
    };
  })();
}
