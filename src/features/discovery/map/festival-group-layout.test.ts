import { assert, expect, test } from "vitest";
import {
  type GroupLabel,
  type GroupLayout,
  type LabelPosition,
  markerRadius,
  positionGroupLabels,
} from "./festival-group-layout";
import type { Rect } from "./selection-visibility";

function labelBox(
  marker: GroupLayout["center"],
  position: LabelPosition | null,
  size: GroupLabel["title"],
): Rect {
  assert(position);
  const left = marker.x - markerRadius + position.x;
  const top = marker.y - markerRadius + position.y;
  return { left, top, right: left + size.width, bottom: top + size.height };
}

function expectNoOverlap(first: Rect, second: Rect) {
  const width =
    Math.min(first.right, second.right) - Math.max(first.left, second.left);
  const height =
    Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top);
  expect(Math.min(width, height)).toBeLessThanOrEqual(0);
}

test("keeps both lines inside the map when they fit", () => {
  const marker = { x: 110, y: 80 };
  const bounds = { left: 0, top: 0, right: 260, bottom: 160 };
  const full = { width: 80, height: 32 };
  const [position] = positionGroupLabels(
    { center: { x: 60, y: 80 }, markers: [marker], bounds },
    [{ iconWidth: 34, title: { width: 60, height: 20 }, full }],
  );

  expect(position).toMatchObject({ showDetail: true });
  const box = labelBox(marker, position, full);
  expect(box.left).toBeGreaterThanOrEqual(bounds.left);
  expect(box.top).toBeGreaterThanOrEqual(bounds.top);
  expect(box.right).toBeLessThanOrEqual(bounds.right);
  expect(box.bottom).toBeLessThanOrEqual(bounds.bottom);
});

test("uses the title alone when the detail exceeds the map bounds", () => {
  const layout = {
    center: { x: 60, y: 20 },
    markers: [{ x: 110, y: 20 }],
    bounds: { left: 0, top: 0, right: 160, bottom: 40 },
  };

  expect(
    positionGroupLabels(layout, [
      {
        iconWidth: 30,
        title: { width: 32, height: 16 },
        full: { width: 32, height: 44 },
      },
    ]),
  ).toMatchObject([{ showDetail: false }]);

  expect(
    positionGroupLabels(layout, [
      { iconWidth: 30, title: { width: 32, height: 44 } },
    ]),
  ).toEqual([null]);
});

test("keeps a nearby marker target clear", () => {
  const label = { iconWidth: 30, title: { width: 50, height: 20 } };
  const firstMarker = { x: 110, y: 108 };
  const secondMarker = { x: 166, y: 108 };
  const [first] = positionGroupLabels(
    {
      center: { x: 40, y: 40 },
      markers: [firstMarker, secondMarker],
      bounds: { left: 0, top: 0, right: 260, bottom: 200 },
    },
    [label, label],
  );

  expectNoOverlap(labelBox(firstMarker, first, label.title), {
    left: secondMarker.x - markerRadius,
    top: secondMarker.y - markerRadius,
    right: secondMarker.x + markerRadius,
    bottom: secondMarker.y + markerRadius,
  });
});

test("places both labels without overlap in a dense group", () => {
  const label = { iconWidth: 30, title: { width: 95, height: 35 } };
  const firstMarker = { x: 130, y: 80 };
  const secondMarker = { x: 210, y: 90 };

  const [first, second] = positionGroupLabels(
    {
      center: { x: 70, y: 110 },
      markers: [firstMarker, secondMarker],
      bounds: { left: 0, top: 0, right: 320, bottom: 220 },
    },
    [label, label],
  );

  expectNoOverlap(
    labelBox(firstMarker, first, label.title),
    labelBox(secondMarker, second, label.title),
  );
});
