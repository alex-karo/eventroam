import { useId, useRef } from "react";
import { createPortal } from "react-dom";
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
import styles from "./festival-map.module.css";

export function MarkerSymbol({
  symbol,
  className,
}: Readonly<{
  symbol: MapMarker;
  className?: string;
}>) {
  const { size, paths } = markerArtwork(symbol);
  return (
    <svg
      className={className}
      viewBox={`0 0 ${size} ${size}`}
      fill="none"
      stroke="white"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={
        "pair" in symbol ? { padding: 0 } : { backgroundColor: symbol.color }
      }
      aria-hidden="true"
    >
      {paths.map((shape, index) => (
        <path
          key={index}
          d={shape.path}
          fill={shape.fill}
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

export function MapLegend({
  topics,
  genres,
  host,
}: Readonly<{
  topics: readonly DiscoveryTerm[];
  genres?: readonly DiscoveryTerm[];
  host: HTMLDivElement;
}>) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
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
  return createPortal(
    <>
      <button
        className={styles.legendTrigger}
        type="button"
        aria-haspopup="dialog"
        aria-controls={id}
        onClick={(event) => {
          event.currentTarget.focus({ preventScroll: true });
          dialog.current?.showModal();
        }}
      >
        Map legend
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
    </>,
    host,
  );
}
