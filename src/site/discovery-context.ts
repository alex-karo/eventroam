import type { MapArea } from "@/features/discovery/model/map-area";

export type Camera = { longitude: number; latitude: number; zoom: number };
export type DiscoveryVisit = {
  rootUrl: string;
  camera: Camera | null;
  scroll: number;
  selectedId: string | null;
  followMap: boolean;
  listLimit?: number;
  areaList?: { area: MapArea; scroll: number };
  mapAreaCleared?: boolean;
};
const stateKey = "eventroamDiscovery";
const storagePrefix = "eventroam:discovery:";
function discoveryToken(value: unknown): string | null {
  return typeof value === "string" && /^[a-zA-Z0-9-]{1,80}$/.test(value)
    ? value
    : null;
}
export function readVisit(token: string | null): DiscoveryVisit | null {
  if (!token) {
    return null;
  }
  try {
    const value = JSON.parse(
      sessionStorage.getItem(
        `${storagePrefix}${window.location.origin}:${token}`,
      ) ?? "null",
    );
    if (!value || typeof value.rootUrl !== "string") {
      return null;
    }
    const url = new URL(value.rootUrl, window.location.origin);
    if (
      url.origin !== window.location.origin ||
      url.pathname !== "/" ||
      url.hash
    ) {
      return null;
    }
    if (
      !Number.isFinite(value.scroll) ||
      value.scroll < 0 ||
      !(value.selectedId === null || typeof value.selectedId === "string") ||
      (value.followMap !== undefined && typeof value.followMap !== "boolean")
    ) {
      return null;
    }
    const c = value.camera;
    if (
      c !== null &&
      (!c ||
        !Number.isFinite(c.longitude) ||
        !Number.isFinite(c.latitude) ||
        !Number.isFinite(c.zoom) ||
        Math.abs(c.latitude) > 90 ||
        c.zoom < 0 ||
        c.zoom > 24)
    ) {
      return null;
    }
    const area = value.areaList?.area;
    const areaScroll = value.areaList?.scroll;
    const validArea =
      area &&
      Number.isFinite(area.west) &&
      Number.isFinite(area.east) &&
      Number.isFinite(area.south) &&
      Number.isFinite(area.north) &&
      area.west <= area.east &&
      -90 <= area.south &&
      area.south <= area.north &&
      area.north <= 90;
    return {
      rootUrl: `${url.pathname}${url.search}`,
      camera: c,
      scroll: value.scroll,
      selectedId: value.selectedId,
      followMap: value.followMap ?? true,
      ...(value.mapAreaCleared === true ? { mapAreaCleared: true } : {}),
      ...(Number.isSafeInteger(value.listLimit) && value.listLimit > 0
        ? { listLimit: value.listLimit }
        : {}),
      ...(validArea
        ? {
            areaList: {
              area,
              scroll:
                Number.isFinite(areaScroll) && areaScroll >= 0 ? areaScroll : 0,
            },
          }
        : {}),
    };
  } catch {
    return null;
  }
}
export function historyVisitToken(): string | null {
  return discoveryToken(window.history.state?.[stateKey]);
}
export function newVisitToken() {
  return crypto.randomUUID();
}
export function saveVisit(token: string, visit: DiscoveryVisit) {
  try {
    sessionStorage.setItem(
      `${storagePrefix}${window.location.origin}:${token}`,
      JSON.stringify(visit),
    );
  } catch {
    /* Discovery remains usable when storage is disabled. */
  }
}
export function beginVisit() {
  const url = new URL(window.location.href);
  const token = historyVisitToken();
  const saved = readVisit(token);
  const rootUrl = `${url.pathname}${url.search}`;
  const visit = saved?.rootUrl === rootUrl ? saved : null;
  const nextToken = visit && token ? token : newVisitToken();
  window.history.replaceState(
    { ...window.history.state, [stateKey]: nextToken },
    "",
    rootUrl,
  );
  return { token: nextToken, visit };
}
