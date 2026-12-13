import { useLayoutEffect, useRef, useState, type RefObject } from "react";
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
import { MarkerSymbol } from "./marker-symbol";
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
    // Measure the icon at its final size while the group opens.
    iconWidth: icon
      ? parseFloat(getComputedStyle(icon).width)
      : markerRadius * 2,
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
  const more = markers[pageSize];
  const end = Math.min(start + pageSize, members.length);
  const page = members.slice(start, end);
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
  }, [layout, model, members, start]);

  const lines = markers
    .filter((_, index) => index < page.length || index === pageSize)
    .map(({ x, y }) => {
      const gap = 24 / Math.hypot(x - center.x, y - center.y);
      return `M${center.x + (x - center.x) * gap} ${center.y + (y - center.y) * gap}L${x} ${y}`;
    })
    .join(" ");
  return (
    <div
      ref={layer}
      className={styles.radialMarkers}
      style={{ transformOrigin: `${center.x}px ${center.y}px` }}
    >
      <svg className={styles.groupSpokes} aria-hidden="true">
        <path d={lines} />
        <path d={lines} />
      </svg>
      {page.map((edition, index) => {
        const { marker, detailLabel, detailNames } =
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
            <MarkerSymbol symbol={marker} className={styles.genreSymbol} />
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
  legend,
  viewToggle,
  onClose,
  onClosed,
  onSelect,
}: Readonly<{
  group: OpenFestivalGroup;
  model: EditionMapModel;
  readViewport: MapLayout["readViewport"];
  controls: RefObject<HTMLDivElement | null>;
  legend: RefObject<HTMLButtonElement | null>;
  viewToggle?: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  onClosed: (group: OpenFestivalGroup) => void;
  onSelect: (id: string) => void;
}>) {
  const overlay = useRef<HTMLElement>(null);
  const [layout, setLayout] = useState<ReturnType<typeof layoutGroup>>(null);
  const { members, trigger } = group;
  const memberCount = members?.length ?? 0;
  useLayoutEffect(() => {
    if (!group.closing) {
      overlay.current?.focus({ preventScroll: true });
    }
  }, [group.closing]);

  useLayoutEffect(() => {
    if (!group.closing) {
      return;
    }
    const layer = overlay.current?.querySelector(`.${styles.radialMarkers}`);
    const animations = layer?.getAnimations() ?? [];
    if (!animations.length) {
      onClosed(group);
      return;
    }
    void Promise.allSettled(
      animations.map((animation) => animation.finished),
    ).then(() => onClosed(group));
  }, [group, onClosed]);

  useLayoutEffect(() => {
    const shell = overlay.current?.parentElement;
    if (!shell || memberCount === 0) {
      return;
    }
    const zoomControls = controls.current;
    const legendButton = legend.current;
    const listToggle = viewToggle?.current;
    const position = () => {
      if (!trigger.isConnected) {
        setLayout(null);
        return;
      }
      const canvas = shell.getBoundingClientRect();
      const { viewport, wide } = readViewport(canvas);
      const zoomRect = zoomControls?.getBoundingClientRect();
      const local = (rect: Rect, inset = 0) => ({
        left: rect.left - canvas.left + inset,
        top: rect.top - canvas.top + inset,
        right: rect.right - canvas.left - inset,
        bottom: rect.bottom - canvas.top - inset,
      });
      const groupViewport = local(viewport, 6);
      const obstructions = zoomRect ? [local(zoomRect, -4)] : [];
      if (legendButton) {
        obstructions.push(local(legendButton.getBoundingClientRect(), -4));
      }
      const listRect = !wide && listToggle?.getBoundingClientRect();
      if (listRect && listRect.width && listRect.height) {
        obstructions.push(local(listRect, -4));
      }
      const anchor = trigger.getBoundingClientRect();
      setLayout(
        layoutGroup(
          {
            x: (anchor.left + anchor.right) / 2 - canvas.left,
            y: (anchor.top + anchor.bottom) / 2 - canvas.top,
          },
          groupViewport,
          memberCount,
          obstructions,
        ),
      );
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(shell);
    if (zoomControls) {
      observer.observe(zoomControls);
    }
    if (listToggle) {
      observer.observe(listToggle);
    }
    return () => observer.disconnect();
  }, [controls, legend, memberCount, readViewport, trigger, viewToggle]);

  return (
    <section
      ref={overlay}
      className={styles.groupExpansion}
      inert={group.closing}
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
      {members && !layout && (
        <span className={styles.groupStatus} role="status">
          {memberCount
            ? "Move the group toward the center of the map and try again."
            : "Could not load this group. Close it and try again."}
        </span>
      )}
    </section>
  );
}
