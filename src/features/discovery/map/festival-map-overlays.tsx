import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { dateRange, placeName } from "@/components/catalog/format";
import { Icon } from "@/components/catalog/icons";
import type { FeatureCollection, Point } from "geojson";
import type { DiscoverySummary } from "@/catalog/read/contracts";
import type { MapLayout } from "./discovery-map";
import type { FestivalGroup } from "./festival-map-groups";
import { neutralGenre, type EditionMapModel } from "./festival-genres";
import {
  markerArtwork,
  markerPairSlugs,
  symbolTransform,
  type MapMarker,
} from "./map-marker-symbol";
import { neutralTopic, topicStyles } from "./map-topics";
import styles from "./festival-map.module.css";

export type OpenFestivalGroup = FestivalGroup & {
  members: DiscoverySummary[] | null;
};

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

export function FestivalGroupPanel({
  group,
  model,
  readViewport,
  onClose,
  onSelect,
}: Readonly<{
  group: OpenFestivalGroup;
  model: EditionMapModel;
  readViewport: MapLayout["readViewport"];
  onClose: () => void;
  onSelect: (id: string) => void;
}>) {
  const heading = useId();
  const panel = useRef<HTMLElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const [category, setCategory] = useState("");
  const { members, ring, trigger } = group;
  const { rows, choices, locality } = useMemo(() => {
    const candidates = new Set(ring.shown.map(({ slug }) => String(slug)));
    const places = new Set<string>();
    const rows = (members ?? []).map((edition) => {
      const assigned = model.groupCategories(edition);
      assigned.forEach((slug) => candidates.add(slug));
      const place = placeName(edition, true);
      places.add(place);
      return {
        edition,
        place,
        matching: model.matchingCategories(assigned),
        detailNames: model.editionMarker(edition).detailNames,
      };
    });
    const counts = new Map<string, number>();
    for (const { matching } of rows) {
      for (const slug of matching) {
        if (candidates.has(slug)) {
          counts.set(slug, (counts.get(slug) ?? 0) + 1);
        }
      }
    }
    const choices = [...counts].sort(([a], [b]) =>
      model.name(a).localeCompare(model.name(b), "en"),
    );
    return {
      rows,
      choices,
      locality: places.size === 1 ? rows[0].place : null,
    };
  }, [members, model, ring]);

  useLayoutEffect(() => {
    close.current?.focus({ preventScroll: true });
  }, [trigger]);
  useLayoutEffect(() => {
    const element = panel.current;
    const shell = element?.parentElement;
    if (!element || !shell) {
      return;
    }
    function position() {
      const canvas = shell!.getBoundingClientRect();
      const { viewport, wide } = readViewport(canvas);
      if (!wide) {
        return;
      }
      const anchor = trigger.getBoundingClientRect();
      const x = anchor.right + 8;
      const width = Math.min(352, viewport.right - viewport.left - 16);
      const height = Math.min(450, viewport.bottom - viewport.top - 16);
      element!.style.setProperty("--group-width", `${width}px`);
      element!.style.setProperty("--group-height", `${height}px`);
      const left =
        x + width <= viewport.right - 8 ? x : anchor.left - width - 8;
      const top = Math.min(
        anchor.top - 8,
        viewport.bottom - 8 - element!.offsetHeight,
      );
      element!.style.setProperty(
        "--group-left",
        `${Math.max(viewport.left + 8, left) - canvas.left}px`,
      );
      element!.style.setProperty(
        "--group-top",
        `${Math.max(viewport.top + 8, top) - canvas.top}px`,
      );
    }
    position();
    const observer = new ResizeObserver(position);
    observer.observe(shell);
    observer.observe(element);
    return () => observer.disconnect();
  }, [trigger, readViewport]);

  return (
    <section
      ref={panel}
      className={styles.groupPanel}
      aria-labelledby={heading}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.defaultPrevented) {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <header className={styles.groupHeader}>
        <div>
          <h2 id={heading}>
            {group.count} {model.editionLabel}
          </h2>
          {locality && <p>{locality}</p>}
        </div>
        <button
          ref={close}
          className={styles.groupClose}
          type="button"
          aria-label={`Close ${model.categoryLabel === "Genre" ? "festival" : "conference"} group`}
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </header>
      {choices.length > 0 && (
        <label className={styles.groupFilter}>
          <span>{model.categoryLabel}</span>
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            <option value="">
              All {model.categoriesLabel} ({group.count})
            </option>
            {choices.map(([slug, count]) => (
              <option key={slug} value={slug}>
                {model.name(slug)} ({count})
              </option>
            ))}
          </select>
        </label>
      )}
      {members === null ? (
        <p className={styles.groupStatus} role="status">
          Loading {model.editionLabel}…
        </p>
      ) : null}
      {members && rows.length === 0 && (
        <p className={styles.groupStatus} role="status">
          Could not load this group. Close it and try again.
        </p>
      )}
      {rows.length > 0 && (
        <ul className={styles.groupRows}>
          {rows
            .filter(({ matching }) => !category || matching.has(category))
            .map(({ edition, place, detailNames }) => (
              <li key={edition.id}>
                <button type="button" onClick={() => onSelect(edition.id)}>
                  <span>
                    <strong>{edition.eventName}</strong>
                    <span>
                      {dateRange(edition.startsOn, edition.endsOn)}
                      {!locality && ` · ${place}`}
                    </span>
                    {edition.dateState === "provisional" && (
                      <span className={styles.tentative}>Tentative dates</span>
                    )}
                    {detailNames && <span>{detailNames}</span>}
                  </span>
                  <Icon name="arrow-right" />
                </button>
              </li>
            ))}
        </ul>
      )}
    </section>
  );
}

export function MapLegend({
  data,
  model,
  host,
}: Readonly<{
  data: FeatureCollection<Point>;
  model: EditionMapModel;
  host: HTMLDivElement;
}>) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const { entries, canGroup } = useMemo(() => {
    const icons = new Set(
      data.features.flatMap(({ properties }) => {
        const slug = properties?.markerIcon;
        return typeof slug === "string" ? [slug, ...markerPairSlugs(slug)] : [];
      }),
    );
    const canGroup = data.features.length > 1;
    const inRing = (slug: string) =>
      canGroup &&
      data.features.some(({ properties }) => properties?.[slug] === 1);
    const styled = model.groupStyles.filter(
      ({ slug }) => icons.has(slug) || inRing(slug),
    );
    const festival = model.categoryLabel === "Genre";
    const topicEntries = topicStyles
      .filter(({ slug }) => icons.has(slug) || (!festival && inRing(slug)))
      .map((symbol) => ({ symbol, title: model.topics.name(symbol.slug) }))
      .sort((a, b) => a.title.localeCompare(b.title, "en"));
    const groupOverflow = styled.length > 3 || inRing("otherCategoryCount");
    if (icons.has(neutralTopic.slug) || (!festival && groupOverflow)) {
      topicEntries.push({
        symbol: neutralTopic,
        title: "Mixed / other topics",
      });
    }
    const genreEntries = festival
      ? [
          ...styled.map((symbol) => ({
            symbol,
            title: model.name(symbol.slug),
          })),
          ...(groupOverflow || icons.has(neutralGenre.slug)
            ? [{ symbol: neutralGenre, title: "Mixed / other music" }]
            : []),
        ]
      : [];
    return { entries: [...topicEntries, ...genreEntries], canGroup };
  }, [data, model]);
  if (!entries.length) {
    return null;
  }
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
          {canGroup && (
            <p>Ring colors show which {model.categoriesLabel} are present.</p>
          )}
          {canGroup && model.categoryLabel === "Genre" && (
            <p>A gray ring can mark a group with no music genres.</p>
          )}
        </div>
      </dialog>
    </>,
    host,
  );
}
