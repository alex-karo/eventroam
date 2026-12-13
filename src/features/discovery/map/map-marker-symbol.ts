export type MapSymbol = {
  slug: string;
  color: string;
  path: string;
  fill?: string;
  strokeWidth?: number;
  offset?: { x: number; y: number };
};

export type MapMarker =
  MapSymbol | { slug: string; color: string; pair: [MapSymbol, MapSymbol] };

const pairPrefix = "marker-pair:";

export function combineSymbols(first: MapSymbol, second: MapSymbol): MapMarker {
  if (first.slug === second.slug) {
    return first;
  }
  return {
    slug: `${pairPrefix}${first.slug}+${second.slug}`,
    color: "#57596b",
    pair: [first, second],
  };
}

export function markerPairSlugs(slug: string): string[] {
  return slug.startsWith(pairPrefix)
    ? slug.slice(pairPrefix.length).split("+")
    : [];
}

type MarkerPath = {
  path: string;
  fill?: string;
  strokeWidth?: number;
  offset?: { x: number; y: number };
  scale?: number;
};

export function markerArtwork(marker: MapMarker): {
  size: number;
  paths: MarkerPath[];
} {
  if (!("pair" in marker)) {
    return { size: 24, paths: [marker] };
  }
  const [left, right] = marker.pair;
  const scale = 0.425;
  return {
    size: 26,
    paths: [
      { path: "M13 0a13 13 0 0 0 0 26Z", fill: left.color },
      { path: "M13 0a13 13 0 0 1 0 26Z", fill: right.color },
      { path: "M12.5 0h1v26h-1Z", fill: "#fff" },
      ...marker.pair.map(({ path, fill, offset, strokeWidth }, index) => ({
        path,
        fill,
        strokeWidth: strokeWidth ?? 2.4,
        offset: {
          x: (index === 0 ? 2 : 13.8) + (offset?.x ?? 0) * scale,
          y: 7.9 + (offset?.y ?? 0) * scale,
        },
        scale,
      })),
    ],
  };
}

export function symbolTransform({ offset, scale }: MarkerPath) {
  if (!offset) {
    return undefined;
  }
  const translation = `translate(${offset.x} ${offset.y})`;
  return scale ? `${translation} scale(${scale})` : translation;
}

export function createMarkerSymbol(marker: MapMarker) {
  const { size, paths } = markerArtwork(marker);
  const namespace = "http://www.w3.org/2000/svg";
  const icon = document.createElementNS(namespace, "svg");
  if ("pair" in marker) {
    icon.style.padding = "0";
  } else {
    icon.style.backgroundColor = marker.color;
  }
  icon.setAttribute("viewBox", `0 0 ${size} ${size}`);
  icon.setAttribute("fill", "none");
  icon.setAttribute("stroke", "white");
  icon.setAttribute("stroke-width", "2");
  icon.setAttribute("stroke-linecap", "round");
  icon.setAttribute("stroke-linejoin", "round");
  icon.setAttribute("aria-hidden", "true");
  for (const shape of paths) {
    const path = document.createElementNS(namespace, "path");
    path.setAttribute("d", shape.path);
    if (shape.fill) {
      path.setAttribute("fill", shape.fill);
      path.setAttribute("stroke", "none");
    }
    if (shape.strokeWidth) {
      path.setAttribute("stroke-width", String(shape.strokeWidth));
    }
    const transform = symbolTransform(shape);
    if (transform) {
      path.setAttribute("transform", transform);
    }
    icon.append(path);
  }
  return icon;
}
