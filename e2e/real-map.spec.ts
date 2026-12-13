import type {
  DiscoveryCatalog,
  DiscoverySummary,
} from "../src/catalog/read/contracts";
import { expect, test, type Page } from "./fixtures";
import {
  collapseDevBadge,
  openEdition,
  openFilter,
  openResultList,
  swipeVertically,
} from "./discovery-controls";

const earlySummer = "/?from=2027-06-01&to=2027-07-14";
const preview = (page: Page) =>
  page.getByRole("region", { name: "Selected edition details" });
const eventMap = (page: Page) => page.getByLabel("Event map", { exact: true });
const resultList = (page: Page) =>
  page.getByRole("region", { name: "List results", includeHidden: true });
const mapLegend = (page: Page) =>
  page.getByRole("button", { name: "Map legend", exact: true });
const selectedPoint = (page: Page) => page.getByTestId("selected-map-point");

test.skip(
  process.env.E2E_REAL_MAP !== "1",
  "Needs an opt-in local Mapbox token.",
);
async function camera(page: Page) {
  return page.evaluate(
    () =>
      JSON.parse(
        sessionStorage.getItem(
          `eventroam:discovery:${location.origin}:${history.state?.eventroamDiscovery}`,
        ) ?? "null",
      )?.camera,
  );
}
async function renderedCamera(page: Page) {
  const href = await page
    .locator(
      ".mapboxgl-ctrl-attrib a[href^='https://apps.mapbox.com/feedback/']",
    )
    .getAttribute("href");
  return new URL(href!).hash.slice(2).split("/").map(Number);
}
async function expectClearSelection(page: Page) {
  await expect
    .poll(async () => {
      const marker = await page.getByTestId("selected-map-point").boundingBox();
      const map = await page
        .getByRole("region", { name: "Map results" })
        .boundingBox();
      if (
        !marker ||
        !map ||
        marker.x < map.x ||
        marker.x + marker.width > map.x + map.width ||
        marker.y < map.y ||
        marker.y + marker.height > map.y + map.height
      ) {
        return false;
      }
      for (const [locator, clearance] of [
        [preview(page), 27],
        [page.getByTestId("results-panel"), 0],
        [page.getByTestId("discovery-toolbar"), 0],
        [page.getByTestId("discovery-months"), 0],
        [mapLegend(page), 0],
        [page.getByRole("group", { name: "Map controls" }), 0],
      ] as const) {
        const panel = await locator.boundingBox();
        if (!panel) {
          continue;
        }
        const gap = Math.max(
          panel.x - marker.x - marker.width,
          marker.x - panel.x - panel.width,
          panel.y - marker.y - marker.height,
          marker.y - panel.y - panel.height,
        );
        if (gap < clearance) {
          return false;
        }
      }
      return true;
    })
    .toBe(true);
}

test("a mobile tap opens the bottom card and keeps the selected point clear", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mobile", "This checks touch selection.");
  await page.setViewportSize({ width: 390, height: 844 });
  await startAtCamera(page, { ...lisbon, zoom: 10 });
  await page.goto(earlySummer);
  await expect
    .poll(() => camera(page))
    .toMatchObject({ zoom: expect.any(Number) });
  const card = preview(page);
  const map = eventMap(page);
  const results = page.getByTestId("results-panel");
  const heading = page.getByRole("heading", { level: 1 });
  const follow = page.getByRole("checkbox", { name: "Follow map" });
  const mapAreaFilter = page.getByRole("button", {
    name: "Remove map area filter",
  });
  const showList = page.getByRole("button", {
    name: "Expand list",
    exact: true,
  });
  const showMap = page.getByRole("button", { name: "Show map", exact: true });
  const zoomIn = page.getByRole("button", { name: "Zoom in", exact: true });
  const zoomOut = page.getByRole("button", { name: "Zoom out", exact: true });
  const legend = mapLegend(page);
  const attribution = map.getByRole("button", {
    name: "Toggle attribution",
    exact: true,
  });
  await expect(map).toBeVisible();
  await expect(heading).toHaveCount(1);
  await expect(follow).toHaveCount(0);
  await expect(heading).toHaveAccessibleName(/^\d+ festivals? in map area$/);
  await expect(resultList(page)).toBeHidden();
  const mapBounds = (await map.boundingBox())!;
  const bar = (await results.boundingBox())!;
  const zoomInBounds = (await zoomIn.boundingBox())!;
  const zoomOutBounds = (await zoomOut.boundingBox())!;
  const legendBounds = (await legend.boundingBox())!;
  const filters = (await page.getByTestId("discovery-toolbar").boundingBox())!;
  expect(mapBounds.height).toBeGreaterThanOrEqual(640);
  expect(mapBounds.y).toBeGreaterThanOrEqual(filters.y + filters.height);
  expect(bar.x).toBeGreaterThan(mapBounds.x + mapBounds.width / 2);
  expect(bar.x + bar.width).toBeLessThanOrEqual(mapBounds.x + mapBounds.width);
  expect(bar.y).toBeGreaterThanOrEqual(mapBounds.y);
  await expect(mapAreaFilter).toBeHidden();
  expect(zoomInBounds.y).toBeCloseTo(bar.y, 0);
  expect(zoomOutBounds.y).toBeGreaterThanOrEqual(
    zoomInBounds.y + zoomInBounds.height,
  );
  expect(legendBounds.y).toBeGreaterThanOrEqual(
    zoomOutBounds.y + zoomOutBounds.height,
  );
  expect(zoomInBounds.x + zoomInBounds.width).toBeLessThan(bar.x);
  expect(zoomOutBounds.x).toBeCloseTo(zoomInBounds.x, 0);
  expect(legendBounds.x).toBeCloseTo(zoomInBounds.x, 0);
  const toggle = (await showList.boundingBox())!;
  const bottomGap = mapBounds.y + mapBounds.height - toggle.y - toggle.height;
  expect(Math.abs(bottomGap)).toBeLessThanOrEqual(1);
  for (const control of [
    map.getByRole("link", { name: "Mapbox homepage", exact: true }),
    attribution,
    zoomIn,
    zoomOut,
    legend,
  ]) {
    await expect(control).toBeVisible();
    const bounds = (await control.boundingBox())!;
    expect(
      toggle.x + toggle.width <= bounds.x ||
        bounds.x + bounds.width <= toggle.x ||
        toggle.y + toggle.height <= bounds.y ||
        bounds.y + bounds.height <= toggle.y,
    ).toBe(true);
  }
  await attribution.tap();
  await expect(
    map.getByRole("link", { name: /OpenStreetMap/ }),
  ).toBeInViewport();
  await attribution.tap();
  await expect(map.getByRole("link", { name: /OpenStreetMap/ })).toBeHidden();
  await openResultList(page);
  await expect(map).toBeHidden();
  expect(await map.boundingBox()).toEqual(mapBounds);
  const listBounds = (await results.boundingBox())!;
  expect(listBounds.y).toBeCloseTo(mapBounds.y, 0);
  expect(listBounds.height).toBeCloseTo(mapBounds.height, 0);
  await expect(heading).toHaveCount(1);
  await expect(heading).toHaveAccessibleName(/^\d+ festivals?$/);
  const listHeading = (await heading.boundingBox())!;
  const firstRow = (await resultList(page)
    .getByRole("listitem")
    .first()
    .boundingBox())!;
  expect(listHeading.y + listHeading.height).toBeLessThan(firstRow.y);
  await expect(mapAreaFilter).toBeVisible();
  const row = resultList(page).getByRole("button", {
    name: "Preview: Fictional Atlantic Sounds 2027",
  });
  const initial = await camera(page);
  await showMap.click();
  await expect(map).toBeVisible();
  await expect(page.locator("html:active-view-transition")).toHaveCount(0);
  await expect(resultList(page)).toBeHidden();
  await expect
    .poll(
      async () =>
        (await page.locator(".mapboxgl-canvas").boundingBox())?.height,
    )
    .toBeCloseTo(mapBounds.height, 0);
  expect(await camera(page)).toEqual(initial);
  await map.tap();
  await expect(card.getByRole("heading")).toHaveText(
    "Fictional Atlantic Sounds",
  );
  await expect(
    card.getByRole("link", { name: "Details", exact: true }),
  ).toBeInViewport();
  await expect(resultList(page)).toBeHidden();
  await expectClearSelection(page);
  expect(
    await selectedPoint(page).evaluate((marker) => {
      const icon = marker.querySelector("svg")!;
      return (
        getComputedStyle(marker, "::after").borderTopColor ===
        getComputedStyle(icon).backgroundColor
      );
    }),
  ).toBe(true);
  expect((await camera(page)).zoom).toBeCloseTo(initial.zoom, 6);

  await expect(
    card.getByRole("button", { name: "Tentative dates", exact: true }),
  ).toBeVisible();
  const classifications = card.getByRole("list", { name: "Classifications" });
  await expect(classifications.getByRole("listitem")).toHaveText([
    "Music",
    "Electronic",
    "Open-air",
  ]);
  await expect(
    card.getByRole("link", { name: "Fictional festival website" }),
  ).toBeInViewport();
  await expect(
    card.getByRole("button", { name: /^(Expand|Collapse) details$/ }),
  ).toHaveCount(0);
  const selected = await camera(page);
  await card.getByRole("button", { name: "Close details" }).click();
  await expect(resultList(page)).toBeHidden();
  await expect(map).toBeVisible();
  await expect(showList).toBeVisible();
  expect(await camera(page)).toEqual(selected);

  const marker = {
    x: mapBounds.x + mapBounds.width / 2,
    y: mapBounds.y + mapBounds.height / 2,
  };
  await page.touchscreen.tap(marker.x, marker.y);
  await expect(card.getByRole("heading")).toHaveText(
    "Fictional Atlantic Sounds",
  );
  await showList.tap();
  await expect(row).toHaveAttribute("aria-expanded", "true");
  await expect(row).toBeInViewport();
  await expect(
    card.getByRole("link", { name: "Details", exact: true }),
  ).toBeVisible();
  await showMap.click();
  await expect(map).toBeVisible();
  await expect(page.locator("html:active-view-transition")).toHaveCount(0);

  const beforeDrag = await camera(page);
  const currentUrl = page.url();
  await swipeVertically(page, map, -130);
  await expect
    .poll(async () => (await camera(page)).latitude)
    .not.toBe(beforeDrag.latitude);
  await expect(showList).toBeVisible();
  await expect(map).toBeVisible();
  await expect(resultList(page).getByRole("listitem")).toHaveCount(0);
  await expect(page).toHaveURL(currentUrl);
});

test("selecting a point covered by the results reveals it between overlays", async ({
  page,
}, info) => {
  test.skip(info.project.name === "mobile", "Needs the desktop map overlays.");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/?from=2027-01-01&to=2027-12-31");
  await expect
    .poll(() => camera(page))
    .toMatchObject({ zoom: expect.any(Number) });
  const select = page.getByRole("button", {
    name: "Show on map: Fictional Atlantic Sounds 2027",
    includeHidden: true,
  });
  await select.click();
  await expect(preview(page).getByRole("heading", { level: 2 })).toHaveText(
    "Fictional Atlantic Sounds",
  );
  await expectClearSelection(page);
  const point = page.getByTestId("selected-map-point");
  const marker = (await point.boundingBox())!;
  const results = (await page.getByTestId("results-panel").boundingBox())!;
  const controls = (await page.getByTestId("discovery-toolbar").boundingBox())!;
  const target = {
    x: results.x + results.width / 2,
    y: results.y + results.height / 2,
  };
  const delta = {
    x: target.x - marker.x - marker.width / 2,
    y: target.y - marker.y - marker.height / 2,
  };
  // Keep the drag itself on the exposed canvas, clear of the panels.
  const start = {
    x: results.x + results.width + 40 - Math.min(0, delta.x),
    y: controls.y + controls.height + 40 - Math.min(0, delta.y),
  };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + delta.x, start.y + delta.y, { steps: 10 });
  // Stop before release so map inertia does not move the point past the panel.
  await page.waitForTimeout(200);
  await page.mouse.up();
  await expect
    .poll(async () => {
      const covered = await point.boundingBox();
      return (
        covered !== null &&
        covered.x >= results.x &&
        covered.x + covered.width <= results.x + results.width &&
        covered.y >= results.y &&
        covered.y + covered.height <= results.y + results.height
      );
    })
    .toBe(true);
  await page.keyboard.press("Escape");
  await expect(point).toHaveCount(0);
  const followMap = page.getByRole("checkbox", { name: "Follow map" });
  await expect(followMap).toBeChecked();
  await expect(select).toHaveCount(0);
  await followMap.uncheck();
  await select.click();
  await expectClearSelection(page);
});

for (const change of ["moved", "removed"] as const) {
  test(`catalog retry updates a selected point when coordinates are ${change}`, async ({
    page,
  }, info) => {
    let refresh = false;
    await page.route("**/api/discovery", async (route) => {
      if (!refresh) {
        await route.fulfill({ status: 503, body: "Unavailable" });
        return;
      }
      const response = await route.fetch();
      const data = await response.json();
      await route.fulfill({
        json: {
          ...data,
          summaries: data.summaries.map((item: { eventSlug: string }) =>
            item.eventSlug === "fictional-atlantic-sounds"
              ? {
                  ...item,
                  latitude: change === "moved" ? 41.1579 : null,
                  longitude: change === "moved" ? -8.6291 : null,
                }
              : item,
          ),
        },
      });
    });
    await page.goto(earlySummer);
    await openResultList(page);
    const retry = page.getByRole("button", { name: "Retry", exact: true });
    await expect(retry).toBeVisible();
    const followMap = page.locator('input[aria-describedby="follow-map-help"]');
    if (info.project.name !== "mobile") {
      await expect(followMap).toBeDisabled();
    }
    await page
      .getByRole("button", {
        name: "Show on map: Fictional Atlantic Sounds 2027",
        includeHidden: true,
      })
      .click();
    await expect(
      page.getByRole("button", {
        name: "Show on map: Fictional Atlantic Sounds 2027",
        includeHidden: true,
      }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(preview(page).getByRole("heading", { level: 2 })).toHaveText(
      "Fictional Atlantic Sounds",
    );
    const point = page.getByTestId("selected-map-point");
    await expect(point).toBeInViewport();
    await expect
      .poll(() => camera(page))
      .toMatchObject({ zoom: expect.any(Number) });
    const before = await renderedCamera(page);
    const position = await point.getAttribute("style");
    refresh = true;
    await retry.click();
    await expect(retry).toHaveCount(0);
    if (info.project.name !== "mobile") {
      await expect(followMap).toBeEnabled();
    }
    if (change === "removed") {
      await expect(point).toHaveCount(0);
    } else {
      await expect(point).not.toHaveAttribute("style", position!);
    }
    // The new coordinates can be outside the current camera view.
    expect(await renderedCamera(page)).toEqual(before);
    await expect(preview(page).getByRole("heading", { level: 2 })).toHaveText(
      "Fictional Atlantic Sounds",
    );
  });
}
test("opening an edition tab preserves a camera panned away from the selection", async ({
  page,
}, info) => {
  await page.goto("/?from=2027-01-01&to=2027-12-31");
  await openResultList(page);
  const follow = page.getByRole("checkbox", { name: "Follow map" });
  if (info.project.name !== "mobile") {
    await expect(follow).toBeEnabled();
    await follow.uncheck();
  }
  const select = page.getByRole("button", {
    name: "Show on map: Fictional Atlantic Sounds 2027",
    includeHidden: true,
  });
  await select.click();
  await expect(
    page.getByRole("button", {
      name: "Show on map: Fictional Atlantic Sounds 2027",
      includeHidden: true,
    }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect
    .poll(() => camera(page))
    .toMatchObject({ zoom: expect.any(Number) });
  const map = await eventMap(page).boundingBox();
  const y =
    info.project.name === "mobile" ? map!.y + map!.height / 2 : map!.y + 160;
  const startX = info.project.name === "mobile" ? map!.x + 30 : map!.x + 410;
  const point = page.getByTestId("selected-map-point");
  const pointOutside = async () => {
    const marker = await point.boundingBox();
    return (
      marker !== null &&
      (marker.x >= map!.x + map!.width ||
        marker.x + marker.width <= map!.x ||
        marker.y >= map!.y + map!.height ||
        marker.y + marker.height <= map!.y)
    );
  };
  for (let attempt = 0; attempt < 3 && !(await pointOutside()); attempt++) {
    const initial = await camera(page);
    await page.mouse.move(startX, y);
    await page.mouse.down();
    await page.mouse.move(map!.x + map!.width - 30, y, { steps: 10 });
    await page.mouse.up();
    await expect.poll(() => camera(page)).not.toEqual(initial);
  }
  await expect.poll(pointOutside).toBe(true);
  const saved = await camera(page);
  const rendered = await renderedCamera(page);
  const details = await openEdition(page);
  await expect(details.getByRole("heading", { level: 1 })).toHaveText(
    "Fictional Atlantic Sounds 2027",
  );
  await details.close();
  await expect(
    page.getByRole("button", {
      name: "Show on map: Fictional Atlantic Sounds 2027",
      includeHidden: true,
    }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(point).toHaveCount(1);
  await expect.poll(() => renderedCamera(page)).toEqual(rendered);
  const viewport = page.viewportSize()!;
  await page.setViewportSize({ ...viewport, height: viewport.height + 40 });
  await expect.poll(() => renderedCamera(page)).toEqual(rendered);
  const restored = await camera(page);
  expect(restored.longitude).toBeCloseTo(saved.longitude, 5);
  expect(restored.latitude).toBeCloseTo(saved.latitude, 5);
  expect(restored.zoom).toBeCloseTo(saved.zoom, 6);
  if (info.project.name !== "mobile") {
    await expect(
      page.getByRole("checkbox", { name: "Follow map", includeHidden: true }),
    ).not.toBeChecked();
  }

  await page.keyboard.press("Escape");
  await select.click();
  await expect(
    page.getByRole("button", {
      name: "Show on map: Fictional Atlantic Sounds 2027",
      includeHidden: true,
    }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(point).toBeInViewport();
  expect((await camera(page)).zoom).toBeCloseTo(saved.zoom, 6);
});
test("clustered selection stays visible and preserves the camera when opening details", async ({
  page,
}, info) => {
  await page.route("**/api/discovery", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    await route.fulfill({
      json: {
        ...data,
        summaries: data.summaries.map(
          (item: {
            eventSlug: string;
            latitude: number | null;
            longitude: number | null;
          }) =>
            item.latitude === null ||
            item.eventSlug === "fictional-rhone-sessions"
              ? item
              : { ...item, latitude: 38.7223, longitude: -9.1393 },
        ),
      },
    });
  });
  await page.goto("/?from=2027-01-01&to=2027-12-31&view=map");
  await expect(eventMap(page).locator("canvas")).toBeVisible();
  await expect
    .poll(() => camera(page))
    .toMatchObject({ zoom: expect.any(Number) });
  const outsideCluster = page.getByRole("button", {
    name: "Show on map: Fictional Rhône Sessions 2027",
    includeHidden: true,
  });
  const heading = page.getByRole("heading", { level: 1 });
  const activeHeading = /^\d+ festivals? in map area$/;
  await expect(heading).toHaveAccessibleName(activeHeading);
  await expect(outsideCluster).toHaveCount(1);
  const before = await camera(page);
  await openResultList(page);
  await page
    .getByRole("button", {
      name: "Show on map: Fictional Atlantic Sounds 2027",
      includeHidden: true,
    })
    .click();
  await expect(
    page.getByRole("button", {
      name: "Show on map: Fictional Atlantic Sounds 2027",
      includeHidden: true,
    }),
  ).toHaveAttribute("aria-pressed", "true");
  const point = page.getByTestId("selected-map-point");
  await expect(point).toBeVisible();
  await expectClearSelection(page);
  expect((await camera(page)).zoom).toBeCloseTo(before.zoom, 6);
  const selected = await camera(page);
  await page.keyboard.press("Escape");
  await expect(resultList(page)).toBeVisible();
  expect(await camera(page)).toEqual(selected);
  await page
    .getByRole("button", {
      name: "Show on map: Fictional Atlantic Sounds 2027",
      includeHidden: true,
    })
    .click();
  await expect(
    preview(page).getByRole("link", { name: "Details", exact: true }),
  ).toBeVisible();
  await expectClearSelection(page);
  const beforeDetails = await camera(page);
  const details = await openEdition(page);
  await expect(
    details.getByLabel("Edition location map").locator("canvas"),
  ).toBeVisible();
  await details.close();
  await expect(
    page.getByRole("button", {
      name: "Show on map: Fictional Atlantic Sounds 2027",
      includeHidden: true,
    }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect
    .poll(() => camera(page))
    .toMatchObject({ zoom: beforeDetails.zoom });
  const restored = await camera(page);
  expect(restored.latitude).toBeCloseTo(beforeDetails.latitude, 5);
  expect(restored.longitude).toBeCloseTo(beforeDetails.longitude, 5);
  if (info.project.name !== "mobile") {
    await page.keyboard.press("Escape");
  } else {
    await expect(preview(page)).toBeVisible();
    await expect(resultList(page)).toBeHidden();
  }
  const beforeGroup = await camera(page);
  await page.getByRole("button", { name: /^2 festival editions/ }).click();
  await expect(preview(page)).toBeHidden();
  const group = page.getByRole("region", { name: "2 festival editions" });
  await expect(
    group.getByRole("button", { name: /Fictional Atlantic Sounds/ }),
  ).toBeVisible();
  expect(await camera(page)).toEqual(beforeGroup);
  await expect(heading).toHaveAccessibleName(activeHeading);
  await expect(outsideCluster).toHaveCount(1);
  if (info.project.name === "mobile") {
    await expect(eventMap(page)).toBeVisible();
    await expect(resultList(page)).toBeHidden();
    await openResultList(page);
    await expect(outsideCluster).toBeVisible();
  }
});

test("marker hover resumes after close and unlocated selection leaves the camera unchanged", async ({
  page,
}, info) => {
  test.skip(info.project.name === "mobile", "Hover needs a pointer.");
  await page.goto("/?from=2027-01-01&to=2027-12-31&view=map");
  await expect
    .poll(() => camera(page))
    .toMatchObject({ zoom: expect.any(Number) });
  const card = preview(page);
  await page
    .getByRole("button", {
      name: "Show on map: Fictional Atlantic Sounds 2027",
      includeHidden: true,
    })
    .click();
  await expect(
    page.getByRole("button", {
      name: "Show on map: Fictional Atlantic Sounds 2027",
      includeHidden: true,
    }),
  ).toHaveAttribute("aria-pressed", "true");
  const point = await page.getByTestId("selected-map-point").boundingBox();
  const position = {
    x: point!.x + point!.width / 2,
    y: point!.y + point!.height / 2,
  };
  await page.mouse.move(position.x, position.y);
  await expect(page.locator(".mapboxgl-popup")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.mouse.move(0, 0);
  await page.mouse.move(position.x, position.y);
  await expect(page.locator(".mapboxgl-popup strong")).toHaveText(
    "Fictional Atlantic Sounds",
  );
  await page.mouse.click(position.x, position.y);
  await expect(
    page.getByRole("button", {
      name: "Show on map: Fictional Atlantic Sounds 2027",
      includeHidden: true,
    }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".mapboxgl-popup")).toHaveCount(0);
  const before = await camera(page);
  await page.getByRole("checkbox", { name: "Follow map" }).uncheck();
  await page
    .getByRole("button", { name: "Select Fictional Field Days 2027" })
    .click();
  await expect(card.getByRole("heading")).toHaveText("Fictional Field Days");
  await expect(page.getByTestId("selected-map-point")).toHaveCount(0);
  expect(await camera(page)).toEqual(before);
});

test("follow mode keeps layout changes stable and an empty area can recover with the same filters", async ({
  page,
}, info) => {
  test.skip(info.project.name === "mobile", "Follow map is a desktop control.");
  await page.goto(earlySummer);
  const follow = page.getByRole("checkbox", { name: "Follow map" });
  await expect(follow).toBeEnabled();
  await expect(follow).toBeChecked();
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveAccessibleName(
    /^[1-9]\d* festivals? in map area$/,
  );
  const rows = page
    .locator("#edition-results")
    .getByRole("listitem", { includeHidden: true });
  const initial = await rows.count();
  expect(initial).toBeGreaterThan(0);
  await page
    .getByRole("button", {
      name: "Show on map: Fictional Atlantic Sounds 2027",
    })
    .click();
  const card = preview(page);
  await expect(card.getByRole("heading")).toHaveText(
    "Fictional Atlantic Sounds",
  );
  await expect(rows).toHaveCount(initial);
  for (let i = 0; i < 8; i++) {
    const before = await camera(page);
    await page.getByRole("button", { name: "Zoom in", exact: true }).click();
    await expect.poll(() => camera(page)).not.toEqual(before);
  }
  const map = (await eventMap(page).boundingBox())!;
  const startX = map.x + map.width - 80;
  const endX = map.x + map.width / 2;
  await page.mouse.move(startX, map.y + map.height / 2);
  await page.mouse.down();
  await page.mouse.move(endX, map.y + map.height / 2, { steps: 10 });
  await page.mouse.up();
  await expect(rows).toHaveCount(0);
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Close details" }).click();
  await expect(page.getByText("No events in this map area.")).toBeVisible();
  await expect(heading).toHaveAccessibleName("0 festivals in map area");
  const listTop = () =>
    page
      .locator("#edition-results")
      .evaluate((list) => list.getBoundingClientRect().top);
  const top = await listTop();
  await follow.uncheck();
  await expect(rows).not.toHaveCount(0);
  await expect(heading).toHaveAccessibleName(/^[1-9]\d* festivals?$/);
  expect(await listTop()).toBe(top);
  await expect(page).toHaveURL(earlySummer);
  await page.reload();
  await expect(follow).toBeEnabled();
  await expect(follow).not.toBeChecked();
  await follow.check();
  await expect(rows).toHaveCount(0);
  await openResultList(page);
  await expect(page.getByText("No events in this map area.")).toBeVisible();
});

test("mobile List uses the map area and lets users remove it", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "mobile",
    "This checks the mobile area list.",
  );
  await startAtCamera(page, { ...lisbon, zoom: 10 });
  await page.goto(earlySummer);
  const map = eventMap(page);
  const heading = page.getByRole("heading", { level: 1 });
  const names = page.getByTestId("result-name");
  const removeArea = page.getByRole("button", {
    name: "Remove map area filter",
  });
  const showMap = page.getByRole("button", { name: "Show map", exact: true });
  const showAll = page.getByRole("button", { name: "Show all", exact: true });
  const allNames = ["Fictional Atlantic Sounds", "Fictional Field Days"];
  await expect(heading).toHaveAccessibleName("1 festival in map area");
  const initial = await camera(page);

  await openResultList(page);
  await expect(heading).toHaveAccessibleName("1 festival");
  await expect(names).toHaveText([allNames[0]]);
  await removeArea.click();
  await expect(heading).toHaveAccessibleName("2 festivals");
  await expect(names).toHaveText(allNames);
  await expect(heading).toBeFocused();
  await page.goBack();
  await expect(removeArea).toBeVisible();
  await expect(names).toHaveText([allNames[0]]);
  await page.goForward();
  await expect(names).toHaveText(allNames);
  await showMap.click();
  await expect(heading).toHaveAccessibleName("1 festival in map area");
  expect(await camera(page)).toEqual(initial);
  await openResultList(page);
  await expect(names).toHaveText(allNames);
  await expect(removeArea).toBeHidden();
  await page.goBack();
  await page.goBack();
  await page.goBack();
  await expect(removeArea).toBeVisible();

  const row = resultList(page).getByRole("button", {
    name: "Preview: Fictional Atlantic Sounds 2027",
  });
  await row.click();
  await expect(row).toHaveAttribute("aria-expanded", "true");
  await expect(map).toBeHidden();
  await row.click();
  await expect(row).toHaveAttribute("aria-expanded", "false");
  await expect(removeArea).toBeVisible();
  await expect(heading).toHaveAccessibleName("1 festival");
  await expect(names).toHaveText([allNames[0]]);

  await showMap.click();
  await expect(map).toBeVisible();
  await expect(page.locator("html:active-view-transition")).toHaveCount(0);
  const emptyArea = page.getByRole("heading", {
    name: "0 festivals in map area",
    exact: true,
  });
  for (let swipe = 0; swipe < 5 && !(await emptyArea.isVisible()); swipe++) {
    const before = await camera(page);
    await swipeVertically(page, map, -250);
    await expect
      .poll(async () => (await camera(page)).latitude)
      .not.toBe(before.latitude);
  }
  await expect(emptyArea).toBeVisible();
  await expect(page).toHaveURL(earlySummer);
  await openResultList(page);
  await expect(heading).toHaveAccessibleName("0 festivals in map area");
  await expect(page.getByText("No events in this map area.")).toBeVisible();
  await showAll.click();
  await expect(heading).toHaveAccessibleName("2 festivals");
  await expect(names).toHaveText(allNames);

  await showMap.click();
  const beforeZoom = await camera(page);
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect
    .poll(async () => (await camera(page)).zoom)
    .toBeGreaterThan(beforeZoom.zoom);
  await openResultList(page);
  await expect(showAll).toBeVisible();
  await expect(names).toHaveCount(0);
});

test.describe("with the analytics banner", () => {
  test.use({ showAnalyticsBanner: true });

  test("the banner leaves map attribution and zoom controls visible", async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === "mobile",
      "Checks the desktop map layout.",
    );
    await page.setViewportSize({ width: 880, height: 800 });
    await page.goto("/");
    const banner = page.getByRole("complementary", {
      name: "Analytics choice",
    });
    const attribution = eventMap(page).locator(".mapboxgl-ctrl-attrib");
    await expect(banner).toBeVisible();
    await expect(attribution).toBeVisible();
    for (const control of [
      attribution,
      eventMap(page).locator(".mapboxgl-ctrl-logo"),
      page.getByRole("button", { name: "Zoom out" }),
    ]) {
      await expect
        .poll(async () => {
          const bounds = await control.boundingBox();
          return (
            bounds &&
            bounds.y + bounds.height <= (await banner.boundingBox())!.y
          );
        })
        .toBe(true);
    }
    await page.getByRole("button", { name: "Zoom out" }).click();
  });

  test("the selected point stays clear of the detail card", async ({
    page,
  }) => {
    await page.goto("/?from=2027-01-01&to=2027-12-31");
    const banner = page.getByRole("complementary", {
      name: "Analytics choice",
    });
    await expect(banner).toBeVisible();
    await openResultList(page);
    await page
      .getByRole("button", {
        name: "Show on map: Fictional Atlantic Sounds 2027",
        includeHidden: true,
      })
      .click();
    await expect(
      page.getByRole("button", {
        name: "Show on map: Fictional Atlantic Sounds 2027",
        includeHidden: true,
      }),
    ).toHaveAttribute("aria-pressed", "true");
    await expectClearSelection(page);
    await collapseDevBadge(page);
    await banner.getByRole("button", { name: "Disable analytics" }).click();
    await expect(banner).toHaveCount(0);
    await expectClearSelection(page);
  });
});

const festivalMapYear = "/?from=2027-01-01&to=2027-12-31&view=map";
const itMapMarch =
  "http://it.localhost:3137/?from=2027-03-01&to=2027-03-31&view=map";
const lisbon = { longitude: -9.1393, latitude: 38.7223 };
const helsinki = { longitude: 24.94, latitude: 60.17 };

async function replaceMapEditions(
  page: Page,
  sampleSlug: string,
  editions: (sample: DiscoverySummary) => DiscoverySummary[],
) {
  await page.route("**/api/discovery", async (route) => {
    const response = await route.fetch();
    const catalog: DiscoveryCatalog = await response.json();
    const sample = catalog.summaries.find(
      ({ eventSlug, year }) => eventSlug === sampleSlug && year === 2027,
    );
    if (!sample) {
      throw new Error(`Missing 2027 map fixture: ${sampleSlug}`);
    }
    await route.fulfill({
      json: { ...catalog, summaries: editions(sample) },
    });
  });
}

async function startAtCamera(
  page: Page,
  initial: typeof lisbon & { zoom: number },
) {
  await page.addInitScript((camera) => {
    const token = "real-map-test";
    history.replaceState({ ...history.state, eventroamDiscovery: token }, "");
    sessionStorage.setItem(
      `eventroam:discovery:${location.origin}:${token}`,
      JSON.stringify({
        rootUrl: location.pathname + location.search,
        camera,
        scroll: 0,
        selectedId: null,
        followMap: true,
      }),
    );
  }, initial);
}

test("an eleven-edition festival group opens labelled map markers", async ({
  page,
}, info) => {
  await startAtCamera(page, { ...lisbon, zoom: 8 });
  await replaceMapEditions(page, "fictional-atlantic-sounds", (sample) => {
    const group = {
      ...sample,
      ...lisbon,
      locality: "Lisbon",
      genres: ["deep-house", "jazz", "ambient"],
    };
    const genres = [
      "jazz",
      "jazz",
      "folk",
      "folk",
      "electronic",
      "electronic",
      "rock",
      "classical",
      "hip-hop-rap",
      "",
    ];
    return [
      group,
      ...genres.map((genre, index): DiscoverySummary => {
        const topics = genre ? ["music"] : ["arts"];
        const memberGenres = genre ? [genre] : [];
        if (index === 3) {
          topics.push("arts");
          memberGenres.push("rock");
        }
        return {
          ...group,
          id: `group-${index}`,
          eventName: `Lisbon festival ${String(index + 1).padStart(2, "0")}`,
          startsOn: "2027-08-20",
          endsOn: "2027-08-22",
          dateState: "provisional",
          topics,
          genres: memberGenres,
        };
      }),
    ];
  });
  await page.goto(festivalMapYear);
  const button = page.getByRole("button", {
    name: /^11 festival editions, Electronic, Jazz, Folk, Other genres$/,
  });
  await expect(button).toBeVisible();
  await expect(page.getByTestId("result-name")).toHaveCount(11);
  await expect(
    page.getByRole("contentinfo", { includeHidden: true }),
  ).toHaveCount(0);
  const before = await camera(page);
  const legend = mapLegend(page);
  await expect(legend).toBeVisible();
  await expect(legend).toHaveText("");
  const legendDialog = page.getByRole("dialog", { name: "Map legend" });
  await expect(legendDialog).toBeHidden();
  await legend.click();
  const closeLegend = legendDialog.getByRole("button", {
    name: "Close map legend",
  });
  await expect(closeLegend).toBeFocused();
  await expect(
    legendDialog.getByText("Ring colors show which genres are present."),
  ).toBeVisible();
  const legendItems = legendDialog.getByRole("listitem");
  for (const style of ["Arts", "Classical", "Hip-hop / rap", "Reggae"]) {
    await expect(legendItems.filter({ hasText: style })).toBeVisible();
  }
  if (info.project.name === "desktop") {
    const toolbar = (await page
      .getByTestId("discovery-toolbar")
      .boundingBox())!;
    const dialog = (await legendDialog.boundingBox())!;
    expect(dialog.y).toBeGreaterThan(toolbar.y + toolbar.height);
    await page.keyboard.press("Escape");
  } else {
    await closeLegend.tap();
  }
  await expect(legendDialog).toBeHidden();
  await expect(legend).toBeFocused();
  expect(await camera(page)).toEqual(before);
  if (info.project.name === "mobile") {
    await button.tap();
  } else {
    await button.focus();
    await page.keyboard.press("Enter");
  }
  const panel = page.getByRole("region", { name: "11 festival editions" });
  await expect(
    panel.getByRole("button", { name: /Lisbon festival 10, Arts/ }),
  ).toBeVisible();
  await expect(
    panel.getByRole("button", { name: /Lisbon festival 04, Folk · Rock/ }),
  ).toBeVisible();
  await expect(panel.getByRole("button")).toHaveCount(11);
  await expect(panel.getByRole("listitem")).toHaveCount(0);
  if (info.project.name === "desktop") {
    await expect(panel).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(
      panel.getByRole("button", { name: /Fictional Atlantic Sounds/ }),
    ).toBeFocused();
  }
  const mapArea = (await eventMap(page).boundingBox())!;
  for (const target of await panel.getByRole("button").all()) {
    const bounds = (await target.boundingBox())!;
    expect(bounds.x).toBeGreaterThan(mapArea.x);
    expect(bounds.x + bounds.width).toBeLessThan(mapArea.x + mapArea.width);
    expect(bounds.y).toBeGreaterThan(mapArea.y);
    expect(bounds.y + bounds.height).toBeLessThan(mapArea.y + mapArea.height);
  }
  expect(await camera(page)).toEqual(before);
  await expect(page).toHaveURL(festivalMapYear);
  await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName(
    "11 festivals in map area",
  );
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(button).toBeFocused();
  if (info.project.name === "mobile") {
    await openResultList(page);
    const column = page.locator("#edition-results");
    const scrollTop = () => column.evaluate((list) => list.scrollTop);
    await column.getByRole("listitem").last().scrollIntoViewIfNeeded();
    const scroll = await scrollTop();
    expect(scroll).toBeGreaterThan(0);
    await page.getByRole("button", { name: "Show map", exact: true }).click();
    await expect(button).toBeVisible();
    expect(await camera(page)).toEqual(before);
    await openResultList(page);
    await expect.poll(scrollTop).toBe(scroll);
    await page.getByRole("button", { name: "Show map", exact: true }).click();
  }
  await button.click();
  await panel
    .getByRole("button", { name: /Fictional Atlantic Sounds/ })
    .click();
  await expect(preview(page).getByRole("heading")).toHaveText(
    "Fictional Atlantic Sounds",
  );
  await expect(panel).toBeHidden();
  const point = selectedPoint(page);
  await expect(point.locator("svg")).toBeVisible();
  await expect(point).toHaveText("");
  expect((await camera(page)).zoom).toBe(before.zoom);
  await preview(page).getByRole("button", { name: "Close details" }).click();
  await expect(point).toHaveCount(0);
  await button.click();
  await openFilter(page, "Music");
  await page.getByRole("checkbox", { name: "Electronic", exact: true }).check();
  await page.getByRole("checkbox", { name: "Ambient", exact: true }).check();
  await page.getByRole("button", { name: /^Show 3 events$/ }).click();
  await expect(panel).toBeHidden();
  const filtered = page.getByRole("button", {
    name: "3 festival editions, Electronic, Jazz, Ambient, Other genres",
  });
  await filtered.click();
  await expect(
    page
      .getByRole("region", { name: "3 festival editions" })
      .getByRole("button"),
  ).toHaveCount(3);
  await page.keyboard.press("Escape");
  await openFilter(page, "Music");
  await page
    .getByRole("checkbox", { name: "Electronic", exact: true })
    .uncheck();
  await page.getByRole("button", { name: /^Show 1 event$/ }).click();
  await expect(filtered).toHaveCount(0);
  await expect(page.getByTestId("result-name")).toHaveText([
    "Fictional Atlantic Sounds",
  ]);
  if (info.project.name === "mobile") {
    await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName(
      "1 festival in map area",
    );
  }
  const list = await openResultList(page);
  if (info.project.name === "mobile") {
    const row = list.getByRole("button", {
      name: "Preview: Fictional Atlantic Sounds 2027",
    });
    await row.click();
    await expect(row).toHaveAttribute("aria-expanded", "true");
    await expect(
      preview(page).getByRole("link", { name: "Details", exact: true }),
    ).toBeVisible();
    await expect(eventMap(page)).toBeHidden();
    return;
  }
  await list
    .getByRole("button", {
      name: "Show on map: Fictional Atlantic Sounds 2027",
    })
    .click();
  await expect(preview(page).getByRole("heading")).toHaveText(
    "Fictional Atlantic Sounds",
  );
  await expect(point.locator("svg")).toBeVisible();
  await expect(point).toHaveText("");
});

test("festival groups keep identical coordinates together at maximum zoom", async ({
  page,
}, info) => {
  await startAtCamera(page, { ...lisbon, zoom: 18 });
  await replaceMapEditions(page, "fictional-atlantic-sounds", (sample) => {
    const same = {
      ...sample,
      ...lisbon,
      name: "Fictional Atlantic Sounds 2027",
      genres: ["black-metal", "doom-metal"],
      locality: "Lisbon",
    };
    return [
      same,
      {
        ...same,
        id: "second",
        eventName: "Same coordinates",
        name: null,
        genres: ["jazz"],
      },
      {
        ...same,
        id: "nearby",
        eventName: "Nearby coordinates",
        genres: ["folk"],
        longitude: lisbon.longitude + 0.00006,
      },
    ];
  });
  await page.goto(festivalMapYear);
  const group = page.getByRole("button", { name: /^3 festival editions/ });
  await group.click();
  await expect(
    page
      .getByRole("region", { name: "3 festival editions" })
      .getByRole("button"),
  ).toHaveCount(3);
  const zoomIn = page.getByRole("button", { name: "Zoom in" });
  await page.keyboard.press("Escape");
  for (let zoom = 19; zoom <= 22; zoom++) {
    await zoomIn.click();
    await expect
      .poll(async () => (await camera(page)).zoom)
      .toBeCloseTo(zoom, 5);
  }
  await expect(group).toHaveCount(0);
  await page.getByRole("button", { name: /^2 festival editions/ }).click();
  const panel = page.getByRole("region", { name: "2 festival editions" });
  await expect(panel.getByRole("button")).toHaveCount(2);
  const firstMarker = panel.getByRole("button", {
    name: /^Fictional Atlantic Sounds,/,
  });
  const firstName = firstMarker.getByText("Fictional Atlantic Sounds", {
    exact: true,
  });
  const genres = "Black Metal · Doom Metal";
  await expect(firstName).toBeVisible();
  await expect(
    firstMarker.getByText(`10 Jun · ${genres}`, { exact: true }),
  ).toBeVisible();
  await expect(
    panel
      .getByRole("button", { name: /^Same coordinates,/ })
      .getByText("Same coordinates", { exact: true })
      .filter({ visible: true }),
  ).toBeVisible();
  if (info.project.name === "desktop") {
    const date = firstMarker.getByText("10–12 Jun 2027", { exact: true });
    const caption = date.locator("..");
    await firstMarker.hover();
    await expect(caption).toBeVisible();
    await expect(caption).toContainText("Fictional Atlantic Sounds 2027");
    await expect(caption).toContainText(genres);
    const otherMarker = panel.getByRole("button", {
      name: /^Same coordinates,/,
    });
    await otherMarker.hover();
    await expect(otherMarker.locator("strong")).toHaveText("Same coordinates");
    await expect(otherMarker.locator("strong")).toBeVisible();
    await zoomIn.hover();
    await expect(caption).toBeHidden();
    await panel.focus();
    await page.keyboard.press("Tab");
    await expect(firstMarker).toBeFocused();
    await expect(caption).toBeVisible();
  }
  await expect(
    panel.getByRole("button", { name: /Nearby coordinates/ }),
  ).toHaveCount(0);
  await firstName.click();
  await expect(preview(page).getByRole("heading")).toHaveText(
    "Fictional Atlantic Sounds",
  );
});

test("large festival groups cycle through map markers", async ({ page }) => {
  const count = 33;
  await startAtCamera(page, { ...lisbon, zoom: 8 });
  await replaceMapEditions(page, "fictional-atlantic-sounds", (sample) =>
    Array.from({ length: count }, (_, index) => ({
      ...sample,
      ...lisbon,
      id: `edition-${index}`,
      eventName: `Grouped edition ${index + 1}`,
    })),
  );
  await page.goto(festivalMapYear);
  const before = await camera(page);
  const title = `${count} festival editions`;
  await page.getByRole("button", { name: new RegExp(`^${title}`) }).click();
  const group = page.getByRole("region", { name: title });
  const first = group.getByRole("button", { name: /^Grouped edition 1,/ });
  const marker33 = group.getByRole("button", {
    name: new RegExp(`^Grouped edition ${count},`),
  });
  const marker9 = group.getByRole("button", { name: /^Grouped edition 9,/ });
  const next = group.getByRole("button", { name: /^Show group markers/ });
  const wrap = group.getByRole("button", {
    name: new RegExp(`^Show group markers 1–\\d+ of ${count}$`),
  });
  await expect(first).toBeVisible();
  await expect(group.getByRole("list")).toHaveCount(0);
  await expect(marker33).toHaveCount(0);
  await expect(marker9).toHaveCount(0);
  let sawMarker33 = false;
  let sawMarker9 = false;
  for (
    let visited = 1;
    visited < count && !(await wrap.isVisible());
    visited++
  ) {
    await next.click();
    await expect(first).toBeHidden();
    sawMarker33 ||= await marker33.isVisible();
    sawMarker9 ||= await marker9.isVisible();
  }
  expect(sawMarker33).toBe(true);
  expect(sawMarker9).toBe(true);
  await expect(wrap).toBeVisible();
  await wrap.click();
  await expect(first).toBeVisible();
  expect(await camera(page)).toEqual(before);
});

test("IT groups open on the map with topic markers and names", async ({
  page,
}, info) => {
  await startAtCamera(page, { ...helsinki, zoom: 7 });
  await replaceMapEditions(page, "fictional-cloud-qa", (sample) => [
    {
      ...sample,
      ...helsinki,
      topics: ["testing-qa", "engineering-leadership"],
    },
    {
      ...sample,
      ...helsinki,
      id: "nearby",
      eventName: "Nearby Security Conference",
      topics: ["security"],
    },
    {
      ...sample,
      id: "unlocated",
      eventName: "Unlocated Conference",
      latitude: null,
      longitude: null,
    },
  ]);
  await page.goto(itMapMarch);
  if (info.project.name !== "mobile") {
    await expect(
      page.getByRole("checkbox", { name: "Follow map" }),
    ).toBeEnabled();
  }
  await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName(
    "2 conferences in map area",
  );
  const group = page.getByRole("button", {
    name: "2 conference editions, Engineering Leadership, Security, Testing & QA",
  });
  await group.click();
  const openGroup = page.getByRole("region", {
    name: "2 conference editions",
  });
  await expect(openGroup.getByRole("button")).toHaveCount(2);
  const paired = openGroup.getByRole("button", {
    name: /^Fictional Cloud QA, Testing & QA · Engineering Leadership/,
  });
  await expect(
    paired.getByText("Fictional Cloud QA", { exact: true }).filter({
      visible: true,
    }),
  ).toBeVisible();
  expect((await camera(page)).zoom).toBeCloseTo(7, 5);
  await paired.click();
  await expect(preview(page).getByRole("heading")).toHaveText(
    "Fictional Cloud QA",
  );
  const point = selectedPoint(page);
  await expect(point.locator("svg")).toBeVisible();
  await expect(point).toHaveText("");
  const price = preview(page).getByText("€240.00", { exact: true });
  await price.scrollIntoViewIfNeeded();
  await expect(price).toBeInViewport();
  if (info.project.name === "mobile") {
    await expectClearSelection(page);
    await expect(
      preview(page).getByText("Example Hall, Helsinki, Finland"),
    ).toBeVisible();
    const languages = preview(page).getByText("English, Finnish", {
      exact: true,
    });
    await languages.scrollIntoViewIfNeeded();
    await expect(languages).toBeInViewport();
    await expect(
      preview(page).getByRole("link", { name: "Details", exact: true }),
    ).toBeInViewport();
    await preview(page).getByRole("button", { name: "Close details" }).click();
    const list = await openResultList(page);
    await expect(list.getByRole("listitem")).toHaveCount(2);
    await page.getByRole("button", { name: "Remove map area filter" }).click();
    await expect(list.getByRole("listitem")).toHaveCount(3);
    await expect(list.getByText("Unlocated Conference")).toBeVisible();
  }
});

test("an IT group uses map markers on a short screen", async ({ page }) => {
  const count = 12;
  await page.setViewportSize({ width: 320, height: 480 });
  await startAtCamera(page, { ...helsinki, zoom: 7 });
  await replaceMapEditions(page, "fictional-cloud-qa", (sample) =>
    Array.from({ length: count }, (_, index) => ({
      ...sample,
      ...helsinki,
      id: `conference-${index}`,
      eventName: `Grouped conference ${index + 1}`,
      topics: index === count - 1 ? ["security"] : ["testing-qa"],
    })),
  );
  await page.goto(itMapMarch);
  const before = await camera(page);
  const title = `${count} conference editions`;
  await page.getByRole("button", { name: new RegExp(`^${title}`) }).click();
  const group = page.getByRole("region", { name: title });
  await expect(
    group.getByRole("button", { name: /^Grouped conference 1,/ }),
  ).toBeInViewport();
  await expect(group.getByRole("list")).toHaveCount(0);
  expect(await camera(page)).toEqual(before);
});

test("the IT map legend scrolls on a short mobile screen", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mobile", "This checks the mobile layout.");
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto(itMapMarch);
  const legend = mapLegend(page);
  await expect(legend).toBeVisible();
  await expect(legend).toHaveText("");
  const map = (await eventMap(page).boundingBox())!;
  const trigger = (await legend.boundingBox())!;
  expect(trigger.x).toBeGreaterThanOrEqual(map.x);
  expect(trigger.y).toBeGreaterThanOrEqual(map.y);
  expect(trigger.x + trigger.width).toBeLessThan(map.x + map.width / 2);
  const zoomOut = (await page
    .getByRole("button", { name: "Zoom out", exact: true })
    .boundingBox())!;
  expect(trigger.x).toBeCloseTo(zoomOut.x, 0);
  expect(trigger.y).toBeGreaterThanOrEqual(zoomOut.y + zoomOut.height);
  await legend.click();
  const dialog = page.getByRole("dialog", { name: "Map legend" });
  const panel = dialog.getByRole("region", { name: "Map symbols" });
  const lastTopic = panel.getByRole("listitem").last();
  await lastTopic.scrollIntoViewIfNeeded();
  await expect(lastTopic).toBeInViewport();
  const close = dialog.getByRole("button", { name: "Close map legend" });
  await expect(close).toBeInViewport();
  await close.tap();
  await expect(dialog).toBeHidden();
  await expect(legend).toBeFocused();
});

test("refreshing the staged catalog closes a group with replaced members", async ({
  page,
}) => {
  await startAtCamera(page, { longitude: 0, latitude: 42, zoom: 1.75 });
  const refresh = Promise.withResolvers<void>();
  await page.route("**/api/discovery", async (route) => {
    await refresh.promise;
    const response = await route.fetch();
    const catalog: DiscoveryCatalog = await response.json();
    await route.fulfill({
      json: {
        ...catalog,
        summaries: catalog.summaries.filter(
          ({ eventSlug, year }) =>
            eventSlug === "fictional-atlantic-sounds" && year === 2027,
        ),
      },
    });
  });
  try {
    await page.goto(festivalMapYear);
    await page.getByRole("button", { name: /^[23] festival editions/ }).click();
    const panel = page.getByRole("region", { name: /^[23] festival editions/ });
    await expect(
      panel.getByRole("button", { name: /Fictional Rhône Sessions/ }),
    ).toBeVisible();
    refresh.resolve();
    await expect(page.getByTestId("result-name")).toHaveText([
      "Fictional Atlantic Sounds",
    ]);
    await expect(panel).toBeHidden();
    await expect(
      page.getByRole("button", { name: /^[23] festival editions/ }),
    ).toHaveCount(0);
  } finally {
    refresh.resolve();
  }
});
