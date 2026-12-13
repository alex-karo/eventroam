import { useId, useRef, type Ref } from "react";
import type { DiscoveryTerm } from "@/catalog/read/contracts";
import { Icon } from "@/components/catalog/icons";
import { genreStyles, neutralGenre } from "./festival-genres";
import {
  markerArtwork,
  symbolTransform,
  type MapMarker,
  type MapSymbol,
} from "./map-marker-symbol";
import { neutralTopic, topicStyles } from "./map-topics";
import mapStyles from "./discovery-map.module.css";
import styles from "./festival-map.module.css";

export function MarkerSymbol({
  symbol,
  className,
  monochrome = false,
}: Readonly<{
  symbol: MapMarker;
  className?: string;
  monochrome?: boolean;
}>) {
  const { size, paths } = markerArtwork(symbol);
  const markerStyle =
    "pair" in symbol ? { padding: 0 } : { backgroundColor: symbol.color };
  return (
    <svg
      className={className}
      viewBox={`0 0 ${size} ${size}`}
      fill="none"
      stroke={monochrome ? "currentColor" : "white"}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={monochrome ? undefined : markerStyle}
      aria-hidden="true"
    >
      {paths.map((shape, index) => (
        <path
          key={index}
          d={shape.path}
          fill={shape.fill && monochrome ? "currentColor" : shape.fill}
          stroke={shape.fill ? "none" : undefined}
          strokeWidth={shape.strokeWidth}
          transform={symbolTransform(shape)}
        />
      ))}
    </svg>
  );
}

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
