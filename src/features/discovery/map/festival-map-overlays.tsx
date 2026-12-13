import { useId, useRef, type Ref } from "react";
import type { DiscoveryTerm } from "@/catalog/read/contracts";
import { Icon } from "@/components/catalog/icons";
import { genreStyles, neutralGenre } from "./festival-genres";
import type { MapSymbol } from "./map-marker-symbol";
import { MarkerSymbol } from "./marker-symbol";
import { neutralTopic, topicStyles } from "./map-topics";
import mapStyles from "./discovery-map.module.css";
import styles from "./festival-map.module.css";

function legendEntries(
  terms: readonly DiscoveryTerm[],
  symbols: readonly MapSymbol[],
) {
  const bySlug = new Map(symbols.map((symbol) => [symbol.slug, symbol]));
  return terms.flatMap(({ slug, name }) => {
    const symbol = bySlug.get(slug);
    return symbol ? [{ symbol, title: name }] : [];
  });
}

const conferenceLegendSymbols = topicStyles.filter(({ slug }) =>
  [
    "software-engineering",
    "cloud-devops",
    "data-databases",
    "security",
  ].includes(slug),
);

const festivalLegendSymbols = ["electronic", "rock", "pop", "folk"]
  .map((slug) => genreStyles.find((symbol) => symbol.slug === slug))
  .filter((symbol) => symbol !== undefined);

export function MapLegend({
  topics,
  genres,
  triggerRef,
}: Readonly<{
  topics: readonly DiscoveryTerm[];
  genres?: readonly DiscoveryTerm[];
  triggerRef: Ref<HTMLButtonElement>;
}>) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const symbols = genres ? festivalLegendSymbols : conferenceLegendSymbols;
  const entries = [
    ...legendEntries(topics, topicStyles),
    { symbol: neutralTopic, title: "Mixed / other topics" },
    ...(genres
      ? [
          ...legendEntries(genres, genreStyles),
          { symbol: neutralGenre, title: "Mixed / other music" },
        ]
      : []),
  ];
  return (
    <>
      <button
        ref={triggerRef}
        className={mapStyles.legendControl}
        type="button"
        aria-label="Map legend"
        title="Map legend"
        aria-haspopup="dialog"
        aria-controls={id}
        onClick={(event) => {
          event.currentTarget.focus({ preventScroll: true });
          dialog.current?.showModal();
        }}
      >
        <span className={mapStyles.legendSymbols} aria-hidden="true">
          {symbols.map((symbol) => (
            <MarkerSymbol key={symbol.slug} symbol={symbol} monochrome />
          ))}
        </span>
      </button>
      <dialog
        id={id}
        ref={dialog}
        className={styles.legendDialog}
        aria-labelledby={`${id}-heading`}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            event.currentTarget.close();
          }
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
          }
        }}
      >
        <header className={styles.legendHeader}>
          <h2 id={`${id}-heading`}>Map legend</h2>
          <button
            className={styles.legendClose}
            type="button"
            aria-label="Close map legend"
            onClick={() => dialog.current?.close()}
          >
            <Icon name="close" />
          </button>
        </header>
        <div
          className={styles.legendContent}
          role="region"
          aria-label="Map symbols"
          tabIndex={0}
        >
          <ul>
            {entries.map(({ symbol, title }) => (
              <li key={symbol.slug}>
                <MarkerSymbol symbol={symbol} />
                {title}
              </li>
            ))}
          </ul>
          <p>
            Ring colors show which {genres ? "genres" : "topics"} are present.
          </p>
          {genres && <p>A gray ring can mark a group with no music genres.</p>}
        </div>
      </dialog>
    </>
  );
}
