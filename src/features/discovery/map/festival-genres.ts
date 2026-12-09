import type { DiscoverySummary, DiscoveryTerm } from "@/catalog/read/contracts";
import type { GeoJSONSourceSpecification } from "mapbox-gl";
import { termLineage } from "../model/discovery";
import { festivalLabelImage } from "./festival-map-label";

export type FestivalGenres = {
  terms: DiscoveryTerm[];
  selected: string[];
};

// Each path uses a 24 px view box. The map and its key share these symbols.
export const genreStyles = [
  { slug: "electronic", color: "#5144b5", path: "M3 12h3l3-7 5 14 3-7h4" },
  {
    slug: "folk",
    color: "#126b60",
    path: "m12 11 7-7 2 2-7 7c2 4-4 9-7 8-2 0-4-2-4-4 0-3 4-7 7-6l2 2m-5 4 2-2",
  },
  {
    slug: "jazz",
    color: "#925100",
    path: "M20 3h-3a2 2 0 0 0-2 2v10a5 5 0 0 1-10 0v-3m0 0-2-2m2 2 3-2m7-2h3m-3 3h3",
  },
  {
    slug: "pop",
    color: "#255680",
    path: "m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.6l6.2-.9Z",
  },
  { slug: "rock", color: "#9e3b50", path: "m13 2-9 12h7l-1 8 10-12h-7Z" },
] as const;
export const neutralGenre = {
  slug: "other",
  color: "#57596b",
  offset: { x: -0.75, y: 1.25 },
  path: "M10 17V5l10-2v12M10 8l10-2M10 17a3 2 0 1 1-6 0 3 2 0 0 1 6 0ZM20 15a3 2 0 1 1-6 0 3 2 0 0 1 6 0Z",
};

const stylesBySlug = new Map(
  genreStyles.map((style) => [String(style.slug), style]),
);
const activeOther = "activeOtherGenres";
const activeFamily = (slug: string) => `${slug}Selected`;

export function festivalGenreModel({ terms, selected }: FestivalGenres) {
  const names = new Map(terms.map(({ slug, name }) => [slug, name]));
  const parents = new Map(
    terms.map(({ slug, parentSlug }) => [slug, parentSlug]),
  );
  const lineages = new Map(
    terms.map(({ slug }) => [slug, termLineage(slug, parents)]),
  );
  const lineage = (slug: string) => lineages.get(slug) ?? [slug];
  const family = (slug: string) => lineage(slug).at(-1) ?? slug;
  const name = (slug: string) => names.get(slug) ?? slug;
  const style = (slug: string) =>
    stylesBySlug.get(family(slug)) ?? neutralGenre;
  const genreNames = (slugs: string[]) => slugs.map(name).join(" · ");
  const matchingGenres = (slugs: string[]) => new Set(slugs.flatMap(lineage));

  function editionMarker(summary: DiscoverySummary) {
    const assigned = [...new Set(summary.genres)];
    const families = new Set(assigned.map(family));
    const matching = matchingGenres(assigned);
    const active = selected.filter((slug) => matching.has(slug));
    const activeFamilies = new Set(active.map(family));
    const shown = active.length ? active : assigned;
    const marker = shown.length === 1 ? style(shown[0]) : neutralGenre;
    return {
      marker,
      genreLabel:
        shown.length > 2 ? `${shown.length} genres` : genreNames(shown),
      hasActiveGenre: active.length > 0,
      families,
      active,
      activeFamilies,
    };
  }

  function point(summary: DiscoverySummary) {
    const {
      marker,
      genreLabel,
      hasActiveGenre,
      families,
      active,
      activeFamilies,
    } = editionMarker(summary);
    return {
      labelImage: festivalLabelImage(summary.eventName, genreLabel),
      genreIcon: marker.slug,
      genreColor: marker.color,
      hasActiveGenre,
      ...Object.fromEntries(
        genreStyles.flatMap(({ slug }) => [
          [slug, Number(families.has(slug))],
          [activeFamily(slug), Number(activeFamilies.has(slug))],
        ]),
      ),
      otherGenreCount: Number(
        [...families].some((slug) => !stylesBySlug.has(slug)),
      ),
      [activeOther]: active
        .filter((slug) => style(slug) === neutralGenre)
        .map((slug) => `|${slug}|`)
        .join(""),
    };
  }

  function ring(properties: Record<string, unknown>) {
    const count = (slug: string) => Number(properties[slug] ?? 0);
    const ranked = genreStyles
      .filter(({ slug }) => count(slug) > 0)
      .sort(
        (a, b) =>
          count(activeFamily(b.slug)) - count(activeFamily(a.slug)) ||
          count(b.slug) - count(a.slug) ||
          a.slug.localeCompare(b.slug, "en"),
      );
    const shown = ranked.slice(0, 3);
    const overflow =
      ranked.length > shown.length || count("otherGenreCount") > 0;
    return {
      shown,
      overflow,
      colors: [
        ...shown.map(({ color }) => color),
        ...(overflow || shown.length === 0 ? [neutralGenre.color] : []),
      ],
      activeOtherNames: genreNames([
        ...new Set(
          String(properties[activeOther] ?? "")
            .split("|")
            .filter(Boolean),
        ),
      ]),
    };
  }

  return {
    name,
    style,
    genreNames,
    matchingGenres,
    editionMarker,
    point,
    ring,
  };
}

export type FestivalGenreModel = ReturnType<typeof festivalGenreModel>;

export const festivalClusterProperties: GeoJSONSourceSpecification["clusterProperties"] =
  {
    ...Object.fromEntries(
      genreStyles.flatMap(({ slug }) => [
        [slug, ["+", ["get", slug]]],
        [activeFamily(slug), ["max", ["get", activeFamily(slug)]]],
      ]),
    ),
    otherGenreCount: ["+", ["get", "otherGenreCount"]],
    // Retain every matching unstyled filter across cluster merges.
    [activeOther]: [
      [
        "case",
        ["in", ["get", activeOther], ["accumulated"]],
        ["accumulated"],
        ["in", ["accumulated"], ["get", activeOther]],
        ["get", activeOther],
        ["concat", ["accumulated"], ["get", activeOther]],
      ],
      ["get", activeOther],
    ],
  };
