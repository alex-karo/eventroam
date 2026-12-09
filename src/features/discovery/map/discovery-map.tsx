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
import type mapboxgl from "mapbox-gl";
import type { FeatureCollection, GeoJsonProperties, Point } from "geojson";
import { dateRange } from "@/components/catalog/format";
import { Icon } from "@/components/catalog/icons";
import type { Camera } from "@/site/discovery-context";
import { mapboxRequest } from "@/site/mapbox";
import { hasMapPoint, type MapArea } from "../model/map-area";
import { MapLegend, type OpenFestivalGroup } from "./festival-map-overlays";
import { FestivalGroupExpansion } from "./festival-group-expansion";
import {
  festivalClusterProperties,
  festivalGenreModel,
  type FestivalGenreModel,
  type FestivalGenres,
} from "./festival-genres";
import { mountFestivalGroups, type FestivalGroup } from "./festival-map-groups";
import {
  addMapPointLayers,
  festivalLabelFilter,
  festivalLabelLayer,
  festivalMaxZoom,
} from "./festival-map-layers";
import {
  positionFestivalFlag,
  updateFestivalFlag,
} from "./selected-festival-marker";
import { createMarkerSymbol } from "./map-marker-symbol";
import {
  topicMarkerModel,
  type MapTopics,
  type TopicMarkerModel,
} from "./map-topics";
import { selectionOffset, type Rect } from "./selection-visibility";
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
  mapTopics: MapTopics;
  festivalGenres?: FestivalGenres;
  onOpenGroup?: () => void;
  initialFitSummaries: DiscoverySummary[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  cardRef: RefObject<HTMLElement | null>;
  layout: MapLayout;
  restoreCamera: Camera | null;
  preserveSelectionCamera: boolean;
  onCameraChange: (camera: Camera) => void;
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
  pointProperties?: (summary: DiscoverySummary) => GeoJsonProperties,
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
        ...pointProperties?.(summary),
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
  name.textContent = summary.eventName;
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

function updateEditionPreview(
  instance: mapboxgl.Map | null,
  preview: mapboxgl.Popup | null,
  summary: DiscoverySummary | undefined,
  detail: string,
) {
  if (!instance || !preview || !summary || !hasMapPoint(summary)) {
    preview?.remove();
    return;
  }
  preview
    .setLngLat([summary.longitude, summary.latitude])
    .setDOMContent(previewContent(summary, detail))
    .addTo(instance);
}

function placeSelectedMarker(
  instance: mapboxgl.Map | null,
  marker: mapboxgl.Marker | null,
  summary: DiscoverySummary | undefined,
  {
    genreModel,
    topicModel,
  }: {
    genreModel: FestivalGenreModel | undefined;
    topicModel: TopicMarkerModel;
  },
) {
  if (!instance || !marker || !summary || !hasMapPoint(summary)) {
    marker?.remove();
    return null;
  }
  const longitude =
    summary.longitude +
    360 * Math.round((instance.getCenter().lng - summary.longitude) / 360);
  const coords: [number, number] = [longitude, summary.latitude];
  const element = marker.getElement();
  if (genreModel) {
    updateFestivalFlag(element, summary, genreModel);
  } else {
    const { marker: symbol } = topicModel.editionMarker(summary.topics);
    element.replaceChildren(createMarkerSymbol(symbol));
  }
  marker.setLngLat(coords).addTo(instance);
  return coords;
}

function panSelectionIntoView(
  instance: mapboxgl.Map | null,
  element: HTMLDivElement | null,
  coords: [number, number] | null,
  readViewport: MapLayout["readViewport"],
  zoomControls: HTMLDivElement | null,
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
  const offset = selectionOffset(
    { x: projected.x + rect.left, y: projected.y + rect.top },
    viewport,
    obstruction ?? null,
  );
  if (Math.abs(offset.x) > 0.5 || Math.abs(offset.y) > 0.5) {
    instance.panTo(coords, {
      offset: [
        projected.x - offset.x - element.clientWidth / 2,
        projected.y - offset.y - element.clientHeight / 2,
      ],
      duration: 0,
    });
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
    const { viewport } = readViewport(canvas);
    const { left, top, bottom } = viewport;
    const right = Math.min(
      viewport.right,
      zoomControls?.getBoundingClientRect().left ?? viewport.right,
    );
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
  readViewport?: MapLayout["readViewport"],
) {
  const rect = element.getBoundingClientRect();
  const layout = readViewport?.(rect);
  const top = Math.min(110, Math.max(20, element.clientHeight / 6));
  const bottom = Math.min(80, element.clientHeight / 6);
  instance.fitBounds(
    [
      [bounds.west, bounds.south],
      [bounds.east, bounds.north],
    ],
    {
      padding: {
        top: layout?.wide
          ? Math.max(top, layout.viewport.top - rect.top + 26)
          : top,
        right: Math.min(64, element.clientWidth / 8),
        bottom: layout?.wide
          ? Math.max(bottom, rect.bottom - layout.viewport.bottom + 26)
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
  map: RefObject<mapboxgl.Map | null>,
  container: RefObject<HTMLDivElement | null>,
  {
    initialFitSummaries,
    layout: { readFitLeftPadding },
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
  readFestivalViewport?: MapLayout["readViewport"],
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
    const instance = map.current;
    const element = container.current;
    if (
      !initialFitPending.current ||
      !instance?.getSource("editions") ||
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
        readFestivalViewport,
      );
    }
    return true;
  }, [map, container, readFitLeftPadding, readFestivalViewport]);

  const restoreIfReady = useCallback(
    (camera: Camera | null) => {
      cameraToRestore.current = camera;
      const instance = map.current;
      if (!camera || !instance?.getSource("editions")) {
        return false;
      }
      initialFitPending.current = false;
      jumpToCamera(instance, camera);
      return true;
    },
    [map],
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
  festival: boolean,
) {
  instance.addSource("editions", {
    type: "geojson",
    data,
    cluster: true,
    ...(festival
      ? {
          maxzoom: festivalMaxZoom,
          clusterMaxZoom: festivalMaxZoom,
          clusterProperties: festivalClusterProperties,
        }
      : { clusterMaxZoom: 13 }),
    clusterRadius: 32,
  });
  if (!festival) {
    addClusterZoomLayers(instance);
  }
  addMapPointLayers(instance, selectedId, festival);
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

function addClusterZoomLayers(instance: mapboxgl.Map) {
  instance.addLayer({
    id: "clusters",
    type: "circle",
    source: "editions",
    filter: ["has", "point_count"],
    paint: {
      "circle-color": "#5144b5",
      "circle-radius": ["step", ["get", "point_count"], 11, 10, 14, 50, 18],
      "circle-stroke-color": "#ffffff",
      "circle-stroke-width": 1.5,
    },
  });
  instance.addLayer({
    id: "cluster-count",
    type: "symbol",
    source: "editions",
    filter: ["has", "point_count"],
    layout: {
      "text-field": ["get", "point_count_abbreviated"],
      "text-size": 10,
    },
    paint: { "text-color": "#ffffff" },
  });
  instance.addLayer({
    id: "cluster-hit-targets",
    type: "circle",
    source: "editions",
    filter: ["has", "point_count"],
    paint: {
      "circle-color": "#000000",
      "circle-opacity": 0,
      "circle-radius": 22,
    },
  });
}

function bindEditionInteractions(
  instance: mapboxgl.Map,
  festival: boolean,
  onSelect: (id: string) => void,
  onPreview: (id: string | null) => void,
  onEmptyClick: () => void,
) {
  const layers = [
    "point-hit-targets",
    festival ? festivalLabelLayer : "cluster-hit-targets",
  ];
  const nearestFeature = (point: mapboxgl.Point) => {
    const features = instance.queryRenderedFeatures(point, { layers });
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
  function expandCluster(
    source: mapboxgl.GeoJSONSource,
    clusterId: number,
    center: [number, number],
  ) {
    source.getClusterExpansionZoom(clusterId, (error, zoom) => {
      if (!error && zoom !== null && zoom !== undefined) {
        instance.easeTo({ center, zoom }, { followMapArea: true });
      }
    });
  }
  instance.on("click", (event) => {
    const feature = nearestFeature(event.point);
    if (!feature) {
      if (festival) {
        onEmptyClick();
      }
      return;
    }
    const clusterId = feature.properties?.cluster_id;
    if (typeof clusterId === "number") {
      const source = instance.getSource("editions") as mapboxgl.GeoJSONSource;
      const center = (feature.geometry as Point).coordinates as [
        number,
        number,
      ];
      expandCluster(source, clusterId, center);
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
  const { readViewport } = layout;
  const map = useRef<mapboxgl.Map | null>(null);
  const popup = useRef<mapboxgl.Popup | null>(null);
  const select = useEffectEvent(onSelect);
  const festival = festivalGenres !== undefined;
  const terms = festivalGenres?.terms;
  const selectedGenres = festivalGenres?.selected;
  const topicModel = useMemo(
    () => topicMarkerModel({ terms: topicTerms, selected: selectedTopics }),
    [topicTerms, selectedTopics],
  );
  const genreModel = useMemo(
    () =>
      terms && selectedGenres
        ? festivalGenreModel({ terms, selected: selectedGenres }, topicModel)
        : undefined,
    [terms, selectedGenres, topicModel],
  );
  const data = useMemo(
    () =>
      mapFeatures(
        summaries,
        genreModel?.point ??
          ((summary) => {
            const { marker } = topicModel.editionMarker(summary.topics);
            return { markerIcon: marker.slug, markerColor: marker.color };
          }),
      ),
    [summaries, genreModel, topicModel],
  );
  const readEditionData = useEffectEvent(() => data);
  const readGenreModel = useEffectEvent(() => genreModel);
  const groups = useRef<ReturnType<typeof mountFestivalGroups> | null>(null);
  const openGroup = useRef<{ group: FestivalGroup } | null>(null);
  const [group, setGroup] = useState<OpenFestivalGroup | null>(null);
  const dismissGroup = useCallback((restoreFocus = false) => {
    const current = openGroup.current?.group;
    if (!current) {
      return;
    }
    openGroup.current = null;
    current.trigger.setAttribute("aria-expanded", "false");
    setGroup(null);
    if (restoreFocus && current.trigger.isConnected) {
      current.trigger.focus({ preventScroll: true });
    }
  }, []);
  const inspectGroup = useEffectEvent((next: FestivalGroup) => {
    const source = map.current?.getSource<mapboxgl.GeoJSONSource>("editions");
    if (!source) {
      return;
    }
    if (openGroup.current?.group.id === next.id) {
      dismissGroup(true);
      return;
    }
    dismissGroup();
    onOpenGroup?.();
    popup.current?.remove();
    const pending = { group: next };
    openGroup.current = pending;
    next.trigger.setAttribute("aria-expanded", "true");
    setGroup({ ...next, members: null });
    source.getClusterLeaves(next.id, next.count, 0, (error, features) => {
      if (openGroup.current !== pending) {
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
  });
  const latestSummaries = useRef(summaries);
  const latestSelected = useRef(selectedId);
  const latestMarkerModels = useRef({ genreModel, topicModel });
  const selectedMarker = useRef<mapboxgl.Marker | null>(null);
  const pendingAreaReport = useRef<{ revealSelection: boolean } | null>(null);
  const cameraChanged = useEffectEvent(onCameraChange);
  const {
    isInitialFitPending,
    shouldPreserveCamera,
    preserveCurrentCamera,
    fitInitially,
    restoreIfReady,
  } = useMapCamera(
    map,
    container,
    {
      initialFitSummaries,
      layout,
      restoreCamera,
      preserveSelectionCamera,
      onCameraInteraction,
    },
    festival ? readViewport : undefined,
  );
  const updateSelectedMarker = useCallback(() => {
    const instance = map.current;
    const summary = latestSummaries.current.find(
      (item) => item.id === latestSelected.current,
    );
    return placeSelectedMarker(
      instance,
      selectedMarker.current,
      summary,
      latestMarkerModels.current,
    );
  }, []);
  const positionFlag = useCallback(() => {
    const instance = map.current;
    const marker = selectedMarker.current;
    if (!festival || !instance || !marker?.getElement().isConnected) {
      return;
    }
    const canvas = instance.getContainer().getBoundingClientRect();
    const { viewport, wide, cardRect } = readViewport(canvas);
    const { x, y } = instance.project(marker.getLngLat());
    positionFestivalFlag(
      marker.getElement(),
      { x: canvas.left + x, y: canvas.top + y },
      viewport,
      wide ? cardRect : (zoomControls.current?.getBoundingClientRect() ?? null),
    );
  }, [festival, readViewport]);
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
      );
    }
    positionFlag();
  }, [positionFlag, readViewport, shouldPreserveCamera, updateSelectedMarker]);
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
            map.current,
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
    latestSelected.current = selectedId;
  }, [selectedId]);
  useEffect(() => {
    latestMarkerModels.current = { genreModel, topicModel };
  }, [genreModel, topicModel]);
  const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
  const style =
    process.env.NEXT_PUBLIC_MAPBOX_STYLE ||
    "mapbox://styles/mapbox/streets-v12";
  useEffect(() => {
    reportArea();
  }, [followMap, error, token]);

  const showPreview = useEffectEvent((id: string | null) => {
    if (id !== null && (latestSelected.current || openGroup.current)) {
      return;
    }
    const summary =
      id === null
        ? undefined
        : latestSummaries.current.find((item) => item.id === id);
    const detail =
      summary && !festival
        ? latestMarkerModels.current.topicModel.editionMarker(summary.topics)
            .names
        : "";
    updateEditionPreview(map.current, popup.current, summary, detail);
  });

  useEffect(() => {
    if (!token || !container.current) {
      return;
    }
    let disposed = false;
    let instance: mapboxgl.Map | null = null;
    let observer: ResizeObserver | null = null;
    async function start() {
      try {
        const gl = (await import("mapbox-gl")).default;
        if (disposed || !container.current) {
          return;
        }
        if (!gl.supported()) {
          throw new Error("WebGL is unavailable.");
        }
        gl.accessToken = token!;
        instance = new gl.Map({
          container: container.current,
          style,
          center: [0, 20],
          zoom: 1.25,
          ...(festival ? { maxZoom: festivalMaxZoom } : {}),
          attributionControl: true,
          transformRequest: mapboxRequest,
        });
        map.current = instance;
        const markerElement = document.createElement("div");
        markerElement.className = festival
          ? festivalStyles.selectedFestivalMarker
          : styles.selectedMapPoint;
        markerElement.dataset.testid = "selected-map-point";
        markerElement.setAttribute("aria-hidden", "true");
        selectedMarker.current = new gl.Marker({ element: markerElement });
        instance.on("movestart", (event) => {
          if (isAreaMovement(event)) {
            dismissGroup();
            preserveCurrentCamera();
          }
        });
        if (festival) {
          instance.on("zoomstart", () => dismissGroup());
        }
        instance.on("moveend", (event) => {
          positionFlag();
          if (!instance || isInitialFitPending()) {
            return;
          }
          const center = instance.getCenter();
          cameraChanged({
            longitude: center.lng,
            latitude: center.lat,
            zoom: instance.getZoom(),
          });
          if (isAreaMovement(event)) {
            reportAreaOnRender();
          }
        });
        instance.on("render", () => {
          const pending = pendingAreaReport.current;
          if (!pending) {
            return;
          }
          // Mapbox changes between globe and flat projections during rendering.
          pendingAreaReport.current = null;
          reportArea();
          if (pending.revealSelection) {
            revealSelection();
          }
        });
        popup.current = new gl.Popup({
          closeButton: false,
          closeOnClick: false,
          offset: 15,
          className: styles.previewPopup,
        });
        observer = new ResizeObserver(() => {
          instance?.resize();
          if (fitInitially()) {
            reportAreaOnRender();
          }
          revealSelection();
        });
        observer.observe(container.current);
        instance.on("error", () =>
          setError("Map could not load. Use the list to explore editions."),
        );
        instance.on("load", () => {
          if (!instance || disposed) {
            return;
          }
          addEditionLayers(
            instance,
            readEditionData(),
            latestSelected.current,
            festival,
          );
          bindEditionInteractions(
            instance,
            festival,
            (id) => {
              dismissGroup();
              select(id);
            },
            (id) => showPreview(id),
            () => dismissGroup(),
          );
          if (festival) {
            groups.current = mountFestivalGroups(
              instance,
              gl.Marker,
              (rect) => readViewport(rect).viewport,
              () => readGenreModel(),
              (next) => inspectGroup(next),
            );
          }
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
    void start();
    return () => {
      disposed = true;
      openGroup.current = null;
      groups.current?.remove();
      groups.current = null;
      pendingAreaReport.current = null;
      observer?.disconnect();
      popup.current?.remove();
      popup.current = null;
      selectedMarker.current?.remove();
      selectedMarker.current = null;
      instance?.remove();
      map.current = null;
    };
    // The map instance persists through filter and view changes.
  }, [
    token,
    style,
    fitInitially,
    isInitialFitPending,
    positionFlag,
    revealSelection,
    preserveCurrentCamera,
    reportAreaOnRender,
    festival,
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
    positionFlag();
  }, [
    data,
    dismissGroup,
    fitInitially,
    positionFlag,
    reportAreaOnRender,
    updateSelectedMarker,
  ]);
  useEffect(() => {
    if (selectedId) {
      dismissGroup();
    }
    const instance = map.current;
    if (festival && instance?.getLayer(festivalLabelLayer)) {
      instance.setFilter(festivalLabelLayer, festivalLabelFilter(selectedId));
    }
    showPreview(null);
    revealSelection();
    const observer = new ResizeObserver(revealSelection);
    if (cardRef.current) {
      observer.observe(cardRef.current);
    }
    return () => observer.disconnect();
  }, [
    selectedId,
    festival,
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
    configured: Boolean(token),
    error,
    data,
    group,
    genreModel,
    topicModel,
    closeGroup: () => dismissGroup(true),
    selectGroupEdition(id: string) {
      dismissGroup(true);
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
    configured,
    error,
    zoomIn,
    zoomOut,
    data,
    group,
    genreModel,
    topicModel,
    closeGroup,
    selectGroupEdition,
  } = useDiscoveryMap(props);

  if (!configured) {
    return (
      <div className={styles.mapFallback} role="status">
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
        <div
          ref={zoomControls}
          className={styles.controls}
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
      )}
      {!error && (
        <MapLegend data={data} genres={genreModel} topics={topicModel} />
      )}
      {!error && genreModel && group && (
        <FestivalGroupExpansion
          key={group.id}
          group={group}
          model={genreModel}
          readViewport={props.layout.readViewport}
          controls={zoomControls}
          onClose={closeGroup}
          onSelect={selectGroupEdition}
        />
      )}
      {error && (
        <div className={styles.mapFallback} role="status">
          {error}
        </div>
      )}
    </div>
  );
}
