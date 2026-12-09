import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { dateRange, placeName } from "@/components/catalog/format";
import { Icon } from "@/components/catalog/icons";
import type { FeatureCollection, Point } from "geojson";
import type { DiscoverySummary } from "@/catalog/read/contracts";
import type { MapLayout } from "./discovery-map";
import type { FestivalGroup } from "./festival-map-groups";
import {
  genreStyles,
  neutralGenre,
  type FestivalGenreModel,
} from "./festival-genres";
import styles from "./festival-map.module.css";

export type OpenFestivalGroup = FestivalGroup & {
  members: DiscoverySummary[] | null;
};

export function GenreSymbol({
  genre,
  className,
}: Readonly<{
  genre: (typeof genreStyles)[number] | typeof neutralGenre;
  className?: string;
}>) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="white"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ backgroundColor: genre.color }}
      aria-hidden="true"
    >
      <path
        d={genre.path}
        transform={
          "offset" in genre
            ? `translate(${genre.offset.x} ${genre.offset.y})`
            : undefined
        }
      />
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
  model: FestivalGenreModel;
  readViewport: MapLayout["readViewport"];
  onClose: () => void;
  onSelect: (id: string) => void;
}>) {
  const heading = useId();
  const panel = useRef<HTMLElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const [genre, setGenre] = useState("");
  const { members, ring, trigger } = group;
  const { rows, choices, locality } = useMemo(() => {
    const candidates = new Set(ring.shown.map(({ slug }) => String(slug)));
    const places = new Set<string>();
    const rows = (members ?? []).map((edition) => {
      const assigned = edition.genres ?? [];
      assigned.forEach((slug) => candidates.add(slug));
      const place = placeName(edition, true);
      places.add(place);
      return { edition, place, matching: model.matchingGenres(assigned) };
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
          <h2 id={heading}>{group.count} festival editions</h2>
          {locality && <p>{locality}</p>}
        </div>
        <button
          ref={close}
          className={styles.groupClose}
          type="button"
          aria-label="Close festival group"
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </header>
      {choices.length > 0 && (
        <label className={styles.groupFilter}>
          <span>Genre</span>
          <select
            value={genre}
            onChange={(event) => setGenre(event.target.value)}
          >
            <option value="">All genres ({group.count})</option>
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
          Loading festival editions…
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
            .filter(({ matching }) => !genre || matching.has(genre))
            .map(({ edition, place }) => (
              <li key={edition.id}>
                <button type="button" onClick={() => onSelect(edition.id)}>
                  <span>
                    <strong>
                      {edition.eventName}
                      {edition.name && ` · ${edition.name}`}
                    </strong>
                    <span>
                      {dateRange(edition.startsOn, edition.endsOn)}
                      {!locality && ` · ${place}`}
                    </span>
                    {edition.dateState === "provisional" && (
                      <span className={styles.tentative}>Tentative dates</span>
                    )}
                    {!!edition.genres?.length && (
                      <span>{model.genreNames(edition.genres)}</span>
                    )}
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

export function FestivalGenreKey({
  data,
  model,
}: Readonly<{
  data: FeatureCollection<Point>;
  model: FestivalGenreModel;
}>) {
  const entries = useMemo(() => {
    const canGroup = data.features.length > 1;
    const styled = genreStyles.filter(({ slug }) =>
      data.features.some(
        ({ properties }) =>
          properties?.genreIcon === slug ||
          (canGroup && properties?.[slug] === 1),
      ),
    );
    const hasNeutral =
      styled.length > 3 ||
      data.features.some(
        ({ properties }) =>
          properties?.genreIcon === neutralGenre.slug ||
          (canGroup && properties?.otherGenreCount === 1),
      );
    return hasNeutral ? [...styled, neutralGenre] : styled;
  }, [data]);
  if (!entries.length) {
    return null;
  }
  return (
    <details className={styles.genreKey}>
      <summary>Legend</summary>
      <ul>
        {entries.map((genre) => (
          <li key={genre.slug}>
            <GenreSymbol genre={genre} />
            {genre.slug === neutralGenre.slug
              ? "Mixed / other"
              : model.name(genre.slug)}
          </li>
        ))}
      </ul>
      <p>Ring colors show which genres are present.</p>
    </details>
  );
}
