"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import type { DiscoverySummary } from "@/catalog/read/contracts";
import type * as mapboxgl from "mapbox-gl/esm";
import type { FeatureCollection, GeoJsonProperties, Point } from "geojson";
import { dateRange } from "@/components/catalog/format";
import { Icon } from "@/components/catalog/icons";
import { applyMapboxPalette, mapboxRequest, mapboxStyle } from "@/site/mapbox";
import type { Camera } from "../discovery-context";
import { hasMapPoint, type MapArea } from "../model/map-area";
import { MapLegend } from "./festival-map-overlays";
import { FestivalGroupExpansion } from "./festival-group-expansion";
import {
  editionClusterProperties,
  editionMapModel,
  type EditionMapModel,
  type MapCategories,
} from "./festival-genres";
import { mountFestivalGroups, type FestivalGroup } from "./festival-map-groups";
import {
  addMapPointLayers,
  festivalLabelFilter,
  festivalLabelLayer,
  festivalMaxZoom,
} from "./festival-map-layers";
import { createMarkerSymbol } from "./map-marker-symbol";
import { selectionOffset, type Rect } from "./selection-visibility";
import { useMapGroup } from "./use-map-group";
import styles from "./discovery-map.module.css";
import festivalStyles from "./festival-map.module.css";

export type MapLayout = {
  readViewport: (canvas: Rect) => {
    viewport: Rect;
    wide: boolean;
    cardRect: Rect | null;
  };
  readFitLeftPadding: (canvasWidth: number) => number;
};

type Props = {
  summaries: DiscoverySummary[];
  mapTopics: MapCategories;
  festivalGenres?: MapCategories;
  onOpenGroup?: () => void;
  initialFitSummaries: DiscoverySummary[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  cardRef: RefObject<HTMLElement | null>;
  viewToggle?: RefObject<HTMLButtonElement | null>;
  layout: MapLayout;
  restoreCamera: Camera | null;
  preserveSelectionCamera: boolean;
  onCameraChange: (camera: Camera, userMoved: boolean) => void;
  onCameraInteraction: () => void;
  followMap: boolean;
  onAreaChange: (area: MapArea | null) => void;
};

function isAreaMovement(event: {
  originalEvent?: { type: string };
  followMapArea?: boolean;
}) {
  const original = event.originalEvent;
  return (
    event.followMapArea === true ||
    Boolean(
      original &&
      ![
        "resize",
        "orientationchange",
        "fullscreenchange",
        "webkitfullscreenchange",
      ].includes(original.type),
    )
  );
}

export function mapFeatures(
  summaries: DiscoverySummary[],
  pointProperties: (summary: DiscoverySummary) => GeoJsonProperties,
): FeatureCollection<Point> {
  return {
    type: "FeatureCollection",
    features: summaries.filter(hasMapPoint).map((summary) => ({
      type: "Feature",
      id: summary.id,
      geometry: {
        type: "Point",
        coordinates: [summary.longitude, summary.latitude],
      },
      properties: {
        id: summary.id,
        ...pointProperties(summary),
      },
    })),
  };
}

// Choose the shorter longitude arc so locations either side of the date line fit together.
export function mapBounds(summaries: DiscoverySummary[]) {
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

function previewContent(summary: DiscoverySummary, detail: string) {
  const content = document.createElement("div");
  content.className = styles.previewContent;
  const name = document.createElement("strong");
  name.textContent = summary.name?.trim() || summary.eventName;
  content.append(name);
  if (detail) {
    const topic = document.createElement("span");
    topic.textContent = detail;
    content.append(topic);
  }
  const dates = document.createElement("span");
  dates.textContent = dateRange(summary.startsOn, summary.endsOn);
  content.append(dates);
  if (summary.dateState === "provisional") {
    const status = document.createElement("span");
    status.textContent = "Tentative dates";
    content.append(status);
  }
  return content;
}

function markerCoordinates(
  instance: mapboxgl.Map,
  { longitude, latitude }: { longitude: number; latitude: number },
): [number, number] {
  const world = Math.round((instance.getCenter().lng - longitude) / 360);
  return [longitude + 360 * world, latitude];
}

type EditionPreview = {
  popup: mapboxgl.Popup;
  marker: mapboxgl.Marker;
};

function clearEditionPreview(preview: EditionPreview | null) {
  if (preview) {
    preview.popup.remove();
    delete preview.marker.getElement().dataset.editionId;
  }
}

function updateEditionPreview(
  instance: mapboxgl.Map | null,
  preview: EditionPreview | null,
  summary: DiscoverySummary | undefined,
  model: EditionMapModel,
) {
  if (!preview || !instance || !summary || !hasMapPoint(summary)) {
    clearEditionPreview(preview);
    return;
  }
  const { popup, marker } = preview;
  const element = marker.getElement();
  if (element.dataset.editionId === summary.id) {
    return;
  }
  const { marker: symbol, detailNames } = model.editionMarker(summary);
  const coords = markerCoordinates(instance, summary);
  const icon = createMarkerSymbol(symbol);
  icon.classList.add(festivalStyles.genreSymbol);
  element.replaceChildren(icon);
  element.dataset.editionId = summary.id;
  marker.setLngLat(coords);
  if (!element.isConnected) {
    marker.addTo(instance);
  }
  popup
    .setLngLat(coords)
    .setDOMContent(previewContent(summary, detailNames))
    .addTo(instance);
}

function placeSelectedMarker(
  instance: mapboxgl.Map | null,
  marker: mapboxgl.Marker | null,
  summary: DiscoverySummary | undefined,
  model: EditionMapModel,
) {
  if (!instance || !marker || !summary || !hasMapPoint(summary)) {
    marker?.remove();
    return null;
  }
  const coords = markerCoordinates(instance, summary);
  const symbol = model.editionMarker(summary).marker;
  const icon = createMarkerSymbol(symbol);
  icon.classList.add(festivalStyles.genreSymbol);
  const element = marker.getElement();
  const attach = !element.isConnected;
  const newSelection = attach || element.dataset.editionId !== summary.id;
  element.dataset.editionId = summary.id;
  const pulseColor = "pair" in symbol ? "var(--accent)" : symbol.color;
  element.style.setProperty("--selection-pulse-color", pulseColor);
  element.replaceChildren(icon);
  marker.setLngLat(coords);
  if (attach) {
    marker.addTo(instance);
  }
  if (
    newSelection &&
    element.animate &&
    window.matchMedia("(prefers-reduced-motion: no-preference)").matches
  ) {
    element
      .getAnimations()
      .find(({ id }) => id === "selection-outline")
      ?.cancel();
    element.animate(
      {
        boxShadow: [
          "0 0 0 0 #fff0, 0 1px 5px 0 #15152244",
          "var(--selected-marker-shadow)",
        ],
      },
      { id: "selection-outline", duration: 180, easing: "ease-out" },
    );
  }
  return coords;
}

function panSelectionIntoView(
  instance: mapboxgl.Map | null,
  element: HTMLDivElement | null,
  coords: [number, number] | null,
  readViewport: MapLayout["readViewport"],
  zoomControls: HTMLDivElement | null,
  legendButton: HTMLButtonElement | null,
) {
  if (!instance || !element?.clientWidth || !element.clientHeight || !coords) {
    return;
  }
  // The card can change the container size before its observer runs.
  instance.resize();
  const rect = element.getBoundingClientRect();
  const projected = instance.project(coords);
  const { viewport, wide, cardRect } = readViewport(rect);
  const obstruction = wide ? cardRect : zoomControls?.getBoundingClientRect();
  // Leave the map area filter unchanged when the mobile card covers the canvas.
  const visibleViewport =
    !wide && cardRect && cardRect.top - viewport.top >= 100
      ? {
          left: viewport.left,
          right: viewport.right,
          top: viewport.top,
          bottom: Math.min(viewport.bottom, cardRect.top),
        }
      : viewport;
  const offset = selectionOffset(
    { x: projected.x + rect.left, y: projected.y + rect.top },
    visibleViewport,
    obstruction ?? null,
    legendButton?.getBoundingClientRect(),
  );
  if (Math.abs(offset.x) > 0.5 || Math.abs(offset.y) > 0.5) {
    instance.panTo(
      coords,
      {
        offset: [
          projected.x - offset.x - element.clientWidth / 2,
          projected.y - offset.y - element.clientHeight / 2,
        ],
        duration: 300,
      },
      { selectionPan: true },
    );
  }
}

function editionLocationChanged(
  id: string | null,
  previousSummaries: DiscoverySummary[],
  nextSummaries: DiscoverySummary[],
) {
  const previous = previousSummaries.find((item) => item.id === id);
  const next = nextSummaries.find((item) => item.id === id);
  return (
    previous &&
    next &&
    (previous.latitude !== next.latitude ||
      previous.longitude !== next.longitude)
  );
}

function readMapArea(
  instance: mapboxgl.Map | null,
  element: HTMLDivElement | null,
  readViewport: MapLayout["readViewport"],
  zoomControls: HTMLDivElement | null,
): MapArea | null {
  if (!instance?.getSource("editions")) {
    return null;
  }
  if (
    element &&
    instance.getRenderWorldCopies() &&
    instance.getBearing() === 0 &&
    instance.getPitch() === 0
  ) {
    const canvas = element.getBoundingClientRect();
    const { viewport, wide } = readViewport(canvas);
    const { left, top, bottom } = viewport;
    const right =
      wide && zoomControls
        ? Math.min(viewport.right, zoomControls.getBoundingClientRect().left)
        : viewport.right;
    if (left < right && top < bottom) {
      const northwest = instance.unproject([
        left - canvas.left,
        top - canvas.top,
      ]);
      const southeast = instance.unproject([
        right - canvas.left,
        bottom - canvas.top,
      ]);
      return {
        west: northwest.lng,
        east: southeast.lng,
        south: southeast.lat,
        north: northwest.lat,
      };
    }
  }
  const bounds = instance.getBounds();
  return {
    west: bounds.getWest(),
    east: bounds.getEast(),
    south: bounds.getSouth(),
    north: bounds.getNorth(),
  };
}

function fitMapToResults(
  instance: mapboxgl.Map,
  element: HTMLDivElement,
  bounds: NonNullable<ReturnType<typeof mapBounds>>,
  leftPadding: number,
  readViewport: MapLayout["readViewport"],
) {
  const rect = element.getBoundingClientRect();
  const { wide, viewport } = readViewport(rect);
  const top = Math.min(110, Math.max(20, element.clientHeight / 6));
  const bottom = Math.min(80, element.clientHeight / 6);
  instance.fitBounds(
    [
      [bounds.west, bounds.south],
      [bounds.east, bounds.north],
    ],
    {
      padding: {
        top: wide ? Math.max(top, viewport.top - rect.top + 26) : top,
        right: Math.min(64, element.clientWidth / 8),
        bottom: wide
          ? Math.max(bottom, rect.bottom - viewport.bottom + 26)
          : bottom,
        left: leftPadding,
      },
      maxZoom:
        bounds.west === bounds.east && bounds.south === bounds.north ? 5 : 7,
      retainPadding: false,
      duration: 0,
    },
  );
}

function jumpToCamera(instance: mapboxgl.Map, camera: Camera) {
  instance.jumpTo({
    center: [camera.longitude, camera.latitude],
    zoom: camera.zoom,
  });
}

function useMapCamera(
  loadedMap: RefObject<mapboxgl.Map | null>,
  container: RefObject<HTMLDivElement | null>,
  {
    initialFitSummaries,
    layout: { readFitLeftPadding, readViewport },
    restoreCamera,
    preserveSelectionCamera,
    onCameraInteraction,
  }: Pick<
    Props,
    | "initialFitSummaries"
    | "layout"
    | "restoreCamera"
    | "preserveSelectionCamera"
    | "onCameraInteraction"
  >,
) {
  const initialFitPending = useRef(true);
  const summariesForFirstFit = useRef(initialFitSummaries);
  const cameraToRestore = useRef(restoreCamera);
  const cameraInteracted = useRef(onCameraInteraction);
  const preserveCamera = useRef(preserveSelectionCamera);

  useEffect(() => {
    preserveCamera.current = preserveSelectionCamera;
  }, [preserveSelectionCamera]);
  useEffect(() => {
    cameraInteracted.current = onCameraInteraction;
  }, [onCameraInteraction]);

  const preserveCurrentCamera = useCallback(() => {
    preserveCamera.current = true;
    cameraInteracted.current();
  }, []);
  const shouldPreserveCamera = useCallback(() => preserveCamera.current, []);
  const isInitialFitPending = useCallback(() => initialFitPending.current, []);
  const fitInitially = useCallback(() => {
    const instance = loadedMap.current;
    const element = container.current;
    if (
      !initialFitPending.current ||
      !instance ||
      !element?.clientWidth ||
      !element.clientHeight
    ) {
      return false;
    }

    const camera = cameraToRestore.current;
    initialFitPending.current = false;
    if (camera) {
      jumpToCamera(instance, camera);
      return true;
    }

    const bounds = mapBounds(summariesForFirstFit.current);
    if (bounds) {
      fitMapToResults(
        instance,
        element,
        bounds,
        readFitLeftPadding(element.clientWidth),
        readViewport,
      );
    }
    return true;
  }, [loadedMap, container, readFitLeftPadding, readViewport]);

  const restoreIfReady = useCallback(
    (camera: Camera | null) => {
      cameraToRestore.current = camera;
      const instance = loadedMap.current;
      if (!camera || !instance) {
        return false;
      }
      initialFitPending.current = false;
      jumpToCamera(instance, camera);
      return true;
    },
    [loadedMap],
  );

  return {
    isInitialFitPending,
    shouldPreserveCamera,
    preserveCurrentCamera,
    fitInitially,
    restoreIfReady,
  };
}

function addEditionLayers(
  instance: mapboxgl.Map,
  data: FeatureCollection<Point>,
  selectedId: string | null,
  model: EditionMapModel,
) {
  instance.addSource("editions", {
    type: "geojson",
    data,
    cluster: true,
    maxzoom: festivalMaxZoom,
    clusterMaxZoom: festivalMaxZoom,
    clusterProperties: editionClusterProperties(model.groupStyles),
    clusterRadius: 32,
  });
  addMapPointLayers(instance, selectedId, model.isFestival);
  // Give each marker a 44 px target.
  instance.addLayer({
    id: "point-hit-targets",
    type: "circle",
    source: "editions",
    filter: ["!", ["has", "point_count"]],
    paint: {
      "circle-color": "#000000",
      "circle-opacity": 0,
      "circle-radius": 22,
    },
  });
}

function bindEditionInteractions(
  instance: mapboxgl.Map,
  onSelect: (id: string) => void,
  onPreview: (id: string | null) => void,
  onEmptyClick: () => void,
) {
  const layers = ["point-hit-targets", festivalLabelLayer];
  const nearestFeature = (point: mapboxgl.Point) => {
    const features = instance.queryRenderedFeatures(point, { layers });
    const label = features.find(
      ({ layer }) => layer?.id === festivalLabelLayer,
    );
    if (label) {
      return label;
    }
    const distance = (feature: (typeof features)[number]) => {
      const coordinates = (feature.geometry as Point).coordinates;
      const projected = instance.project(coordinates as [number, number]);
      return (projected.x - point.x) ** 2 + (projected.y - point.y) ** 2;
    };
    return (
      features
        .filter((feature) => feature.geometry.type === "Point")
        .sort((a, b) => distance(a) - distance(b))[0] ?? null
    );
  };
  instance.on("click", (event) => {
    const feature = nearestFeature(event.point);
    if (!feature) {
      onEmptyClick();
      return;
    }
    const id = feature.properties?.id;
    if (typeof id === "string") {
      onSelect(id);
    }
  });
  instance.on("mousemove", "point-hit-targets", (event) => {
    const id = nearestFeature(event.point)?.properties?.id;
    if (typeof id === "string") {
      onPreview(id);
    }
  });
  instance.on("mouseleave", "point-hit-targets", () => {
    onPreview(null);
  });
  for (const layer of layers) {
    instance.on("mouseenter", layer, () => {
      instance.getCanvas().style.cursor = "pointer";
    });
    instance.on("mouseleave", layer, () => {
      instance.getCanvas().style.cursor = "";
    });
  }
}

function useDiscoveryMap({
  summaries,
  mapTopics: { terms: topicTerms, selected: selectedTopics },
  festivalGenres,
  onOpenGroup,
  initialFitSummaries,
  selectedId,
  onSelect,
  cardRef,
  layout,
  restoreCamera,
  preserveSelectionCamera,
  onCameraChange,
  onCameraInteraction,
  followMap,
  onAreaChange,
}: Readonly<Props>) {
  const container = useRef<HTMLDivElement>(null);
  const zoomControls = useRef<HTMLDivElement>(null);
  const legendButton = useRef<HTMLButtonElement>(null);
  const { readViewport } = layout;
  const map = useRef<mapboxgl.Map | null>(null);
  const loadedMap = useRef<mapboxgl.Map | null>(null);
  const preview = useRef<EditionPreview | null>(null);
  const select = useEffectEvent(onSelect);
  const genreTerms = festivalGenres?.terms;
  const selectedGenres = festivalGenres?.selected;
  const model = useMemo(
    () =>
      editionMapModel(
        genreTerms && selectedGenres
          ? { terms: genreTerms, selected: selectedGenres }
          : undefined,
        { terms: topicTerms, selected: selectedTopics },
      ),
    [genreTerms, selectedGenres, topicTerms, selectedTopics],
  );
  const data = useMemo(
    () => mapFeatures(summaries, model.point),
    [summaries, model],
  );
  const readEditionData = useEffectEvent(() => data);
  const readModel = useEffectEvent(() => model);
  const groups = useRef<ReturnType<typeof mountFestivalGroups> | null>(null);
  const { group, toggleGroup, dismissGroup, finishClose, isGroupOpen } =
    useMapGroup(summaries, () => {
      onOpenGroup?.();
      clearEditionPreview(preview.current);
    });
  const inspectGroup = useEffectEvent((next: FestivalGroup) => {
    toggleGroup(
      next,
      map.current?.getSource<mapboxgl.GeoJSONSource>("editions"),
    );
  });
  const latestSummaries = useRef(summaries);
  const latestSelected = useRef(selectedId);
  const latestModel = useRef(model);
  const selectedMarker = useRef<mapboxgl.Marker | null>(null);
  const selectionPan = useRef(false);
  const pendingAreaReport = useRef<{ revealSelection: boolean } | null>(null);
  const cameraChanged = useEffectEvent(onCameraChange);
  const {
    isInitialFitPending,
    shouldPreserveCamera,
    preserveCurrentCamera,
    fitInitially,
    restoreIfReady,
  } = useMapCamera(loadedMap, container, {
    initialFitSummaries,
    layout,
    restoreCamera,
    preserveSelectionCamera,
    onCameraInteraction,
  });
  const updateSelectedMarker = useCallback(() => {
    const instance = map.current;
    const summary = latestSummaries.current.find(
      (item) => item.id === latestSelected.current,
    );
    return placeSelectedMarker(
      instance,
      selectedMarker.current,
      summary,
      latestModel.current,
    );
  }, []);
  const revealSelection = useCallback(() => {
    if (pendingAreaReport.current) {
      pendingAreaReport.current.revealSelection = true;
      return;
    }
    const coords = updateSelectedMarker();
    if (!shouldPreserveCamera()) {
      panSelectionIntoView(
        map.current,
        container.current,
        coords,
        readViewport,
        zoomControls.current,
        legendButton.current,
      );
    }
  }, [readViewport, shouldPreserveCamera, updateSelectedMarker]);
  const reportAreaOnRender = useCallback(() => {
    const instance = map.current;
    if (!instance || pendingAreaReport.current) {
      return;
    }
    pendingAreaReport.current = { revealSelection: false };
    instance.triggerRepaint();
  }, []);
  const [error, setError] = useState<string | null>(null);
  const reportArea = useEffectEvent(() => {
    if (pendingAreaReport.current && !error) {
      return;
    }
    onAreaChange(
      error || isInitialFitPending()
        ? null
        : readMapArea(
            loadedMap.current,
            container.current,
            readViewport,
            zoomControls.current,
          ),
    );
  });
  useEffect(() => {
    if (
      selectedId === latestSelected.current &&
      editionLocationChanged(selectedId, latestSummaries.current, summaries)
    ) {
      // A catalog refresh can also resize the map when its error notice closes.
      preserveCurrentCamera();
    }
    latestSummaries.current = summaries;
  }, [summaries, selectedId, preserveCurrentCamera]);
  useEffect(() => {
    if (selectedId !== latestSelected.current && selectionPan.current) {
      map.current?.stop();
    }
    latestSelected.current = selectedId;
  }, [selectedId]);
  useEffect(() => {
    latestModel.current = model;
  }, [model]);
  const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
  const style = mapboxStyle();
  useEffect(() => {
    reportArea();
  }, [followMap, error, token]);

  const showPreview = useEffectEvent((id: string | null) => {
    if (id !== null && (latestSelected.current || isGroupOpen())) {
      return;
    }
    const summary =
      id === null
        ? undefined
        : latestSummaries.current.find((item) => item.id === id);
    updateEditionPreview(
      map.current,
      preview.current,
      summary,
      latestModel.current,
    );
  });

  useEffect(() => {
    if (!token || !container.current) {
      return;
    }
    let disposed = false;
    let observer: ResizeObserver | null = null;
    async function start() {
      try {
        const gl = await import("mapbox-gl/esm");
        if (disposed || !container.current) {
          return;
        }
        if (!gl.supported()) {
          throw new Error("WebGL is unavailable.");
        }
        if (typeof globalThis.scheduler?.yield === "function") {
          await globalThis.scheduler.yield();
          if (disposed || !container.current) {
            return;
          }
        }
        const element = container.current;
        const instance = new gl.Map({
          container: element,
          accessToken: token,
          style,
          projection: "mercator",
          center: [0, 20],
          zoom: 1.25,
          maxZoom: festivalMaxZoom,
          attributionControl: true,
          transformRequest: mapboxRequest,
        });
        map.current = instance;
        const markerElement = document.createElement("div");
        markerElement.className = festivalStyles.selectedFestivalMarker;
        markerElement.dataset.testid = "selected-map-point";
        markerElement.setAttribute("aria-hidden", "true");
        selectedMarker.current = new gl.Marker({ element: markerElement });
        bindCameraEvents(instance);
        const hoverElement = document.createElement("div");
        hoverElement.className = festivalStyles.hoverMarker;
        hoverElement.setAttribute("aria-hidden", "true");
        preview.current = {
          marker: new gl.Marker({ element: hoverElement }),
          popup: new gl.Popup({
            closeButton: false,
            closeOnClick: false,
            offset: 15,
            className: styles.previewPopup,
          }),
        };
        observer = new ResizeObserver(() => {
          instance.resize();
          const fitted = fitInitially();
          if (fitted) {
            reportAreaOnRender();
          }
          revealSelection();
          if (
            !fitted &&
            loadedMap.current &&
            !readViewport(element.getBoundingClientRect()).wide
          ) {
            reportAreaOnRender();
          }
        });
        observer.observe(element);
        instance.on("error", () =>
          setError("Map could not load. Use the list to explore editions."),
        );
        instance.once("style.load", () => {
          if (disposed) {
            return;
          }
          applyMapboxPalette(instance, style, "discovery");
          addEditionLayers(
            instance,
            readEditionData(),
            latestSelected.current,
            readModel(),
          );
        });
        instance.on("load", () => {
          if (disposed) {
            return;
          }
          bindEditionInteractions(
            instance,
            (id) => {
              dismissGroup("collapse");
              select(id);
            },
            (id) => showPreview(id),
            () => dismissGroup("collapse"),
          );
          groups.current = mountFestivalGroups(
            instance,
            gl.Marker,
            (rect) => readViewport(rect).viewport,
            () => readModel(),
            (next) => inspectGroup(next),
          );
          loadedMap.current = instance;
          fitInitially();
          reportAreaOnRender();
          showPreview(null);
          revealSelection();
          setError(null);
        });
      } catch {
        setError("Map is unavailable. Use the list to explore editions.");
      }
    }

    function bindCameraEvents(instance: mapboxgl.Map) {
      instance.on("movestart", (event) => {
        if ("selectionPan" in event && event.selectionPan === true) {
          selectionPan.current = true;
        }
        if (isAreaMovement(event)) {
          dismissGroup();
          preserveCurrentCamera();
        }
      });
      instance.on("zoomstart", () => dismissGroup());
      instance.on("moveend", (event) => {
        if ("selectionPan" in event && event.selectionPan === true) {
          selectionPan.current = false;
        }
        if (isInitialFitPending()) {
          return;
        }
        const center = instance.getCenter();
        const userMoved = isAreaMovement(event);
        cameraChanged(
          {
            longitude: center.lng,
            latitude: center.lat,
            zoom: instance.getZoom(),
          },
          userMoved,
        );
        if (userMoved) {
          reportAreaOnRender();
        }
      });
      instance.on("render", () => {
        const pending = pendingAreaReport.current;
        if (!pending) {
          return;
        }
        pendingAreaReport.current = null;
        reportArea();
        if (pending.revealSelection) {
          revealSelection();
        }
      });
    }

    void start();
    return () => {
      disposed = true;
      dismissGroup();
      groups.current?.remove();
      groups.current = null;
      loadedMap.current = null;
      selectionPan.current = false;
      pendingAreaReport.current = null;
      observer?.disconnect();
      preview.current?.popup.remove();
      preview.current?.marker.remove();
      preview.current = null;
      selectedMarker.current?.remove();
      selectedMarker.current = null;
      map.current?.remove();
      map.current = null;
    };
    // The map instance persists through filter and view changes.
  }, [
    token,
    style,
    fitInitially,
    isInitialFitPending,
    revealSelection,
    preserveCurrentCamera,
    reportAreaOnRender,
    readViewport,
    dismissGroup,
  ]);

  useEffect(() => {
    const source = map.current?.getSource<mapboxgl.GeoJSONSource>("editions");
    dismissGroup();
    groups.current?.clear();
    source?.setData(data);
    if (fitInitially()) {
      reportAreaOnRender();
    }
    showPreview(null);
    updateSelectedMarker();
  }, [
    data,
    dismissGroup,
    fitInitially,
    reportAreaOnRender,
    updateSelectedMarker,
  ]);
  useEffect(() => {
    if (selectedId) {
      dismissGroup("collapse");
    }
    const instance = map.current;
    if (instance?.getLayer(festivalLabelLayer)) {
      instance.setFilter(festivalLabelLayer, festivalLabelFilter(selectedId));
    }
    showPreview(null);
    revealSelection();
    const observer = new ResizeObserver(([{ target }]) => {
      // Avoid moving the map for each intermediate height of the preview.
      if (!target.getAnimations().some(({ id }) => id === "preview-height")) {
        revealSelection();
      }
    });
    if (cardRef.current) {
      observer.observe(cardRef.current);
    }
    return () => observer.disconnect();
  }, [
    selectedId,
    preserveSelectionCamera,
    cardRef,
    revealSelection,
    dismissGroup,
  ]);
  useEffect(() => {
    if (restoreIfReady(restoreCamera)) {
      reportAreaOnRender();
    }
  }, [restoreCamera, restoreIfReady, reportAreaOnRender]);

  return {
    container,
    zoomControls,
    legendButton,
    configured: Boolean(token),
    error,
    group,
    model,
    finishClose,
    closeGroup: () => dismissGroup("collapse-and-focus"),
    selectGroupEdition(id: string) {
      dismissGroup("collapse-and-focus");
      onSelect(id);
    },
    zoomIn() {
      preserveCurrentCamera();
      map.current?.zoomIn({}, { followMapArea: true });
    },
    zoomOut() {
      preserveCurrentCamera();
      map.current?.zoomOut({}, { followMapArea: true });
    },
  };
}

export function DiscoveryMap(props: Readonly<Props>) {
  const {
    container,
    zoomControls,
    legendButton,
    configured,
    error,
    zoomIn,
    zoomOut,
    group,
    model,
    closeGroup,
    finishClose,
    selectGroupEdition,
  } = useDiscoveryMap(props);

  if (!configured) {
    return (
      <div className={styles.mapFallback} data-map-fallback role="status">
        Map is not configured. Explore editions in the list.
      </div>
    );
  }
  return (
    <div className={styles.mapShell} data-festival-group={group !== null}>
      <div
        ref={container}
        className={styles.mapCanvas}
        aria-label="Event map"
      />
      {!error && (
        <div className={styles.controls}>
          <div
            ref={zoomControls}
            className={styles.zoomControls}
            role="group"
            aria-label="Map controls"
          >
            <button type="button" onClick={zoomIn} aria-label="Zoom in">
              <Icon name="plus" />
            </button>
            <button type="button" onClick={zoomOut} aria-label="Zoom out">
              <Icon name="minus" />
            </button>
          </div>
          <MapLegend
            topics={props.mapTopics.terms}
            genres={props.festivalGenres?.terms}
            triggerRef={legendButton}
          />
        </div>
      )}
      {!error && group && (
        <FestivalGroupExpansion
          key={group.id}
          group={group}
          model={model}
          readViewport={props.layout.readViewport}
          controls={zoomControls}
          legend={legendButton}
          viewToggle={props.viewToggle}
          onClose={closeGroup}
          onClosed={finishClose}
          onSelect={selectGroupEdition}
        />
      )}
      {error && (
        <div className={styles.mapFallback} data-map-fallback role="status">
          {error}
        </div>
      )}
    </div>
  );
}
