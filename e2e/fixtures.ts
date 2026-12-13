import { test as base, type Page } from "@playwright/test";
import { preferenceKey } from "../src/site/analytics";
import type { DiscoveryCatalog } from "../src/catalog/read/contracts";

export { expect, type Page, type Route, type TestInfo } from "@playwright/test";

export const test = base.extend<{ showAnalyticsBanner: boolean }>({
  showAnalyticsBanner: [false, { option: true }],
  page: async ({ page, showAnalyticsBanner }, run) => {
    if (!showAnalyticsBanner) {
      await page.addInitScript((key) => {
        localStorage.setItem(key, "disabled");
      }, preferenceKey);
    }
    await run(page);
  },
});

export async function addEarlierFestivalResults(page: Page) {
  await page.route("**/api/discovery", async (route) => {
    const response = await route.fetch();
    const catalog: DiscoveryCatalog = await response.json();
    const source = catalog.summaries.find(
      ({ eventSlug }) => eventSlug === "fictional-atlantic-sounds",
    );
    if (!source) {
      throw new Error("Missing fictional Atlantic Sounds fixture");
    }
    const earlier = Array.from({ length: 8 }, (_, index) => ({
      ...source,
      id: `earlier-festival-${index}`,
      eventName: `Earlier festival ${index + 1}`,
      startsOn: "2027-01-03",
      endsOn: "2027-01-04",
    }));
    await route.fulfill({
      response,
      json: { ...catalog, summaries: [...catalog.summaries, ...earlier] },
    });
  });
}
