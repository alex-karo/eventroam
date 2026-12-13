import { useCallback, useRef, useState } from "react";
import type { GeoJSONSource } from "mapbox-gl/esm";
import type { DiscoverySummary } from "@/catalog/read/contracts";
import type { FestivalGroup } from "./festival-map-groups";

export type OpenFestivalGroup = FestivalGroup & {
  members: DiscoverySummary[] | null;
  closing?: boolean;
};

export function useMapGroup(summaries: DiscoverySummary[], onOpen: () => void) {
  const activeRequest = useRef<OpenFestivalGroup | null>(null);
  const [group, setGroup] = useState<OpenFestivalGroup | null>(null);

  const dismissGroup = useCallback(
    (mode: "instant" | "collapse" | "collapse-and-focus" = "instant") => {
      const request = activeRequest.current;
      if (!request && mode !== "instant") {
        return;
      }
      activeRequest.current = null;
      request?.trigger.setAttribute("aria-expanded", "false");
      setGroup((current) =>
        mode !== "instant" && current?.members?.length
          ? { ...current, closing: true }
          : null,
      );
      if (mode === "collapse-and-focus" && request?.trigger.isConnected) {
        request.trigger.focus({ preventScroll: true });
      }
    },
    [],
  );

  const finishClose = useCallback((closed: OpenFestivalGroup) => {
    setGroup((current) => (current === closed ? null : current));
  }, []);

  function toggleGroup(
    next: FestivalGroup,
    source: Pick<GeoJSONSource, "getClusterLeaves"> | undefined,
  ) {
    if (!source) {
      return;
    }
    if (activeRequest.current?.id === next.id) {
      dismissGroup("collapse-and-focus");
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
    finishClose,
    isGroupOpen: () => activeRequest.current !== null,
  };
}
