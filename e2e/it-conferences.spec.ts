import { expectCompactMobileHeader, openFilter } from "./discovery-controls";
import { expect, test } from "./fixtures";

const it = "http://it.localhost:3137";
const period = "from=2027-03-01&to=2027-03-31";
const edition = "/events/fictional-cloud-qa/helsinki-2027";

test("IT visitors find a conference by topic and technology and return to their selection", async ({
  isMobile,
  page,
}) => {
  await page.goto(`${it}/?${period}&view=list`);
  const list = page.getByRole("region", { name: "List results" });
  const map = page.getByRole("region", { name: "Map results" });
  const toggle = page.locator('[aria-controls="edition-results"]');
  const followMap = page.getByRole("checkbox", { name: "Follow map" });
  await expect(list).toBeVisible();
  if (isMobile) {
    await expectCompactMobileHeader(page, "Eventroam IT conferences");
    await expect(map).toBeHidden();
    await expect(toggle).toHaveCount(1);
    await expect(toggle).toHaveAccessibleName("Show map");
    await expect(followMap).toHaveCount(0);
    await expect(page.getByText("2 conferences", { exact: true })).toHaveCount(
      1,
    );
  }
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveAccessibleName("2 conferences");
  await openFilter(page, "Topics");
  await page.getByRole("checkbox", { name: "Testing & QA" }).check();
  await page.getByRole("button", { name: "Show 2 events" }).click();
  const names = page.getByTestId("result-name");
  await expect(names).toHaveText([
    "Fictional Cloud QA",
    "Fictional Testing Days",
  ]);
  if (isMobile) {
    await expect(
      list.getByRole("button", {
        name: "Preview: Fictional Testing Days 2027",
        exact: true,
      }),
    ).toBeVisible();
  }
  await expect(
    page.getByRole("button", { name: "Topics: Testing & QA" }),
  ).toHaveText(/Topics\s*· 1/);
  await expect(
    page.getByRole("button", { name: "Tech", exact: true }),
  ).toBeVisible();
  await openFilter(page, "Tech");
  await page
    .getByRole("searchbox", { name: "Search technologies" })
    .fill("K8s");
  await page.getByRole("checkbox", { name: "Kubernetes" }).check();
  await page.getByRole("button", { name: "Show 1 event" }).click();
  await expect(names).toHaveText(["Fictional Cloud QA"]);
  await expect(heading).toHaveAccessibleName("1 conference");
  await expect(
    page.getByRole("button", { name: "Tech: Kubernetes" }),
  ).toHaveText(/Tech\s*· 1/);
  const saved = page.url();
  expect(new URL(saved).searchParams.get("topic")).toBe("testing-qa");
  expect(new URL(saved).searchParams.get("technology")).toBe("kubernetes");
  const result = list.getByRole("button", {
    name: isMobile
      ? "Preview: Fictional Cloud QA 2027"
      : "Show on map: Fictional Cloud QA 2027",
  });
  await result.click();
  const preview = page.getByRole("region", {
    name: "Selected edition details",
  });
  if (isMobile) {
    await expect(map).toBeHidden();
    await expect(list).toBeVisible();
    await expect(result).toHaveAttribute("aria-expanded", "true");
    await expect(
      preview.getByText("English, Finnish", { exact: true }),
    ).toBeVisible();
  }
  await expect(
    preview.getByText("Example Hall, Helsinki, Finland", { exact: true }),
  ).toBeVisible();
  await expect(
    preview.getByRole("button", { name: "Approximate location" }),
  ).toBeVisible();
  await expect(
    preview.getByRole("button", { name: "Tentative dates" }),
  ).toHaveCount(0);
  await expect(preview.getByText("Hybrid", { exact: true })).toBeVisible();
  await expect(
    preview.getByText("Testing & QA", { exact: true }),
  ).toBeVisible();
  await expect(preview.getByText("Kubernetes", { exact: true })).toBeVisible();
  await expect(preview.locator(".date-range")).toHaveText("8–12 Mar 2027");
  const price = preview.locator(".price-amount");
  await expect(price).toBeVisible();
  await expect(price).toHaveText("€240.00");
  await price.scrollIntoViewIfNeeded();
  await expect(price).toBeInViewport();
  await expect(
    preview.getByRole("link", { name: "Details", exact: true }),
  ).toBeInViewport();
  const opened = page.waitForEvent("popup");
  await preview.getByRole("link", { name: "Details", exact: true }).click();
  const detail = await opened;
  await expect(detail).toHaveURL(it + edition);
  await expect(detail.locator("link[rel=canonical]")).toHaveAttribute(
    "href",
    it + edition,
  );
  const footer = detail.getByRole("contentinfo");
  await expect(
    footer.getByRole("link", { name: "Privacy policy" }),
  ).toHaveAttribute("href", "/privacy");
  await expect(
    footer.getByRole("link", { name: "About project" }),
  ).toHaveAttribute("href", "http://localhost:3137");
  await expect(detail.locator(".date-range").first()).toHaveText(
    "8–12 Mar 2027",
  );
  const facts = detail.locator(".edition-facts");
  await expect(facts.getByText("Hybrid", { exact: true })).toBeVisible();
  const languages = facts.locator(".fact").filter({
    has: detail.getByText("English, Finnish", { exact: true }),
  });
  await expect(
    languages.getByText("English, Finnish", { exact: true }),
  ).toBeVisible();
  await expect(
    languages.getByText("Talk languages:", { exact: true }),
  ).toHaveClass("sr-only");
  await expect(languages.locator('svg[aria-hidden="true"]')).toBeVisible();
  const actions = detail.getByRole("complementary", {
    name: "Tickets",
  });
  await expect(actions.locator(".price-amount")).toHaveText("€240.00");
  await expect(actions.getByText("One person, all venue days.")).toBeVisible();
  await expect(detail.getByText(/Free online stream/)).toHaveCount(0);
  await expect(
    actions
      .getByRole("navigation", { name: "Organizer links" })
      .getByRole("link", { name: "Website", exact: true }),
  ).toHaveAttribute("href", "https://example.org/cloud-qa");
  await expect(
    actions.getByRole("link", { name: /^(Get tickets|Tickets \(2027\))$/ }),
  ).toHaveAttribute("href", "https://example.org/cloud-qa/tickets");
  await expect(
    actions.getByRole("link", { name: "Ticket categories and terms" }),
  ).toHaveCount(0);
  await expect(detail.locator(".edition-featured-ticket")).toContainText(
    "Conference pass",
  );
  await expect(
    detail.locator("#tickets").getByText("Availability not reported"),
  ).toHaveCount(0);
  await expect(detail.locator("#tickets").getByText("Day pass")).toBeVisible();
  await detail.close();
  await expect(
    preview.getByRole("link", { name: "Details", exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(saved);
  if (isMobile) {
    await result.click();
    await expect(preview).toHaveCount(0);
    await expect(result).toBeFocused();
    await expect(list).toBeVisible();
    await expect(map).toBeHidden();
    await expect(toggle).toHaveAccessibleName("Show map");
    await toggle.click();
    await expect(map).toBeVisible();
    await expect(list).toBeHidden();
    await expect(toggle).toHaveCount(1);
    await expect(toggle).toHaveAccessibleName("Expand list");
    await expect(followMap).toHaveCount(0);
    await expect(heading).toHaveAccessibleName("1 conference");
    await expect(page.getByText("1 conference", { exact: true })).toHaveCount(
      1,
    );
  }
  await page.goto(saved);
  await expect(names).toHaveText(["Fictional Cloud QA"]);
  const brand = page.getByRole("link", { name: "Eventroam IT conferences" });
  await expect(brand).toHaveText("Eventroam.IT");
  await brand.click();
  await expect(page).toHaveURL(it + "/");
  await expect(
    page.getByRole("button", { name: "Tech", exact: true }),
  ).toBeVisible();
});

test("an old IT address on Festivals opens the current IT edition", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop");
  const pageResponse = await page.goto("/events/fictional-cloud-days/spring");
  expect(pageResponse?.request().redirectedFrom()).toBeTruthy();
  await expect(page).toHaveURL(it + edition);
  await expect(
    page.getByRole("heading", { name: "Fictional Cloud QA 2027" }),
  ).toBeVisible();
});
