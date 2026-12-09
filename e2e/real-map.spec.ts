import type { DiscoveryCatalog } from "../src/catalog/read/contracts";
import { expect, test, type Page } from "./fixtures";
import {
  collapseDevBadge,
  openEdition,
  openFilter,
} from "./discovery-controls";

const earlySummer = "/?from=2027-06-01&to=2027-07-14";
const preview = (page: Page) =>
  page.getByRole("region", { name: "Selected edition details" });
const eventMap = (page: Page) => page.getByLabel("Event map", { exact: true });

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
  await page.goto(earlySummer);
  await expect
    .poll(() => camera(page))
    .toMatchObject({ zoom: expect.any(Number) });
  const card = preview(page);
  await page
    .getByRole("button", {
      name: "Show on map: Fictional Atlantic Sounds 2027",
    })
    .click();
  await expect(card.getByRole("heading")).toHaveText(
    "Fictional Atlantic Sounds",
  );
  await expectClearSelection(page);
  const marker = (await page.getByTestId("selected-map-point").boundingBox())!;
  const selectedMap = (await eventMap(page).boundingBox())!;
  await card.getByRole("button", { name: "Close details" }).click();
  const map = (await eventMap(page).boundingBox())!;
  await expect
    .poll(
      async () =>
        (await page.locator(".mapboxgl-canvas").boundingBox())?.height,
    )
    .toBeCloseTo(map.height, 0);
  const before = await camera(page);

  await page.touchscreen.tap(
    marker.x + marker.width / 2,
    marker.y + marker.height / 2 + (map.height - selectedMap.height) / 2,
  );
  await expect(card.getByRole("heading")).toHaveText(
    "Fictional Atlantic Sounds",
  );
  await expect(
    card.getByRole("link", { name: "View festival", exact: true }),
  ).toBeInViewport();
  await expect(page.getByRole("region", { name: "List results" })).toBeHidden();
  await expectClearSelection(page);
  expect((await camera(page)).zoom).toBeCloseTo(before.zoom, 6);

  await card.getByRole("button", { name: "Expand details" }).click();
  await expectClearSelection(page);
  expect((await camera(page)).zoom).toBeCloseTo(before.zoom, 6);
  const expanded = await camera(page);
  await card.getByRole("button", { name: "Close details" }).click();
  await expect(
    page.getByRole("region", { name: "List results" }),
  ).toBeVisible();
  expect(await camera(page)).toEqual(expanded);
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
  await select.click();
  await expectClearSelection(page);
});

for (const change of ["moved", "removed"] as const) {
  test(`catalog retry updates a selected point when coordinates are ${change}`, async ({
    page,
  }) => {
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
    const retry = page.getByRole("button", { name: "Retry", exact: true });
    await expect(retry).toBeVisible();
    const followMap = page.locator('input[aria-describedby="follow-map-help"]');
    await expect(followMap).toBeDisabled();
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
    await expect(followMap).toBeEnabled();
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
  await expect(
    page.getByRole("checkbox", { name: "Follow map" }),
  ).toBeEnabled();
  await page.getByRole("checkbox", { name: "Follow map" }).uncheck();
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
  const details = await openEdition(page, "Fictional Atlantic Sounds 2027");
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
  if (info.project.name === "mobile") {
    await page.getByRole("button", { name: "Expand details" }).click();
    await expect(
      page.getByRole("button", { name: "Collapse details" }),
    ).toHaveAttribute("aria-expanded", "true");
  } else {
    const viewport = page.viewportSize()!;
    await page.setViewportSize({ ...viewport, height: viewport.height + 40 });
  }
  await expect.poll(() => renderedCamera(page)).toEqual(rendered);
  const restored = await camera(page);
  expect(restored.longitude).toBeCloseTo(saved.longitude, 5);
  expect(restored.latitude).toBeCloseTo(saved.latitude, 5);
  expect(restored.zoom).toBeCloseTo(saved.zoom, 6);
  await expect(
    page.getByRole("checkbox", { name: "Follow map", includeHidden: true }),
  ).not.toBeChecked();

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
}) => {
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
  await expect(outsideCluster).toHaveCount(1);
  const before = await camera(page);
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
  expect(await camera(page)).toEqual(selected);
  await page
    .getByRole("button", {
      name: "Show on map: Fictional Atlantic Sounds 2027",
      includeHidden: true,
    })
    .click();
  await expect(
    preview(page).getByRole("link", { name: "View festival", exact: true }),
  ).toBeVisible();
  await expectClearSelection(page);
  const beforeDetails = await camera(page);
  const details = await openEdition(page, "Fictional Atlantic Sounds 2027");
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
  await page.keyboard.press("Escape");
  const heading = page.getByRole("heading", { level: 1 });
  const area = await heading.textContent();
  const beforeGroup = await camera(page);
  await page.getByRole("button", { name: /^2 festival editions/ }).click();
  const group = page.getByRole("region", { name: "2 festival editions" });
  await expect(
    group.getByRole("button", { name: /Fictional Atlantic Sounds/ }),
  ).toBeVisible();
  expect(await camera(page)).toEqual(beforeGroup);
  await expect(heading).toHaveText(area!);
  await expect(outsideCluster).toHaveCount(1);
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
  await expect(page.locator(".mapboxgl-popup")).toContainText(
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
  await page.goto(earlySummer);
  const follow = page.getByRole("checkbox", { name: "Follow map" });
  await expect(follow).toBeEnabled();
  await expect(follow).toBeChecked();
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toContainText("in map area");
  const rows = page
    .locator("#edition-results")
    .getByRole("listitem", { includeHidden: true });
  const initial = await rows.count();
  if (info.project.name === "mobile") {
    await page.getByRole("button", { name: "Expand list" }).click();
    await expect(rows).toHaveCount(initial);
    await page.getByRole("button", { name: "Show map" }).click();
    await expect(rows).toHaveCount(initial);
  }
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
  const startX =
    info.project.name === "mobile" ? map.x + 30 : map.x + map.width - 80;
  const endX =
    info.project.name === "mobile"
      ? map.x + map.width - 30
      : map.x + map.width / 2;
  await page.mouse.move(startX, map.y + map.height / 2);
  await page.mouse.down();
  await page.mouse.move(endX, map.y + map.height / 2, { steps: 10 });
  await page.mouse.up();
  await expect(rows).toHaveCount(0);
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Close details" }).click();
  await expect(page.getByText("No events in this map area.")).toBeVisible();
  const listTop = () =>
    page
      .locator("#edition-results")
      .evaluate((list) => list.getBoundingClientRect().top);
  const top = await listTop();
  await follow.uncheck();
  await expect(rows).not.toHaveCount(0);
  await expect(heading).not.toContainText("in map area");
  expect(await listTop()).toBe(top);
  await expect(page).toHaveURL(earlySummer);
  await page.reload();
  await expect(follow).toBeEnabled();
  await expect(follow).not.toBeChecked();
  await follow.check();
  await expect(rows).toHaveCount(0);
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
const lisbon = { longitude: -9.1393, latitude: 38.7223 };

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
  await page.route("**/api/discovery", async (route) => {
    const response = await route.fetch();
    const catalog: DiscoveryCatalog = await response.json();
    const sample = catalog.summaries.find(
      ({ eventSlug, year }) =>
        eventSlug === "fictional-atlantic-sounds" && year === 2027,
    )!;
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
    await route.fulfill({
      json: {
        ...catalog,
        summaries: [
          group,
          ...genres.map((genre, index) => {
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
        ],
      },
    });
  });
  await page.goto(festivalMapYear);
  const button = page.getByRole("button", {
    name: /^11 festival editions, Electronic, Jazz, Folk, Other genres$/,
  });
  await expect(button).toBeVisible();
  const footer = page.locator("main footer");
  await expect(footer.getByText("On map: 11 · Not mapped: 0")).toBeVisible();
  const before = await camera(page);
  const legend = footer.getByRole("button", { name: "Map legend" });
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
  for (const style of ["Arts", "Classical", "Hip-hop / rap"]) {
    await expect(legendItems.filter({ hasText: style })).toBeVisible();
  }
  if (info.project.name === "desktop") {
    const toolbar = (await page
      .getByTestId("discovery-toolbar")
      .boundingBox())!;
    const dialog = (await legendDialog.boundingBox())!;
    expect(dialog.y).toBeGreaterThan(toolbar.y + toolbar.height);
  }
  const artsIcon = await legendItems
    .filter({ hasText: "Arts" })
    .locator("svg path")
    .getAttribute("d");
  if (info.project.name === "desktop") {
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
  const marker = panel.getByRole("button", {
    name: /Lisbon festival 10, Arts/,
  });
  await expect(marker).toBeVisible();
  await expect(marker.locator("svg path")).toHaveAttribute("d", artsIcon!);
  const split = panel.getByRole("button", {
    name: /Lisbon festival 04, Folk · Rock/,
  });
  await expect(split.locator("svg path")).toHaveCount(5);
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
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "11 festivals in map area",
  );
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(button).toBeFocused();
  await button.click();
  await panel
    .getByRole("button", { name: /Fictional Atlantic Sounds/ })
    .click();
  await expect(preview(page).getByRole("heading")).toHaveText(
    "Fictional Atlantic Sounds",
  );
  await expect(panel).toBeHidden();
  const flag = page.getByTestId("selected-festival-flag");
  await expect(flag).toBeVisible();
  await expect(flag).toHaveText("Fictional Atlantic Sounds3 genres");
  await expect(
    page.getByTestId("selected-map-point").locator("svg path"),
  ).toHaveCount(1);
  expect((await camera(page)).zoom).toBe(before.zoom);
  await preview(page).getByRole("button", { name: "Close details" }).click();
  await expect(flag).toHaveCount(0);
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
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "1 festival in map area",
  );
  const heading = preview(page).getByRole("heading");
  await expect(async () => {
    const map = (await eventMap(page).boundingBox())!;
    // Click the title beyond the 22 px marker target. It can sit on either side.
    for (const offset of [60, -60]) {
      await page.mouse.click(
        map.x + map.width / 2 + offset,
        map.y + map.height / 2 - 6,
      );
      if (await heading.isVisible()) {
        break;
      }
    }
    await expect(heading).toHaveText("Fictional Atlantic Sounds", {
      timeout: 500,
    });
  }).toPass({ timeout: 5_000 });
  await expect(flag).toHaveText("Fictional Atlantic SoundsAmbient");
});

test("festival groups keep identical coordinates together at maximum zoom", async ({
  page,
}, info) => {
  await startAtCamera(page, { ...lisbon, zoom: 18 });
  await page.route("**/api/discovery", async (route) => {
    const response = await route.fetch();
    const catalog: DiscoveryCatalog = await response.json();
    const sample = catalog.summaries.find(
      ({ eventSlug, year }) =>
        eventSlug === "fictional-atlantic-sounds" && year === 2027,
    )!;
    const same = {
      ...sample,
      ...lisbon,
      name: "Fictional Atlantic Sounds 2027",
      genres: ["black-metal", "doom-metal"],
      locality: "Lisbon",
    };
    await route.fulfill({
      json: {
        ...catalog,
        summaries: [
          same,
          {
            ...same,
            id: "second",
            eventName: "Same coordinates",
            genres: ["jazz"],
          },
          {
            ...same,
            id: "nearby",
            eventName: "Nearby coordinates",
            genres: ["folk"],
            longitude: lisbon.longitude + 0.00006,
          },
        ],
      },
    });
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
  const firstName = firstMarker.locator('[data-placed="true"]');
  await expect(firstName.locator("span")).toHaveText(
    "Fictional Atlantic Sounds",
  );
  await expect(firstName.locator("small")).toBeVisible();
  await expect(firstName.locator("small")).toHaveText(
    "Black Metal · Doom Metal",
  );
  await expect(firstMarker.locator("svg path")).toHaveCount(1);
  await expect(
    panel
      .getByRole("button", { name: /^Same coordinates,/ })
      .locator('[data-placed="true"] > span'),
  ).toHaveText("Same coordinates");
  if (info.project.name === "desktop") {
    const title = firstMarker
      .getByText("Fictional Atlantic Sounds", {
        exact: true,
      })
      .filter({ visible: true });
    const detail = firstMarker
      .getByText("Black Metal · Doom Metal", {
        exact: true,
      })
      .filter({ visible: true });
    await firstMarker.hover();
    await expect(title).toHaveCount(1);
    await expect(detail).toHaveCount(2);
    await page.mouse.move(0, 0);
    await panel.focus();
    await page.keyboard.press("Tab");
    await expect(firstMarker).toBeFocused();
    await expect(title).toHaveCount(1);
    await expect(detail).toHaveCount(2);
  }
  await expect(
    panel.getByRole("button", { name: /Nearby coordinates/ }),
  ).toHaveCount(0);
  await firstName.click();
  await expect(preview(page).getByRole("heading")).toHaveText(
    "Fictional Atlantic Sounds",
  );
  await expect(
    page.getByTestId("selected-map-point").locator("svg path"),
  ).toHaveCount(1);
});

test("large festival groups open a complete list", async ({ page }) => {
  await startAtCamera(page, { ...lisbon, zoom: 8 });
  await page.route("**/api/discovery", async (route) => {
    const response = await route.fetch();
    const catalog: DiscoveryCatalog = await response.json();
    const sample = catalog.summaries.find(
      ({ eventSlug, year }) =>
        eventSlug === "fictional-atlantic-sounds" && year === 2027,
    )!;
    await route.fulfill({
      json: {
        ...catalog,
        summaries: Array.from({ length: 13 }, (_, index) => ({
          ...sample,
          ...lisbon,
          id: `edition-${index}`,
          eventName: `Grouped edition ${index + 1}`,
          name: `Grouped edition ${index + 1} 2027`,
          genres: index === 12 ? ["ambient"] : ["jazz"],
          dateState: "provisional",
        })),
      },
    });
  });
  await page.goto(festivalMapYear);
  await page.getByRole("button", { name: /^13 festival editions/ }).click();
  const list = page.getByRole("region", { name: "13 festival editions" });
  await expect(list.getByRole("listitem")).toHaveCount(13);
  await expect(
    list.getByRole("button", { name: "Close festival group" }),
  ).toBeFocused();
  const last = list.getByRole("button", { name: /^Grouped edition 13/ });
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  await expect(last.locator("strong")).toHaveText("Grouped edition 13");
  await expect(last).toContainText("Tentative dates");
  await list.getByRole("combobox", { name: "Genre" }).selectOption("ambient");
  await expect(list.getByRole("listitem")).toHaveText(/Grouped edition 13/);
});

test("IT groups open on the map with topic markers and names", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      if (this.canvas.dataset.testid === "selected-festival-flag") {
        this.canvas.dataset.drawnText = `${this.canvas.dataset.drawnText ?? ""} ${text}`;
      }
      Reflect.apply(fillText, this, [text, ...args]);
    };
  });
  const helsinki = { longitude: 24.94, latitude: 60.17 };
  await startAtCamera(page, { ...helsinki, zoom: 7 });
  await page.route("**/api/discovery", async (route) => {
    const response = await route.fetch();
    const catalog: DiscoveryCatalog = await response.json();
    const sample = catalog.summaries.find(
      ({ eventSlug, year }) =>
        eventSlug === "fictional-cloud-qa" && year === 2027,
    )!;
    await route.fulfill({
      json: {
        ...catalog,
        summaries: [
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
        ],
      },
    });
  });
  await page.goto(
    "http://it.localhost:3137/?from=2027-03-01&to=2027-03-31&view=map",
  );
  await expect(
    page.getByRole("checkbox", { name: "Follow map" }),
  ).toBeEnabled();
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
  await expect(paired.locator("svg path")).toHaveCount(5);
  await expect(paired.locator('[data-placed="true"] > span')).toHaveText(
    "Fictional Cloud QA",
  );
  await expect(
    openGroup.locator('svg[aria-hidden="true"] path').first(),
  ).toHaveAttribute("d", /^M.+L.+M.+L/);
  expect((await camera(page)).zoom).toBeCloseTo(7, 5);
  await paired.click();
  await expect(preview(page).getByRole("heading")).toHaveText(
    "Fictional Cloud QA",
  );
  const selected = page.getByTestId("selected-map-point");
  await expect(selected.locator("svg path")).toHaveCount(5);
  await expect(page.getByTestId("selected-festival-flag")).toHaveAttribute(
    "data-drawn-text",
    /Testing & QA · Engineering Leadership/,
  );
});

for (const count of [12, 13]) {
  test(`an IT group of ${count} can open a list that filters by topic`, async ({
    page,
  }) => {
    if (count === 12) {
      await page.setViewportSize({ width: 320, height: 480 });
    }
    await startAtCamera(page, { longitude: 24.94, latitude: 60.17, zoom: 7 });
    await page.route("**/api/discovery", async (route) => {
      const response = await route.fetch();
      const catalog: DiscoveryCatalog = await response.json();
      const sample = catalog.summaries.find(
        ({ eventSlug, year }) =>
          eventSlug === "fictional-cloud-qa" && year === 2027,
      )!;
      await route.fulfill({
        json: {
          ...catalog,
          summaries: Array.from({ length: count }, (_, index) => ({
            ...sample,
            id: `conference-${index}`,
            eventName: `Grouped conference ${index + 1}`,
            longitude: 24.94,
            latitude: 60.17,
            topics: index === count - 1 ? ["security"] : ["testing-qa"],
          })),
        },
      });
    });
    await page.goto(
      "http://it.localhost:3137/?from=2027-03-01&to=2027-03-31&view=map",
    );
    const before = await camera(page);
    const title = `${count} conference editions`;
    await page.getByRole("button", { name: new RegExp(`^${title}`) }).click();
    const list = page.getByRole("region", { name: title });
    await expect(list.getByRole("listitem")).toHaveCount(count);
    await list
      .getByRole("combobox", { name: "Topic" })
      .selectOption("security");
    await expect(list.getByRole("listitem")).toHaveCount(1);
    await expect(list.getByRole("listitem")).toContainText(
      `Grouped conference ${count}`,
    );
    expect(await camera(page)).toEqual(before);
  });
}

test("the IT map legend scrolls on a short mobile screen", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mobile", "This checks the mobile layout.");
  await page.setViewportSize({ width: 320, height: 480 });
  await page.route("**/api/discovery", async (route) => {
    const response = await route.fetch();
    const catalog: DiscoveryCatalog = await response.json();
    const sample = catalog.summaries.find(
      ({ eventSlug, year }) =>
        eventSlug === "fictional-cloud-qa" && year === 2027,
    )!;
    await route.fulfill({
      json: {
        ...catalog,
        summaries: catalog.topics
          .filter(({ parentSlug }) => !parentSlug)
          .map(({ slug }) => ({ ...sample, id: slug, topics: [slug] })),
      },
    });
  });
  await page.goto(
    "http://it.localhost:3137/?from=2027-03-01&to=2027-03-31&view=map",
  );
  const legend = page
    .locator("main footer")
    .getByRole("button", { name: "Map legend" });
  await legend.click();
  const dialog = page.getByRole("dialog", { name: "Map legend" });
  const panel = dialog.getByRole("region", { name: "Map symbols" });
  await expect
    .poll(() =>
      panel.evaluate((element) => element.scrollHeight > element.clientHeight),
    )
    .toBe(true);
  const lastTopic = panel.getByRole("listitem").last();
  await lastTopic.scrollIntoViewIfNeeded();
  await expect(lastTopic).toBeInViewport();
  const close = dialog.getByRole("button", { name: "Close map legend" });
  await expect(close).toBeInViewport();
  await close.tap();
  await expect(dialog).toBeHidden();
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
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "1 festival in map area",
    );
    await expect(panel).toBeHidden();
    await expect(
      page.getByRole("button", { name: /^[23] festival editions/ }),
    ).toHaveCount(0);
  } finally {
    refresh.resolve();
  }
});
