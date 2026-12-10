import { durationDays, localTodayByZone } from "@/catalog/domain/dates";
import type {
  DiscoverySummary,
  DiscoveryTerm,
  DiscoveryVocabulary,
} from "@/catalog/read/contracts";

export const discoveryPageSize = 40;
// This module has no database or React dependencies so direct URLs and browser
// interactions use identical validation, matching, and ordering.
export const sizeBands = [
  "lt-1000",
  "1000-4999",
  "5000-19999",
  "20000-49999",
  "gte-50000",
] as const;
export type SizeBand = (typeof sizeBands)[number];
export type TermOption = { term: DiscoveryTerm; children: TermOption[] };
export type Filters = {
  q: string;
  from: string;
  to: string;
  topics: string[];
  genres: string[];
  formats: string[];
  technologies: string[];
  durationMin: number | null;
  durationMax: number | null;
  sizes: SizeBand[];
};
export const emptyFilters = (): Filters => ({
  q: "",
  from: "",
  to: "",
  topics: [],
  genres: [],
  formats: [],
  technologies: [],
  durationMin: null,
  durationMax: null,
  sizes: [],
});
export const searchTextLimit = 200;
export const normalizeSearchText = (value: string) =>
  value.trim().replace(/\s+/g, " ");
const datePattern = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export function validDate(value: string): boolean {
  if (!datePattern.test(value)) {
    return false;
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() + 1 === month &&
    date.getUTCDate() === day
  );
}
// Canonical filter values need stable code-unit ordering across server and browser locales.
// eslint-disable-next-line sonarjs/no-alphabetical-sort
const unique = (values: string[]) => [...new Set(values)].sort();
export function normalizeFilters(
  filters: Filters,
  vocabulary: DiscoveryVocabulary,
): Filters {
  const errors: string[] = [];
  const genres = new Set(vocabulary.genres?.map((term) => term.slug));
  const topics = new Set(vocabulary.topics.map((term) => term.slug));
  const formats = new Set(vocabulary.formats?.map((term) => term.slug));
  const technologies = new Set(
    vocabulary.technologies?.map((term) => term.slug),
  );
  const clean = {
    ...filters,
    q: normalizeSearchText(filters.q),
    topics: unique(filters.topics),
    genres: unique(filters.genres),
    formats: unique(filters.formats),
    technologies: unique(filters.technologies),
    sizes: unique(filters.sizes) as SizeBand[],
  };
  if (clean.q.length > searchTextLimit) {
    errors.push("Search text is too long.");
  }
  if (clean.topics.some((slug) => !topics.has(slug))) {
    errors.push("Choose a known topic.");
  }
  if (clean.genres.some((g) => !genres.has(g))) {
    errors.push("Choose a known music genre.");
  }
  if (clean.formats.some((slug) => !formats.has(slug))) {
    errors.push("Choose a known format.");
  }
  if (clean.technologies.some((slug) => !technologies.has(slug))) {
    errors.push("Choose a known technology.");
  }
  if (clean.sizes.some((s) => !sizeBands.includes(s))) {
    errors.push("Choose a valid size band.");
  }
  if (
    Boolean(clean.from) !== Boolean(clean.to) ||
    (clean.from &&
      (!validDate(clean.from) || !validDate(clean.to) || clean.from > clean.to))
  ) {
    errors.push("Enter a valid date range with From on or before To.");
  }
  if (
    [clean.durationMin, clean.durationMax].some(
      (n) => n !== null && (!Number.isSafeInteger(n) || n < 1),
    ) ||
    (clean.durationMin !== null &&
      clean.durationMax !== null &&
      clean.durationMin > clean.durationMax)
  ) {
    errors.push("Enter positive duration bounds in order.");
  }
  if (errors.length) {
    throw new Error(errors.join(" "));
  }
  return clean;
}
export function parseFilters(
  params: URLSearchParams,
  vocabulary: DiscoveryVocabulary,
): Filters {
  const keys = ["q", "from", "to", "durationMin", "durationMax"];
  for (const key of keys) {
    if (params.getAll(key).length > 1) {
      throw new Error(`Repeated ${key} filter.`);
    }
  }
  const number = (key: string) => {
    const value = params.get(key);
    if (value === null) {
      return null;
    }
    if (!/^[1-9]\d*$/.test(value)) {
      throw new Error(`Invalid ${key} filter.`);
    }
    return Number(value);
  };
  return normalizeFilters(
    {
      q: params.get("q") ?? "",
      from: params.get("from") ?? "",
      to: params.get("to") ?? "",
      topics: params.getAll("topic"),
      genres: vocabulary.genres ? params.getAll("genre") : [],
      formats: vocabulary.formats ? params.getAll("format") : [],
      technologies: vocabulary.technologies ? params.getAll("technology") : [],
      durationMin: number("durationMin"),
      durationMax: number("durationMax"),
      sizes: params.getAll("size") as SizeBand[],
    },
    vocabulary,
  );
}
export function serializeFilters(filters: Filters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.q) {
    params.set("q", filters.q);
  }
  if (filters.from) {
    params.set("from", filters.from);
    params.set("to", filters.to);
  }
  for (const topic of filters.topics) {
    params.append("topic", topic);
  }
  for (const technology of filters.technologies) {
    params.append("technology", technology);
  }
  for (const genre of filters.genres) {
    params.append("genre", genre);
  }
  for (const format of filters.formats) {
    params.append("format", format);
  }
  if (filters.durationMin !== null) {
    params.set("durationMin", String(filters.durationMin));
  }
  if (filters.durationMax !== null) {
    params.set("durationMax", String(filters.durationMax));
  }
  for (const size of filters.sizes) {
    params.append("size", size);
  }
  return params;
}
export function sizeBand(size: number | null): SizeBand | null {
  if (size === null || size <= 0) {
    return null;
  }
  if (size < 1000) {
    return "lt-1000";
  }
  if (size < 5000) {
    return "1000-4999";
  }
  if (size < 20000) {
    return "5000-19999";
  }
  if (size < 50000) {
    return "20000-49999";
  }
  return "gte-50000";
}
export function termLineage(
  slug: string,
  parents: ReadonlyMap<string, string | null | undefined>,
): string[] {
  const lineage = new Set<string>();
  let current: string | null | undefined = slug;
  while (current && !lineage.has(current)) {
    lineage.add(current);
    current = parents.get(current);
  }
  return [...lineage];
}

function matchesTerms(
  assigned: string[],
  selected: string[],
  vocabulary: DiscoveryTerm[],
): boolean {
  if (selected.length === 0) {
    return true;
  }
  const parents = new Map(
    vocabulary.map(({ slug, parentSlug }) => [slug, parentSlug]),
  );
  return assigned.some((term) =>
    termLineage(term, parents).some((slug) => selected.includes(slug)),
  );
}

function matchSummary(
  summary: DiscoverySummary,
  filters: Filters,
  vocabulary: DiscoveryVocabulary,
  todayInZone: (timeZone: string | null) => string,
): boolean {
  const words = filters.q.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const names = [summary.eventName, summary.name, ...summary.aliases]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase();
  if (words.some((word) => !names.includes(word))) {
    return false;
  }
  if (
    filters.from
      ? summary.startsOn > filters.to || summary.endsOn < filters.from
      : summary.endsOn < todayInZone(summary.timeZone)
  ) {
    return false;
  }
  if (
    filters.formats.length > 0 &&
    !summary.formats?.some((slug) => filters.formats.includes(slug))
  ) {
    return false;
  }
  if (
    !matchesTerms(summary.topics, filters.topics, vocabulary.topics) ||
    !matchesTerms(
      summary.genres ?? [],
      filters.genres,
      vocabulary.genres ?? [],
    ) ||
    (filters.technologies.length > 0 &&
      !summary.technologies?.some((slug) =>
        filters.technologies.includes(slug),
      ))
  ) {
    return false;
  }
  const duration = durationDays(summary.startsOn, summary.endsOn);
  if (filters.durationMin !== null && duration < filters.durationMin) {
    return false;
  }
  if (filters.durationMax !== null && duration > filters.durationMax) {
    return false;
  }
  if (
    filters.sizes.length &&
    !filters.sizes.includes(sizeBand(summary.sizeEstimate) as SizeBand)
  ) {
    return false;
  }
  return true;
}
export function filterSummaries(
  summaries: DiscoverySummary[],
  filters: Filters,
  vocabulary: DiscoveryVocabulary,
  now: Date,
): DiscoverySummary[] {
  const todayInZone = localTodayByZone(now);
  return summaries
    .filter((summary) =>
      matchSummary(summary, filters, vocabulary, todayInZone),
    )
    .sort(compareDiscoveryRows);
}

type OrderedSummary = Pick<DiscoverySummary, "startsOn" | "eventName" | "id">;

export function compareDiscoveryRows(a: OrderedSummary, b: OrderedSummary) {
  return (
    a.startsOn.localeCompare(b.startsOn) ||
    a.eventName.localeCompare(b.eventName, "en") ||
    a.id.localeCompare(b.id)
  );
}

export function termPickerTree(
  vocabulary: DiscoveryTerm[],
  slugs: Iterable<string>,
): TermOption[] {
  const bySlug = new Map(vocabulary.map((term) => [term.slug, term]));
  const included = new Set(slugs);
  for (const slug of [...included]) {
    let current = bySlug.get(slug);
    const seen = new Set<string>();
    while (current?.parentSlug && !seen.has(current.slug)) {
      seen.add(current.slug);
      included.add(current.parentSlug);
      current = bySlug.get(current.parentSlug);
    }
  }
  const nodes = new Map<string, TermOption>();
  for (const slug of included) {
    const term = bySlug.get(slug);
    if (term) {
      nodes.set(slug, { term, children: [] });
    }
  }
  const roots: TermOption[] = [];
  for (const node of nodes.values()) {
    const parent = node.term.parentSlug && nodes.get(node.term.parentSlug);
    if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }
  const sort = (options: TermOption[]) => {
    options.sort(
      (a, b) =>
        a.term.name.localeCompare(b.term.name, "en") ||
        a.term.slug.localeCompare(b.term.slug),
    );
    for (const option of options) {
      sort(option.children);
    }
  };
  sort(roots);
  return roots;
}
