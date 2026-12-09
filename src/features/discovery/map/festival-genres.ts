import type { DiscoverySummary, DiscoveryTerm } from "@/catalog/read/contracts";
import type { GeoJSONSourceSpecification } from "mapbox-gl/esm";
import { termLineage } from "../model/discovery";
import { festivalLabelImage } from "./festival-map-label";
import {
  combineSymbols,
  type MapMarker,
  type MapSymbol,
} from "./map-marker-symbol";
import { neutralTopic, topicStyles } from "./map-topics";

export type MapCategories = {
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
    path: "M20.7 12a8.7 8.7 0 1 1-17.4 0 8.7 8.7 0 1 1 17.4 0ZM4.3 21.8l8.2-20.3 7.7 20.3M2.2 16l19.7-5.7",
  },
  { slug: "rock", color: "#9e3b50", path: "m13 2-9 12h7l-1 8 10-12h-7Z" },
] as const;
export const neutralGenre = {
  slug: "other",
  color: "#57596b",
  offset: { x: -0.75, y: 1.25 },
  path: "M10 17V5l10-2v12M10 8l10-2M10 17a3 2 0 1 1-6 0 3 2 0 0 1 6 0ZM20 15a3 2 0 1 1-6 0 3 2 0 0 1 6 0Z",
};

const activeOther = "activeOtherCategories";
const activeFamily = (slug: string) => `${slug}Selected`;

function mapCategoryModel(
  { terms, selected }: MapCategories,
  styles: readonly MapSymbol[],
  neutral: MapSymbol,
  plural: "genres" | "topics",
) {
  const stylesBySlug = new Map(styles.map((style) => [style.slug, style]));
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
  const style = (slug: string) => stylesBySlug.get(family(slug)) ?? neutral;
  const labels = (slugs: string[]) => slugs.map(name).join(" · ");
  const matching = (slugs: string[]) => new Set(slugs.flatMap(lineage));
  const active = (slugs: string[]) => {
    const matches = matching(slugs);
    return selected.filter((slug) => matches.has(slug));
  };

  function appearance(assigned: string[], active: string[]) {
    const shown = [...new Set(active.length ? active : assigned)];
    let marker: MapMarker = neutral;
    if (shown.length === 1) {
      marker = style(shown[0]);
    } else if (shown.length === 2) {
      marker = combineSymbols(style(shown[0]), style(shown[1]));
    }
    return {
      marker,
      detailLabel:
        shown.length > 2 ? `${shown.length} ${plural}` : labels(shown),
      detailNames: labels([...new Set(assigned)]),
    };
  }

  return {
    family,
    name,
    stylesBySlug,
    style,
    labels,
    matching,
    active,
    appearance,
  };
}

export function editionMapModel(
  genres: MapCategories | undefined,
  mapTopics: MapCategories,
) {
  const topics = mapCategoryModel(
    mapTopics,
    topicStyles,
    neutralTopic,
    "topics",
  );
  const groups = genres
    ? mapCategoryModel(genres, genreStyles, neutralGenre, "genres")
    : topics;
  const groupStyles = genres ? genreStyles : topicStyles;
  const neutral = genres ? neutralGenre : neutralTopic;
  const musicGenres = (summary: DiscoverySummary) =>
    topics.matching(summary.topics).has("music")
      ? (summary.genres ?? [])
      : undefined;
  const groupCategories = (summary: DiscoverySummary) =>
    genres ? (musicGenres(summary) ?? []) : summary.topics;

  function editionMarker(summary: DiscoverySummary) {
    const music = genres ? musicGenres(summary) : undefined;
    const assigned = genres ? (music ?? []) : summary.topics;
    const active = groups.active(assigned);
    const appearance =
      genres && !music
        ? topics.appearance(summary.topics, topics.active(summary.topics))
        : groups.appearance(assigned, active);
    return {
      ...appearance,
      hasActiveCategory: active.length > 0,
      families: new Set(assigned.map(groups.family)),
      active,
      activeFamilies: new Set(active.map(groups.family)),
    };
  }

  function point(summary: DiscoverySummary) {
    const {
      marker,
      detailLabel,
      hasActiveCategory,
      families,
      active,
      activeFamilies,
    } = editionMarker(summary);
    return {
      labelImage: festivalLabelImage(summary.eventName, detailLabel),
      markerIcon: marker.slug,
      markerColor: marker.color,
      splitMarker: "pair" in marker,
      hasActiveCategory,
      ...Object.fromEntries(
        groupStyles.flatMap(({ slug }) => [
          [slug, Number(families.has(slug))],
          [activeFamily(slug), Number(activeFamilies.has(slug))],
        ]),
      ),
      otherCategoryCount: Number(
        [...families].some((slug) => !groups.stylesBySlug.has(slug)),
      ),
      [activeOther]: active
        .filter((slug) => groups.style(slug) === neutral)
        .map((slug) => `|${slug}|`)
        .join(""),
    };
  }

  function ring(properties: Record<string, unknown>) {
    const count = (slug: string) => Number(properties[slug] ?? 0);
    const ranked = groupStyles
      .filter(({ slug }) => count(slug) > 0)
      .sort(
        (a, b) =>
          count(activeFamily(b.slug)) - count(activeFamily(a.slug)) ||
          count(b.slug) - count(a.slug) ||
          a.slug.localeCompare(b.slug, "en"),
      );
    const shown = ranked.slice(0, 3);
    const overflow =
      ranked.length > shown.length || count("otherCategoryCount") > 0;
    return {
      shown,
      overflow,
      colors: [
        ...shown.map(({ color }) => color),
        ...(overflow || shown.length === 0 ? [neutral.color] : []),
      ],
      activeOtherNames: groups.labels([
        ...new Set(
          String(properties[activeOther] ?? "")
            .split("|")
            .filter(Boolean),
        ),
      ]),
    };
  }

  return {
    name: groups.name,
    topicName: topics.name,
    editionLabel: genres ? "festival editions" : "conference editions",
    isFestival: genres !== undefined,
    categoryLabel: genres ? "Genre" : "Topic",
    categoriesLabel: genres ? "genres" : "topics",
    groupStyles,
    groupCategories,
    matchingCategories: groups.matching,
    editionMarker,
    point,
    ring,
  };
}

export type EditionMapModel = ReturnType<typeof editionMapModel>;

export function editionClusterProperties(
  styles: EditionMapModel["groupStyles"],
): GeoJSONSourceSpecification["clusterProperties"] {
  return {
    ...Object.fromEntries(
      styles.flatMap(({ slug }) => [
        [slug, ["+", ["get", slug]]],
        [activeFamily(slug), ["max", ["get", activeFamily(slug)]]],
      ]),
    ),
    otherCategoryCount: ["+", ["get", "otherCategoryCount"]],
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
}
