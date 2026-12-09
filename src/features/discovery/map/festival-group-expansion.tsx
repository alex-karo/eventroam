import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { dateRange } from "@/components/catalog/format";
import type { DiscoverySummary } from "@/catalog/read/contracts";
import type { MapLayout } from "./discovery-map";
import type { FestivalGenreModel } from "./festival-genres";
import {
  FestivalGroupPanel,
  GenreSymbol,
  type OpenFestivalGroup,
} from "./festival-map-overlays";
import type { Rect } from "./selection-visibility";
import styles from "./festival-map.module.css";

type Point = { x: number; y: number };
type NamePosition = Point & { showGenre: boolean };
type Layout = {
  center: Point;
  markers: Point[];
  bounds: Rect;
  obstacles: Rect[];
};

const markerRadius = 22;
const markerSpacing = 50;

function contains(bounds: Rect, box: Rect) {
  return (
    box.left >= bounds.left &&
    box.right <= bounds.right &&
    box.top >= bounds.top &&
    box.bottom <= bounds.bottom
  );
}

function overlaps(a: Rect, b: Rect) {
  return (
    a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
  );
}

function square({ x, y }: Point, radius: number): Rect {
  return {
    left: x - radius,
    right: x + radius,
    top: y - radius,
    bottom: y + radius,
  };
}

function layoutGroup(
  center: Point,
  bounds: Rect,
  count: number,
  obstacles: Rect[],
): Layout | null {
  if (count < 2 || count > 12) {
    return null;
  }
  const inward = Math.atan2(
    (bounds.top + bounds.bottom) / 2 - center.y,
    (bounds.left + bounds.right) / 2 - center.x,
  );
  const fullCircleStep = (2 * Math.PI) / count;
  const minimumRadius = Math.max(
    66,
    Math.ceil(markerSpacing / (2 * Math.sin(Math.PI / count))),
  );
  const circles = [0, 24, 44].flatMap((shift) =>
    [-Math.PI / 2, (fullCircleStep - Math.PI) / 2].map((start) => ({
      origin: {
        x: center.x + Math.cos(inward) * shift,
        y: center.y + Math.sin(inward) * shift,
      },
      start,
      step: fullCircleStep,
    })),
  );
  for (let radius = minimumRadius; radius <= 230; radius += 8) {
    const fanStep = 2 * Math.asin(markerSpacing / (2 * radius));
    const spreads = [
      ...circles,
      ...[0, 15, -15, 30, -30, 45, -45].map((degrees) => ({
        origin: center,
        start: inward + (degrees * Math.PI) / 180 - (fanStep * (count - 1)) / 2,
        step: fanStep,
      })),
    ];
    for (const { origin, start, step } of spreads) {
      const markers = Array.from({ length: count }, (_, index) => {
        const angle = start + step * index;
        return {
          x: origin.x + radius * Math.cos(angle),
          y: origin.y + radius * Math.sin(angle),
        };
      });
      if (
        markers.every(
          ({ x, y }) =>
            Math.hypot(x - center.x, y - center.y) >= 48 &&
            contains(bounds, square({ x, y }, markerRadius)) &&
            obstacles.every(
              (rect) =>
                Math.hypot(
                  Math.max(rect.left - x, x - rect.right, 0),
                  Math.max(rect.top - y, y - rect.bottom, 0),
                ) >= markerRadius,
            ),
        )
      ) {
        return { center, markers, bounds, obstacles };
      }
    }
  }
  return null;
}

function positionNames(
  layout: Layout,
  names: HTMLElement[],
): (NamePosition | null)[] {
  const { center, markers, bounds, obstacles } = layout;
  const markerTargets = markers.map((point) => square(point, markerRadius));
  const occupied = [...obstacles, square(center, 26)];
  const labelGap = 2;
  const spacing = 4;
  return names.map((name, index) => {
    const { x, y } = markers[index];
    const icon = name.previousElementSibling;
    const iconWidth = icon?.getBoundingClientRect().width ?? markerRadius * 2;
    const offset = iconWidth / 2 + labelGap;
    const [title, genre] = Array.from(name.children) as HTMLElement[];
    function findBox(width: number, height: number) {
      const left = x - offset - width;
      const right = x + offset;
      const sides = x < center.x ? [left, right] : [right, left];
      const sidePositions = sides.flatMap((left) =>
        [0, -14, 14].map((offset) => ({ left, top: y - height / 2 + offset })),
      );
      const alignedLeft = Math.max(
        bounds.left,
        Math.min(x - width / 2, bounds.right - width),
      );
      const above = { left: alignedLeft, top: y - offset - height };
      const below = { left: alignedLeft, top: y + offset };
      const ends = y < center.y ? [above, below] : [below, above];
      return [...sidePositions, ...ends]
        .map(({ left, top }) => ({
          left,
          top,
          right: left + width,
          bottom: top + height,
        }))
        .find(
          (box) =>
            contains(bounds, box) &&
            occupied.every((rect) => !overlaps(box, rect)) &&
            markerTargets.every(
              (target, markerIndex) =>
                markerIndex === index || !overlaps(box, target),
            ),
        );
    }
    const withGenre =
      genre &&
      findBox(
        Math.max(title.offsetWidth, genre.offsetWidth) + 12,
        title.offsetHeight + genre.offsetHeight + 6,
      );
    const box =
      withGenre ?? findBox(title.offsetWidth + 12, title.offsetHeight + 6);
    if (!box) {
      return null;
    }
    occupied.push({
      left: box.left - spacing,
      top: box.top - spacing,
      right: box.right + spacing,
      bottom: box.bottom + spacing,
    });
    return {
      x: box.left - x + markerRadius,
      y: box.top - y + markerRadius,
      showGenre: Boolean(withGenre),
    };
  });
}

function RadialMarkers({
  layout,
  members,
  model,
  onSelect,
}: Readonly<{
  layout: Layout;
  members: DiscoverySummary[];
  model: FestivalGenreModel;
  onSelect: (id: string) => void;
}>) {
  const layer = useRef<HTMLDivElement>(null);
  const [namePositions, setNamePositions] = useState<(NamePosition | null)[]>(
    [],
  );
  useLayoutEffect(() => {
    if (!layer.current) {
      return;
    }
    const names = Array.from(
      layer.current.querySelectorAll<HTMLElement>(`.${styles.spokeName}`),
    );
    const position = () => setNamePositions(positionNames(layout, names));
    position();
    const observer = new ResizeObserver(position);
    names.forEach((name) => observer.observe(name));
    return () => observer.disconnect();
  }, [layout, members, model]);

  const { center, markers, bounds } = layout;
  const lines = markers
    .map(({ x, y }) => {
      const gap = 24 / Math.hypot(x - center.x, y - center.y);
      return `M${center.x + (x - center.x) * gap} ${center.y + (y - center.y) * gap}L${x} ${y}`;
    })
    .join(" ");
  return (
    <div ref={layer}>
      <svg className={styles.groupSpokes} aria-hidden="true">
        <path d={lines} />
        <path d={lines} />
      </svg>
      {members.map((edition, index) => {
        const { marker, genreLabel, hasActiveGenre } =
          model.editionMarker(edition);
        const { x, y } = markers[index];
        const name = edition.name
          ? `${edition.eventName} · ${edition.name}`
          : edition.eventName;
        const genres = model.genreNames(edition.genres ?? []);
        const date = dateRange(edition.startsOn, edition.endsOn);
        const namePosition = namePositions[index];
        const labelOffset =
          Math.max(bounds.left + 86, Math.min(x, bounds.right - 86)) - x;
        return (
          <button
            key={edition.id}
            type="button"
            className={styles.spokeMarker}
            style={{ left: x, top: y }}
            aria-label={[name, genres, date].filter(Boolean).join(", ")}
            onClick={() => onSelect(edition.id)}
          >
            <GenreSymbol
              genre={marker}
              className={
                hasActiveGenre ? styles.activeGenreSymbol : styles.genreSymbol
              }
            />
            <span
              className={styles.spokeName}
              style={
                namePosition
                  ? { left: namePosition.x, top: namePosition.y }
                  : undefined
              }
              data-placed={Boolean(namePosition)}
              data-show-genre={Boolean(namePosition?.showGenre)}
              aria-hidden="true"
            >
              <span>{name}</span>
              {genreLabel && <small>{genreLabel}</small>}
            </span>
            <span
              className={`${styles.spokeCaption} ${y - bounds.top < 111 ? styles.spokeCaptionBelow : ""}`}
              style={{ marginLeft: labelOffset }}
              aria-hidden="true"
            >
              <strong>{name}</strong>
              {genres && <span>{genres}</span>}
              <span>{date}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function FestivalGroupExpansion({
  group,
  model,
  readViewport,
  controls,
  onClose,
  onSelect,
}: Readonly<{
  group: OpenFestivalGroup;
  model: FestivalGenreModel;
  readViewport: MapLayout["readViewport"];
  controls: RefObject<HTMLDivElement | null>;
  onClose: () => void;
  onSelect: (id: string) => void;
}>) {
  const overlay = useRef<HTMLElement>(null);
  const [layout, setLayout] = useState<Layout | null | undefined>(undefined);
  const { members, trigger } = group;
  const isExpanded = Boolean(layout);

  useLayoutEffect(() => {
    if (isExpanded) {
      overlay.current?.focus({ preventScroll: true });
    }
  }, [isExpanded]);

  useLayoutEffect(() => {
    const shell = overlay.current?.parentElement;
    if (!shell || !members) {
      return;
    }
    const key = shell.querySelector(`.${styles.genreKey}`);
    const blockers = [controls.current, key].filter(
      (element) => element !== null,
    );
    const position = () => {
      if (!trigger.isConnected) {
        setLayout(null);
        return;
      }
      const canvas = shell.getBoundingClientRect();
      const { viewport } = readViewport(canvas);
      const local = (rect: Rect, inset = 0) => ({
        left: rect.left - canvas.left + inset,
        top: rect.top - canvas.top + inset,
        right: rect.right - canvas.left - inset,
        bottom: rect.bottom - canvas.top - inset,
      });
      const anchor = trigger.getBoundingClientRect();
      setLayout(
        layoutGroup(
          {
            x: (anchor.left + anchor.right) / 2 - canvas.left,
            y: (anchor.top + anchor.bottom) / 2 - canvas.top,
          },
          local(viewport, 6),
          members.length,
          blockers.map((element) => local(element.getBoundingClientRect(), -4)),
        ),
      );
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(shell);
    blockers.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [controls, members, readViewport, trigger]);

  if (layout === null) {
    return (
      <FestivalGroupPanel
        group={group}
        model={model}
        readViewport={readViewport}
        onClose={onClose}
        onSelect={onSelect}
      />
    );
  }

  return (
    <section
      ref={overlay}
      className={styles.groupExpansion}
      aria-label={`${group.count} festival editions`}
      aria-busy={members === null}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
      }}
    >
      {layout && members && (
        <RadialMarkers
          layout={layout}
          members={members}
          model={model}
          onSelect={onSelect}
        />
      )}
    </section>
  );
}
