import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { captureAnalytics } from "@/site/analytics-client";
import type { DiscoveryVocabulary } from "@/catalog/read/contracts";
import {
  beginVisit,
  historyVisitToken,
  saveVisit,
  type Camera,
} from "@/site/discovery-context";
import {
  discoveryPageSize,
  serializeFilters,
  type Filters,
} from "../model/discovery";
import type { MapArea } from "../model/map-area";
import {
  normalizeDiscoveryLocation,
  pushDiscoveryFilters,
  pushDiscoveryView,
  readDiscoveryLocation,
  type DiscoveryView,
} from "./discovery-url";

export function useDiscoveryVisit({
  initialView,
  isMobile,
  applied,
  vocabulary,
  selectedId,
  catalogReady,
  restoreFilters,
  restoreSelection,
}: Readonly<{
  initialView: DiscoveryView;
  isMobile: boolean;
  applied: Filters;
  vocabulary: DiscoveryVocabulary;
  selectedId: string | null;
  catalogReady: boolean;
  restoreFilters: (filters: Filters | null, error: string | null) => void;
  restoreSelection: (id: string | null, filters: Filters | null) => void;
}>) {
  const [view, setView] = useState(initialView);
  const [listArea, setListArea] = useState<MapArea | null>(null);
  const [mapAreaCleared, setMapAreaCleared] = useState(false);
  const [followMap, setFollowMap] = useState(true);
  const [visitToken, setVisitToken] = useState<string | null>(null);
  const [visitReady, setVisitReady] = useState(false);
  const [restoreCamera, setRestoreCamera] = useState<Camera | null>(null);
  const [preserveSelectionCamera, setPreserveSelectionCamera] = useState(false);
  const [listLimit, setListLimit] = useState(discoveryPageSize);
  const camera = useRef<Camera | null>(null);
  const listColumn = useRef<HTMLDivElement>(null);
  const allListScroll = useRef(0);
  const areaListScroll = useRef(0);
  const listScroll =
    isMobile && view === "list" && listArea ? areaListScroll : allListScroll;
  const restoreListWhen = useRef<"visible" | "catalog" | null>(null);
  const pendingSelection = useRef<{
    id: string | null;
    filters: Filters | null;
  } | null>(null);

  function saveContext() {
    const token = historyVisitToken();
    if (!token) {
      return;
    }
    if (listColumn.current?.clientHeight && restoreListWhen.current === null) {
      listScroll.current = listColumn.current.scrollTop;
    }
    saveVisit(token, {
      rootUrl: `${window.location.pathname}${window.location.search}`,
      camera: camera.current,
      scroll: allListScroll.current,
      selectedId: pendingSelection.current
        ? pendingSelection.current.id
        : selectedId,
      followMap,
      listLimit,
      ...(mapAreaCleared ? { mapAreaCleared: true } : {}),
      ...(listArea
        ? { areaList: { area: listArea, scroll: areaListScroll.current } }
        : {}),
    });
  }

  const saveCurrentContext = useEffectEvent(saveContext);
  const restoreContext = useEffectEvent(() => {
    const { token, visit } = beginVisit();
    setVisitToken(token);
    setVisitReady(true);
    const location = readDiscoveryLocation(vocabulary);
    setView(location.view);
    const areaList = visit?.areaList;
    setListArea(areaList?.area ?? null);
    setMapAreaCleared(visit?.mapAreaCleared ?? false);
    restoreFilters(location.filters, location.error);
    if (location.filters && !location.error) {
      normalizeDiscoveryLocation(serializeFilters(location.filters).toString());
    }
    camera.current = visit?.camera ?? null;
    setRestoreCamera(visit?.camera ?? null);
    setPreserveSelectionCamera(!!visit?.camera);
    setFollowMap(visit?.followMap ?? true);
    setListLimit(visit?.listLimit ?? discoveryPageSize);
    allListScroll.current = visit?.scroll ?? 0;
    areaListScroll.current = areaList?.scroll ?? 0;
    restoreListWhen.current =
      !catalogReady && (allListScroll.current > 0 || areaListScroll.current > 0)
        ? "catalog"
        : "visible";
    const restored = {
      id: visit?.selectedId ?? null,
      filters: location.filters,
    };
    if (catalogReady) {
      pendingSelection.current = null;
      restoreSelection(restored.id, restored.filters);
    } else {
      pendingSelection.current = restored;
    }
  });

  const restorePendingSelection = useEffectEvent(() => {
    const pending = pendingSelection.current;
    if (pending) {
      pendingSelection.current = null;
      restoreSelection(pending.id, pending.filters);
    }
  });
  useEffect(() => {
    if (catalogReady) {
      restorePendingSelection();
    }
  }, [catalogReady]);

  const restoreListScroll = useEffectEvent(() => {
    if (restoreListWhen.current === "catalog" && !catalogReady) {
      return;
    }
    const column = listColumn.current;
    if (column?.clientHeight && restoreListWhen.current !== null) {
      restoreListWhen.current = null;
      column.scrollTop = listScroll.current;
    }
  });
  useLayoutEffect(() => {
    // The same element can show a different list when its scope changes.
    restoreListWhen.current ??= "visible";
  }, [listScroll]);
  useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(restoreListScroll);
    });
    const observer = new ResizeObserver(restoreListScroll);
    if (listColumn.current) {
      observer.observe(listColumn.current);
    }
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [
    view,
    visitToken,
    selectedId,
    applied,
    catalogReady,
    listLimit,
    listScroll,
  ]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) {
        restoreContext();
      }
    });
    const restore = () => restoreContext();
    const save = () => saveCurrentContext();
    window.addEventListener("popstate", restore);
    window.addEventListener("pagehide", save);
    return () => {
      active = false;
      window.removeEventListener("popstate", restore);
      window.removeEventListener("pagehide", save);
    };
  }, []);

  useEffect(() => {
    if (visitReady) {
      saveCurrentContext();
    }
  }, [
    visitReady,
    visitToken,
    selectedId,
    applied,
    view,
    followMap,
    listLimit,
    listArea,
    mapAreaCleared,
  ]);

  function pushFilters(filters: Filters) {
    saveContext();
    setListLimit(discoveryPageSize);
    setVisitToken(pushDiscoveryFilters(filters));
  }

  function saveAndKeepListScroll() {
    saveContext();
    restoreListWhen.current ??= "visible";
  }

  function saveListScroll() {
    if (!catalogReady && listColumn.current?.clientHeight) {
      restoreListWhen.current = null;
    }
    saveContext();
  }

  function showMore() {
    setListLimit((limit) => limit + discoveryPageSize);
  }

  function revealListResult(index: number, row: HTMLButtonElement | null) {
    restoreListWhen.current = null;
    if (index >= listLimit) {
      setListLimit(
        Math.ceil((index + 1) / discoveryPageSize) * discoveryPageSize,
      );
      return false;
    }

    const column = listColumn.current;
    if (column && row) {
      const viewport = column.getBoundingClientRect();
      const target = row.getBoundingClientRect();
      if (target.top < viewport.top || target.bottom > viewport.bottom) {
        const offset =
          (target.top + target.bottom - viewport.top - viewport.bottom) / 2;
        column.scrollBy({ top: offset, behavior: "instant" });
      }
    }
    return true;
  }

  function cancelSelectionRestore() {
    pendingSelection.current = null;
  }

  function switchView(next: DiscoveryView, area: MapArea | null = null) {
    if (next === view && area === listArea) {
      return;
    }
    saveAndKeepListScroll();
    if (next !== view) {
      captureAnalytics("discovery_view_changed", { view: next });
    }
    if (next === "list") {
      if (
        !area ||
        listArea?.west !== area.west ||
        area.east !== listArea.east ||
        area.south !== listArea.south ||
        area.north !== listArea.north
      ) {
        areaListScroll.current = 0;
      }
      setListArea(area);
    }
    setView(next);
    setVisitToken(pushDiscoveryView(next));
  }

  function openList(area: MapArea | null) {
    switchView("list", isMobile && !mapAreaCleared ? area : null);
  }

  function clearListArea() {
    switchView("list");
    setMapAreaCleared(true);
  }

  function changeCamera(next: Camera, userMoved: boolean) {
    camera.current = next;
    if (userMoved && isMobile && view === "map") {
      setMapAreaCleared(false);
    }
    saveContext();
  }

  return {
    view,
    listArea,
    switchView,
    openList,
    clearListArea,
    visitReady,
    followMap,
    setFollowMap,
    restoreCamera,
    preserveSelectionCamera,
    setPreserveSelectionCamera,
    changeCamera,
    listColumn,
    saveListScroll,
    listLimit,
    showMore,
    revealListResult,
    cancelSelectionRestore,
    pushFilters,
  };
}
