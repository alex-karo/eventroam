import { openFilter } from "./discovery-controls";
import { expect, test } from "./fixtures";

const it = "http://it.localhost:3137";
const period = "from=2027-03-01&to=2027-03-31";
const edition = "/events/fictional-cloud-qa/helsinki-2027";

test("IT visitors find a conference by topic and technology and return to their selection", async ({
  page,
}, testInfo) => {
  await page.goto(`${it}/?${period}&view=list`);
  await openFilter(page, "Topics");
  await page.getByRole("checkbox", { name: "Testing & QA" }).check();
  await page.getByRole("button", { name: "Show 2 events" }).click();
  const names = page.locator(".edition-list .edition-name");
  await expect(names).toHaveText([
    "Fictional Cloud QA",
    "Fictional Testing Days",
  ]);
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
  await expect(
    page.getByRole("button", { name: "Tech: Kubernetes" }),
  ).toHaveText(/Tech\s*· 1/);
  const saved = page.url();
  expect(new URL(saved).searchParams.get("topic")).toBe("testing-qa");
  expect(new URL(saved).searchParams.get("technology")).toBe("kubernetes");
  await names.click();
  const preview = page.getByRole("region", {
    name: "Selected edition details",
  });
  await expect(preview.getByText("Hybrid", { exact: true })).toBeVisible();
  await expect(
    preview.getByText("Testing & QA", { exact: true }),
  ).toBeVisible();
  await expect(preview.getByText("Kubernetes", { exact: true })).toBeVisible();
  await expect(preview.locator(".date-range")).toHaveText("8–12 Mar 2027");
  const price = preview.locator(".price-amount");
  const mobile = testInfo.project.name === "mobile";
  if (mobile) {
    await expect(price).toBeHidden();
    await preview.getByRole("button", { name: "Expand details" }).click();
  }
  await expect(price).toBeVisible();
  await expect(price).toHaveText("€240.00");
  if (mobile) {
    await preview.getByRole("button", { name: "Collapse details" }).click();
    await expect(price).toBeHidden();
  }
  const opened = page.waitForEvent("popup");
  await preview.getByRole("link", { name: "View conference" }).click();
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
    preview.getByRole("link", { name: "View conference" }),
  ).toBeVisible();
  await expect(page).toHaveURL(saved);
  await page.goto(saved);
  await expect(names).toHaveText(["Fictional Cloud QA"]);
  await page.getByRole("link", { name: "Eventroam IT conferences" }).click();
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
