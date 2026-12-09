import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { dateRange } from "@/components/catalog/format";
import { Icon } from "@/components/catalog/icons";
import type { DiscoverySummary } from "@/catalog/read/contracts";
import type { MapLayout } from "./discovery-map";
import type { EditionMapModel } from "./festival-genres";
import {
  layoutGroup,
  markerRadius,
  positionGroupLabels,
  type GroupLabel,
  type LabelPosition,
} from "./festival-group-layout";
import { MarkerSymbol } from "./festival-map-overlays";
import type { Rect } from "./selection-visibility";
import type { OpenFestivalGroup } from "./use-map-group";
import styles from "./festival-map.module.css";

function measureLabel(name: HTMLElement): GroupLabel {
  const icon = name.previousElementSibling;
  const [title, detail] = Array.from(name.children) as HTMLElement[];
  const titleSize = {
    width: title.offsetWidth + 12,
    height: title.offsetHeight + 6,
  };
  return {
    iconWidth: icon?.getBoundingClientRect().width ?? markerRadius * 2,
    title: titleSize,
    full: detail && {
      width: Math.max(titleSize.width, detail.offsetWidth + 12),
      height: titleSize.height + detail.offsetHeight,
    },
  };
}

function RadialMarkers({
  layout,
  members,
  model,
  onSelect,
}: Readonly<{
  layout: NonNullable<ReturnType<typeof layoutGroup>>;
  members: DiscoverySummary[];
  model: EditionMapModel;
  onSelect: (id: string) => void;
}>) {
  const layer = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);
  const { center, markers, bounds, pageSize } = layout;
  const start = Math.floor(offset / pageSize) * pageSize;
  const page = useMemo(
    () => members.slice(start, start + pageSize),
    [members, start, pageSize],
  );
  const more = markers[pageSize];
  const end = Math.min(start + pageSize, members.length);
  const next = end < members.length ? end : 0;
  const [namePositions, setNamePositions] = useState<(LabelPosition | null)[]>(
    [],
  );
  useLayoutEffect(() => {
    if (!layer.current) {
      return;
    }
    const names = Array.from(
      layer.current.querySelectorAll<HTMLElement>(`.${styles.spokeName}`),
    );
    const position = () =>
      setNamePositions(positionGroupLabels(layout, names.map(measureLabel)));
    position();
    const observer = new ResizeObserver(position);
    names.forEach((name) => observer.observe(name));
    return () => observer.disconnect();
  }, [layout, model, page]);

  const lines = [...markers.slice(0, page.length), ...(more ? [more] : [])]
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
      {page.map((edition, index) => {
        const { marker, detailLabel, detailNames, hasActiveCategory } =
          model.editionMarker(edition);
        const { x, y } = markers[index];
        const title = edition.name?.trim() || edition.eventName;
        const name = edition.eventName || title;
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
            aria-label={[name, detailNames, date].filter(Boolean).join(", ")}
            onClick={() => onSelect(edition.id)}
          >
            <MarkerSymbol
              symbol={marker}
              className={
                hasActiveCategory
                  ? styles.activeGenreSymbol
                  : styles.genreSymbol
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
              data-show-detail={Boolean(namePosition?.showDetail)}
              aria-hidden="true"
            >
              <span>{name}</span>
              <small>{model.caption(edition, detailLabel)}</small>
            </span>
            <span
              className={`${styles.spokeCaption} ${y - bounds.top < 111 ? styles.spokeCaptionBelow : ""}`}
              style={{ marginLeft: labelOffset }}
              aria-hidden="true"
            >
              <strong>{title}</strong>
              <span>{date}</span>
              {detailNames && <span>{detailNames}</span>}
              {edition.dateState === "provisional" && (
                <span>Tentative dates</span>
              )}
            </span>
          </button>
        );
      })}
      {more && (
        <button
          type="button"
          className={`${styles.spokeMarker} ${styles.moreSpokes}`}
          style={{ left: more.x, top: more.y }}
          aria-label={`Show group markers ${next + 1}–${Math.min(next + pageSize, members.length)} of ${members.length}`}
          onClick={(event) => {
            setOffset(next);
            if (event.detail === 0) {
              layer.current?.parentElement?.focus({ preventScroll: true });
            }
          }}
        >
          <Icon name="arrow-right" />
          <span>
            {end}/{members.length}
          </span>
        </button>
      )}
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
  model: EditionMapModel;
  readViewport: MapLayout["readViewport"];
  controls: RefObject<HTMLDivElement | null>;
  onClose: () => void;
  onSelect: (id: string) => void;
}>) {
  const overlay = useRef<HTMLElement>(null);
  const [layout, setLayout] = useState<
    ReturnType<typeof layoutGroup> | undefined
  >(undefined);
  const { members, trigger } = group;
  useLayoutEffect(() => {
    overlay.current?.focus({ preventScroll: true });
  }, []);

  useLayoutEffect(() => {
    const shell = overlay.current?.parentElement;
    if (!shell || !members) {
      return;
    }
    const zoomControls = controls.current;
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
          zoomControls
            ? local(zoomControls.getBoundingClientRect(), -4)
            : undefined,
        ),
      );
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(shell);
    if (zoomControls) {
      observer.observe(zoomControls);
    }
    return () => observer.disconnect();
  }, [controls, members, readViewport, trigger]);

  return (
    <section
      ref={overlay}
      className={styles.groupExpansion}
      aria-label={`${group.count} ${model.editionLabel}`}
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
      {layout === null && (
        <span className={styles.groupStatus} role="status">
          {members?.length
            ? "Move the group toward the center of the map and try again."
            : "Could not load this group. Close it and try again."}
        </span>
      )}
    </section>
  );
}
