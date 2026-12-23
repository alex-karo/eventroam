import { expect, test } from "./fixtures";
import {
  collapseDevBadge,
  openEdition,
  openResultList,
} from "./discovery-controls";
import { preferenceKey } from "../src/site/analytics";

test.use({ showAnalyticsBanner: true });

test("the analytics banner leaves catalog controls reachable", async ({
  isMobile,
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
  await expect(map).toBeInViewport({ ratio: 1 });
  const viewportHeight = await page.evaluate(() => innerHeight);
  await expect
    .poll(async () => {
      const box = await map.boundingBox();
      return box ? Math.abs(box.y + box.height - viewportHeight) : Infinity;
    })
    .toBeLessThanOrEqual(1);
  await expect(banner).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const firstPaintPanel = (await panel.boundingBox())!;
  const firstPaintMapHeight = (await map.boundingBox())!.height;

  loadScripts.resolve();
  await expect(banner).toBeVisible();
  await expect(page.getByText("Loading all events…")).toHaveCount(0);
  await expect(page.locator("html")).toHaveCSS(
    "scroll-padding-bottom",
    /^[1-9]\d*px$/,
  );
  const panelBox = (await panel.boundingBox())!;
  const mapHeight = (await map.boundingBox())!.height;
  const followMap = page.getByRole("checkbox", { name: "Follow map" });
  expect(panelBox.y).toBeCloseTo(firstPaintPanel.y, 0);
  if (isMobile) {
    const bannerBox = (await banner.boundingBox())!;
    expect(
      Math.abs(firstPaintMapHeight - mapHeight - bannerBox.height),
    ).toBeLessThanOrEqual(1);
    const toggle = page.getByRole("button", {
      name: "Expand list",
      exact: true,
    });
    await expect(toggle).toBeInViewport({ ratio: 1 });
    const toggleBox = (await toggle.boundingBox())!;
    expect(toggleBox.y + toggleBox.height).toBeLessThanOrEqual(bannerBox.y + 1);
    await expect(followMap).toHaveCount(0);
    await openResultList(page);
    await expect(map).toBeHidden();
    await page.getByRole("button", { name: "Show map", exact: true }).click();
    await expect(map).toBeVisible();
  } else {
    expect(mapHeight).toBeCloseTo(firstPaintMapHeight, 0);
    await expect(followMap).toBeInViewport({ ratio: 1 });
  }
  await expect(
    page.getByRole("link", { name: "Eventroam festivals" }),
  ).toHaveText("Eventroam.Fest");
  const menu = page.getByRole("button", { name: "Site menu" });
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await menu.press("Enter");
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  const siteLinks = page.getByRole("navigation", { name: "Site links" });
  const sitePrivacy = siteLinks.getByRole("link", { name: "Privacy policy" });
  await expect(
    siteLinks.getByRole("button", { name: "Suggest a festival" }),
  ).toBeFocused();
  await expect(sitePrivacy).toHaveAttribute("href", "/privacy");
  await expect(
    siteLinks.getByRole("link", { name: "About project" }),
  ).toHaveAttribute("href", "http://localhost:3137");
  const { y, height } = (await siteLinks.boundingBox())!;
  expect(y + height).toBeLessThanOrEqual((await banner.boundingBox())!.y);
  await page.keyboard.press("Escape");
  await expect(siteLinks).toBeHidden();
  await expect(menu).toBeFocused();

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

test("catalog retry stays usable with the banner and a selected result", async ({
  page,
  isMobile,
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
  await openResultList(page);
  const selected = page.getByRole("button", {
    name: isMobile
      ? "Preview: Fictional Atlantic Sounds 2027"
      : "Show on map: Fictional Atlantic Sounds 2027",
  });
  const selectedState = isMobile ? "aria-expanded" : "aria-pressed";
  await selected.click();
  await expect(selected).toHaveAttribute(selectedState, "true");
  unavailable = false;
  await retry.click();
  await expect(retry).toHaveCount(0);
  await expect(selected).toHaveAttribute(selectedState, "true");
  await collapseDevBadge(page);
  await banner.getByRole("button", { name: "Disable analytics" }).click();
  await expect(banner).toHaveCount(0);
  const details = await openEdition(page);
  await expect(details.getByRole("heading", { level: 1 })).toHaveText(
    "Fictional Atlantic Sounds 2027",
  );
  await details.close();
  await expect(selected).toHaveAttribute(selectedState, "true");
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
