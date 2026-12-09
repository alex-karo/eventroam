import type * as mapboxgl from "mapbox-gl/esm";
import { genreStyles, neutralGenre } from "./festival-genres";
import { addFestivalLabelImages } from "./festival-map-label";
import {
  combineSymbols,
  markerArtwork,
  markerPairSlugs,
  type MapMarker,
  type MapSymbol,
} from "./map-marker-symbol";
import { neutralTopic, topicStyles } from "./map-topics";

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

const markerImagePrefix = "edition-marker-";

function addMarkerImages(map: mapboxgl.Map, symbols: readonly MapSymbol[]) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context || typeof Path2D !== "function") {
    return false;
  }
  const addImage = (marker: MapMarker) => {
    const { size, paths } = markerArtwork(marker);
    const pixels = "pair" in marker ? 52 : 36;
    if (canvas.width !== pixels || canvas.height !== pixels) {
      canvas.width = canvas.height = pixels;
    }
    context.clearRect(0, 0, pixels, pixels);
    context.save();
    context.scale(pixels / size, pixels / size);
    context.strokeStyle = "#fff";
    context.lineCap = "round";
    context.lineJoin = "round";
    for (const shape of paths) {
      context.save();
      if (shape.offset) {
        context.translate(shape.offset.x, shape.offset.y);
      }
      if (shape.scale) {
        context.scale(shape.scale, shape.scale);
      }
      const path = new Path2D(shape.path);
      if (shape.fill) {
        context.fillStyle = shape.fill;
        context.fill(path);
      } else {
        context.lineWidth = shape.strokeWidth ?? 2;
        context.stroke(path);
      }
      context.restore();
    }
    context.restore();
    let image: ImageData;
    try {
      image = context.getImageData(0, 0, pixels, pixels);
    } catch {
      return false;
    }
    map.addImage(`${markerImagePrefix}${marker.slug}`, image, {
      pixelRatio: 2,
    });
    return true;
  };
  if (!symbols.every(addImage)) {
    return false;
  }
  const styles = new Map(symbols.map((style) => [style.slug, style]));
  map.on("styleimagemissing", ({ id }) => {
    if (!id.startsWith(markerImagePrefix)) {
      return;
    }
    const slug = id.slice(markerImagePrefix.length);
    const [left, right] = markerPairSlugs(slug).map((part) => styles.get(part));
    if (left && right) {
      addImage(combineSymbols(left, right));
    }
  });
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
      "symbol-sort-key": ["case", ["get", "hasActiveCategory"], 0, 1],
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
      "circle-radius": ["case", ["get", "hasActiveCategory"], 15, 13],
      "circle-stroke-color": "#fff",
      "circle-stroke-width": 2,
    },
  });
  const hasIcons = addMarkerImages(map, [
    ...topicStyles,
    neutralTopic,
    ...(festival ? [...genreStyles, neutralGenre] : []),
  ]);
  addFestivalLabelAndGroupLayers(map, selectedId);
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
        ["concat", markerImagePrefix, ["get", "markerIcon"]],
      ],
      "icon-size": [
        "case",
        ["all", ["get", "splitMarker"], ["get", "hasActiveCategory"]],
        30 / 26,
        1,
      ],
      "icon-allow-overlap": true,
      "icon-padding": 4,
    },
  });
}
