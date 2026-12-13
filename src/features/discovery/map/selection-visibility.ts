export type Rect = { left: number; top: number; right: number; bottom: number };

function overlaps(a: Rect, b: Rect) {
  return (
    a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
  );
}

function areasAround(area: Rect, obstruction: Rect, clearance: number) {
  const exclusion = {
    left: obstruction.left - clearance,
    right: obstruction.right + clearance,
    top: obstruction.top - clearance,
    bottom: obstruction.bottom + clearance,
  };
  if (!overlaps(area, exclusion)) {
    return [area];
  }

  return [
    { ...area, right: Math.min(area.right, exclusion.left) },
    { ...area, left: Math.max(area.left, exclusion.right) },
    { ...area, bottom: Math.min(area.bottom, exclusion.top) },
    { ...area, top: Math.max(area.top, exclusion.bottom) },
  ].filter((rect) => rect.right > rect.left && rect.bottom > rect.top);
}

export function selectionOffset(
  point: { x: number; y: number },
  viewport: Rect,
  panel: Rect | null,
  legend?: Rect,
) {
  const markerRadius = 15;
  // Mapbox rounds marker positions to whole CSS pixels.
  const markerClearance = markerRadius + 1;
  const safe = {
    left: viewport.left + 28,
    right: viewport.right - 28,
    top: viewport.top + 28,
    bottom: viewport.bottom - 52,
  };
  const offset = (rect: Rect) => ({
    x: point.x - Math.max(rect.left, Math.min(point.x, rect.right)),
    y: point.y - Math.max(rect.top, Math.min(point.y, rect.bottom)),
  });
  let areas = [safe];
  if (panel && overlaps(safe, panel)) {
    const options = areasAround(safe, panel, markerClearance + 24);
    if (options.length) {
      areas = options;
    }
  }
  if (legend) {
    // Include the selected marker's 2px ring.
    const options = areas.flatMap((area) =>
      areasAround(area, legend, markerClearance + 2),
    );
    if (options.length) {
      areas = options;
    }
  }
  const distance = (value: { x: number; y: number }) =>
    value.x ** 2 + value.y ** 2;
  return areas.map(offset).toSorted((a, b) => distance(a) - distance(b))[0];
}
