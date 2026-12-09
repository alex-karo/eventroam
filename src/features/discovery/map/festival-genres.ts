import type { DiscoverySummary, DiscoveryTerm } from "@/catalog/read/contracts";
import type { GeoJSONSourceSpecification } from "mapbox-gl";
import { termLineage } from "../model/discovery";
import { festivalLabelImage } from "./festival-map-label";
import type { TopicMarkerModel } from "./map-topics";

export type FestivalGenres = {
  terms: DiscoveryTerm[];
  selected: string[];
};

// Each path uses a 24 px view box. The map and its key share these symbols.
export const genreStyles = [
  {
    slug: "blues",
    color: "#195682",
    path: "M4 8h16a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Zm3 1v3m5-3v3m5-3v3",
  },
  {
    slug: "classical",
    color: "#684735",
    path: "M3 5h18v14H3Zm5 0v8m4-8v8m4-8v8M6 13h4m4 0h4M8 13v6m4-6v6m4-6v6",
  },
  {
    slug: "country",
    color: "#896019",
    path: "m6 13 2-7 4 2 4-2 2 7M3 11c0 3 3.5 4 9 2 5.5 2 9 1 9-2 2 6-2 8-9 7-7 1-11-1-9-7Z",
  },
  { slug: "electronic", color: "#5144b5", path: "M3 12h3l3-7 5 14 3-7h4" },
  {
    slug: "folk",
    color: "#126b60",
    path: "m12 11 7-7 2 2-7 7c2 4-4 9-7 8-2 0-4-2-4-4 0-3 4-7 7-6l2 2m-5 4 2-2",
  },
  {
    slug: "hip-hop-rap",
    color: "#8a356d",
    path: "m9 13-5 5a2 2 0 0 0 3 3l5-5m-4-4 5 5m-4-5a6 6 0 1 1 4 4m-2-9 5 5",
  },
  {
    slug: "jazz",
    color: "#925100",
    path: "M21 5h-4a3 3 0 0 0-3 3v7a4 4 0 0 1-8 0v-2l-3-3h6l-3 3",
  },
  {
    slug: "metal",
    color: "#34303e",
    path: "M12 3a8 8 0 0 1 4 15v3H8v-3a8 8 0 0 1 4-15ZM9 11h.01m6 0h.01m-3 7v3",
  },
  {
    slug: "pop",
    color: "#255680",
    path: "m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.6l6.2-.9Z",
  },
  {
    slug: "punk",
    color: "#2f6d2c",
    path: "M7 21v-4a7 7 0 0 1-3-6L3 6l5 3V3l5 5 4-5 1 7 3 4-3 1v3h-5v3",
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

export function festivalGenreModel(
  { terms, selected }: FestivalGenres,
  topics: TopicMarkerModel,
) {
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
  const isMusic = (summary: DiscoverySummary) =>
    topics.hasTopic(summary.topics, "music");
  const musicGenres = (summary: DiscoverySummary) =>
    isMusic(summary) ? (summary.genres ?? []) : [];

  function genreMarker(summary: DiscoverySummary) {
    const assigned = [...new Set(musicGenres(summary))];
    const families = new Set(assigned.map(family));
    const matching = matchingGenres(assigned);
    const active = selected.filter((slug) => matching.has(slug));
    const activeFamilies = new Set(active.map(family));
    const shown = active.length ? active : assigned;
    const shownFamilies = active.length ? activeFamilies : families;
    const marker = shownFamilies.size === 1 ? style(shown[0]) : neutralGenre;
    return {
      marker,
      detailLabel:
        shown.length > 2 ? `${shown.length} genres` : genreNames(shown),
      hasActiveGenre: active.length > 0,
      families,
      active,
      activeFamilies,
    };
  }

  function editionMarker(summary: DiscoverySummary) {
    const genres = genreMarker(summary);
    if (isMusic(summary)) {
      return {
        ...genres,
        detailNames: genreNames(musicGenres(summary)),
      };
    }
    const { marker, label, names } = topics.editionMarker(summary.topics);
    return {
      ...genres,
      marker,
      detailLabel: label,
      detailNames: names,
    };
  }

  function point(summary: DiscoverySummary) {
    const {
      marker,
      detailLabel,
      hasActiveGenre,
      families,
      active,
      activeFamilies,
    } = editionMarker(summary);
    return {
      labelImage: festivalLabelImage(summary.eventName, detailLabel),
      markerIcon: marker.slug,
      markerColor: marker.color,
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
    musicGenres,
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
