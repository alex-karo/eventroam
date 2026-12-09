import type { MapSymbol } from "./map-topics";

export function symbolTransform({ offset }: MapSymbol) {
  return offset ? `translate(${offset.x} ${offset.y})` : undefined;
}

export function createMarkerSymbol(symbol: MapSymbol) {
  const namespace = "http://www.w3.org/2000/svg";
  const icon = document.createElementNS(namespace, "svg");
  icon.style.backgroundColor = symbol.color;
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("fill", "none");
  icon.setAttribute("stroke", "white");
  icon.setAttribute("stroke-width", "2");
  icon.setAttribute("stroke-linecap", "round");
  icon.setAttribute("stroke-linejoin", "round");
  icon.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(namespace, "path");
  path.setAttribute("d", symbol.path);
  const transform = symbolTransform(symbol);
  if (transform) {
    path.setAttribute("transform", transform);
  }
  icon.append(path);
  return icon;
}
