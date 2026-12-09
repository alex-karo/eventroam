import { expect, type Page } from "@playwright/test";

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
