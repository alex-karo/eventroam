import type { DiscoverySummary } from "@/catalog/read/contracts";
import type { FestivalGenreModel } from "./festival-genres";
import { drawFestivalLabel } from "./festival-map-label";
import type { Rect } from "./selection-visibility";
import styles from "./festival-map.module.css";

export function updateFestivalFlag(
  element: HTMLElement,
  edition: DiscoverySummary,
  model: FestivalGenreModel,
) {
  const { marker, genreLabel, hasActiveGenre } = model.editionMarker(edition);
  const ns = "http://www.w3.org/2000/svg";
  const icon = document.createElementNS(ns, "svg");
  icon.classList.add(
    hasActiveGenre ? styles.activeGenreSymbol : styles.genreSymbol,
  );
  icon.style.backgroundColor = marker.color;
  icon.setAttribute("viewBox", "0 0 24 24");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", marker.path);
  if ("offset" in marker) {
    path.setAttribute(
      "transform",
      `translate(${marker.offset.x} ${marker.offset.y})`,
    );
  }
  icon.append(path);

  const flag = document.createElement("canvas");
  flag.className = styles.festivalFlag;
  flag.dataset.testid = "selected-festival-flag";
  const name = document.createElement("strong");
  name.textContent = edition.eventName;
  flag.append(name);
  if (genreLabel) {
    const genre = document.createElement("span");
    genre.textContent = genreLabel;
    flag.append(genre);
  }
  element.dataset.activeGenre = String(hasActiveGenre);
  element.replaceChildren(icon, flag);
}

export function positionFestivalFlag(
  element: HTMLElement,
  point: { x: number; y: number },
  viewport: Rect,
  obstruction: Rect | null,
) {
  let { left, right } = viewport;
  if (
    obstruction &&
    point.y + 26 > obstruction.top &&
    point.y - 26 < obstruction.bottom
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
  flag.style.height = `${flag.height / pixelRatio}px`;
}
