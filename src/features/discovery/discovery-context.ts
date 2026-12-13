import type { MapArea } from "./model/map-area";

export type Camera = { longitude: number; latitude: number; zoom: number };
type VisitListState = {
  listLimit?: number;
  areaList?: { area: MapArea; scroll: number };
  mapAreaCleared?: boolean;
};
export type DiscoveryVisit = VisitListState & {
  rootUrl: string;
  camera: Camera | null;
  scroll: number;
  selectedId: string | null;
  followMap: boolean;
};
const stateKey = "eventroamDiscovery";
const storagePrefix = "eventroam:discovery:";

function storageKey(origin: string, token: string) {
  return `${storagePrefix}${origin}:${token}`;
}

function discoveryToken(value: unknown): string | null {
  return typeof value === "string" && /^[a-zA-Z0-9-]{1,80}$/.test(value)
    ? value
    : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isCamera(value: unknown): value is Camera {
  if (!isRecord(value)) {
    return false;
  }
  const { longitude, latitude, zoom } = value;
  return (
    isFiniteNumber(longitude) &&
    isFiniteNumber(latitude) &&
    Math.abs(latitude) <= 90 &&
    isFiniteNumber(zoom) &&
    zoom >= 0 &&
    zoom <= 24
  );
}

function readAreaList(value: unknown): VisitListState["areaList"] {
  if (!isRecord(value) || !isRecord(value.area)) {
    return undefined;
  }
  const { west, east, south, north } = value.area;
  if (
    !isFiniteNumber(west) ||
    !isFiniteNumber(east) ||
    !isFiniteNumber(south) ||
    !isFiniteNumber(north) ||
    west > east ||
    south < -90 ||
    south > north ||
    north > 90
  ) {
    return undefined;
  }
  return {
    area: { west, east, south, north },
    scroll:
      isFiniteNumber(value.scroll) && value.scroll >= 0 ? value.scroll : 0,
  };
}

function readListState(value: Record<string, unknown>): VisitListState {
  const state: VisitListState = {};
  const { listLimit } = value;
  if (
    typeof listLimit === "number" &&
    Number.isSafeInteger(listLimit) &&
    listLimit > 0
  ) {
    state.listLimit = listLimit;
  }
  const areaList = readAreaList(value.areaList);
  if (areaList) {
    state.areaList = areaList;
  }
  if (value.mapAreaCleared === true) {
    state.mapAreaCleared = true;
  }
  return state;
}

function parseVisit(value: unknown, origin: string): DiscoveryVisit | null {
  if (!isRecord(value) || typeof value.rootUrl !== "string") {
    return null;
  }
  const url = new URL(value.rootUrl, origin);
  if (url.origin !== origin || url.pathname !== "/" || url.hash) {
    return null;
  }
  const { camera, scroll, selectedId, followMap } = value;
  if (
    (camera !== null && !isCamera(camera)) ||
    !isFiniteNumber(scroll) ||
    scroll < 0 ||
    (selectedId !== null && typeof selectedId !== "string") ||
    (followMap !== undefined && typeof followMap !== "boolean")
  ) {
    return null;
  }
  return {
    rootUrl: `${url.pathname}${url.search}`,
    camera,
    scroll,
    selectedId,
    followMap: followMap ?? true,
    ...readListState(value),
  };
}

export function readVisit(token: string | null): DiscoveryVisit | null {
  if (!token) {
    return null;
  }
  try {
    const { origin } = window.location;
    const stored = sessionStorage.getItem(storageKey(origin, token));
    return stored === null ? null : parseVisit(JSON.parse(stored), origin);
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
      storageKey(window.location.origin, token),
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
