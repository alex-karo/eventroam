import { addEarlierFestivalResults, expect, test, type Page } from "./fixtures";
import {
  expectCompactMobileHeader,
  openEdition,
  openNameSearch,
  openResultList,
  swipeVertically,
} from "./discovery-controls";

const query = "/?from=2027-06-01&to=2027-07-14";
const year = "/?from=2027-01-01&to=2027-12-31";
const field = "Fictional Field Days 2027";
const fieldEvent = "Fictional Field Days";
const card = (page: Page) =>
  page.getByRole("region", {
    name: "Selected edition details",
    includeHidden: true,
  });
const fieldRow = (page: Page) =>
  page.getByRole("button", {
    name: `Select ${field}`,
    exact: true,
    includeHidden: true,
  });
const fieldPage = (page: Page) =>
  card(page).getByRole("link", { name: "View festival", exact: true });

async function expectField(page: Page) {
  await expect(fieldRow(page)).toHaveAttribute("aria-pressed", "true");
  await expect(card(page).getByRole("heading")).toHaveText(fieldEvent);
}
async function selectField(page: Page) {
  await openResultList(page);
  await fieldRow(page).click();
  await expectField(page);
}
test("the page link opens a new tab and keeps the selected result", async ({
  page,
}) => {
  await page.goto(query);
  await openResultList(page);
  const url = page.url();
  await selectField(page);
  await expect(page).toHaveURL(url);
  await expect(fieldRow(page)).toContainText("Not mapped");
  const popup = page.waitForEvent("popup");
  await fieldPage(page).click();
  const details = await popup;
  await expect(details.getByRole("heading", { level: 1 })).toHaveText(field);
  await expect(details.getByText("Scheduled", { exact: true })).toHaveCount(0);
  await expect(details.getByRole("region", { name: "Location" })).toHaveCount(
    0,
  );
  await expect(details.getByText("Not mapped", { exact: true })).toHaveCount(0);
  await expect(
    details
      .getByRole("navigation", { name: "Organizer links" })
      .getByRole("link", { name: "Website" }),
  ).toBeVisible();
  await expect(
    details
      .getByRole("navigation", { name: "Organizer links" })
      .getByRole("link", { name: "Visitor information" }),
  ).toBeVisible();
  await expect(page).toHaveURL(url);
  await expectField(page);
  await expect(details.locator(".edition-featured-ticket")).toContainText(
    "Regular",
  );
  await expect(
    details.locator(".edition-featured-ticket .ticket-category-price"),
  ).toHaveText("€99.90");
  await expect(details.locator(".edition-published-price")).toContainText(
    "Promotion price",
  );
  await expect(details.locator(".ticket-categories")).toContainText("€69.90");
  await expect(details.locator(".ticket-categories")).toContainText("Sold out");
  await expect(details.locator(".ticket-categories")).toContainText("Free");
  await expect(details.locator(".ticket-categories")).toContainText(
    "Price not available",
  );
});

test("ticket arrows reveal more cards and return to the first card", async ({
  page,
}) => {
  await page.goto("/events/fictional-field-days/2027#tickets");
  const section = page.getByRole("region", { name: "Ticket categories" });
  const cards = section.getByRole("listitem");
  const previous = section.getByRole("button", { name: "Previous ticket" });
  const next = section.getByRole("button", { name: "Next ticket" });

  await expect(previous).toBeDisabled();
  await expect(cards.first()).toContainText("Regular");
  await expect(cards.last()).not.toBeInViewport({ ratio: 0.9 });

  await next.press("Enter");
  await expect(previous).toBeEnabled();
  await expect(cards.nth(1)).toBeInViewport({ ratio: 0.9 });
  await expect(cards.first()).not.toBeInViewport({ ratio: 0.9 });
  await previous.click();
  await expect(previous).toBeDisabled();
  await expect(cards.first()).toBeInViewport({ ratio: 0.9 });
});

test("closing an edition tab keeps selection and returns to the mobile list after preview closes", async ({
  page,
}) => {
  await page.goto(query);
  const toggle = page.locator('[aria-controls="edition-results"]');
  const mobile = await toggle.isVisible();
  if (mobile) {
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
  }
  await selectField(page);
  const details = await openEdition(page, field);
  await expect(details.getByRole("heading", { level: 1 })).toHaveText(field);
  await expect(
    details.getByRole("link", { name: "Back to results", exact: true }),
  ).toHaveCount(0);
  await details.close();
  await expectField(page);
  if (mobile) {
    const map = page.getByRole("region", { name: "Map results" });
    const list = page.getByRole("region", { name: "List results" });
    await expect(map).toBeVisible();
    await expect(list).toBeHidden();
    await card(page).getByRole("button", { name: "Close details" }).click();
    await expect(fieldRow(page)).toBeFocused();
    await expect(toggle).toHaveAccessibleName("Show map");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(map).toBeHidden();
    await expect(list).toBeVisible();
  }
});

test("festival and edition pages share a footer and past editions open in new tabs", async ({
  page,
}) => {
  const eventPath = "/events/fictional-field-days";
  await page.goto(eventPath);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(fieldEvent);
  await expect(page.locator(".ticket-categories")).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "2025", exact: true }),
  ).toHaveAttribute("href", eventPath + "/2025");
  const footer = page.getByRole("contentinfo");
  const privacy = footer.getByRole("link", { name: "Privacy policy" });
  const about = footer.getByRole("link", { name: "About project" });
  await expect(privacy).toHaveAttribute("href", "/privacy");
  await expect(about).toHaveAttribute("href", "http://localhost:3137");

  await page.goto(eventPath + "/2027");
  await expect(privacy).toHaveAttribute("href", "/privacy");
  await expect(about).toHaveAttribute("href", "http://localhost:3137");
  await expect(page.locator(`a[href="${eventPath}"]`)).toHaveCount(0);
  const pastPopup = page.waitForEvent("popup");
  await page
    .getByRole("navigation", { name: "Past editions" })
    .getByRole("link", { name: "2025", exact: true })
    .click();
  const past = await pastPopup;
  await expect(past.getByText("Past edition", { exact: true })).toBeVisible();
  await expect(
    past.locator(".ticket-status").filter({ hasText: /^Available$/ }),
  ).toHaveCount(0);
  await expect(
    past.getByRole("link", { name: "Tickets (2025)", exact: true }),
  ).toHaveAttribute("title", "Tickets (2025)");
  await expect(
    past.getByRole("link", { name: "Back to results", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(field);
});

test("direct details retain content if the map fails", async ({ page }) => {
  await page.goto(query);
  await selectField(page);
  await page.goto("/events/fictional-atlantic-sounds/2027");
  await expect(
    page.getByRole("link", { name: "Back to results", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "Location" }).getByRole("link", {
      name: "Open in Google Maps",
      exact: true,
    }),
  ).toHaveAttribute("href", /google.com\/maps\/search\//);
  if (process.env.E2E_REAL_MAP !== "1") {
    await expect(
      page.getByText(
        "Map is unavailable. Use the external map link to view this location.",
      ),
    ).toBeVisible();
  }
  await expect(page.locator(".edition-facts .edition-about > p")).toBeVisible();
});

for (const width of [320, 390]) {
  test(`the mobile map, full list, and floating controls fit at ${width} pixels`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
    await addEarlierFestivalResults(page);
    await page.goto(year);
    const toggle = page.locator('[aria-controls="edition-results"]');
    const list = page.getByRole("region", { name: "List results" });
    const map = page.getByRole("region", { name: "Map results" });
    const panel = page.getByTestId("results-panel");
    const heading = page.getByRole("heading", { level: 1 });
    const count = page.getByRole("heading", {
      name: "12 festivals",
      exact: true,
    });
    const followMap = page.getByRole("checkbox", { name: "Follow map" });
    const listThese = page.getByRole("button", { name: /^List these\b/ });
    await expectCompactMobileHeader(page, "Eventroam festivals");
    await expect(toggle).toHaveCount(1);
    await expect(toggle).toHaveAccessibleName("Expand list");
    await expect(toggle).toHaveText("List");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(map).toBeInViewport();
    await expect(list).toBeHidden();
    await expect(heading).toHaveCount(1);
    await expect(count).toBeVisible();
    await expect(page.getByText("12 festivals", { exact: true })).toHaveCount(
      1,
    );
    await expect(followMap).toHaveCount(0);
    await expect(listThese).toHaveCount(0);
    await expect(toggle).toBeInViewport({ ratio: 1 });
    const mapBox = (await map.boundingBox())!;
    const monthsBox = (await page
      .getByTestId("discovery-months")
      .boundingBox())!;
    const viewportHeight = await page.evaluate(() => innerHeight);
    const cardBox = (await panel.boundingBox())!;
    const headingBox = (await count.boundingBox())!;
    const listButton = (await toggle.boundingBox())!;
    expect(
      Math.abs(mapBox.y - monthsBox.y - monthsBox.height),
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(mapBox.y + mapBox.height - viewportHeight),
    ).toBeLessThanOrEqual(1);
    expect(cardBox.x - mapBox.x).toBeGreaterThanOrEqual(0);
    expect(cardBox.x - mapBox.x).toBeLessThanOrEqual(24);
    expect(cardBox.y - mapBox.y).toBeGreaterThanOrEqual(0);
    expect(cardBox.y - mapBox.y).toBeLessThanOrEqual(24);
    expect(headingBox.x).toBeGreaterThanOrEqual(cardBox.x);
    expect(headingBox.x + headingBox.width).toBeLessThanOrEqual(
      cardBox.x + cardBox.width,
    );
    expect(headingBox.y).toBeGreaterThanOrEqual(cardBox.y);
    expect(headingBox.y + headingBox.height).toBeLessThanOrEqual(
      cardBox.y + cardBox.height,
    );
    expect(
      Math.abs(
        listButton.x + listButton.width / 2 - (mapBox.x + mapBox.width / 2),
      ),
    ).toBeLessThanOrEqual(1);
    const mapButtonGap =
      mapBox.y + mapBox.height - listButton.y - listButton.height;
    expect(mapButtonGap).toBeGreaterThanOrEqual(0);
    expect(mapButtonGap).toBeLessThanOrEqual(64);
    expect(listButton.height).toBeGreaterThanOrEqual(44);
    await toggle.press("Enter");
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveCount(1);
    await expect(toggle).toHaveAccessibleName("Show map");
    await expect(toggle).toHaveText("Map");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(list).toBeVisible();
    await expect(map).toBeHidden();
    await expect(heading).toHaveCount(1);
    await expect(count).toBeVisible();
    await expect(page.getByText("12 festivals", { exact: true })).toHaveCount(
      1,
    );
    await expect(followMap).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Show all", exact: true }),
    ).toHaveCount(0);
    await expect(list.getByRole("listitem")).toHaveCount(12);
    await expect(toggle).toBeInViewport({ ratio: 1 });
    const expanded = (await panel.boundingBox())!;
    const mapButton = (await toggle.boundingBox())!;
    const listHeading = (await count.boundingBox())!;
    expect(Math.abs(expanded.y - mapBox.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(expanded.height - mapBox.height)).toBeLessThanOrEqual(1);
    expect(listHeading.y - expanded.y).toBeLessThanOrEqual(24);
    expect(
      Math.abs(
        mapButton.x + mapButton.width / 2 - (expanded.x + expanded.width / 2),
      ),
    ).toBeLessThanOrEqual(1);
    const listButtonGap =
      expanded.y + expanded.height - mapButton.y - mapButton.height;
    expect(listButtonGap).toBeGreaterThanOrEqual(0);
    expect(listButtonGap).toBeLessThan(mapButtonGap);
    expect(mapButton.height).toBeGreaterThanOrEqual(44);
    const column = page.locator("#edition-results");
    const scroll = await column.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
      return element.scrollTop;
    });
    expect(scroll).toBeGreaterThan(0);
    const lastRow = list.getByRole("listitem").last();
    await expect(lastRow).toContainText("Fictional Rhône Sessions");
    await expect(lastRow).toBeInViewport({ ratio: 1 });
    const lastRowBox = (await lastRow.boundingBox())!;
    expect(lastRowBox.y + lastRowBox.height).toBeLessThanOrEqual(
      mapButton.y + 1,
    );
    await selectField(page);
    await expect(card(page)).toBeVisible();
    await expect(list).toBeHidden();
    await expect(count).toBeHidden();
    await expect(toggle).toBeHidden();
    await expect(
      card(page).getByText("1–3 Jul 2027", { exact: true }),
    ).toHaveCount(1);
    await expect(
      card(page).getByText("Example Valley, Portugal", { exact: false }),
    ).toBeVisible();
    const price = card(page).getByText("From €69.90");
    await expect(price).toBeVisible();
    await price.scrollIntoViewIfNeeded();
    await expect(price).toBeInViewport();
    await expect(
      card(page).getByRole("link", { name: "Festival website", exact: true }),
    ).toBeInViewport();
    await expect(fieldPage(page)).toBeInViewport();
    await expect(map).toBeInViewport();
    await expect(
      page.getByRole("button", { name: "Open search", exact: true }),
    ).toBeInViewport({ ratio: 1 });
    await expect(
      page.getByRole("button", { name: "Site menu", exact: true }),
    ).toBeInViewport({ ratio: 1 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const popup = page.waitForEvent("popup");
    await fieldPage(page).click();
    const details = await popup;
    await expect(details.locator(".ticket-categories")).toContainText(
      "Handling fees",
    );
    expect(
      await details.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await details.close();
    await card(page).getByRole("button", { name: "Close details" }).click();
    await expect(fieldRow(page)).toBeFocused();
    await expect(toggle).toHaveAccessibleName("Show map");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(list).toBeVisible();
    await expect(map).toBeHidden();
  });
}

test("a short mobile card keeps its controls and page action reachable with a long title and a catalog error", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const name =
    "Fictional Festival of Independent Music and Arts with Performances from Across Portugal";
  await page.route("**/api/discovery", (route) =>
    route.fulfill({ status: 503, body: "Unavailable" }),
  );
  await page.route("**/api/discovery/*", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      json: { ...(await response.json()), eventName: name },
    });
  });
  await page.goto(query);
  const retry = page.getByRole("button", { name: "Retry", exact: true });
  await expect(retry).toBeVisible();
  await openResultList(page);
  await fieldRow(page).click();
  const selected = card(page);
  const heading = selected.getByRole("heading");
  await expect(heading).toHaveText(name);
  const body = selected.getByRole("group", { name: "Edition information" });
  const close = selected.getByRole("button", { name: "Close details" });
  await expect(close).toBeInViewport({ ratio: 1 });
  await expect(fieldPage(page)).toBeInViewport({ ratio: 1 });
  await expect
    .poll(() =>
      body.evaluate((element) => {
        const panel = element.closest("section")!.getBoundingClientRect();
        const header = element.previousElementSibling!.getBoundingClientRect();
        const footer = element.nextElementSibling!.getBoundingClientRect();
        const body = element.getBoundingClientRect();
        const padding = getComputedStyle(element);
        const title = element.querySelector("h2")!;
        return {
          headerInside: header.top >= panel.top && header.bottom <= body.top,
          footerInside:
            footer.top >= body.bottom && footer.bottom <= panel.bottom,
          bodyHasRoom:
            element.clientHeight -
              parseFloat(padding.paddingTop) -
              parseFloat(padding.paddingBottom) >
            0,
          titleFits:
            title.scrollWidth === title.clientWidth &&
            title.scrollHeight - title.clientHeight <= 2 &&
            getComputedStyle(title).overflowY === "visible",
        };
      }),
    )
    .toEqual({
      headerInside: true,
      footerInside: true,
      bodyHasRoom: true,
      titleFits: true,
    });

  const actionTop = (await fieldPage(page).boundingBox())!.y;
  await close.press("Tab");
  await expect(body).toBeFocused();
  await body.press("End");
  await expect
    .poll(() => body.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(0);
  await expect(heading).toHaveJSProperty("scrollTop", 0);
  expect((await fieldPage(page).boundingBox())!.y).toBeCloseTo(actionTop, 0);
  await expect(close).toBeInViewport({ ratio: 1 });

  const popup = page.waitForEvent("popup");
  await fieldPage(page).click();
  const details = await popup;
  await expect(details.getByRole("heading", { level: 1 })).toHaveText(field);
  await details.close();
  await retry.click();
  await selected.getByRole("button", { name: "Close details" }).click();
  await expect(fieldRow(page)).toBeFocused();
});

test("reload clears a selection removed from eligible results", async ({
  page,
}) => {
  await page.goto(query);
  await selectField(page);
  const details = await openEdition(page, field);
  await expect(details.getByRole("heading", { level: 1 })).toHaveText(field);
  await details.close();
  await page.route("**/api/discovery", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    await route.fulfill({
      json: {
        ...data,
        summaries: data.summaries.filter(
          (item: { eventSlug: string }) =>
            item.eventSlug !== "fictional-field-days",
        ),
      },
    });
  });
  await page.reload();
  await expect(page.getByTestId("result-name")).toHaveText([
    "Fictional Atlantic Sounds",
  ]);
  await expect(card(page)).toHaveCount(0);
  await expect(
    page.locator('#edition-results button[aria-pressed="true"]'),
  ).toHaveCount(0);
});

test("browser history restores list scroll and separate search entries", async ({
  page,
}) => {
  await page.setViewportSize({ width: 800, height: 568 });
  await page.goto("/?from=2025-01-01&to=2027-12-31");
  await selectField(page);
  const column = page.locator("#edition-results");
  await expect(column.getByTestId("result-name")).toHaveCount(5);
  const lastPage = column.getByRole("link", {
    name: "Open page for Fictional Rhône Sessions 2027",
  });
  const { scroll, end } = await column.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
    return {
      scroll: element.scrollTop,
      end: element.scrollHeight - element.clientHeight,
    };
  });
  expect(scroll).toBeGreaterThan(0);
  expect(Math.abs(scroll - end)).toBeLessThanOrEqual(1);
  await expect(lastPage).toBeInViewport();
  const details = await openEdition(page, "Fictional Rhône Sessions 2027");
  await expect(details.getByRole("heading", { level: 1 })).toHaveText(
    "Fictional Rhône Sessions 2027",
  );
  await details.close();
  await expectField(page);
  await expect
    .poll(() => column.evaluate((element) => element.scrollTop))
    .toBeCloseTo(scroll, 0);
  const search = await openNameSearch(page);
  await search.getByRole("textbox").fill("atlantic");
  await search.getByRole("button", { name: "Search festival names" }).click();
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByTestId("result-name")).toHaveText([
    "Fictional Atlantic Sounds",
  ]);
  await page.goBack();
  await expectField(page);
  await expect
    .poll(() => column.evaluate((element) => element.scrollTop))
    .toBeCloseTo(scroll, 0);
  await page.goForward();
  await expect(card(page)).toHaveCount(0);
  await expect(page).toHaveURL(/q=atlantic&from=2025-01-01&to=2027-12-31$/);
});

test("the mobile view button responds to a tap and the list scrolls by touch", async ({
  browserName,
  isMobile,
  page,
}) => {
  test.skip(
    !isMobile || browserName !== "chromium",
    "This uses Chromium touch input.",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await addEarlierFestivalResults(page);
  await page.goto(year);
  const showList = page.getByRole("button", {
    name: "Expand list",
    exact: true,
  });
  const showMap = page.getByRole("button", { name: "Show map", exact: true });
  const map = page.getByRole("region", { name: "Map results" });
  const list = page.getByRole("region", { name: "List results" });
  await expect(map).toBeVisible();
  await expect(list).toBeHidden();

  const button = (await showList.boundingBox())!;
  await page.touchscreen.tap(
    button.x + button.width / 2,
    button.y + button.height / 2,
  );
  await expect(showMap).toBeVisible();
  await expect(list).toBeVisible();
  await expect(map).toBeHidden();
  await expect(page).toHaveURL(`${year}&view=list`);

  await expect(
    page.getByRole("heading", { name: "12 festivals", exact: true }),
  ).toBeVisible();
  await expect(list.getByRole("listitem")).toHaveCount(12);
  const column = page.locator("#edition-results");
  await expect
    .poll(() =>
      column.evaluate((element) => element.scrollHeight - element.clientHeight),
    )
    .toBeGreaterThan(20);
  const startingScroll = await column.evaluate((element) => element.scrollTop);
  await swipeVertically(page, column, -96);
  await expect
    .poll(() => column.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(startingScroll + 20);
  await expect(showMap).toBeVisible();
  await expect(map).toBeHidden();
  await expect(page).toHaveURL(`${year}&view=list`);

  await page.goBack();
  await expect(page).toHaveURL(year);
  await expect(showList).toBeVisible();
  await expect(list).toBeHidden();
  await expect(map).toBeVisible();
});

test("mobile history restores list scroll across map and list views", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mobile", "This checks the mobile views.");
  await page.setViewportSize({ width: 390, height: 568 });
  await addEarlierFestivalResults(page);
  await page.goto("/?from=2027-01-01&to=2027-12-31");
  const toggle = page.locator('[aria-controls="edition-results"]');
  const map = page.getByRole("region", { name: "Map results" });
  const list = await openResultList(page);
  await expect(map).toBeHidden();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(
    list.getByText("Earlier festival 1", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("link", {
      name: "Open page for Fictional Rhône Sessions 2027",
    })
    .scrollIntoViewIfNeeded();
  const column = page.locator("#edition-results");
  const listScroll = await column.evaluate((element) => element.scrollTop);
  expect(listScroll).toBeGreaterThan(0);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(list).toBeHidden();
  await expect(map).toBeVisible();
  await page.goBack();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(list).toBeVisible();
  await expect(map).toBeHidden();
  await expect
    .poll(() => column.evaluate((element) => element.scrollTop))
    .toBeCloseTo(listScroll, 0);
  await page.goForward();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(list).toBeHidden();
  await expect(map).toBeVisible();
  await openResultList(page);
  await expect
    .poll(() => column.evaluate((element) => element.scrollTop))
    .toBeCloseTo(listScroll, 0);
});

test("desktop preview shows all facts and opens pages in new tabs", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(query);
  await selectField(page);
  await expect(
    card(page).getByRole("button", {
      name: /Expand details|Collapse details/,
      includeHidden: true,
    }),
  ).toHaveCount(0);
  await expect(card(page).getByText("From €69.90")).toBeVisible();
  await card(page)
    .getByRole("link", { name: "Festival website", exact: true })
    .press("Tab");
  await expect(
    card(page).getByRole("link", { name: "Tickets", exact: true }),
  ).toBeFocused();
  await expect(
    card(page).getByRole("link", { name: "View festival", exact: true }),
  ).toBeInViewport();
  for (const link of [
    card(page).getByRole("link", { name: fieldEvent, exact: true }),
    card(page).getByRole("link", { name: "View festival", exact: true }),
  ]) {
    const popup = page.waitForEvent("popup");
    await link.click();
    const details = await popup;
    await expect(details.getByRole("heading", { level: 1 })).toHaveText(field);
    await details.close();
    await expectField(page);
  }
  await card(page).getByRole("button", { name: "Close details" }).click();
  await expect(fieldRow(page)).toBeFocused();
});
