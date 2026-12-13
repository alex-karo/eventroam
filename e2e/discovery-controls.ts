import { expect, type Locator, type Page } from "@playwright/test";

type FilterLabel = "Topic" | "Topics" | "Music" | "Tech" | "More";

export async function collapseDevBadge(page: Page) {
  const badge = page.getByRole("button", { name: "Collapse issues badge" });
  if (await badge.isVisible()) {
    await badge.click();
  }
}

export async function openFilter(page: Page, group: FilterLabel) {
  const panel = page.getByRole("dialog", { name: "Filters", exact: true });
  if (!(await panel.isVisible())) {
    await filterOpener(page, group).click();
    return;
  }
  await panel
    .getByRole("group", { name: "Filter groups" })
    .getByRole("button", { name: group, exact: true })
    .click();
}

export function filterOpener(page: Page, group: FilterLabel) {
  return page
    .getByRole("group", { name: "Discovery filters" })
    .getByRole("button", { name: new RegExp(`^${group}(?::|$)`) });
}

export async function clearFilters(page: Page) {
  await page
    .getByRole("group", { name: "Discovery filters" })
    .getByRole("button", { name: "Clear all", exact: true })
    .click();
}

export async function openNameSearch(page: Page) {
  const open = page.getByRole("button", { name: "Open search", exact: true });
  if (await open.isVisible()) {
    await open.click();
  }
  const search = page.getByRole("search");
  await expect(search).toBeVisible();
  return search;
}

export async function expectCompactMobileHeader(page: Page, brandName: string) {
  const menu = page.getByRole("button", { name: "Site menu", exact: true });
  const brand = page.getByRole("link", { name: brandName, exact: true });
  const search = page.getByRole("button", { name: "Open search", exact: true });
  const header = page.locator("header").filter({ has: menu });
  await expect(menu).toBeInViewport({ ratio: 1 });
  await expect(brand).toBeInViewport({ ratio: 1 });
  await expect(search).toBeInViewport({ ratio: 1 });

  const headerBox = (await header.boundingBox())!;
  const menuBox = (await menu.boundingBox())!;
  const brandBox = (await brand.boundingBox())!;
  const searchBox = (await search.boundingBox())!;
  expect(headerBox.height).toBeLessThanOrEqual(56);
  expect(menuBox.x - headerBox.x).toBeLessThanOrEqual(16);
  expect(
    headerBox.x + headerBox.width - searchBox.x - searchBox.width,
  ).toBeLessThanOrEqual(16);
  expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(brandBox.x);
  expect(brandBox.x + brandBox.width).toBeLessThanOrEqual(searchBox.x);
  expect(
    Math.abs(
      brandBox.x + brandBox.width / 2 - (headerBox.x + headerBox.width / 2),
    ),
  ).toBeLessThanOrEqual(1);
  expect(
    Math.abs(
      menuBox.y + menuBox.height / 2 - (searchBox.y + searchBox.height / 2),
    ),
  ).toBeLessThanOrEqual(1);
}

export async function openResultList(page: Page) {
  const showList = page.getByRole("button", {
    name: "Expand list",
    exact: true,
  });
  if (await showList.isVisible()) {
    await showList.click();
  }
  const list = page.getByRole("region", { name: "List results" });
  await expect(list).toBeVisible();
  return list;
}

export async function swipeVertically(
  page: Page,
  locator: Locator,
  dy: number,
) {
  await expect(locator).toBeInViewport();
  const box = (await locator.boundingBox())!;
  const x = Math.round(box.x + box.width / 2);
  const y = Math.round(box.y + box.height / 2);
  const touch = await page.context().newCDPSession(page);
  try {
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
    });
    for (const fraction of [0.25, 0.5, 0.75, 1]) {
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y: y + dy * fraction }],
      });
    }
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  } finally {
    await touch.detach();
  }
}

export async function openEdition(page: Page, name: string) {
  let link = page.getByRole("link", {
    name: `Open page for ${name}`,
    exact: true,
    includeHidden: true,
  });
  if (!(await link.isVisible())) {
    const href = await link.getAttribute("href");
    link = page
      .getByRole("region", { name: "Selected edition details" })
      .getByRole("link", { name: /^View (festival|conference)$/ });
    await expect(link).toHaveAttribute("href", href!);
  }
  const popup = page.waitForEvent("popup");
  await link.click();
  return popup;
}
