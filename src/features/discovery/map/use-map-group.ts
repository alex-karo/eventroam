import { useCallback, useRef, useState } from "react";
import type { GeoJSONSource } from "mapbox-gl/esm";
import type { DiscoverySummary } from "@/catalog/read/contracts";
import type { FestivalGroup } from "./festival-map-groups";

export type OpenFestivalGroup = FestivalGroup & {
  members: DiscoverySummary[] | null;
};

export function useMapGroup(summaries: DiscoverySummary[], onOpen: () => void) {
  const activeRequest = useRef<OpenFestivalGroup | null>(null);
  const [group, setGroup] = useState<OpenFestivalGroup | null>(null);

  const dismissGroup = useCallback((restoreFocus = false) => {
    const request = activeRequest.current;
    if (!request) {
      return;
    }
    activeRequest.current = null;
    request.trigger.setAttribute("aria-expanded", "false");
    setGroup(null);
    if (restoreFocus && request.trigger.isConnected) {
      request.trigger.focus({ preventScroll: true });
    }
  }, []);

  function toggleGroup(
    next: FestivalGroup,
    source: Pick<GeoJSONSource, "getClusterLeaves"> | undefined,
  ) {
    if (!source) {
      return;
    }
    if (activeRequest.current?.id === next.id) {
      dismissGroup(true);
      return;
    }
    dismissGroup();
    onOpen();
    const pending = { ...next, members: null };
    activeRequest.current = pending;
    next.trigger.setAttribute("aria-expanded", "true");
    setGroup(pending);
    source.getClusterLeaves(next.id, next.count, 0, (error, features) => {
      if (activeRequest.current !== pending) {
        return;
      }
      const ids = new Set(
        error ? [] : features?.map((feature) => feature.properties?.id),
      );
      const members = summaries.filter((summary) => ids.has(summary.id));
      setGroup({
        ...next,
        members: members.length === next.count ? members : [],
      });
    });
  }

  return {
    group,
    toggleGroup,
    dismissGroup,
    isGroupOpen: () => activeRequest.current !== null,
  };
}
