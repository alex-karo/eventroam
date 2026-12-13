import type { Rect } from "./selection-visibility";

type Point = { x: number; y: number };
type Size = { width: number; height: number };
export type GroupLabel = { iconWidth: number; title: Size; full?: Size };
export type LabelPosition = Point & { showDetail: boolean };
export type GroupLayout = {
  center: Point;
  markers: Point[];
  bounds: Rect;
};

export const markerRadius = 22;
const markerSpacing = 50;
const maxRadius = 230;
const maxSpokes = Math.floor(
  Math.PI / Math.asin(markerSpacing / (2 * maxRadius)),
);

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

export function layoutGroup(
  center: Point,
  bounds: Rect,
  count: number,
  obstructions: readonly Rect[],
): (GroupLayout & { pageSize: number }) | null {
  for (let slots = Math.min(count, maxSpokes); slots >= 2; slots--) {
    const markers = findSpokes(center, bounds, slots, obstructions);
    if (markers) {
      return {
        center,
        markers,
        bounds,
        pageSize: slots === count ? slots : slots - 1,
      };
    }
  }
  return null;
}

function findSpokes(
  center: Point,
  bounds: Rect,
  count: number,
  obstructions: readonly Rect[],
) {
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
  for (let radius = minimumRadius; radius <= maxRadius; radius += 8) {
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
            obstructions.every(
              (control) =>
                Math.hypot(
                  Math.max(control.left - x, x - control.right, 0),
                  Math.max(control.top - y, y - control.bottom, 0),
                ) >= markerRadius,
            ),
        )
      ) {
        return markers;
      }
    }
  }
  return null;
}

export function positionGroupLabels(
  { center, markers, bounds }: GroupLayout,
  labels: readonly GroupLabel[],
): (LabelPosition | null)[] {
  const markerTargets = markers.map((point) => square(point, markerRadius));
  const occupied = [square(center, 26)];
  const labelGap = 2;
  const spacing = 4;
  return labels.map(({ iconWidth, title, full }, index) => {
    const { x, y } = markers[index];
    const offset = iconWidth / 2 + labelGap;
    function findBox({ width, height }: Size) {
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
    const fullBox = full && findBox(full);
    const box = fullBox ?? findBox(title);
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
      showDetail: Boolean(fullBox),
    };
  });
}
