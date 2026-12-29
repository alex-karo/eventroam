import type { DiscoverySummary, DiscoveryTerm } from "@/catalog/read/contracts";
import type { GeoJSONSourceSpecification } from "mapbox-gl/esm";
import { formatDayAndMonth } from "@/components/catalog/format";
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
    strokeWidth: 1.55,
    path: `M11.1 10.7Q10.1 9.1 8.7 9.5Q7.4 9.8 7.4 11.4Q7.5 12.5 5.1 12.2
      Q3.1 11.9 2 13.6Q.3 15.9 4.2 19.8Q8.1 23.7 10.4 22Q12.1 20.9 11.8 18.9
      Q11.5 16.5 12.6 16.6Q14.2 16.6 14.5 15.3Q14.9 13.9 13.3 12.9
      M8.6 13.6L14.1 8.1M10.4 15.4L16.3 9.5M5 16.9L7.1 19
      M10.3 15.4a1.7 1.7 0 1 1-3.4 0 1.7 1.7 0 0 1 3.4 0Z
      M13.1 5.7Q14.2 4.9 15.1 5.4L16.5 2.5Q16.9 1.5 17.8 2.2L18.6 2.9L20.1 2.8
      Q20.9 2.8 20.8 4.1L20.5 7.1Q22.2 7.4 21.9 8.7Q21.4 10.5 16.5 9.3
      Q12.3 7.9 12.3 6.7Q12.1 6 13.1 5.7ZM15.1 5.3Q17.6 7.1 20.6 7`,
  },
  {
    slug: "classical",
    color: "#684735",
    strokeWidth: 1.65,
    path: `M13.4 7.8Q11.3 5.6 9.2 7.8Q9.5 10.9 6.3 9.2
      Q4.2 9.9 2.8 12.7Q1.4 15.5 4.9 19.1Q8.5 22.6 11.3 21.2
      Q14.1 19.8 14.8 17.7Q13.1 14.5 16.2 14.8Q18.4 12.7 16.2 10.6
      L19.8 7.1Q20.1 3.9 16.9 4.2ZM15 4.8l4.2 4.2M14.8 9.2l-4.9 4.9
      M8.7 12.9l2.4 2.4M7.9 11.6q.4 1.2-1.3 2M12.4 16.1q-1.7.8-1.3 2
      M2.4 3.4l4 4M3.3 4.3Q2.7 5.5 5.1 8M16.8 17.2l4.8 4.8
      M16 18.5l2.6 2.6q1 1 1.8-.3`,
  },
  {
    slug: "country",
    color: "#896019",
    path: "m6 13 2-7 4 2 4-2 2 7M3 11c0 3 3.5 4 9 2 5.5 2 9 1 9-2 2 6-2 8-9 7-7 1-11-1-9-7Z",
  },
  {
    slug: "electronic",
    color: "#5144b5",
    strokeWidth: 2.6,
    path: "M3 10v4m4-9v14m5-11v8m5-13v18m4-11v4",
  },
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
    fill: "#fff",
    path: `M13.4 1.1Q14 .6 14.6 1.2L14.9 1.4 15.4 1
      C16.3 0 17.3-.2 18.1.2 19.3.6 20 1.7 19.7 2.8Q19.7 3.6 19.1 4.2
      L7.6 16.7C7.1 17.3 7.6 18.2 8.3 18.2Q8.8 18.3 9.2 17.7
      C10.7 16 13.4 14.4 16.2 13.7L17.4 20.6 17 20.3
      C15 20.9 13.4 21.4 12.1 22.7 10.6 24.2 7.9 24.5 6.1 23.5
      3.3 22 2.9 18.9 4.4 16.6Q4.9 15.5 5.9 14.5
      L7.8 12.6 7.4 12.2C7.1 11.9 7.1 11.3 7.5 11Q8 10.4 8.6 11L9.1 11.3
      L9.7 10.7 9.3 10.3C8.9 10 8.9 9.4 9.3 9Q9.9 8.6 10.5 9.1L10.9 9.5
      L11.6 8.8 11.2 8.4C10.8 8 10.9 7.5 11.3 7.2Q11.9 6.7 12.4 7.2L12.8 7.6
      L13.4 6.9 13 6.5C12.7 6.2 12.7 5.6 13 5.3Q13.7 4.8 14.3 5.3L14.6 5.7
      L17.7 2.9C18 2.5 17.6 1.7 17 2.1L15.5 3.6C15.2 3.8 14.8 3.8 14.5 3.5
      L13.3 2.4C13 2 13.1 1.4 13.4 1.1Z
      M17.6 13.1L18.2 13C18.7 12.8 19.1 13.1 19.1 13.7L20.3 20.3
      C20.5 20.7 20.2 21.4 19.6 21.5H18.9Z`,
  },
  {
    slug: "metal",
    color: "#34303e",
    fill: "#fff",
    path: `M12 2C6 2 2 5.6 2 11l1 5 4 1.5V21q0 1 1 1h2v-3h1.3v3h1.4v-3H14v3h2
      q1 0 1-1v-3.5l4-1.5 1-5C22 5.6 18 2 12 2Z
      M5 9l6 2c-2 5-7 3-6-2ZM19 9c1 5-4 7-6 2ZM12 14l1.5 3h-3Z`,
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
  {
    slug: "reggae",
    color: "#68751c",
    path: "M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM12 7h.01m3 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  },
  {
    slug: "rock",
    color: "#9e3b50",
    fill: "#fff",
    path: `M3 19C0 16 1 12 5 12q3 0 4-4l1-2q3 0 2 4l5-5V3l5-2-1 5-2 1-6 6
      q3 0 4-2 1 4-3 5-3 1-3 3-1 6-8 0Z M5 15l4 4 1.4-1.4-4-4Z`,
  },
] as const;
export const neutralGenre = {
  slug: "other",
  color: "#57596b",
  offset: { x: -0.75, y: 1.25 },
  path: "M10 17V5l10-2v12M10 8l10-2M10 17a3 2 0 1 1-6 0 3 2 0 0 1 6 0ZM20 15a3 2 0 1 1-6 0 3 2 0 0 1 6 0Z",
};

const activeOther = "activeOtherCategories";
const activeFamily = (slug: string) => `${slug}Selected`;

export function categorySymbols(
  terms: readonly DiscoveryTerm[],
  styles: readonly MapSymbol[],
  neutral: MapSymbol,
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
  return { family, name, style, stylesBySlug, lineage };
}

function mapCategoryModel(
  { terms, selected }: MapCategories,
  styles: readonly MapSymbol[],
  neutral: MapSymbol,
  plural: "genres" | "topics",
) {
  const { family, name, style, stylesBySlug, lineage } = categorySymbols(
    terms,
    styles,
    neutral,
  );
  const labels = (slugs: string[]) => slugs.map(name).join(" · ");
  const matching = (slugs: string[]) => new Set(slugs.flatMap(lineage));
  const active = (slugs: string[]) => {
    const matches = matching(slugs);
    return selected.filter((slug) => matches.has(slug));
  };

  function appearance(assigned: string[], active: string[]) {
    const shown = [...new Set(active.length ? active : assigned)];
    const families = [...new Set(shown.map(family))];
    let marker: MapMarker = neutral;
    if (families.length === 1) {
      marker = style(families[0]);
    } else if (families.length === 2) {
      marker = combineSymbols(style(families[0]), style(families[1]));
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
  function clusterCategories(summary: DiscoverySummary) {
    if (!genres) {
      return summary.topics;
    }
    return topics.matching(summary.topics).has("music")
      ? (summary.genres ?? [])
      : undefined;
  }

  function editionAppearance(summary: DiscoverySummary) {
    const assigned = clusterCategories(summary);
    const active = assigned ? groups.active(assigned) : [];
    const appearance = assigned
      ? groups.appearance(assigned, active)
      : topics.appearance(summary.topics, topics.active(summary.topics));
    return {
      appearance: { ...appearance, hasActiveCategory: active.length > 0 },
      assigned: assigned ?? [],
      active,
    };
  }

  function editionMarker(summary: DiscoverySummary) {
    return editionAppearance(summary).appearance;
  }

  function caption(summary: DiscoverySummary, detail: string) {
    const date = formatDayAndMonth(summary.startsOn);
    return detail ? `${date} · ${detail}` : date;
  }

  function point(summary: DiscoverySummary) {
    const { appearance, assigned, active } = editionAppearance(summary);
    const { marker, detailLabel, hasActiveCategory } = appearance;
    const families = new Set(assigned.map(groups.family));
    const activeFamilies = new Set(active.map(groups.family));
    return {
      labelImage: festivalLabelImage(
        summary.eventName,
        caption(summary, detailLabel),
      ),
      markerIcon: marker.slug,
      markerColor: marker.color,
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
    editionLabel: genres ? "festival editions" : "conference editions",
    isFestival: genres !== undefined,
    categoriesLabel: genres ? "genres" : "topics",
    groupStyles,
    editionMarker,
    caption,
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
