import type { DiscoverySummary } from "@/catalog/read/contracts";

export type MapArea = {
  west: number;
  south: number;
  east: number;
  north: number;
};

export type InitialMapView = {
  bounds: MapArea | null;
  mode: "browse" | "filtered";
};

export function hasMapPoint(
  summary: DiscoverySummary,
): summary is DiscoverySummary & { latitude: number; longitude: number } {
  return summary.latitude !== null && summary.longitude !== null;
}

// Choose the shorter longitude arc so locations either side of the date line fit together.
export function mapBounds(summaries: DiscoverySummary[]): MapArea | null {
  const located = summaries.filter(hasMapPoint);
  if (located.length === 0) {
    return null;
  }
  const longitudes = located
    .map((summary) => (((summary.longitude + 180) % 360) + 360) % 360)
    .sort((a, b) => a - b);
  let largestGap = -1;
  let afterGap = 0;
  for (let i = 0; i < longitudes.length; i++) {
    const next =
      i === longitudes.length - 1 ? longitudes[0] + 360 : longitudes[i + 1];
    const gap = next - longitudes[i];
    if (gap > largestGap) {
      largestGap = gap;
      afterGap = (i + 1) % longitudes.length;
    }
  }
  const west = longitudes[afterGap] - 180;
  const east = west + 360 - largestGap;
  return {
    west,
    east,
    south: Math.min(...located.map((summary) => summary.latitude)),
    north: Math.max(...located.map((summary) => summary.latitude)),
  };
}

export function filterMapArea(
  summaries: DiscoverySummary[],
  area: MapArea,
): DiscoverySummary[] {
  const width = area.east - area.west;
  return summaries.filter((summary) => {
    if (!hasMapPoint(summary)) {
      return false;
    }
    const { latitude, longitude } = summary;
    if (latitude < area.south || latitude > area.north) {
      return false;
    }
    const offset = (((longitude - area.west) % 360) + 360) % 360;
    return width >= 360 || offset <= width;
  });
}
