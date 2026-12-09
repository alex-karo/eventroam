import type mapboxgl from "mapbox-gl";
import { genreStyles, neutralGenre } from "./festival-genres";
import { addFestivalLabelImages } from "./festival-map-label";
import { neutralTopic, topicStyles, type MapSymbol } from "./map-topics";

export const festivalMaxZoom = 22;
export const festivalLabelLayer = "festival-labels";
export const festivalGroupLayer = "festival-group-targets";
const singlePoint = ["!", ["has", "point_count"]] as const;

export function festivalLabelFilter(
  selectedId: string | null,
): mapboxgl.FilterSpecification {
  return selectedId
    ? ["all", [...singlePoint], ["!=", ["get", "id"], selectedId]]
    : [...singlePoint];
}

function addMarkerImages(map: mapboxgl.Map, symbols: readonly MapSymbol[]) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 36;
  const context = canvas.getContext("2d");
  if (!context || typeof Path2D !== "function") {
    return false;
  }
  context.scale(1.5, 1.5);
  context.strokeStyle = "#fff";
  context.lineWidth = 2;
  context.lineCap = "round";
  context.lineJoin = "round";
  for (const symbol of symbols) {
    context.clearRect(0, 0, 24, 24);
    context.save();
    if (symbol.offset) {
      context.translate(symbol.offset.x, symbol.offset.y);
    }
    context.stroke(new Path2D(symbol.path));
    context.restore();
    let pixels: ImageData;
    try {
      pixels = context.getImageData(0, 0, 36, 36);
    } catch {
      return false;
    }
    map.addImage(`edition-marker-${symbol.slug}`, pixels, { pixelRatio: 2 });
  }
  return true;
}

function addFestivalLabelAndGroupLayers(
  map: mapboxgl.Map,
  selectedId: string | null,
) {
  addFestivalLabelImages(map);
  map.addLayer({
    id: festivalGroupLayer,
    type: "circle",
    source: "editions",
    filter: ["has", "point_count"],
    paint: { "circle-opacity": 0, "circle-radius": 22 },
  });
  map.addLayer({
    id: festivalLabelLayer,
    type: "symbol",
    source: "editions",
    filter: festivalLabelFilter(selectedId),
    layout: {
      "symbol-sort-key": ["case", ["get", "hasActiveGenre"], 0, 1],
      "text-field": ["format", ["image", ["get", "labelImage"]], {}],
      "text-size": 12,
      "text-variable-anchor": ["left", "right"],
      "text-radial-offset": 1.42,
      "text-padding": 3,
    },
  });
}

export function addMapPointLayers(
  map: mapboxgl.Map,
  selectedId: string | null,
  festival: boolean,
) {
  map.addLayer({
    id: "edition-points",
    type: "circle",
    source: "editions",
    filter: [...singlePoint],
    paint: {
      "circle-color": ["get", "markerColor"],
      "circle-radius": festival
        ? ["case", ["get", "hasActiveGenre"], 15, 13]
        : 13,
      "circle-stroke-color": "#fff",
      "circle-stroke-width": 2,
    },
  });
  if (festival) {
    addFestivalLabelAndGroupLayers(map, selectedId);
  }
  const hasIcons = addMarkerImages(map, [
    ...topicStyles,
    neutralTopic,
    ...(festival ? [...genreStyles, neutralGenre] : []),
  ]);
  if (!hasIcons) {
    return;
  }
  map.addLayer({
    id: "edition-icons",
    type: "symbol",
    source: "editions",
    filter: [...singlePoint],
    layout: {
      "icon-image": [
        "image",
        ["concat", "edition-marker-", ["get", "markerIcon"]],
      ],
      "icon-allow-overlap": true,
      "icon-padding": 4,
    },
  });
}
