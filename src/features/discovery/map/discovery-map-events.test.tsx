// @vitest-environment jsdom
import type { ComponentProps } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { mapboxRequest } from "@/site/mapbox";
import { testFixtures } from "@/test/fixtures";
import { mapBounds } from "../model/map-area";
import { DiscoveryMap } from "./discovery-map";

const mock = vi.hoisted(() => {
  type Data = Record<string, unknown>;
  const handlers: Record<string, (event: Data) => void> = {};
  const area = { west: -10, east: 0, south: 30, north: 40 };
  let loaded = false;
  const move = (data: Data = {}) => handlers.moveend?.(data);
  const source = {
    setData: vi.fn(),
  };
  const map = {
    on: vi.fn(
      (
        event: string,
        layerOrHandler: string | ((event: Data) => void),
        handler?: (event: Data) => void,
      ) => {
        const previous = handlers[event];
        const next =
          typeof layerOrHandler === "function" ? layerOrHandler : handler!;
        handlers[event] = (data) => {
          previous?.(data);
          next(data);
        };
      },
    ),
    once: vi.fn((event: string, handler: (event: Data) => void) => {
      handlers[event] = handler;
    }),
    addSource: vi.fn(() => {
      loaded = true;
    }),
    addLayer: vi.fn(),
    addImage: vi.fn(),
    isSourceLoaded: vi.fn(() => false),
    setFilter: vi.fn(),
    off: vi.fn(),
    getSource: vi.fn(() => (loaded ? source : undefined)),
    getLayer: vi.fn(() => loaded),
    getBounds: vi.fn(() => ({
      getWest: () => area.west,
      getEast: () => area.east,
      getSouth: () => area.south,
      getNorth: () => area.north,
    })),
    getCenter: vi.fn(() => ({ lng: -5, lat: 35 })),
    getZoom: vi.fn(() => 5),
    getBearing: vi.fn(() => 0),
    getPitch: vi.fn(() => 0),
    getRenderWorldCopies: vi.fn(() => false),
    project: vi.fn(),
    unproject:
      vi.fn<(point: [number, number]) => { lng: number; lat: number }>(),
    triggerRepaint: vi.fn(),
    fitBounds: vi.fn(() => move()),
    jumpTo: vi.fn(() => move()),
    panTo: vi.fn((_coords?: [number, number], _options?: object, data?: Data) =>
      move(data),
    ),
    stop: vi.fn(),
    resize: vi.fn(() => move()),
    easeTo: vi.fn((_options, data) => move(data)),
    zoomIn: vi.fn((_options, data) => move(data)),
    zoomOut: vi.fn((_options, data) => move(data)),
    queryRenderedFeatures: vi.fn<() => object[]>(() => []),
    setPaintProperty: vi.fn(),
    remove: vi.fn(),
  };
  const overlay = {
    setLngLat: vi.fn().mockReturnThis(),
    addTo: vi.fn().mockReturnThis(),
    remove: vi.fn(),
  };
  return {
    map,
    handlers,
    area,
    reset: () => {
      for (const event of Object.keys(handlers)) {
        delete handlers[event];
      }
      loaded = false;
      Object.assign(area, { west: -10, east: 0, south: 30, north: 40 });
    },
    Map: vi.fn(function () {
      return map;
    }),
    Overlay: vi.fn(function (options?: { element?: HTMLElement }) {
      return { ...overlay, getElement: () => options?.element };
    }),
  };
});
vi.mock("mapbox-gl/esm", () => ({
  Map: mock.Map,
  Marker: mock.Overlay,
  Popup: mock.Overlay,
  supported: () => true,
}));

beforeEach(() => {
  mock.reset();
  vi.stubEnv("NEXT_PUBLIC_MAPBOX_TOKEN", "local-test-token");
  vi.stubGlobal("Path2D", class {});
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    scale: vi.fn(),
    clearRect: vi.fn(),
    save: vi.fn(),
    translate: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    restore: vi.fn(),
    getImageData: vi.fn((_x, _y, width, height) => ({ width, height })),
  } as unknown as CanvasRenderingContext2D);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(600);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

function renderMap() {
  act(() => mock.handlers.render({}));
}

type MapProps = ComponentProps<typeof DiscoveryMap>;

const narrowLayout: MapProps["layout"] = {
  readViewport: (canvas) => ({ viewport: canvas, wide: false, cardRect: null }),
  readFitLeftPadding: () => 40,
};

async function mountMap({
  summaries = [testFixtures().build.summary({ latitude: 35, longitude: -5 })],
  initialMapView = { bounds: mapBounds(summaries), mode: "filtered" },
  restoreCamera = null,
  layout = narrowLayout,
}: Partial<
  Pick<MapProps, "summaries" | "initialMapView" | "restoreCamera" | "layout">
> = {}) {
  const props = {
    summaries,
    mapTopics: { terms: [], selected: [] },
    initialMapView,
    selectedId: null,
    onSelect: vi.fn(),
    cardRef: { current: null },
    layout,
    restoreCamera,
    preserveSelectionCamera: true,
    onCameraChange: vi.fn(),
    onCameraInteraction: vi.fn(),
    followMap: true,
    onAreaChange: vi.fn(),
  };
  const view = render(<DiscoveryMap {...props} />);
  await waitFor(() => expect(mock.Map).toHaveBeenCalledTimes(1));
  expect(mock.Map).toHaveBeenCalledWith(
    expect.objectContaining({
      accessToken: "local-test-token",
      projection: "mercator",
      transformRequest: mapboxRequest,
    }),
  );
  act(() => mock.handlers["style.load"]({}));
  return { props, view };
}

async function setup(options?: Parameters<typeof mountMap>[0]) {
  const { props, view } = await mountMap(options);
  props.onAreaChange.mockClear();
  act(() => mock.handlers.load({}));
  expect(props.onAreaChange).not.toHaveBeenCalled();
  renderMap();
  expect(props.onAreaChange).toHaveBeenLastCalledWith(mock.area);
  props.onAreaChange.mockClear();
  return { props, view };
}

test("the map registers a split image for a standalone conference with two topics", async () => {
  const { build } = testFixtures();
  await setup({
    summaries: [
      build.summary({
        latitude: 35,
        longitude: -5,
        topics: ["testing-qa", "security"],
      }),
    ],
  });
  const slug = "marker-pair:testing-qa+security";
  expect(mock.map.addSource).toHaveBeenCalledWith(
    "editions",
    expect.objectContaining({
      data: expect.objectContaining({
        features: [
          expect.objectContaining({
            properties: expect.objectContaining({ markerIcon: slug }),
          }),
        ],
      }),
    }),
  );
  act(() => mock.handlers.styleimagemissing({ id: `edition-marker-${slug}` }));
  expect(mock.map.addImage.mock.calls.map(([id]) => id)).toContain(
    `edition-marker-${slug}`,
  );
});

test("a visible label takes priority over a nearby marker's hit area", async () => {
  const { props } = await setup();
  mock.map.queryRenderedFeatures.mockReturnValueOnce([
    {
      layer: { id: "point-hit-targets" },
      properties: { id: "nearby-marker" },
      geometry: { type: "Point", coordinates: [340, 140] },
    },
    {
      layer: { id: "festival-labels" },
      properties: { id: "labelled-marker" },
      geometry: { type: "Point", coordinates: [305, 140] },
    },
  ]);
  mock.map.project.withImplementation(
    ([x, y]: [number, number]) => ({ x, y }),
    () => act(() => mock.handlers.click({ point: { x: 337, y: 140 } })),
  );
  expect(props.onSelect).toHaveBeenCalledOnce();
  expect(props.onSelect).toHaveBeenCalledWith("labelled-marker");
});

function countrySummaries() {
  const { build } = testFixtures();
  return [
    build.summary({
      countryCode: "PT",
      longitude: -9,
      latitude: 38,
      topics: ["software-engineering"],
    }),
    build.summary({
      countryCode: "ES",
      longitude: 2,
      latitude: 43,
      topics: ["security"],
    }),
    build.summary({ countryCode: "DE", longitude: null, latitude: null }),
  ];
}

test("the initial selection sets the camera when the full catalog arrives first", async () => {
  const summaries = countrySummaries();
  const readFitLeftPadding = vi.fn(() => 348);
  const { props, view } = await mountMap({
    summaries: summaries.slice(0, 1),
    initialMapView: {
      bounds: mapBounds(summaries.slice(0, 1)),
      mode: "browse",
    },
    layout: { ...narrowLayout, readFitLeftPadding },
  });
  expect(mock.map.getSource()).toBeDefined();
  for (const id of [
    "edition-points",
    "festival-group-targets",
    "festival-labels",
  ]) {
    expect(mock.map.addLayer).toHaveBeenCalledWith(
      expect.objectContaining({ id }),
    );
  }
  view.rerender(<DiscoveryMap {...props} summaries={summaries} />);
  expect(mock.map.fitBounds).not.toHaveBeenCalled();

  mock.map.unproject.mockReturnValueOnce({ lng: -9, lat: 38 });
  act(() => mock.handlers.load({}));
  expect(readFitLeftPadding).toHaveBeenCalledExactlyOnceWith(800);
  expect(mock.map.fitBounds).toHaveBeenCalledExactlyOnceWith(
    [
      [-9, 38],
      [-9, 38],
    ],
    expect.objectContaining({
      padding: { left: 348, top: 100, right: 64, bottom: 80 },
    }),
  );
  expect(mock.map.unproject).toHaveBeenCalledWith([542, 310]);
  expect(mock.map.easeTo).toHaveBeenCalledExactlyOnceWith({
    zoom: 5.4,
    around: { lng: -9, lat: 38 },
    duration: 0,
  });
});

test("a restored camera takes priority over the initial selection", async () => {
  await setup({
    summaries: countrySummaries(),
    restoreCamera: { longitude: 2, latitude: 43, zoom: 8 },
  });
  expect(mock.map.jumpTo).toHaveBeenCalledExactlyOnceWith({
    center: [2, 43],
    zoom: 8,
  });
  expect(mock.map.fitBounds).not.toHaveBeenCalled();
});

test("the full catalog adds map points and keeps the initial camera", async () => {
  const all = countrySummaries();
  const initial = all.slice(0, 1);
  const { props, view } = await setup({
    summaries: initial,
  });
  expect(mock.map.addSource).toHaveBeenCalledWith(
    "editions",
    expect.objectContaining({
      data: expect.objectContaining({
        features: [expect.objectContaining({ id: initial[0].id })],
      }),
    }),
  );
  view.rerender(<DiscoveryMap {...props} summaries={all} />);
  expect(mock.map.getSource()?.setData).toHaveBeenLastCalledWith({
    type: "FeatureCollection",
    features: [
      expect.objectContaining({ id: all[0].id }),
      expect.objectContaining({ id: all[1].id }),
    ],
  });
  expect(mock.Map).toHaveBeenCalledTimes(1);
  expect(mock.map.fitBounds).toHaveBeenCalledTimes(1);
  expect(mock.map.jumpTo).not.toHaveBeenCalled();
  expect(mock.map.easeTo).not.toHaveBeenCalled();
});

test("a worldwide selection starts in the default overview", async () => {
  await setup({
    summaries: countrySummaries(),
    initialMapView: { bounds: null, mode: "browse" },
  });
  expect(mock.map.fitBounds).not.toHaveBeenCalled();
  expect(mock.Map).toHaveBeenCalledWith(
    expect.objectContaining({ zoom: 1.65 }),
  );
});

test.each([
  { wide: true, northwest: [210, 70], southeast: [744, 520] },
  { wide: false, northwest: [0, 0], southeast: [390, 600] },
])(
  "a rendered flat map reports the inner rectangle (wide=$wide)",
  async ({ wide, northwest, southeast }) => {
    const { props, view } = await setup({
      layout: {
        ...narrowLayout,
        readViewport: (canvas) => ({
          viewport: wide ? new DOMRect(230, 100, 590, 450) : canvas,
          wide,
          cardRect: null,
        }),
      },
    });
    vi.spyOn(
      view.getByLabelText("Event map"),
      "getBoundingClientRect",
    ).mockReturnValue(new DOMRect(20, 30, wide ? 800 : 390, 600));
    vi.spyOn(
      view.getByRole("group", { name: "Map controls" }),
      "getBoundingClientRect",
    ).mockReturnValue(
      wide ? new DOMRect(764, 467, 44, 80) : new DOMRect(30, 98, 40, 84),
    );
    vi.spyOn(
      view.getByRole("button", { name: "Map legend" }),
      "getBoundingClientRect",
    ).mockReturnValue(
      wide ? new DOMRect(420, 54, 44, 44) : new DOMRect(30, 190, 40, 40),
    );

    act(() => mock.handlers.moveend({ originalEvent: { type: "wheel" } }));
    expect(props.onAreaChange).not.toHaveBeenCalled();
    mock.map.getRenderWorldCopies.mockReturnValueOnce(true);
    mock.map.unproject
      .mockReturnValueOnce({ lng: 170, lat: 45 })
      .mockReturnValueOnce({ lng: 191, lat: 30 });
    renderMap();
    expect(mock.map.unproject.mock.calls).toEqual([[northwest], [southeast]]);
    expect(props.onAreaChange).toHaveBeenCalledExactlyOnceWith({
      west: 170,
      east: 191,
      south: 30,
      north: 45,
    });
  },
);

test.each([
  { bearing: 25, pitch: 0 },
  { bearing: 0, pitch: 25 },
])(
  "a rotated or tilted view keeps the full bounds ($bearing, $pitch)",
  async ({ bearing, pitch }) => {
    const { props } = await setup();
    mock.map.getRenderWorldCopies.mockReturnValueOnce(true);
    mock.map.getBearing.mockReturnValueOnce(bearing);
    if (bearing === 0) {
      mock.map.getPitch.mockReturnValueOnce(pitch);
    }
    act(() => mock.handlers.moveend({ originalEvent: { type: "mouseup" } }));
    renderMap();
    expect(mock.map.unproject).not.toHaveBeenCalled();
    expect(props.onAreaChange).toHaveBeenCalledExactlyOnceWith(mock.area);
  },
);

test("completed user movement reports the area; resize and pan events only save the camera", async () => {
  const { props } = await setup();
  act(() => mock.handlers.movestart({ originalEvent: { type: "mousedown" } }));
  expect(props.onAreaChange).not.toHaveBeenCalled();
  Object.assign(mock.area, { west: 10, east: 20 });
  act(() => mock.handlers.moveend({ originalEvent: { type: "mouseup" } }));
  renderMap();
  expect(props.onAreaChange).toHaveBeenCalledExactlyOnceWith(mock.area);
  expect(props.onCameraChange).toHaveBeenLastCalledWith(
    { longitude: -5, latitude: 35, zoom: 5 },
    true,
  );
  props.onAreaChange.mockClear();
  for (const type of ["resize", "orientationchange", "fullscreenchange"]) {
    act(() => mock.handlers.moveend({ originalEvent: { type } }));
  }
  act(() => {
    mock.map.resize();
    mock.map.panTo();
  });
  renderMap();
  expect(props.onAreaChange).not.toHaveBeenCalled();
  expect(props.onCameraChange).toHaveBeenLastCalledWith(
    { longitude: -5, latitude: 35, zoom: 5 },
    false,
  );
});

test.each([false, true])(
  "a canvas resize updates the area only on the narrow layout (wide=%s)",
  async (wide) => {
    let resizeCanvas: (() => void) | undefined;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private readonly callback: () => void) {}
        observe(element: Element) {
          if (element.getAttribute("aria-label") === "Event map") {
            resizeCanvas = this.callback;
          }
        }
        disconnect() {}
      },
    );
    const { props } = await setup({
      layout: {
        ...narrowLayout,
        readViewport: (canvas) => ({ viewport: canvas, wide, cardRect: null }),
      },
    });
    Object.assign(mock.area, { west: 10, east: 20 });
    mock.map.triggerRepaint.mockClear();
    act(() => {
      resizeCanvas?.();
      resizeCanvas?.();
    });
    expect(mock.map.resize).toHaveBeenCalledTimes(2);
    expect(props.onAreaChange).not.toHaveBeenCalled();
    renderMap();

    if (wide) {
      expect(mock.map.triggerRepaint).not.toHaveBeenCalled();
      expect(props.onAreaChange).not.toHaveBeenCalled();
    } else {
      expect(mock.map.triggerRepaint).toHaveBeenCalledOnce();
      expect(props.onAreaChange).toHaveBeenCalledExactlyOnceWith(mock.area);
    }
    expect(mock.map.fitBounds).toHaveBeenCalledOnce();
    expect(mock.map.panTo).not.toHaveBeenCalled();
  },
);

test("the pending area is reported before a selection pans the map", async () => {
  const { props, view } = await setup();
  vi.spyOn(
    view.getByLabelText("Event map"),
    "getBoundingClientRect",
  ).mockReturnValue(new DOMRect(0, 0, 800, 600));
  mock.map.project.mockReturnValueOnce({ x: -50, y: 200 });

  act(() => mock.handlers.moveend({ originalEvent: { type: "mouseup" } }));
  view.rerender(
    <DiscoveryMap
      {...props}
      selectedId={props.summaries[0].id}
      preserveSelectionCamera={false}
    />,
  );
  expect(mock.map.panTo).not.toHaveBeenCalled();

  renderMap();
  expect(props.onAreaChange).toHaveBeenCalledExactlyOnceWith(mock.area);
  expect(props.onAreaChange).toHaveBeenCalledBefore(mock.map.panTo);
  expect(mock.map.panTo).toHaveBeenCalledExactlyOnceWith(
    [-5, 35],
    { offset: [-372, -100], duration: 300 },
    { selectionPan: true },
  );
});

test("switching to a marker already in view stops the previous selection pan", async () => {
  const { build } = testFixtures();
  const first = build.summary({ id: "first", longitude: -5, latitude: 35 });
  const second = build.summary({ id: "second", longitude: -4, latitude: 35 });
  const { props, view } = await setup({ summaries: [first, second] });
  vi.spyOn(
    view.getByLabelText("Event map"),
    "getBoundingClientRect",
  ).mockReturnValue(new DOMRect(0, 0, 800, 600));
  mock.map.project.mockReturnValueOnce({ x: -50, y: 200 });
  mock.map.panTo.mockImplementationOnce((_coords, _options, data) => {
    mock.handlers.movestart(data!);
  });
  view.rerender(
    <DiscoveryMap
      {...props}
      selectedId={first.id}
      preserveSelectionCamera={false}
    />,
  );
  expect(mock.map.panTo).toHaveBeenCalledOnce();

  mock.map.project.mockReturnValueOnce({ x: 400, y: 300 });
  view.rerender(
    <DiscoveryMap
      {...props}
      selectedId={second.id}
      preserveSelectionCamera={false}
    />,
  );
  expect(mock.map.stop).toHaveBeenCalledOnce();
  expect(mock.map.panTo).toHaveBeenCalledOnce();
  expect(props.onAreaChange).not.toHaveBeenCalled();
});

test("reduced motion keeps the selected point without animating its outline", async () => {
  const { build } = testFixtures();
  const first = build.summary({ id: "first", longitude: -5, latitude: 35 });
  const second = build.summary({ id: "second", longitude: -4, latitude: 35 });
  const { props, view } = await setup({ summaries: [first, second] });
  const marker = mock.Overlay.mock.calls[0][0]!.element!;
  const animate = vi.fn();
  const motion = { matches: true };
  Object.assign(marker, { animate, getAnimations: () => [] });
  vi.stubGlobal("matchMedia", () => motion);

  view.rerender(<DiscoveryMap {...props} selectedId={first.id} />);
  expect(animate).toHaveBeenCalledOnce();

  motion.matches = false;
  view.rerender(<DiscoveryMap {...props} selectedId={second.id} />);
  expect(marker.dataset.editionId).toBe(second.id);
  expect(animate).toHaveBeenCalledOnce();
});

test("zoom controls report their areas", async () => {
  const { props, view } = await setup();
  fireEvent.click(view.getByRole("button", { name: "Zoom in" }));
  renderMap();
  fireEvent.click(view.getByRole("button", { name: "Zoom out" }));
  renderMap();
  expect(props.onAreaChange).toHaveBeenCalledTimes(2);
});

test("IT map points and group targets work when the icon canvas is unavailable", async () => {
  vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValueOnce(null);
  await setup();
  expect(mock.map.addLayer).toHaveBeenCalledWith(
    expect.objectContaining({ id: "edition-points" }),
  );
  expect(mock.map.addLayer).toHaveBeenCalledWith(
    expect.objectContaining({ id: "festival-group-targets" }),
  );
  expect(mock.map.addLayer).not.toHaveBeenCalledWith(
    expect.objectContaining({ id: "edition-icons" }),
  );
});

test("enabling follow and restoring a camera read fresh bounds without remounting the map", async () => {
  const { props, view } = await setup();
  view.rerender(<DiscoveryMap {...props} followMap={false} />);
  Object.assign(mock.area, { west: 20, east: 30 });
  view.rerender(<DiscoveryMap {...props} />);
  expect(props.onAreaChange).toHaveBeenLastCalledWith(mock.area);
  props.onAreaChange.mockClear();
  const onCameraChange = vi.fn();
  view.rerender(
    <DiscoveryMap
      {...props}
      onCameraChange={onCameraChange}
      restoreCamera={{ longitude: 25, latitude: 35, zoom: 5 }}
    />,
  );
  expect(onCameraChange).toHaveBeenCalledTimes(1);
  renderMap();
  expect(props.onAreaChange).toHaveBeenCalledExactlyOnceWith(mock.area);
  expect(mock.Map).toHaveBeenCalledTimes(1);
});

test("initial unlocated results still report an area and map failure removes it", async () => {
  const { props, view } = await setup({
    summaries: [
      testFixtures().build.summary({ latitude: null, longitude: null }),
    ],
  });
  act(() => mock.handlers.error({}));
  expect(props.onAreaChange).toHaveBeenLastCalledWith(null);
  expect(view.getByRole("status").textContent).toContain("Map could not load");
  act(() => mock.handlers.moveend({ originalEvent: { type: "wheel" } }));
  renderMap();
  expect(props.onAreaChange).toHaveBeenLastCalledWith(null);
});

test("missing map configuration reports an unavailable area", () => {
  vi.stubEnv("NEXT_PUBLIC_MAPBOX_TOKEN", "");
  const onAreaChange = vi.fn();
  render(
    <DiscoveryMap
      summaries={[]}
      mapTopics={{ terms: [], selected: [] }}
      initialMapView={{ bounds: null, mode: "browse" }}
      selectedId={null}
      onSelect={vi.fn()}
      cardRef={{ current: null }}
      layout={narrowLayout}
      restoreCamera={null}
      preserveSelectionCamera={false}
      onCameraChange={vi.fn()}
      onCameraInteraction={vi.fn()}
      followMap={true}
      onAreaChange={onAreaChange}
    />,
  );
  expect(onAreaChange).toHaveBeenCalledWith(null);
  expect(mock.Map).not.toHaveBeenCalled();
});
