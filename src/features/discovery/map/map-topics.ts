import type { DiscoveryTerm } from "@/catalog/read/contracts";
import { termLineage } from "../model/discovery";
import {
  combineSymbols,
  type MapMarker,
  type MapSymbol,
} from "./map-marker-symbol";

export type MapTopics = {
  terms: DiscoveryTerm[];
  selected: string[];
};

// Each symbol uses the same 24 px view box as the music symbols.
export const topicStyles: readonly MapSymbol[] = [
  {
    slug: "arts",
    color: "#823c79",
    path: "M12 3a9 9 0 0 0 0 18h1a2 2 0 0 0 1.5-3.3 1.5 1.5 0 0 1 1-2.7H18a3 3 0 0 0 3-3 9 9 0 0 0-9-9ZM7 12h.01M9 8h.01M13 7h.01M17 10h.01",
  },
  {
    slug: "food-and-drink",
    color: "#9b452e",
    path: "M4 3v5a3 3 0 0 0 6 0V3M7 3v18m12 0V3c-3 1-5 4-5 8v2h5",
  },
  { slug: "outdoor", color: "#3d6438", path: "m2 19 7-11 4 6 3-9 6 14H2Z" },
  {
    slug: "reenactment",
    color: "#815437",
    path: "M12 3c3 2 5 3 8 3v6c0 4-3 7-8 9-5-2-8-5-8-9V6c3 0 5-1 8-3Zm0 5v8m-4-4h8",
  },
  {
    slug: "wellness",
    color: "#62612e",
    path: "M12 19C5 19 3 14 3 9c5 0 9 3 9 10Zm0 0c7 0 9-5 9-10-5 0-9 3-9 10Zm-3-7c0-3 1-5 3-7 2 2 3 4 3 7",
  },
  {
    slug: "moto",
    color: "#9b5224",
    path: "M3 13a4 4 0 1 0 5 4l3-6h5l2 4m-7-4-2-2H5m7-3h4l3 7m0 0a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z",
  },
  {
    slug: "snow-sports",
    color: "#2b637f",
    path: "M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 3 3-3M9 20l3-3 3 3",
  },
  {
    slug: "surfing",
    color: "#126f77",
    path: "M3 17c5 0 6-9 12-9 3 0 5 2 6 5-5-3-7 4-3 4h3M3 21h18",
  },
  {
    slug: "general-tech",
    color: "#57596b",
    path: "M8 3h8v3h3v3h2v6h-2v3h-3v3H8v-3H5v-3H3V9h2V6h3Zm1 6h6v6H9Z",
  },
  {
    slug: "software-engineering",
    color: "#255680",
    path: "m8 6-6 6 6 6m8-12 6 6-6 6m-2-15-4 18",
  },
  {
    slug: "cloud-devops",
    color: "#126b73",
    path: "M7 17a4 4 0 1 1 0-8 5 5 0 0 1 10-1 4.5 4.5 0 0 1 0 9H7Z",
  },
  {
    slug: "data-databases",
    color: "#325e4a",
    path: "M4 7a8 3 0 1 0 16 0 8 3 0 1 0-16 0Zm0 0v10a8 3 0 0 0 16 0V7M4 12a8 3 0 0 0 16 0",
  },
  {
    slug: "ai-machine-learning",
    color: "#6144a0",
    path: "M9 5a2 2 0 1 0 4 0 2 2 0 1 0-4 0ZM3 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0Zm14 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0ZM10 7l-4 8m6-8 6 8M7 17h10",
  },
  {
    slug: "security",
    color: "#9e3b50",
    path: "M6 10h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1Zm2 0V7a4 4 0 0 1 8 0v3m-4 4v2",
  },
  {
    slug: "testing-qa",
    color: "#596424",
    path: "M9 4H5v16h14V4h-4M9 3h6v4H9Zm-1 11 3 3 5-6",
  },
  {
    slug: "product-management",
    color: "#8c4e15",
    path: "m12 3 8 4v10l-8 4-8-4V7Zm-8 4 8 5 8-5m-8 5v9M8 5l8 5",
  },
  {
    slug: "ux-ui-design",
    color: "#823c79",
    path: "M3 5h18v14H3Zm0 4h18m-12 0v10m3-6h6m-6 3h4",
  },
  {
    slug: "engineering-leadership",
    color: "#704557",
    path: "M9 7a3 3 0 1 0 6 0 3 3 0 1 0-6 0ZM6 20v-1a6 6 0 0 1 12 0v1M4 11h.01M20 11h.01M3 17c0-2 1-3 3-4m15 4c0-2-1-3-3-4",
  },
  {
    slug: "open-source",
    color: "#327042",
    path: "M9 20a8 8 0 1 1 6 0l-2-5a3 3 0 1 0-2 0Z",
  },
  {
    slug: "networks",
    color: "#285988",
    path: "M9 3h6v5H9ZM3 16h6v5H3Zm12 0h6v5h-6ZM12 8v4m-6 4v-4h12v4",
  },
  {
    slug: "itsm",
    color: "#576389",
    path: "M4 13v-2a8 8 0 0 1 16 0v2m-16-2h3v6H4Zm13 0h3v6h-3Zm3 6c0 3-3 4-7 4h-2",
  },
  {
    slug: "documentation",
    color: "#645b38",
    path: "M6 3h8l4 4v14H6Zm8 0v5h4M9 12h6m-6 4h6",
  },
  {
    slug: "agile-delivery",
    color: "#426252",
    path: "M15 5a7 7 0 0 1 4 10m0-5v5h-5m-5 4A7 7 0 0 1 5 9m0 5V9h5",
  },
  {
    slug: "game-dev",
    color: "#69458a",
    path: "M7 8h10c3 0 4 3 4 6s-1 5-3 4l-3-3H9l-3 3c-2 1-3-1-3-4s1-6 4-6Zm0 2v4m-2-2h4m6-1h.01m3 2h.01",
  },
];

export const neutralTopic: MapSymbol = {
  slug: "other-topic",
  color: "#57596b",
  path: "M3 4v7l9 9a2 2 0 0 0 2.8 0l5.2-5.2a2 2 0 0 0 0-2.8L11 3H4a1 1 0 0 0-1 1Zm4.5 3.5h.01",
};

const stylesBySlug = new Map(topicStyles.map((style) => [style.slug, style]));

export function topicMarkerModel({ terms, selected }: MapTopics) {
  const names = new Map(terms.map(({ slug, name }) => [slug, name]));
  const parents = new Map(
    terms.map(({ slug, parentSlug }) => [slug, parentSlug]),
  );
  const lineages = new Map(
    terms.map(({ slug }) => [slug, termLineage(slug, parents)]),
  );
  const lineage = (slug: string) => lineages.get(slug) ?? [slug];
  const name = (slug: string) => names.get(slug) ?? slug;
  const hasTopic = (assigned: string[], slug: string) =>
    assigned.some((topic) => lineage(topic).includes(slug));

  function editionMarker(assigned: string[]) {
    const active = selected.filter((slug) => hasTopic(assigned, slug));
    const shown = [...new Set(active.length ? active : assigned)];
    const symbol = (slug: string) => {
      const family = lineage(slug).at(-1) ?? slug;
      return stylesBySlug.get(family) ?? neutralTopic;
    };
    let marker: MapMarker = neutralTopic;
    if (shown.length === 1) {
      marker = symbol(shown[0]);
    } else if (shown.length === 2) {
      marker = combineSymbols(symbol(shown[0]), symbol(shown[1]));
    }
    return {
      marker,
      label:
        shown.length > 2
          ? `${shown.length} topics`
          : shown.map(name).join(" · "),
      names: [...new Set(assigned)].map(name).join(" · "),
    };
  }

  return { name, hasTopic, editionMarker };
}

export type TopicMarkerModel = ReturnType<typeof topicMarkerModel>;
