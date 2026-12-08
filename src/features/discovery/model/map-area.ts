import type { DiscoverySummary } from "@/catalog/read/contracts";

export type MapArea = {
  west: number;
  south: number;
  east: number;
  north: number;
};

export function hasMapPoint(
  summary: DiscoverySummary,
): summary is DiscoverySummary & { latitude: number; longitude: number } {
  return summary.latitude !== null && summary.longitude !== null;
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
