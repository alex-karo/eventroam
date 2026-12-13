import { expectCompactMobileHeader, openFilter } from "./discovery-controls";
import { expect, test } from "./fixtures";

const it = "http://it.localhost:3137";
const period = "from=2027-03-01&to=2027-03-31";
const edition = "/events/fictional-cloud-qa/helsinki-2027";

const filteredList = `${it}/?${period}&topic=testing-qa&technology=kubernetes&view=list`;

test("IT visitors filter conferences and return from details to their selection", async ({
  isMobile,
  page,
}) => {
  await page.goto(`${it}/?${period}&view=list`);
  const heading = page.getByRole("heading", { level: 1 });
  const names = page.getByTestId("result-name");
  await expect(heading).toHaveAccessibleName("2 conferences");

  await openFilter(page, "Topics");
  await page.getByRole("checkbox", { name: "Testing & QA" }).check();
  await page.getByRole("button", { name: "Show 2 events" }).click();
  await expect(names).toHaveText([
    "Fictional Cloud QA",
    "Fictional Testing Days",
  ]);
  await expect(
    page.getByRole("button", { name: "Topics: Testing & QA" }),
  ).toHaveText(/Topics\s*· 1/);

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

  await page
    .getByRole("button", {
      name: isMobile
        ? "Preview: Fictional Cloud QA 2027"
        : "Show on map: Fictional Cloud QA 2027",
    })
    .click();
  const preview = page.getByRole("region", {
    name: "Selected edition details",
  });
  const detailsLink = preview.getByRole("link", {
    name: "Details",
    exact: true,
  });
  await expect(detailsLink).toBeInViewport();
  const opened = page.waitForEvent("popup");
  await detailsLink.click();
  const detail = await opened;
  await expect(detail).toHaveURL(it + edition);
  await expect(detail.getByRole("heading", { level: 1 })).toHaveText(
    "Fictional Cloud QA 2027",
  );
  await detail.close();

  await expect(detailsLink).toBeVisible();
  await expect(page).toHaveURL(saved);
  await page.reload();
  await expect(names).toHaveText(["Fictional Cloud QA"]);
  await page.getByRole("link", { name: "Eventroam IT conferences" }).click();
  await expect(page).toHaveURL(it + "/");
  await expect(
    page.getByRole("button", { name: "Tech", exact: true }),
  ).toBeVisible();
});

test("mobile IT list keeps focus when the inline preview closes", async ({
  isMobile,
  page,
}) => {
  test.skip(!isMobile, "This checks the mobile list and map controls.");
  await page.goto(filteredList);
  await expectCompactMobileHeader(page, "Eventroam IT conferences");
  const list = page.getByRole("region", { name: "List results" });
  const map = page.getByRole("region", { name: "Map results" });
  const toggle = page.locator('[aria-controls="edition-results"]');
  const result = list.getByRole("button", {
    name: "Preview: Fictional Cloud QA 2027",
  });
  const preview = list.getByRole("region", {
    name: "Selected edition details",
  });

  await result.click();
  await expect(result).toHaveAttribute("aria-expanded", "true");
  await expect(map).toBeHidden();
  await expect(
    preview.getByText("English, Finnish", { exact: true }),
  ).toBeVisible();
  await expect(preview.getByText("€240.00", { exact: true })).toBeVisible();
  await expect(
    preview.getByRole("link", { name: "Details", exact: true }),
  ).toBeInViewport();
  await result.click();
  await expect(preview).toHaveCount(0);
  await expect(result).toBeFocused();
  await expect(toggle).toHaveAccessibleName("Show map");
  await toggle.click();
  await expect(map).toBeVisible();
  await expect(list).toBeHidden();
  await expect(toggle).toHaveAccessibleName("Expand list");
  await expect(page.getByRole("checkbox", { name: "Follow map" })).toHaveCount(
    0,
  );
  await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName(
    "1 conference",
  );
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
