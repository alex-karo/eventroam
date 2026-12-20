import type {
  LayerSpecification,
  Map,
  PaintSpecification,
  RequestTransformFunction,
} from "mapbox-gl/esm";

const streetsStyle = "mapbox://styles/mapbox/streets-v12";
const streetsPalettes = {
  location: {
    land: "#F5F5F0",
    snow: "#E5EFF3",
    wood: "#D9E5D6",
    landcover: "#E5EBDD",
    landuseOpacity: 0.35,
    park: "#D8E5D5",
    water: "#DCEAF2",
    waterEdge: "#C2D6E1",
    depthOpacity: 0.14,
    motorway: "#D8CFC0",
    waterLabel: "#52697B",
    localLabel: "#646674",
  },
  discovery: {
    land: "#FAF6EC",
    snow: "#F2F4F2",
    wood: "#E7EBDD",
    landcover: "#F2F0E4",
    landuseOpacity: 0.14,
    park: "#E6ECD9",
    water: "#C7DFE3",
    waterEdge: "#ADCED5",
    depthOpacity: 0.03,
    motorway: "#D9D0BD",
    waterLabel: "#41626B",
    localLabel: "#60646A",
  },
};

export function mapboxStyle() {
  return process.env.NEXT_PUBLIC_MAPBOX_STYLE || streetsStyle;
}

export function applyMapboxPalette(
  map: Map,
  style: string,
  view: "location" | "discovery" = "location",
) {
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

  const palette = streetsPalettes[view];
  paint("land", "background", "background-color", palette.land);
  paint("landcover", "fill", "fill-color", [
    "match",
    ["get", "class"],
    "snow",
    palette.snow,
    "wood",
    palette.wood,
    palette.landcover,
  ]);
  paint("landuse", "fill", "fill-opacity", palette.landuseOpacity);
  paint("national-park", "fill", "fill-color", palette.park);
  paint("water", "fill", "fill-color", palette.water);
  paint("water-depth", "fill", "fill-opacity", palette.depthOpacity);
  paint("water-shadow", "fill", "fill-color", palette.waterEdge);
  paint("waterway", "line", "line-color", palette.waterEdge);
  paint("waterway-shadow", "line", "line-color", palette.waterEdge);

  for (const id of [
    "road-motorway-trunk",
    "bridge-motorway-trunk",
    "bridge-motorway-trunk-2",
    "tunnel-motorway-trunk",
  ]) {
    paint(id, "line", "line-color", palette.motorway);
  }
  for (const id of [
    "water-line-label",
    "water-point-label",
    "waterway-label",
  ]) {
    paint(id, "symbol", "text-color", palette.waterLabel);
  }
  for (const id of [
    "road-label",
    "settlement-minor-label",
    "settlement-subdivision-label",
  ]) {
    paint(id, "symbol", "text-color", palette.localLabel);
  }

  if (view === "discovery") {
    paint("hillshade", "fill", "fill-opacity", 0.13);
    paint("admin-1-boundary", "line", "line-color", "#B5B1A9");
    for (const id of ["admin-0-boundary", "admin-0-boundary-disputed"]) {
      paint(id, "line", "line-color", "#89878A");
    }
    for (const prefix of ["road", "bridge", "tunnel"]) {
      for (const suffix of [
        "minor",
        "minor-link",
        "street",
        "secondary-tertiary",
      ]) {
        paint(`${prefix}-${suffix}`, "line", "line-color", "#FCFCFA");
        paint(`${prefix}-${suffix}-case`, "line", "line-color", "#DDDEDA");
      }
      paint(`${prefix}-street-low`, "line", "line-color", "#FCFCFA");
    }
    for (const id of [
      "natural-line-label",
      "natural-point-label",
      "path-pedestrian-label",
      "poi-label",
    ]) {
      paint(id, "symbol", "text-color", palette.localLabel);
    }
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
