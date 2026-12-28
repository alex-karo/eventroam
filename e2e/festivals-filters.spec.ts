import {
  openFilter,
  filterOpener,
  clearFilters,
  openNameSearch,
  openResultList,
} from "./discovery-controls";
import { expect, test, type Page, type TestInfo } from "./fixtures";

const year = "/?from=2027-01-01&to=2027-12-31";
const yearList = `${year}&view=list`;
const list = (page: Page) => page.getByRole("region", { name: "List results" });
const allFestivals = [
  "Fictional Atlantic Sounds",
  "Fictional Field Days",
  "Fictional Mediterranean Nights",
  "Fictional Rhône Sessions",
];
const nearbyMonthButtons = (page: Page) =>
  page
    .getByRole("group", { name: "Nearby months" })
    .getByRole("button", { name: / \d{4}$/ });

test("filter count badges fit a 320px viewport", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const params = new URLSearchParams({
    topic: "reenactment",
    durationMin: "1",
    size: "lt-1000",
  });
  for (const genre of [
    "afrobeat",
    "afrobeats",
    "ambient",
    "blues",
    "classical",
    "country",
    "dancehall",
    "deep-house",
    "disco",
    "techno",
  ]) {
    params.append("genre", genre);
  }
  await page.goto(`/?${params}`);
  await expect(filterOpener(page, "Topic")).toHaveAccessibleName(
    "Topic: Historical reenactment",
  );
  await expect(filterOpener(page, "Topic")).toHaveText(/Topic\s*· 1/);
  await expect(filterOpener(page, "Music")).toHaveText(/Music\s*· 10/);
  await expect(filterOpener(page, "More")).toHaveText(/More\s*· 2/);
  const fits = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    return (
      document.documentElement.scrollWidth === width &&
      [
        ...document.querySelectorAll(
          '[aria-label="Nearby months"] button:not([aria-label]), [aria-label="Discovery filters"] button',
        ),
      ].every((button) => {
        const bounds = button.getBoundingClientRect();
        return bounds.left >= 0 && bounds.right <= width;
      })
    );
  });
  expect(fits).toBe(true);
  await openFilter(page, "Music");
  await expect(
    page.locator(
      '[data-filter-group]:not([hidden]) [aria-label^="Selected "] button',
    ),
  ).toHaveCount(10);
});

async function expectNames(page: Page, names: string[]) {
  await expect(page.getByTestId("result-name")).toHaveText(names);
}

async function expectNoResults(page: Page) {
  await expect(list(page).getByTestId("result-name")).toHaveCount(0);
  await expect(
    list(page).getByText("No events match these filters."),
  ).toBeVisible();
}

async function expectViews(page: Page, testInfo: TestInfo, empty = false) {
  await expect(list(page)).toBeVisible();
  const map = page.getByRole("region", { name: "Map results" });
  const toggle = page.locator('[aria-controls="edition-results"]');
  if (testInfo.project.name === "mobile") {
    await expect(map).toBeHidden();
    await expect(toggle).toHaveAccessibleName("Show map");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await toggle.click();
    await expect(toggle).toHaveAccessibleName("Expand list");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(map).toBeVisible();
    if (empty) {
      await expectNoResults(page);
    } else {
      await expect(list(page)).toBeHidden();
    }
    await openResultList(page);
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(map).toBeHidden();
  } else {
    await expect(map).toBeVisible();
    await expect(toggle).toBeHidden();
  }
}

async function openMore(page: Page) {
  await openFilter(page, "More");
}

test("direct date ranges include overlap and history but exclude cancellations", async ({
  page,
}, testInfo) => {
  await page.goto("/?from=2025-07-02&to=2025-07-02&view=list");
  await expectNames(page, ["Fictional Field Days"]);
  await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName(
    "1 festival",
  );
  await expect(
    list(page).getByRole("button", {
      name:
        testInfo.project.name === "mobile"
          ? "Preview: Fictional Field Days 2025"
          : "Select Fictional Field Days 2025",
    }),
  ).toContainText("Not mapped");
  await expectViews(page, testInfo);

  await list(page)
    .getByRole("link", { name: "Details for Fictional Field Days 2025" })
    .click();
  await expect(page).toHaveURL(/\/events\/fictional-field-days\/2025$/);

  await page.goto("/?from=2026-07-02&to=2026-07-02&view=list");
  await expectNoResults(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName(
    "0 festivals",
  );

  await page.goto("/?from=2027-07-02&to=2027-07-02&view=list");
  await expectNames(page, ["Fictional Field Days"]);
  await expect(list(page).getByText("Tentative dates")).toBeVisible();
});

test("combined date, genre and name filters survive reload and view switch", async ({
  page,
}, testInfo) => {
  const mobile = testInfo.project.name === "mobile";
  await page.goto(yearList);
  await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName(
    "4 festivals",
  );
  await openFilter(page, "More");
  await page.getByLabel("From", { exact: true }).fill("2027-06-01");
  await page.getByLabel("To", { exact: true }).fill("2027-07-31");
  await page.getByRole("button", { name: /^Show \d+ events?$/ }).click();
  await expectNames(page, [
    "Fictional Atlantic Sounds",
    "Fictional Field Days",
    "Fictional Mediterranean Nights",
  ]);

  await openFilter(page, "Music");
  await page.getByRole("checkbox", { name: "Electronic", exact: true }).check();
  await page.getByRole("button", { name: /^Show \d+ events?$/ }).click();
  await expectNames(page, ["Fictional Atlantic Sounds"]);

  if (mobile) {
    await expect(page.getByRole("search")).toBeHidden();
  }
  const search = await openNameSearch(page);
  const searchInput = search.getByRole("textbox", {
    name: "Search festival names",
  });
  const searchButton = search.getByRole("button", {
    name: "Search festival names",
  });
  const closeSearch = page.getByRole("button", { name: "Close search" });
  if (mobile) {
    await expect(searchInput).toBeFocused();
    const menu = page.getByRole("button", { name: "Site menu", exact: true });
    await expect(menu).toBeInViewport({ ratio: 1 });
    await expect(closeSearch).toBeInViewport({ ratio: 1 });
    await expect(searchInput).toBeInViewport({ ratio: 1 });
    await expect(searchButton).toBeInViewport({ ratio: 1 });
    await expect(
      page.getByRole("link", { name: "Eventroam festivals", exact: true }),
    ).toBeHidden();
    const menuBox = (await menu.boundingBox())!;
    const closeBox = (await closeSearch.boundingBox())!;
    const inputBox = (await searchInput.boundingBox())!;
    const submitBox = (await searchButton.boundingBox())!;
    expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(closeBox.x);
    expect(closeBox.x + closeBox.width).toBeLessThanOrEqual(inputBox.x);
    expect(inputBox.x + inputBox.width).toBeLessThanOrEqual(submitBox.x);
    expect(
      Math.abs(
        menuBox.y + menuBox.height / 2 - (submitBox.y + submitBox.height / 2),
      ),
    ).toBeLessThanOrEqual(1);
  }
  await searchInput.fill("no-such-festival");
  await searchButton.click();
  await expectNoResults(page);
  await openNameSearch(page);
  await searchInput.fill("atlantic");
  await searchButton.click();

  await expectNames(page, ["Fictional Atlantic Sounds"]);
  await expect(
    list(page).getByRole("button", {
      name: mobile
        ? "Preview: Fictional Atlantic Sounds 2027"
        : "Show on map: Fictional Atlantic Sounds 2027",
    }),
  ).toBeVisible();
  await expect(page).toHaveURL(
    /from=2027-06-01.*to=2027-07-31.*genre=electronic/,
  );
  if (mobile) {
    await searchInput.press("Escape");
    await expect(search).toBeHidden();
    await expect(closeSearch).toBeHidden();
    const openSearch = page.getByRole("button", { name: "Open search" });
    await expect(openSearch).toBeFocused();
    await expect(openSearch).toContainText("atlantic");
  }
  await expectViews(page, testInfo);
  await page.reload();
  await expectNames(page, ["Fictional Atlantic Sounds"]);
  await expect(searchInput).toHaveValue("atlantic");
});

test("Cancel discards pending edits; Apply and browser history restore them", async ({
  page,
}, testInfo) => {
  await page.goto(yearList);
  await expectNames(page, allFestivals);
  const music = filterOpener(page, "Music");
  await openFilter(page, "Music");
  const electronic = page.getByRole("checkbox", {
    name: "Electronic",
    exact: true,
  });
  await electronic.check();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(music).toBeFocused();
  await expectNames(page, allFestivals);
  await expect(page).toHaveURL(yearList);

  await openFilter(page, "Music");
  await expect(electronic).not.toBeChecked();
  await electronic.check();
  await page.getByRole("button", { name: /^Show \d+ events?$/ }).click();
  await expectNames(page, ["Fictional Atlantic Sounds"]);
  await expect(page).toHaveURL(/genre=electronic/);

  await page.goBack();
  await expectNames(page, allFestivals);
  await expect(page).not.toHaveURL(/genre=electronic/);
  await page.goForward();
  await expectNames(page, ["Fictional Atlantic Sounds"]);
  await expectViews(page, testInfo);
});

test("duration and unknown size produce honest empty states and Clear all resets", async ({
  page,
}, testInfo) => {
  await page.goto(yearList);
  await openMore(page);
  await page.getByRole("button", { name: "2–3 days" }).click();
  await page.getByRole("button", { name: /^Show \d+ events?$/ }).click();
  await expectNames(page, allFestivals);
  await expect(page).toHaveURL(/durationMin=2&durationMax=3/);

  await openMore(page);
  await page.getByRole("button", { name: "4+ days" }).click();
  await page.getByRole("button", { name: /^Show \d+ events?$/ }).click();
  await expectNoResults(page);
  await expect(page).toHaveURL(/durationMin=4/);
  const search = await openNameSearch(page);
  const searchInput = search.getByRole("textbox", {
    name: "Search festival names",
  });
  await searchInput.fill("atlantic");
  await search.getByRole("button", { name: "Search festival names" }).click();
  await expect(page).toHaveURL(/q=atlantic/);
  await expectNoResults(page);
  await clearFilters(page);
  await expect(page).toHaveURL("/?view=list");

  await openNameSearch(page);
  await expect(searchInput).toHaveValue("");
  await expectNames(page, allFestivals);

  await page.goto(yearList);
  await openMore(page);
  await page.getByLabel("Under 1,000").check();
  await page.getByRole("button", { name: /^Show \d+ events?$/ }).click();
  await expectNoResults(page);
  await expect(page).toHaveURL(/size=lt-1000/);
  await expectViews(page, testInfo, true);
});

test("value removal preserves other selections, view, focus and history", async ({
  page,
}) => {
  await page.goto(`${year}&topic=arts&topic=music&genre=rock&view=list`);
  await openFilter(page, "Topic");
  const arts = page.getByRole("checkbox", { name: "Arts", exact: true });
  const music = page.getByRole("checkbox", { name: "Music", exact: true });
  await page.getByRole("button", { name: "Remove Arts selection" }).click();
  await page.getByRole("button", { name: /^Show \d+ events?$/ }).click();
  await expect(page).toHaveURL(`${year}&topic=music&genre=rock&view=list`);
  await expect(filterOpener(page, "Topic")).toBeFocused();
  await openFilter(page, "Topic");
  await expect(music).toBeChecked();
  await expect(arts).not.toBeChecked();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.goBack();
  await page.reload();
  await openFilter(page, "Topic");
  await expect(arts).toBeChecked();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.goto("/?topic=music&view=list");
  await openFilter(page, "Topic");
  await music.uncheck();
  await page.getByRole("button", { name: /^Show \d+ events?$/ }).click();
  await expect(filterOpener(page, "Topic")).toBeFocused();
  await expect(page).toHaveURL(/\?view=list$/);
});

test("pending counts and validation preserve applied state and applied name query", async ({
  page,
}) => {
  await page.goto(`${year}&q=atlantic&view=list`);
  const search = await openNameSearch(page);
  await search
    .getByRole("textbox", { name: "Search festival names" })
    .fill("field");
  await openFilter(page, "More");
  await expect(
    page.getByRole("button", { name: "Show 1 event", exact: true }),
  ).toBeEnabled();
  await page.getByLabel("To", { exact: true }).fill("");
  await expect(
    page.getByRole("button", { name: "Apply filters" }),
  ).toBeDisabled();
  await expect(page.locator("#filter-feedback")).toContainText("date range");
  await expectNames(page, ["Fictional Atlantic Sounds"]);
  await expect(page).toHaveURL(/q=atlantic/);
  await page.getByLabel("To", { exact: true }).fill("2027-12-31");
  await page.getByLabel("To", { exact: true }).press("Escape");
  await expect(filterOpener(page, "More")).toBeFocused();
  await openMore(page);
  await page.getByLabel("Minimum days").fill("4");
  await page.getByLabel("Maximum days").fill("3");
  await expect(
    page.getByRole("button", { name: "Apply filters" }),
  ).toBeDisabled();
  await expect(page.locator("#filter-feedback")).toContainText(
    "duration bounds",
  );
  await page.getByLabel("Maximum days").fill("");
  await expect(
    page.getByRole("button", { name: "Show 0 events", exact: true }),
  ).toBeEnabled();
  await page
    .getByRole("button", { name: "Show 0 events", exact: true })
    .click();
  await expectNoResults(page);
  await openNameSearch(page);
  await expect(
    search.getByRole("textbox", { name: "Search festival names" }),
  ).toHaveValue("atlantic");
});

test("Topic has a keyboard-accessible tree, inherited choices and no search", async ({
  page,
}) => {
  await page.route("**/api/discovery", async (route) => {
    const response = await route.fetch();
    const catalog = await response.json();
    await route.fulfill({
      response,
      json: {
        ...catalog,
        topics: [
          ...catalog.topics,
          { slug: "wine", name: "Wine", parentSlug: "food-and-drink" },
        ],
      },
    });
  });
  await page.goto(year);
  await openFilter(page, "Topic");
  const panel = page.getByRole("dialog", { name: "Filters" });
  await expect(panel.getByRole("searchbox")).toHaveCount(0);
  const food = panel.getByRole("checkbox", {
    name: "Food & drink",
    exact: true,
  });
  const wine = panel.getByRole("checkbox", { name: "Wine", exact: true });
  const clear = panel.getByRole("button", { name: "Clear", exact: true });
  await expect(wine).toHaveCount(0);
  await panel
    .getByRole("button", { name: "Expand Food & drink", exact: true })
    .press("Space");
  await expect(
    panel.getByRole("button", { name: "Collapse Food & drink", exact: true }),
  ).toHaveAttribute("aria-expanded", "true");
  await wine.check();
  await expect(food).toHaveJSProperty("indeterminate", true);
  await panel.getByRole("button", { name: "Remove Wine selection" }).click();
  await expect(clear).toBeFocused();
  await expect(wine).not.toBeChecked();
  await food.check();
  await expect(wine).toBeChecked();
  await expect(wine).toBeDisabled();
  await expect(panel.getByText("All subtopics", { exact: true })).toBeVisible();
  await clear.click();
  await expect(food).not.toBeChecked();
  await expect(wine).toBeEnabled();
  await expect(page).toHaveURL(year);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
});

test("native unfinished numbers suppress the preview until cleared", async ({
  page,
}) => {
  await page.goto(year);
  await openMore(page);
  const number = page.getByLabel("Minimum days");
  await number.press("-");
  await expect(number).toHaveJSProperty("value", "");
  await expect(
    page.getByRole("button", { name: "Apply filters" }),
  ).toBeDisabled();
  await expect(page.locator("#filter-feedback")).toContainText(
    "Complete or clear",
  );
  await number.press("Backspace");
  await expect(
    page.getByRole("button", { name: "Show 4 events" }),
  ).toBeEnabled();
  await number.press("-");
  await page.getByRole("button", { name: "2–3 days" }).click();
  await expect(
    page.getByRole("button", { name: "Show 4 events" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Cancel" }).click();
});

test("native unfinished dates suppress the preview until cleared", async ({
  page,
  isMobile,
}) => {
  test.skip(
    isMobile,
    "Mobile date pickers do not have keyboard date segments.",
  );
  await page.goto(year);
  await openFilter(page, "More");
  await page.getByLabel("From", { exact: true }).fill("");
  await page.getByLabel("To", { exact: true }).fill("");
  const date = page.getByLabel("From", { exact: true });
  await date.fill("");
  await date.press("ArrowLeft");
  await date.press("1");
  // Chromium's segmented native date editor holds an unfinished date outside value.
  await expect(date).toHaveJSProperty("value", "");
  await expect(
    page.getByRole("button", { name: "Apply filters" }),
  ).toBeDisabled();
  await expect(page.locator("#filter-feedback")).toContainText(
    "Complete or clear",
  );
  await openFilter(page, "Music");
  await openMore(page);
  await page.getByRole("button", { name: "2–3 days" }).click();
  await expect(
    page.getByRole("button", { name: "Apply filters" }),
  ).toBeDisabled();
  await openFilter(page, "More");
  await expect(date).toHaveJSProperty("value", "");
  await expect(
    page.getByRole("button", { name: "Apply filters" }),
  ).toBeDisabled();
  const month = nearbyMonthButtons(page).first();
  await month.click();
  await expect(month).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#filter-panel")).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get("from")).toMatch(
    /^\d{4}-\d{2}-01$/,
  );
  expect(new URL(page.url()).searchParams.has("durationMin")).toBe(false);
  expect(new URL(page.url()).searchParams.has("durationMax")).toBe(false);
});

test("legacy location links retain dates and view, and invalid dates are recoverable", async ({
  page,
}) => {
  await page.goto(`${year}&country=PT&place=Lisbon&view=list`);
  await expect(page).toHaveURL(`${year}&view=list`);
  await expectNames(page, allFestivals);
  await expect(
    page.getByRole("button", { name: "Where", exact: true }),
  ).toHaveCount(0);
  await page.goto("/?from=2027-01-01");
  const invalidDate = page
    .getByRole("alert", { includeHidden: true })
    .filter({ hasText: "Enter a valid date range with From on or before To." });
  await expect(invalidDate).toBeVisible();
  await expect(page.getByTestId("result-name")).toHaveCount(0);
  await openFilter(page, "Topic");
  await page.getByRole("checkbox", { name: "Arts", exact: true }).check();
  await expect(
    page.getByRole("button", { name: "Show 0 events" }),
  ).toBeEnabled();
  await expect(invalidDate).toBeVisible();
  await page.getByRole("button", { name: "Show 0 events" }).click();
  await expect(invalidDate).toHaveCount(0);
  await expect(page).toHaveURL("/?topic=arts");
  await openResultList(page);
  await expectNoResults(page);
});

test("the first selection stays visible during load and retry", async ({
  page,
}, info) => {
  const first = Promise.withResolvers<void>();
  const second = Promise.withResolvers<void>();
  let requests = 0;
  await page.route("**/api/discovery", async (route) => {
    requests += 1;
    if (requests === 1) {
      await first.promise;
      await route.fulfill({ status: 503, body: "Unavailable" });
      return;
    }
    await second.promise;
    const response = await route.fetch();
    const catalog = await response.json();
    const extra = {
      ...catalog.summaries.find(
        (summary: { year: number }) => summary.year === 2027,
      ),
      id: "refresh-extra",
      eventName: "Worldwide Catalog Test",
    };
    await route.fulfill({
      json: { ...catalog, summaries: [...catalog.summaries, extra] },
    });
  });
  await page.goto(year);
  const status = page.getByText("Loading all events…");
  await expect(status).toBeVisible();
  const loadingInsideList = await status.evaluate((node) =>
    Boolean(node.closest("#edition-results")),
  );
  expect(loadingInsideList).toBe(false);
  if (info.project.name === "mobile") {
    await page.getByRole("button", { name: "Expand list" }).click();
    await expect(status).toBeVisible();
  }
  await expect(list(page).getByTestId("result-name").first()).toBeVisible();
  const search = (await openNameSearch(page)).getByRole("textbox", {
    name: "Search festival names",
  });
  await expect(search).toBeDisabled();
  const followMap = page.getByRole("checkbox", { name: "Follow map" });
  if (info.project.name === "mobile") {
    await expect(followMap).toHaveCount(0);
  } else {
    await expect(followMap).toBeDisabled();
  }
  first.resolve();
  await expect(page.getByText("Could not load all events.")).toBeVisible();
  await expect(list(page).getByTestId("result-name").first()).toBeVisible();
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(status).toBeVisible();
  const resultsColumn = page.locator("#edition-results");
  const topDuringLoad = (await resultsColumn.boundingBox())!.y;
  second.resolve();
  await expect(status).toHaveCount(0);
  await expect(search).toBeEnabled();
  expect((await resultsColumn.boundingBox())!.y).toBeCloseTo(topDuringLoad, 0);
  await search.fill("Worldwide Catalog Test");
  await page.getByRole("button", { name: "Search festival names" }).click();
  await expectNames(page, ["Worldwide Catalog Test"]);
  expect(requests).toBe(2);
});

test("returning to the catalog restores results beyond the first group", async ({
  page,
}, info) => {
  const reloadRequested = Promise.withResolvers<void>();
  const delayedReload = Promise.withResolvers<void>();
  let requests = 0;
  await page.route("**/api/discovery", async (route) => {
    requests += 1;
    if (requests === 3) {
      reloadRequested.resolve();
      await delayedReload.promise;
    }
    const response = await route.fetch();
    const catalog = await response.json();
    const rows = Array.from({ length: 41 }, (_, index) => ({
      ...catalog.summaries[0],
      id: `list-step-${index}`,
      startsOn: "2027-01-01",
      endsOn: "2027-01-02",
      eventName: `First Month Festival ${index}`,
    }));
    await route.fulfill({
      json: { ...catalog, summaries: [...catalog.summaries, ...rows] },
    });
  });
  await page.goto(`${year}&view=list`);
  const more = page.getByRole("button", { name: "Show more" });
  await expect(more).toBeVisible();
  await expect(list(page).getByTestId("result-name")).toHaveCount(40);
  if (info.project.name === "mobile") {
    const first = list(page)
      .getByRole("button", { name: /^Preview: / })
      .first();
    await first.click();
    await expect(first).toHaveAttribute("aria-expanded", "true");
    await expect(more).toBeVisible();
    await first.click();
    await expect(first).toHaveAttribute("aria-expanded", "false");
  }
  await more.click();
  const event = page.getByRole("button", {
    name:
      info.project.name === "mobile"
        ? "Preview: Fictional Rhône Sessions 2027"
        : "Show on map: Fictional Rhône Sessions 2027",
  });
  await event.scrollIntoViewIfNeeded();
  const column = page.locator("#edition-results");
  const scroll = await column.evaluate((element) => element.scrollTop);
  expect(scroll).toBeGreaterThan(0);
  await page.reload();
  await expect(event).toBeVisible();
  await expect
    .poll(() => column.evaluate((element) => element.scrollTop))
    .toBeCloseTo(scroll, 0);

  await page.reload();
  await reloadRequested.promise;
  await expect(page.getByText("Loading all events…")).toBeVisible();
  await page.addStyleTag({
    content: "#edition-results { max-height: 120px; overflow-anchor: none; }",
  });
  const newScroll = await column.evaluate(async (element) => {
    const scrolled = new Promise((resolve) => {
      element.addEventListener("scroll", resolve, { once: true });
    });
    element.scrollTop = 32;
    await scrolled;
    return element.scrollTop;
  });
  expect(newScroll).toBe(32);
  delayedReload.resolve();
  await expect(page.getByText("Loading all events…")).toHaveCount(0);
  await expect(event).toHaveCount(1);
  await expect
    .poll(() => column.evaluate((element) => element.scrollTop))
    .toBe(newScroll);
});

test("readable ranges survive reload and dates restore default matching when removed", async ({
  page,
}) => {
  await page.goto("/?from=2027-08-01&to=2027-08-31&genre=rock&durationMin=4");
  await page.reload();
  await openFilter(page, "More");
  await expect(page.getByLabel("From", { exact: true })).toHaveValue(
    "2027-08-01",
  );
  await expect(page.getByLabel("To", { exact: true })).toHaveValue(
    "2027-08-31",
  );
  await expect(page.getByLabel("Minimum days")).toHaveValue("4");
  await openFilter(page, "Music");
  await expect(page.getByLabel("Rock", { exact: true })).toBeChecked();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.goto("/?from=2025-07-01&to=2025-07-03&view=list");
  await expectNames(page, ["Fictional Field Days"]);
  await openFilter(page, "More");
  await page.getByRole("button", { name: "Clear dates", exact: true }).click();
  await page.getByRole("button", { name: /^Show \d+ events?$/ }).click();
  await expectNames(page, allFestivals);
  await expect(
    list(page).locator('a[href*="/events/fictional-field-days/2025"]'),
  ).toHaveCount(0);
});

test("nearby months apply at once and All preserves other filters", async ({
  page,
}) => {
  const fixedNow = new Date(2026, 11, 15, 12);
  await page.clock.install({ time: fixedNow });
  await page.goto(`${year}&topic=music&genre=rock`);
  const months = nearbyMonthButtons(page);
  await expect(months).toHaveCount(12);
  await expect(page.locator('input[type="month"]')).toHaveCount(0);
  await expect(page.getByRole("button", { name: "This weekend" })).toHaveCount(
    0,
  );
  for (let offset = 0; offset < 12; offset++) {
    const start = new Date(2026, 11 + offset, 1);
    const prefix = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}`;
    const lastDay = new Date(
      start.getFullYear(),
      start.getMonth() + 1,
      0,
    ).getDate();
    await months.nth(offset).click();
    const params = new URL(page.url()).searchParams;
    expect(params.get("from")).toBe(`${prefix}-01`);
    expect(params.get("to")).toBe(`${prefix}-${lastDay}`);
    expect(params.get("topic")).toBe("music");
    expect(params.get("genre")).toBe("rock");
    await expect(months.nth(offset)).toHaveAttribute("aria-pressed", "true");
    await expect(months.nth(offset)).toBeFocused();
  }
  await openFilter(page, "More");
  if (await page.locator('[aria-controls="edition-results"]').isVisible()) {
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
  }
  const first = months.first();
  await first.click();
  await expect(first).toBeFocused();
  await expect(page.locator("#filter-panel")).toHaveCount(0);
  await page.getByRole("button", { name: "All", exact: true }).click();
  const params = new URL(page.url()).searchParams;
  expect(params.has("from")).toBe(false);
  expect(params.has("to")).toBe(false);
  expect(params.get("topic")).toBe("music");
  expect(params.get("genre")).toBe("rock");
});

test("filter groups share a draft and cancel restores applied values", async ({
  page,
  isMobile,
}) => {
  await page.goto(year);
  const original = page.url();
  async function switchToMusic() {
    if (isMobile) {
      await openFilter(page, "Music");
    } else {
      await filterOpener(page, "Music").click();
    }
  }
  const musicTopic = page.getByRole("checkbox", { name: "Music", exact: true });
  await openFilter(page, "Topic");
  await musicTopic.check();
  await switchToMusic();
  await page.getByLabel("Rock", { exact: true }).check();
  await expect(
    page.getByRole("button", { name: /^Show \d+ events?$/ }),
  ).toBeEnabled();
  expect(page.url()).toBe(original);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await openFilter(page, "Topic");
  await expect(musicTopic).not.toBeChecked();
  await musicTopic.check();
  await switchToMusic();
  await page.getByLabel("Rock", { exact: true }).check();
  await page.getByRole("button", { name: /^Show \d+ events?$/ }).click();
  expect(new URL(page.url()).searchParams.get("topic")).toBe("music");
  expect(new URL(page.url()).searchParams.get("genre")).toBe("rock");
});

test("mobile sheet keeps focus inside and backdrop discards the draft", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(year);
  await openFilter(page, "Topic");
  const music = page.getByRole("checkbox", { name: "Music", exact: true });
  await music.check();
  const panel = page.getByRole("dialog", { name: "Filters", exact: true });
  await expect(panel).toHaveJSProperty("open", true);
  const cancel = panel.getByRole("button", { name: "Cancel", exact: true });
  await cancel.focus();
  // Native dialogs can move focus through browser controls before they cycle.
  await page.keyboard.press("Tab");
  expect(
    await page.evaluate(
      () =>
        document.activeElement === document.body ||
        Boolean(
          document
            .querySelector("#filter-panel")
            ?.contains(document.activeElement),
        ),
    ),
  ).toBe(true);
  await page.keyboard.press("Tab");
  await expect(
    panel.getByRole("button", { name: "Clear all", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(cancel).toBeFocused();
  await page.mouse.click(8, 8);
  await expect(panel).toHaveCount(0);
  await expect(filterOpener(page, "Topic")).toBeFocused();
  await expect(page).not.toHaveURL(/topic=/);
  await openFilter(page, "Topic");
  await expect(music).not.toBeChecked();
});

test("Clear all resets unfinished native fields and remains pending until Apply", async ({
  page,
}) => {
  await page.goto(`${year}&q=atlantic&topic=music`);
  await openFilter(page, "More");
  await page.getByLabel("Minimum days").press("-");
  await expect(
    page.getByRole("button", { name: "Apply filters" }),
  ).toBeDisabled();
  await page
    .locator("#filter-panel")
    .getByRole("button", { name: "Clear all", exact: true })
    .click();
  await expect(page.getByLabel("Minimum days")).toHaveValue("");
  await expect(page.getByLabel("From", { exact: true })).toHaveValue("");
  await expect(
    page.getByRole("button", { name: "Show 4 events" }),
  ).toBeEnabled();
  await expect(page).toHaveURL(/q=atlantic/);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  const search = await openNameSearch(page);
  await expect(
    search.getByRole("textbox", { name: "Search festival names" }),
  ).toHaveValue("atlantic");
  await openFilter(page, "More");
  await page
    .locator("#filter-panel")
    .getByRole("button", { name: "Clear all", exact: true })
    .click();
  await page.getByRole("button", { name: "Show 4 events" }).click();
  await expect(page).toHaveURL("http://festivals.localhost:3137/");
  await openNameSearch(page);
  await expect(
    search.getByRole("textbox", { name: "Search festival names" }),
  ).toHaveValue("");
});

test("resize preserves native edits and returns focus to a visible trigger", async ({
  page,
  isMobile,
}) => {
  test.skip(
    isMobile,
    "Use desktop keyboard input to make an unfinished number.",
  );
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.goto(year);
  await openFilter(page, "More");
  const input = page.getByLabel("Minimum days");
  await input.press("-");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(input).toBeFocused();
  await expect(
    page.getByRole("button", { name: "Apply filters" }),
  ).toBeDisabled();
  await openFilter(page, "Music");
  await openFilter(page, "More");
  await expect(
    page.getByRole("button", { name: "Apply filters" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(filterOpener(page, "More")).toBeFocused();
  await openFilter(page, "More");
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(filterOpener(page, "More")).toBeFocused();
});
