import { openFilter, openResultList } from "./discovery-controls";
import {
  addEarlierFestivalResults,
  expect,
  test,
  type Page,
  type Route,
} from "./fixtures";

const year = "/?from=2027-01-01&to=2027-12-31";
const preview = (page: Page) =>
  page.getByRole("region", { name: "Selected edition details" });
const details = (page: Page, name: string, mobile: boolean) => {
  const action = mobile
    ? "Preview:"
    : name.includes("Field Days")
      ? "Select"
      : "Show on map:";
  return page.getByRole("button", { name: `${action} ${name}`, exact: true });
};
const editionLink = (page: Page) =>
  preview(page).getByRole("link", { name: "Details", exact: true });

async function fulfillAndSettle(page: Page, route: Route) {
  const request = route.request();
  await route.fulfill({ response: await route.fetch() });
  const response = await request.response();
  await response?.finished();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

test("preview explains tentative dates and approximate locations", async ({
  page,
  isMobile,
}) => {
  await page.goto(year);
  await openResultList(page);
  await details(page, "Fictional Atlantic Sounds 2027", isMobile).click();
  const card = preview(page);
  const dates = card.getByRole("button", { name: "Tentative dates" });
  if (isMobile) {
    await dates.tap();
  } else {
    await dates.hover();
    await expect(dates.getByText("Tentative dates")).toBeVisible();
    await dates.focus();
  }
  await expect(dates.getByText("Tentative dates")).toBeVisible();
  await dates.press("Escape");
  await expect(dates.getByText("Tentative dates")).toHaveCount(0);
  await expect(dates).toBeFocused();
  await expect(card).toBeVisible();

  const location = card.getByRole("button", { name: "Approximate location" });
  await location.focus();
  await expect(location.getByText("Approximate location")).toBeVisible();
});

test("a month that excludes the selected edition keeps month focus", async ({
  page,
  isMobile,
}) => {
  await page.clock.install({ time: new Date(2026, 11, 15, 12) });
  await page.goto(year);
  await openResultList(page);
  await details(page, "Fictional Atlantic Sounds 2027", isMobile).click();
  await expect(preview(page)).toBeVisible();
  const month = page.getByRole("button", { name: "Dec 2026", exact: true });
  await month.click();
  await expect(preview(page)).toHaveCount(0);
  await expect(month).toBeFocused();
});

test("a late first response cannot replace a newer selection", async ({
  page,
  isMobile,
}) => {
  const pending: Route[] = [];
  await page.route("**/api/discovery/*", (route) => {
    pending.push(route);
  });
  await page.goto(year);
  await openResultList(page);

  await details(page, "Fictional Atlantic Sounds 2027", isMobile).click();
  await expect.poll(() => pending.length).toBe(1);
  const second = details(page, "Fictional Field Days 2027", isMobile);
  await second.click();
  await expect.poll(() => pending.length).toBe(2);

  await fulfillAndSettle(page, pending[1]);
  await expect(editionLink(page)).toHaveAttribute(
    "href",
    "/events/fictional-field-days/2027",
  );
  await fulfillAndSettle(page, pending[0]);
  await expect(editionLink(page)).toHaveAttribute(
    "href",
    "/events/fictional-field-days/2027",
  );
  await expect(second).toHaveAttribute(
    isMobile ? "aria-expanded" : "aria-pressed",
    "true",
  );
});

test("closing before a response keeps the preview closed and restores focus", async ({
  page,
  isMobile,
}) => {
  let pending: Route | null = null;
  await page.route("**/api/discovery/*", (route) => {
    pending = route;
  });
  await page.goto(year);
  await openResultList(page);

  const opener = details(page, "Fictional Atlantic Sounds 2027", isMobile);
  await opener.click();
  await expect.poll(() => Boolean(pending)).toBe(true);
  await expect(preview(page)).toBeVisible();
  if (isMobile) {
    await opener.click();
  } else {
    await preview(page).getByRole("button", { name: "Close details" }).click();
  }
  await expect(preview(page)).toHaveCount(0);
  await expect(opener).toBeFocused();

  const delayed = pending as Route | null;
  if (!delayed) {
    throw new Error("Expected a held detail request");
  }
  await fulfillAndSettle(page, delayed);
  await expect(preview(page)).toHaveCount(0);
});

test("retry keeps the original opener and Escape closes filters before details", async ({
  page,
  isMobile,
}) => {
  let attempts = 0;
  await page.route("**/api/discovery/*", async (route) => {
    attempts += 1;
    if (attempts === 1) {
      await route.fulfill({ status: 503, body: "Unavailable" });
    } else {
      await route.continue();
    }
  });
  await page.goto(year);
  await openResultList(page);

  const opener = details(page, "Fictional Atlantic Sounds 2027", isMobile);
  await opener.click();
  await expect(preview(page).getByRole("alert")).toBeVisible();
  await preview(page).getByRole("button", { name: "Retry details" }).click();
  await expect(editionLink(page)).toHaveAttribute(
    "href",
    "/events/fictional-atlantic-sounds/2027",
  );
  await expect.poll(() => attempts).toBe(2);

  await openFilter(page, "More");
  await expect(page.locator("#filter-panel")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#filter-panel")).toHaveCount(0);
  await expect(preview(page)).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(preview(page)).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test("opening and closing an inline preview keeps the list scroll position", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mobile", "This checks the mobile card.");
  await page.setViewportSize({ width: 390, height: 568 });
  await addEarlierFestivalResults(page);
  await page.goto(`${year}&view=list`);
  const list = page.getByRole("region", { name: "List results" });
  const map = page.getByRole("region", { name: "Map results" });
  await expect(
    list.getByText("Earlier festival 1", { exact: true }),
  ).toBeVisible();
  await expect(map).toBeHidden();
  const last = details(page, "Fictional Rhône Sessions 2027", true);
  await last.scrollIntoViewIfNeeded();
  const column = page.locator("#edition-results");
  const scroll = await column.evaluate((element) => element.scrollTop);
  expect(scroll).toBeGreaterThan(0);

  const rowTop = (await last.boundingBox())!.y;
  await last.click();
  await expect(preview(page)).toBeVisible();
  await expect(editionLink(page)).toBeVisible();
  await expect(last).toHaveAttribute("aria-expanded", "true");
  await expect(list).toBeVisible();
  await expect(map).toBeHidden();
  await expect
    .poll(async () => (await last.boundingBox())!.y)
    .toBeCloseTo(rowTop, 0);

  await last.click();
  await expect(preview(page)).toHaveCount(0);
  await expect(last).toBeFocused();
  await expect(last).toHaveAttribute("aria-expanded", "false");
  await expect
    .poll(() => column.evaluate((element) => element.scrollTop))
    .toBeCloseTo(scroll, 0);
  await expect(page).toHaveURL(`${year}&view=list`);
});
