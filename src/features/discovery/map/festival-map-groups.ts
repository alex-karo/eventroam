import type mapboxgl from "mapbox-gl";
import type { FestivalGenreModel } from "./festival-genres";
import { festivalGroupLayer } from "./festival-map-layers";
import type { Rect } from "./selection-visibility";
import styles from "./festival-map.module.css";

export type FestivalGroup = {
  trigger: HTMLButtonElement;
  count: number;
  id: number;
  ring: ReturnType<FestivalGenreModel["ring"]>;
};

function groupButton(group: FestivalGroup, model: FestivalGenreModel) {
  const { count, trigger, ring } = group;
  const genres = ring.shown.map(({ slug }) => model.name(slug));
  if (ring.activeOtherNames) {
    genres.push(ring.activeOtherNames);
  }
  if (ring.overflow) {
    genres.push("Other genres");
  }
  trigger.type = "button";
  trigger.className = styles.groupMarker;
  trigger.setAttribute("role", "button");
  trigger.setAttribute(
    "aria-label",
    [`${count} festival editions`, ...genres].join(", "),
  );
  trigger.setAttribute("aria-expanded", "false");

  const dial = document.createElement("span");
  dial.className = styles.groupDial;
  dial.setAttribute("aria-hidden", "true");
  const colors = ring.colors;
  dial.style.background =
    colors.length === 1
      ? colors[0]
      : `conic-gradient(${colors
          .map(
            (color, i) =>
              `${color} ${i / colors.length}turn ${(i + 1) / colors.length}turn`,
          )
          .join(", ")})`;
  const number = document.createElement("span");
  number.className = styles.groupNumber;
  number.textContent = String(count);
  dial.append(number);
  trigger.append(dial);
  if (ring.activeOtherNames) {
    const names = document.createElement("span");
    names.className = styles.groupCaption;
    names.textContent = ring.activeOtherNames;
    names.setAttribute("aria-hidden", "true");
    trigger.append(names);
  }
}

export function mountFestivalGroups(
  map: mapboxgl.Map,
  Marker: typeof mapboxgl.Marker,
  readViewport: (element: Rect) => Rect,
  readModel: () => FestivalGenreModel | undefined,
  onOpen: (group: FestivalGroup) => void,
) {
  const markers = new Map<number, mapboxgl.Marker>();
  let dirty = true;
  const update = () => {
    dirty = true;
  };
  const clear = () => {
    for (const marker of markers.values()) {
      marker.remove();
    }
    markers.clear();
    update();
  };
  const render = () => {
    if (!dirty || !map.isSourceLoaded("editions")) {
      return;
    }
    dirty = false;
    const model = readModel();
    if (!model) {
      return;
    }
    const canvas = map.getContainer().getBoundingClientRect();
    const { left, top, right, bottom } = readViewport(canvas);
    const visible = new Set<number>();
    const features = map.queryRenderedFeatures(
      [
        [left - canvas.left, top - canvas.top],
        [right - canvas.left, bottom - canvas.top],
      ],
      { layers: [festivalGroupLayer] },
    );
    for (const { properties, geometry } of features) {
      if (!properties || geometry.type !== "Point") {
        continue;
      }
      const id: number = properties.cluster_id;
      if (visible.has(id)) {
        continue;
      }
      visible.add(id);
      if (markers.has(id)) {
        continue;
      }
      const trigger = document.createElement("button");
      const group = {
        trigger,
        id,
        count: Number(properties.point_count),
        ring: model.ring(properties),
      };
      groupButton(group, model);
      trigger.addEventListener("click", (event) => {
        event.stopPropagation();
        onOpen(group);
      });
      const coordinates = geometry.coordinates as [number, number];
      markers.set(
        id,
        new Marker({ element: trigger, occludedOpacity: 0 })
          .setLngLat(coordinates)
          .addTo(map),
      );
    }
    for (const [id, marker] of markers) {
      if (!visible.has(id)) {
        marker.remove();
        markers.delete(id);
      }
    }
  };
  const onSourceData = (event: mapboxgl.MapSourceDataEvent) => {
    if (event.sourceId === "editions") {
      update();
    }
  };
  map.on("sourcedata", onSourceData);
  map.on("move", update);
  map.on("resize", update);
  map.on("render", render);
  return {
    clear,
    remove() {
      map.off("sourcedata", onSourceData);
      map.off("move", update);
      map.off("resize", update);
      map.off("render", render);
      clear();
    },
  };
}
