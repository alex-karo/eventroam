import { expect, test } from "./fixtures";
import { collapseDevBadge, openEdition } from "./discovery-controls";
import { preferenceKey } from "../src/site/analytics";

test.use({ showAnalyticsBanner: true });

test("the analytics banner opens without moving the results panel", async ({
  page,
}) => {
  const loadScripts = Promise.withResolvers<void>();
  await page.route("**/_next/static/**/*.js", async (route) => {
    await loadScripts.promise;
    await route.continue();
  });
  await page.goto("/", { waitUntil: "commit" });
  const banner = page.getByRole("complementary", { name: "Analytics choice" });
  const panel = page.getByTestId("results-panel");
  const map = page.getByRole("region", { name: "Map results" });
  await expect(panel).toHaveCSS("overflow", "hidden");
  await expect(banner).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const firstPaintTop = (await panel.boundingBox())!.y;
  const firstPaintMapHeight = (await map.boundingBox())!.height;

  loadScripts.resolve();
  await expect(banner).toBeVisible();
  await expect(page.getByText("Loading all events…")).toHaveCount(0);
  expect((await panel.boundingBox())!.y).toBeCloseTo(firstPaintTop, 0);
  expect((await map.boundingBox())!.height).toBeCloseTo(firstPaintMapHeight, 0);

  await expect(page.locator("html")).toHaveCSS(
    "scroll-padding-bottom",
    /^[1-9]\d*px$/,
  );
  const footerLink = page.getByRole("link", { name: "Privacy policy" });
  await footerLink.evaluate((link) => link.scrollIntoView({ block: "end" }));
  const { y, height } = (await footerLink.boundingBox())!;
  expect(y + height).toBeLessThanOrEqual((await banner.boundingBox())!.y);

  const documentRequests: string[] = [];
  page.on("request", (request) => {
    if (request.resourceType() === "document") {
      documentRequests.push(request.url());
    }
  });
  await banner.getByRole("link", { name: "Learn more" }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  expect(documentRequests).toEqual([]);

  const privacyLink = page.getByRole("link", {
    name: "allow cookies",
    exact: true,
  });
  await expect(page.locator("html")).toHaveCSS(
    "scroll-padding-bottom",
    /^[1-9]\d*px$/,
  );
  await privacyLink.evaluate((link) => link.scrollIntoView({ block: "end" }));
  const privacyLinkBox = (await privacyLink.boundingBox())!;
  expect(privacyLinkBox.y + privacyLinkBox.height).toBeLessThanOrEqual(
    (await banner.boundingBox())!.y + 1,
  );
});

for (const [label, value] of [
  ["Disable analytics", "disabled"],
  ["Basic statistics", "0"],
  ["Allow cookies", "1"],
] as const) {
  test(`${label} closes the banner and keeps the choice after reload`, async ({
    page,
  }) => {
    await page.goto("/");
    const banner = page.getByRole("complementary", {
      name: "Analytics choice",
    });
    await expect(banner).toBeVisible();
    await collapseDevBadge(page);
    await banner.getByRole("button", { name: label, exact: true }).click();
    await expect(banner).toHaveCount(0);
    expect(
      await page.evaluate((key) => localStorage.getItem(key), preferenceKey),
    ).toBe(value);
    await page.reload();
    await expect(banner).toHaveCount(0);
    await expect
      .poll(() =>
        page
          .locator("html")
          .evaluate((element) =>
            getComputedStyle(element).getPropertyValue(
              "--analytics-banner-height",
            ),
          ),
      )
      .toBe("");
  });
}

test("catalog retry stays usable with the banner and a selected map card", async ({
  page,
}) => {
  let unavailable = true;
  await page.route("**/api/discovery", async (route) => {
    if (unavailable) {
      await route.fulfill({ status: 503, body: "Unavailable" });
    } else {
      await route.continue();
    }
  });
  await page.goto("/?from=2027-01-01&to=2027-12-31");
  const banner = page.getByRole("complementary", { name: "Analytics choice" });
  await expect(banner).toBeVisible();
  const retry = page.getByRole("button", { name: "Retry", exact: true });
  await expect(retry).toBeVisible();
  await page
    .getByRole("button", {
      name: "Show on map: Fictional Atlantic Sounds 2027",
    })
    .click();
  const selected = page.getByRole("button", {
    name: "Show on map: Fictional Atlantic Sounds 2027",
    includeHidden: true,
  });
  await expect(selected).toHaveAttribute("aria-pressed", "true");
  unavailable = false;
  await retry.click();
  await expect(retry).toHaveCount(0);
  await expect(selected).toHaveAttribute("aria-pressed", "true");
  await collapseDevBadge(page);
  await banner.getByRole("button", { name: "Disable analytics" }).click();
  await expect(banner).toHaveCount(0);
  const details = await openEdition(page, "Fictional Atlantic Sounds 2027");
  await expect(details.getByRole("heading", { level: 1 })).toHaveText(
    "Fictional Atlantic Sounds 2027",
  );
  await details.close();
  await expect(selected).toHaveAttribute("aria-pressed", "true");
});

test("the IT privacy control keeps the analytics choice on its own origin", async ({
  page,
}) => {
  await page.goto("/privacy?analytics=basic");
  await expect
    .poll(() =>
      page.evaluate((key) => localStorage.getItem(key), preferenceKey),
    )
    .toBe("0");
  const link = page.getByRole("link", {
    name: "it.eventroam.org",
    exact: true,
  });
  await expect(link).toHaveAttribute(
    "href",
    "http://it.localhost:3137/privacy?analytics=off",
  );
  await link.click();
  await expect
    .poll(() =>
      page.evaluate((key) => localStorage.getItem(key), preferenceKey),
    )
    .toBe("disabled");
  await page.goto("http://festivals.localhost:3137/privacy");
  expect(
    await page.evaluate((key) => localStorage.getItem(key), preferenceKey),
  ).toBe("0");
  await page.goto("http://localhost:3137/privacy");
  expect(
    await page.evaluate((key) => localStorage.getItem(key), preferenceKey),
  ).toBeNull();
});
