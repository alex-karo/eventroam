import type mapboxgl from "mapbox-gl";
import { genreStyles, neutralGenre } from "./festival-genres";
import { addFestivalLabelImages } from "./festival-map-label";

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

function addGenreImages(map: mapboxgl.Map) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 36;
  const context = canvas.getContext("2d")!;
  context.scale(1.5, 1.5);
  context.strokeStyle = "#fff";
  context.lineWidth = 2;
  context.lineCap = "round";
  context.lineJoin = "round";
  for (const genre of [...genreStyles, neutralGenre]) {
    context.clearRect(0, 0, 24, 24);
    context.save();
    if ("offset" in genre) {
      context.translate(genre.offset.x, genre.offset.y);
    }
    context.stroke(new Path2D(genre.path));
    context.restore();
    map.addImage(
      `festival-genre-${genre.slug}`,
      context.getImageData(0, 0, 36, 36),
      { pixelRatio: 2 },
    );
  }
}

export function addFestivalMapLayers(
  map: mapboxgl.Map,
  selectedId: string | null,
) {
  addGenreImages(map);
  addFestivalLabelImages(map);
  map.addLayer({
    id: festivalGroupLayer,
    type: "circle",
    source: "editions",
    filter: ["has", "point_count"],
    paint: { "circle-opacity": 0, "circle-radius": 22 },
  });
  map.addLayer({
    id: "festival-points",
    type: "circle",
    source: "editions",
    filter: [...singlePoint],
    paint: {
      "circle-color": ["get", "genreColor"],
      "circle-radius": ["case", ["get", "hasActiveGenre"], 15, 13],
      "circle-stroke-color": "#fff",
      "circle-stroke-width": 2,
    },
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
  map.addLayer({
    id: "festival-icons",
    type: "symbol",
    source: "editions",
    filter: [...singlePoint],
    layout: {
      "icon-image": [
        "image",
        ["concat", "festival-genre-", ["get", "genreIcon"]],
      ],
      "icon-allow-overlap": true,
      "icon-padding": 4,
    },
  });
}
