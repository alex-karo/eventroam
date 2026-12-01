import type {
  DiscoverySummary,
  DiscoveryVocabulary,
} from "@/catalog/read/contracts";
import {
  filterSummaries,
  normalizeFilters,
  type Filters,
  type SizeBand,
} from "./discovery";

export const sizeLabels: Record<SizeBand, string> = {
  "lt-1000": "Under 1,000",
  "1000-4999": "1,000–4,999",
  "5000-19999": "5,000–19,999",
  "20000-49999": "20,000–49,999",
  "gte-50000": "50,000+",
};
type SelectionField =
  | "q"
  | "date"
  | "duration"
  | "topics"
  | "genres"
  | "formats"
  | "technologies"
  | "sizes";
type FilterSelection = { field: SelectionField; label: string };
const dateLabel = (value: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T12:00:00Z`));
function durationLabel(min: number | null, max: number | null): string {
  if (min === max) {
    return `${min} ${min === 1 ? "day" : "days"}`;
  }
  if (max === null) {
    return `${min} or more days`;
  }
  if (min === null) {
    return `Up to ${max} ${max === 1 ? "day" : "days"}`;
  }
  return `${min}–${max} days`;
}
export function filterSelections(
  filters: Filters,
  vocabulary: DiscoveryVocabulary,
): FilterSelection[] {
  const selections: FilterSelection[] = [];
  const add = (field: SelectionField, label: string) => {
    selections.push({ field, label });
  };
  if (filters.q) {
    add("q", filters.q);
  }
  if (filters.from) {
    add("date", `${dateLabel(filters.from)} – ${dateLabel(filters.to)}`);
  }
  for (const field of [
    "topics",
    "technologies",
    "genres",
    "formats",
  ] as const) {
    for (const slug of filters[field]) {
      add(
        field,
        vocabulary[field]?.find((term) => term.slug === slug)?.name ?? slug,
      );
    }
  }
  if (filters.durationMin !== null || filters.durationMax !== null) {
    add("duration", durationLabel(filters.durationMin, filters.durationMax));
  }
  for (const band of filters.sizes) {
    add("sizes", sizeLabels[band]);
  }
  return selections;
}
export function previewFilters(
  summaries: DiscoverySummary[],
  pending: Filters,
  vocabulary: DiscoveryVocabulary,
  now: Date,
): { count: number; error: null } | { count: null; error: string } {
  try {
    const valid = normalizeFilters(pending, vocabulary);
    return {
      count: filterSummaries(summaries, valid, vocabulary, now).length,
      error: null,
    };
  } catch (caught) {
    return {
      count: null,
      error: caught instanceof Error ? caught.message : "Invalid filters.",
    };
  }
}
