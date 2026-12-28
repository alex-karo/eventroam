// @vitest-environment jsdom
import { useEffect, type ComponentProps } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { testFixtures } from "@/test/fixtures";
import { parseFilters } from "./model/discovery";
import type { DiscoveryMap } from "./map/discovery-map";
import type { MapArea } from "./model/map-area";
import { historyVisitToken, readVisit } from "./discovery-context";
import { Discovery } from "./discovery";

const mock = vi.hoisted(() => ({
  props: null as ComponentProps<typeof DiscoveryMap> | null,
  area: null as MapArea | null,
}));
vi.mock("./map/discovery-map", () => ({
  DiscoveryMap: function MapStub(props: ComponentProps<typeof DiscoveryMap>) {
    mock.props = props;
    const { onAreaChange, restoreCamera } = props;
    useEffect(() => {
      onAreaChange(mock.area);
    }, [onAreaChange, restoreCamera]);
    return <div aria-label="Map stub" />;
  },
}));
beforeEach(() => {
  sessionStorage.clear();
  window.history.replaceState({}, "", "/");
  mock.props = null;
  mock.area = { west: -10, east: -9, south: 38, north: 39 };
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
    setTimeout(() => callback(0), 0),
  );
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  for (const name of ["show", "showModal", "close"] as const) {
    Object.defineProperty(HTMLDialogElement.prototype, name, {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = name !== "close";
      },
    });
  }
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function setup(earlierCount = 0) {
  const { build } = testFixtures();
  const rows = [
    build.summary({
      id: "lisbon",
      eventName: "Lisbon Festival",
      countryCode: "PT",
      latitude: 38.7,
      longitude: -9.1,
      topics: ["wine"],
      formats: ["openair"],
    }),
    build.summary({
      id: "porto",
      eventName: "Porto Festival",
      countryCode: "PT",
      latitude: 41,
      longitude: -8.6,
      formats: ["indoor"],
    }),
    build.summary({
      id: "unlocated",
      eventName: "Unlocated Festival",
      countryCode: "PT",
      latitude: null,
      longitude: null,
    }),
    build.summary({
      id: "spain",
      eventName: "Spanish Gathering",
      countryCode: "ES",
      latitude: 38.7,
      longitude: -9.1,
      formats: ["openair"],
    }),
    ...Array.from({ length: earlierCount }, (_, index) =>
      build.summary({
        id: `earlier-${index}`,
        eventName: `Earlier Festival ${index}`,
        latitude: 38.7,
        longitude: -9.1,
      }),
    ),
  ];
  const catalog = {
    summaries: rows,
    genres: [],
    topics: [
      { slug: "food-and-drink", name: "Food & drink", parentSlug: null },
      { slug: "wine", name: "Wine", parentSlug: "food-and-drink" },
    ],
    formats: [
      { slug: "indoor", name: "Indoor", parentSlug: null },
      {
        slug: "mixed-indoor-outdoor",
        name: "Mixed indoor/outdoor",
        parentSlug: null,
      },
      { slug: "openair", name: "Open-air", parentSlug: null },
    ],
  };
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) =>
      url === "/api/discovery"
        ? Promise.resolve(Response.json(catalog))
        : new Promise<Response>(() => {}),
    ),
  );
  const props = {
    apexHref: "/about",
    scope: "festivals" as const,
    catalogHref: "/",
    initialCatalog: catalog,
    initialFilters: parseFilters(
      new URLSearchParams(window.location.search),
      catalog,
    ),
    initialError: null,
    initialNow: "2026-11-17T12:00:00Z",
    initialView: "map" as const,
    initialMapView: { bounds: null, mode: "browse" as const },
  };
  const view = render(<Discovery {...props} />);
  await waitFor(() => expect(mock.props).not.toBeNull());
  if (window.matchMedia("(max-width: 740px)").matches) {
    await waitFor(() =>
      expect(view.getByRole("heading", { level: 1 }).textContent).toBe(
        "2 festivals in map area",
      ),
    );
  } else {
    await waitFor(() =>
      expect(
        view
          .getByRole("checkbox", { name: "Follow map" })
          .hasAttribute("disabled"),
      ).toBe(mock.area === null),
    );
  }
  return { view, rows, props };
}

test("the initial map fit reads the results width at the current breakpoint", async () => {
  const { view } = await setup();
  const root = view.container.firstElementChild as HTMLElement;
  root.style.setProperty("--results-width", "300px");
  const { readFitLeftPadding } = mock.props!.layout;

  expect(readFitLeftPadding(800)).toBe(40);

  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  expect(readFitLeftPadding(800)).toBe(348);

  root.style.setProperty("--results-width", "360px");
  expect(readFitLeftPadding(800)).toBe(400);
});

test("the desktop map viewport leaves room for the visible discovery panels", async () => {
  const { view } = await setup();
  const panels = [
    ["results-panel", new DOMRect(30, 66, 200, 465)],
    ["discovery-toolbar", new DOMRect(237, 40, 575, 60)],
    ["discovery-months", new DOMRect(120, 550, 690, 45)],
  ] as const;
  for (const [id, rect] of panels) {
    vi.spyOn(view.getByTestId(id), "getBoundingClientRect").mockReturnValue(
      rect,
    );
  }
  const canvas = new DOMRect(20, 30, 800, 600);
  const { readViewport } = mock.props!.layout;
  expect(readViewport(canvas).viewport).toBe(canvas);

  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  expect(readViewport(canvas).viewport).toEqual({
    left: 230,
    right: 820,
    top: 100,
    bottom: 550,
  });
});

test("the default area limits rows and pending counts while the map keeps all filter results", async () => {
  window.history.replaceState({}, "", "/?country=PT&place=Lisbon");
  const { view, rows } = await setup();
  const heading = view.getByRole("heading", { level: 1 });
  expect(heading.textContent).toBe("2 festivals in map area");
  expect(
    view.getByRole("button", { name: /^Show on map: Spanish Gathering/ }),
  ).toBeTruthy();
  expect(
    view.queryByRole("button", { name: /^Show on map: Porto Festival/ }),
  ).toBeNull();
  expect(
    view.queryByRole("button", { name: /^Select Unlocated Festival/ }),
  ).toBeNull();
  expect(new Set(mock.props!.summaries)).toEqual(new Set(rows));
  const checkbox = view.getByRole("checkbox", {
    name: "Follow map",
  }) as HTMLInputElement;
  expect(checkbox.checked).toBe(true);
  expect(checkbox.getAttribute("aria-describedby")).toBe("follow-map-help");
  expect(
    view.getByText(/Turn off to include events without map locations/),
  ).toBeTruthy();
  fireEvent.click(view.getByRole("button", { name: "More" }));
  expect(view.getByRole("button", { name: "Show 2 events" })).toBeTruthy();
  fireEvent.click(view.getByRole("button", { name: "Cancel" }));
  fireEvent.click(checkbox);
  expect(heading.textContent).toBe("4 festivals");
  expect(
    view.getByRole("button", { name: /^Select Unlocated Festival/ }),
  ).toBeTruthy();
  expect(window.location.search).toBe("");
  expect(new Set(mock.props!.summaries)).toEqual(new Set(rows));
});

test("applying a parent topic previews and retains an edition with its child topic", async () => {
  mock.area = null;
  const { view, rows } = await setup();
  fireEvent.click(view.getByRole("button", { name: "Topic" }));
  const panel = within(view.getByRole("dialog", { name: "Filters" }));
  fireEvent.click(panel.getByRole("checkbox", { name: "Food & drink" }));
  fireEvent.click(panel.getByRole("button", { name: "Show 1 event" }));
  expect(new URLSearchParams(window.location.search).get("topic")).toBe(
    "food-and-drink",
  );
  expect(
    view.getByRole("button", { name: "Topic: Food & drink" }),
  ).toBeTruthy();
  expect(view.getByRole("heading", { level: 1 }).textContent).not.toContain(
    "in map area",
  );
  expect(
    view.getByRole("button", { name: /^Show on map: Lisbon Festival/ }),
  ).toBeTruthy();
  expect(
    view.queryByRole("button", { name: /^Show on map: Porto Festival/ }),
  ).toBeNull();
  expect(mock.props!.summaries).toEqual([rows[0]]);
});

test("More matches either selected format and keeps other filters active", async () => {
  window.history.replaceState({}, "", "/?q=festival");
  mock.area = null;
  const { view, rows } = await setup();
  fireEvent.click(view.getByRole("button", { name: "More" }));
  const panel = within(view.getByRole("dialog", { name: "Filters" }));
  const format = within(panel.getByRole("group", { name: "Format" }));
  expect(
    format.getByRole("checkbox", { name: "Mixed indoor/outdoor" }),
  ).toBeTruthy();
  fireEvent.click(format.getByRole("checkbox", { name: "Open-air" }));
  fireEvent.click(format.getByRole("checkbox", { name: "Indoor" }));
  fireEvent.click(panel.getByRole("button", { name: "Show 2 events" }));

  const params = new URLSearchParams(window.location.search);
  expect(params.getAll("format")).toEqual(["indoor", "openair"]);
  expect(params.get("q")).toBe("festival");
  expect(mock.props!.summaries).toEqual(rows.slice(0, 2));
  const more = view.getByRole("button", { name: "More: Indoor, Open-air" });
  expect(within(more).getByText("· 1", { exact: true })).toBeTruthy();

  fireEvent.click(more);
  const reopened = within(view.getByRole("dialog", { name: "Filters" }));
  for (const name of ["Indoor", "Open-air"]) {
    const choice = reopened.getByRole<HTMLInputElement>("checkbox", { name });
    expect(choice.checked).toBe(true);
    fireEvent.click(choice);
  }
  fireEvent.click(reopened.getByRole("button", { name: "Show 3 events" }));
  expect(new URLSearchParams(window.location.search).has("format")).toBe(false);
  expect(mock.props!.summaries).toEqual(rows.slice(0, 3));
});

test.each(["visible", "hidden"] as const)(
  "closing a filter after changing groups restores focus when the original opener is %s",
  async (openerVisibility) => {
    const { view } = await setup();
    const toolbar = within(
      view.getByRole("group", { name: "Discovery filters" }),
    );
    const topic = toolbar.getByRole("button", { name: "Topic" });
    const music = toolbar.getByRole("button", { name: "Music" });
    const unrelated = document.createElement("button");
    unrelated.setAttribute("aria-label", "Music");
    unrelated.setAttribute("aria-controls", "filter-panel");
    view.container.prepend(unrelated);
    if (openerVisibility === "visible") {
      vi.spyOn(topic, "getClientRects").mockReturnValue({
        length: 1,
      } as DOMRectList);
    }

    fireEvent.click(topic);
    const panel = within(view.getByRole("dialog", { name: "Filters" }));
    expect(document.activeElement).toBe(
      panel.getByRole("button", { name: "Clear" }),
    );
    fireEvent.click(panel.getByRole("button", { name: "Music" }));
    const genreSearch = panel.getByRole("searchbox", { name: "Search genres" });
    expect(document.activeElement).toBe(genreSearch);
    topic.hidden = openerVisibility === "hidden";

    fireEvent.keyDown(genreSearch, { key: "Escape" });
    expect(view.queryByRole("dialog", { name: "Filters" })).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        openerVisibility === "visible" ? topic : music,
      ),
    );
  },
);

test("an empty area uses the heading switch for recovery and normal filter-empty results retain reset", async () => {
  const { view } = await setup();
  act(() =>
    mock.props!.onAreaChange({ west: 10, east: 20, south: 0, north: 10 }),
  );
  expect(view.getByText("No events in this map area.")).toBeTruthy();
  expect(view.queryByRole("button", { name: "Suggest an event" })).toBeNull();
  expect(view.queryByRole("button", { name: "Clear all filters" })).toBeNull();
  fireEvent.click(view.getByRole("checkbox", { name: "Follow map" }));
  expect(view.getByRole("heading", { level: 1 }).textContent).not.toContain(
    "in map area",
  );
  expect(window.location.search).toBe("");
  fireEvent.change(
    view.getByRole("textbox", { name: "Search festival names" }),
    { target: { value: "missing" } },
  );
  fireEvent.submit(view.getByRole("search"));
  expect(view.getByText("No events match these filters.")).toBeTruthy();
  expect(view.getByRole("button", { name: "Suggest an event" })).toBeTruthy();
  expect(view.getByRole("button", { name: "Clear all filters" })).toBeTruthy();
});

test("mobile List uses the map area until removed and reapplies it after user movement", async () => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(max-width: 740px)",
    addEventListener() {},
    removeEventListener() {},
  }));
  const { view } = await setup();
  const porto = { name: /^Preview: Porto Festival/ };
  const lisbon = { name: /^Preview: Lisbon Festival/ };
  const unlocated = { name: /^Preview: Unlocated Festival/ };
  const mapAreaFilter = { name: "Remove map area filter" };
  const showList = () =>
    fireEvent.click(view.getByRole("button", { name: "Expand list" }));
  const showMap = () =>
    fireEvent.click(view.getByRole("button", { name: "Show map" }));

  showList();
  expect(new URLSearchParams(window.location.search).get("view")).toBe("list");
  expect(view.getByRole("button", lisbon)).toBeTruthy();
  expect(view.queryByRole("button", porto)).toBeNull();
  expect(view.queryByRole("button", unlocated)).toBeNull();

  act(() =>
    mock.props!.onAreaChange({ west: -9, east: -8, south: 40, north: 42 }),
  );
  expect(view.getByRole("button", lisbon)).toBeTruthy();
  expect(view.queryByRole("button", porto)).toBeNull();

  fireEvent.click(view.getByRole("button", mapAreaFilter));
  expect(view.getByRole("button", porto)).toBeTruthy();
  expect(view.getByRole("button", unlocated)).toBeTruthy();
  expect(view.queryByRole("button", mapAreaFilter)).toBeNull();

  showMap();
  act(() =>
    mock.props!.onCameraChange(
      { longitude: -8.6, latitude: 41, zoom: 7 },
      false,
    ),
  );
  showList();
  expect(view.getByRole("button", unlocated)).toBeTruthy();

  showMap();
  act(() =>
    mock.props!.onCameraChange(
      { longitude: -8.6, latitude: 41, zoom: 8 },
      true,
    ),
  );
  showList();
  expect(view.getByRole("button", mapAreaFilter)).toBeTruthy();
  expect(view.getByRole("button", porto)).toBeTruthy();
  expect(view.queryByRole("button", lisbon)).toBeNull();
});

test("mobile preview stays inside its list row and leaves the mode switch available", async () => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(max-width: 740px)",
    addEventListener() {},
    removeEventListener() {},
  }));
  const { view } = await setup();
  fireEvent.click(view.getByRole("button", { name: "Expand list" }));
  const row = view.getByRole("button", { name: /^Preview: Lisbon Festival/ });
  const card = { name: "Selected edition details" };
  fireEvent.click(row);
  expect(row.getAttribute("aria-expanded")).toBe("true");
  expect(row.parentElement?.contains(view.getByRole("region", card))).toBe(
    true,
  );
  expect(view.queryByRole("button", { name: "Close details" })).toBeNull();
  expect(mock.props!.preserveSelectionCamera).toBe(true);

  fireEvent.click(row);
  expect(row.getAttribute("aria-expanded")).toBe("false");
  expect(view.queryByRole("region", card)).toBeNull();

  fireEvent.click(row);
  fireEvent.click(view.getByRole("button", { name: "Show map" }));
  expect(view.queryByRole("region", card)).toBeNull();
  act(() => mock.props!.onSelect("lisbon"));
  expect(view.getByRole("region", card)).toBeTruthy();
  expect(view.getByRole("button", { name: "Close details" })).toBeTruthy();
  fireEvent.click(view.getByRole("button", { name: "Expand list" }));
  const reopened = view.getByRole("button", {
    name: /^Preview: Lisbon Festival/,
  });
  expect(reopened.getAttribute("aria-expanded")).toBe("true");
  expect(reopened.parentElement?.contains(view.getByRole("region", card))).toBe(
    true,
  );
  expect(view.getByRole("button", { name: "Show map" })).toBeTruthy();
});

test("selecting a map event reveals and selects its row beyond the first page", async () => {
  const { view } = await setup(42);
  const row = { name: /^Show on map: Lisbon Festival/ };
  expect(view.queryByRole("button", row)).toBeNull();
  expect(view.getByRole("button", { name: "Show more" })).toBeTruthy();

  act(() => mock.props!.onSelect("lisbon"));

  expect(view.getByRole("button", row).getAttribute("aria-pressed")).toBe(
    "true",
  );
  expect(view.queryByRole("button", { name: "Show more" })).toBeNull();
  expect(
    (view.getByRole("checkbox", { name: "Follow map" }) as HTMLInputElement)
      .checked,
  ).toBe(true);
});

test("choosing a lower row keeps it in place when the previous preview closes", async () => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(max-width: 740px)",
    addEventListener() {},
    removeEventListener() {},
  }));
  const { view } = await setup();
  fireEvent.click(view.getByRole("button", { name: "Expand list" }));
  const list = view.getByRole("region", { name: "List results" });
  const [first, next] = within(list).getAllByRole("button", {
    name: /^Preview:/,
  });
  const column = view.container.querySelector<HTMLElement>("#edition-results")!;
  fireEvent.click(first);
  column.scrollTop = 300;
  column.scrollBy = (options?: ScrollToOptions | number, y: number = 0) => {
    column.scrollTop += typeof options === "number" ? y : (options?.top ?? 0);
  };
  vi.spyOn(next, "getBoundingClientRect").mockImplementation(() => {
    const previousPreviewHeight =
      first.getAttribute("aria-expanded") === "true" ? 150 : 0;
    return new DOMRect(0, 400 + previousPreviewHeight - column.scrollTop);
  });
  const top = next.getBoundingClientRect().top;

  fireEvent.click(next);

  expect(first.getAttribute("aria-expanded")).toBe("false");
  expect(next.getAttribute("aria-expanded")).toBe("true");
  expect(next.getBoundingClientRect().top).toBe(top);
});

test("a list selection stays open outside the area and closes back to List mode", async () => {
  const { view } = await setup();
  fireEvent.click(view.getByRole("button", { name: "Expand list" }));
  expect(view.getByRole("heading", { level: 1 }).textContent).toContain(
    "in map area",
  );
  fireEvent.click(
    view.getByRole("button", { name: /^Show on map: Lisbon Festival/ }),
  );
  expect(
    view.getByRole("region", { name: "Selected edition details" }),
  ).toBeTruthy();
  act(() =>
    mock.props!.onAreaChange({ west: -9, east: -8, south: 40, north: 42 }),
  );
  expect(
    view.queryByRole("button", { name: /^Show on map: Lisbon Festival/ }),
  ).toBeNull();
  expect(
    view.getByRole("region", { name: "Selected edition details" }),
  ).toBeTruthy();
  expect(mock.props!.selectedId).toBe("lisbon");
  fireEvent.click(view.getByRole("button", { name: "Close details" }));
  expect(
    view.queryByRole("region", { name: "Selected edition details" }),
  ).toBeNull();
  expect(view.getByRole("button", { name: "Show map" })).toBeTruthy();
  expect(new URLSearchParams(window.location.search).get("view")).toBe("list");
});

test("visit restoration keeps the follow setting and uses the restored map area", async () => {
  const { view, props } = await setup();
  const token = historyVisitToken()!;
  fireEvent.click(view.getByRole("checkbox", { name: "Follow map" }));
  act(() =>
    mock.props!.onCameraChange(
      { longitude: -8.5, latitude: 41, zoom: 8 },
      true,
    ),
  );
  expect(readVisit(token)?.followMap).toBe(false);
  view.unmount();
  mock.area = { west: -9, east: -8, south: 40, north: 42 };
  const restored = render(<Discovery {...props} />);
  await waitFor(() =>
    expect(
      (
        restored.getByRole("checkbox", {
          name: "Follow map",
        }) as HTMLInputElement
      ).checked,
    ).toBe(false),
  );
  expect(mock.props!.restoreCamera).toEqual({
    longitude: -8.5,
    latitude: 41,
    zoom: 8,
  });
  expect(restored.getByRole("heading", { level: 1 }).textContent).not.toContain(
    "in map area",
  );
  expect(
    restored.getByRole("button", { name: /^Show on map: Lisbon Festival/ }),
  ).toBeTruthy();
  fireEvent.click(restored.getByRole("checkbox", { name: "Follow map" }));
  expect(restored.getByRole("heading", { level: 1 }).textContent).toContain(
    "in map area",
  );
  expect(
    restored.getByRole("button", { name: /^Show on map: Porto Festival/ }),
  ).toBeTruthy();
  expect(
    restored.queryByRole("button", { name: /^Show on map: Lisbon Festival/ }),
  ).toBeNull();
});

test("an unavailable map keeps all rows and the follow preference", async () => {
  mock.area = null;
  const { view } = await setup();
  const checkbox = view.getByRole("checkbox", {
    name: "Follow map",
  }) as HTMLInputElement;
  expect(checkbox.checked).toBe(true);
  expect(checkbox.disabled).toBe(true);
  expect(
    view.getByRole("button", { name: /^Select Unlocated Festival/ }),
  ).toBeTruthy();
  act(() =>
    mock.props!.onAreaChange({ west: -10, east: -9, south: 38, north: 39 }),
  );
  expect(checkbox.disabled).toBe(false);
  expect(
    view.queryByRole("button", { name: /^Select Unlocated Festival/ }),
  ).toBeNull();
  act(() => mock.props!.onAreaChange(null));
  expect(
    view.getByRole("button", { name: /^Select Unlocated Festival/ }),
  ).toBeTruthy();
  expect(checkbox.checked).toBe(true);
});
