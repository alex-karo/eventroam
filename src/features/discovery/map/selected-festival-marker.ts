import type { DiscoverySummary } from "@/catalog/read/contracts";
import type { EditionMapModel } from "./festival-genres";
import { drawFestivalLabel, maxFlagHeight } from "./festival-map-label";
import { createMarkerSymbol } from "./map-marker-symbol";
import type { Rect } from "./selection-visibility";
import styles from "./festival-map.module.css";

export function updateFestivalFlag(
  element: HTMLElement,
  edition: DiscoverySummary,
  model: EditionMapModel,
) {
  const { marker, detailLabel, hasActiveCategory } =
    model.editionMarker(edition);
  const icon = createMarkerSymbol(marker);
  icon.classList.add(
    hasActiveCategory ? styles.activeGenreSymbol : styles.genreSymbol,
  );
  const flag = document.createElement("canvas");
  flag.className = styles.festivalFlag;
  flag.dataset.testid = "selected-festival-flag";
  const name = document.createElement("strong");
  name.textContent = edition.eventName;
  flag.append(name);
  if (detailLabel) {
    const detail = document.createElement("span");
    detail.textContent = detailLabel;
    flag.append(detail);
  }
  element.dataset.activeGenre = String(hasActiveCategory);
  element.replaceChildren(icon, flag);
}

export function positionFestivalFlag(
  element: HTMLElement,
  point: { x: number; y: number },
  viewport: Rect,
  obstruction: Rect | null,
) {
  let { left, right } = viewport;
  const flagRadius = maxFlagHeight / 2;
  if (
    obstruction &&
    point.y + flagRadius > obstruction.top &&
    point.y - flagRadius < obstruction.bottom
  ) {
    if (point.x <= obstruction.left) {
      right = Math.min(right, obstruction.left);
    } else if (point.x >= obstruction.right) {
      left = Math.max(left, obstruction.right);
    }
  }
  const leftSpace = point.x - left;
  const rightSpace = right - point.x;
  const onLeft = rightSpace < 202 && leftSpace > rightSpace;
  const flag = element.querySelector("canvas");
  const context = flag?.getContext("2d");
  if (!flag || !context) {
    return;
  }
  const [name, genre] = Array.from(flag.children);
  const pixelRatio = window.devicePixelRatio > 1 ? 2 : 1;
  element.dataset.flagSide = onLeft ? "left" : "right";
  drawFestivalLabel(
    context,
    name.textContent ?? "",
    genre?.textContent ?? "",
    pixelRatio,
    {
      color: getComputedStyle(flag).getPropertyValue("--accent").trim(),
      maxWidth: Math.max(46, (onLeft ? leftSpace : rightSpace) - 30),
      alignRight: onLeft,
    },
  );
  flag.style.width = `${flag.width / pixelRatio}px`;
  const height = flag.height / pixelRatio;
  flag.style.height = `${height}px`;
  return height;
}
