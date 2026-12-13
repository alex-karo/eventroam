import type {
  LayerSpecification,
  Map,
  PaintSpecification,
  RequestTransformFunction,
} from "mapbox-gl/esm";

const streetsStyle = "mapbox://styles/mapbox/streets-v12";

export function mapboxStyle() {
  return process.env.NEXT_PUBLIC_MAPBOX_STYLE || streetsStyle;
}

export function applyMapboxPalette(map: Map, style: string) {
  if (style !== streetsStyle) {
    return;
  }

  function paint<Property extends keyof PaintSpecification>(
    id: string,
    type: LayerSpecification["type"],
    property: Property,
    value: PaintSpecification[Property],
  ) {
    if (map.getLayer(id)?.type === type) {
      map.setPaintProperty(id, property, value);
    }
  }

  const land = "#F5F5F0";
  const water = "#DCEAF2";
  const waterEdge = "#C2D6E1";
  paint("land", "background", "background-color", land);
  paint("landcover", "fill", "fill-color", [
    "match",
    ["get", "class"],
    "snow",
    "#E5EFF3",
    "wood",
    "#D9E5D6",
    "#E5EBDD",
  ]);
  paint("landuse", "fill", "fill-opacity", 0.35);
  paint("national-park", "fill", "fill-color", "#D8E5D5");
  paint("water", "fill", "fill-color", water);
  paint("water-depth", "fill", "fill-opacity", 0.14);
  paint("water-shadow", "fill", "fill-color", waterEdge);
  paint("waterway", "line", "line-color", waterEdge);
  paint("waterway-shadow", "line", "line-color", waterEdge);

  for (const id of ["road", "bridge", "tunnel"]) {
    paint(`${id}-motorway-trunk`, "line", "line-color", "#D8CFC0");
  }
  paint("bridge-motorway-trunk-2", "line", "line-color", "#D8CFC0");
  for (const id of [
    "water-line-label",
    "water-point-label",
    "waterway-label",
  ]) {
    paint(id, "symbol", "text-color", "#52697B");
  }
  for (const id of [
    "road-label",
    "settlement-minor-label",
    "settlement-subdivision-label",
  ]) {
    paint(id, "symbol", "text-color", "#646674");
  }

  // Keep local detail available when the map is zoomed in.
  const localLabels = [
    ["road-number-shield", 11],
    ["road-exit-shield", 12],
    ["poi-label", 12],
  ] as const;
  for (const [id, minZoom] of localLabels) {
    const layer = map.getLayer(id);
    if (layer?.type === "symbol" && minZoom < (layer.maxzoom ?? 24)) {
      map.setLayerZoomRange(
        id,
        Math.max(layer.minzoom ?? 0, minZoom),
        layer.maxzoom ?? 24,
      );
    }
  }
}

export const mapboxRequest: RequestTransformFunction = (url) => {
  // Mapbox needs the site origin to check URL-restricted tokens.
  if (url.startsWith("https://api.mapbox.com/")) {
    return { url, referrerPolicy: "strict-origin" };
  }
  return { url };
};
