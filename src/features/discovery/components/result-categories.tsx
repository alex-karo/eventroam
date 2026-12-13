import type { DiscoverySummary, DiscoveryTerm } from "@/catalog/read/contracts";
import {
  categorySymbols,
  genreStyles,
  neutralGenre,
} from "../map/festival-genres";
import type { MapSymbol } from "../map/map-marker-symbol";
import { neutralTopic, topicStyles } from "../map/map-topics";
import { MarkerSymbol } from "../map/marker-symbol";
import styles from "./results-list.module.css";

const listTopicStyles = [...topicStyles, { ...neutralGenre, slug: "music" }];
const visibleLimit = 3;

function groupedSymbols(
  slugs: readonly string[],
  lookup: ReturnType<typeof categorySymbols>,
) {
  const groups = new Map<MapSymbol, string[]>();
  for (const slug of new Set(slugs)) {
    const symbol = lookup.style(slug);
    const names = groups.get(symbol) ?? [];
    names.push(lookup.name(slug));
    groups.set(symbol, names);
  }
  return Array.from(groups, ([symbol, names]) => ({ symbol, names }));
}

export function resultCategories(
  topics: readonly DiscoveryTerm[],
  genres?: readonly DiscoveryTerm[],
) {
  const topicLookup = categorySymbols(topics, listTopicStyles, neutralTopic);
  const genreLookup =
    genres && categorySymbols(genres, genreStyles, neutralGenre);

  return (edition: DiscoverySummary) => {
    const genreGroups = genreLookup
      ? groupedSymbols(edition.genres ?? [], genreLookup)
      : [];
    const hasGenres = genreGroups.length > 0;
    const topicGroups = groupedSymbols(
      hasGenres
        ? edition.topics.filter((slug) => slug !== "music")
        : edition.topics,
      topicLookup,
    );
    const topicLimit = visibleLimit - Number(hasGenres);
    const ordered = [
      ...topicGroups.slice(0, topicLimit),
      ...genreGroups,
      ...topicGroups.slice(topicLimit),
    ];
    const limit =
      ordered.length === visibleLimit + 1 ? ordered.length : visibleLimit;
    return {
      visible: ordered.slice(0, limit),
      hiddenNames: ordered.slice(limit).flatMap(({ names }) => names),
    };
  };
}

export function ResultCategoryBadges({
  id,
  visible,
  hiddenNames,
}: Readonly<
  {
    id: string;
  } & ReturnType<ReturnType<typeof resultCategories>>
>) {
  const names = [...visible.flatMap(({ names }) => names), ...hiddenNames];
  return (
    <>
      <span className={styles.categoryBadges} aria-hidden="true">
        {visible.map(({ symbol, names }) => (
          <span
            key={symbol.slug}
            style={{ color: symbol.color }}
            title={names.join(", ")}
          >
            <MarkerSymbol
              symbol={symbol}
              className={styles.categorySymbol}
              monochrome
            />
          </span>
        ))}
        {hiddenNames.length > 0 && (
          <span
            className={styles.categoryOverflow}
            title={hiddenNames.join(", ")}
          >
            +{hiddenNames.length}
          </span>
        )}
      </span>
      <span id={id} hidden>{`Categories: ${names.join(", ")}`}</span>
    </>
  );
}
