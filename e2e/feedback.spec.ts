import { test, expect } from "./fixtures";

test("the project footer keeps feedback after a failed request", async ({
  page,
}) => {
  await page.goto("http://localhost:3137/");
  await page.getByRole("button", { name: "Send feedback" }).click();
  const dialog = page.getByRole("dialog");
  const message = dialog.getByLabel("What would you like to tell us?");
  await message.fill("Please add more maps.");
  const ids: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/feedback")) {
      ids.push(request.postDataJSON().id);
    }
  });
  await page.route(
    "**/api/feedback",
    (route) => route.fulfill({ status: 503 }),
    { times: 2 },
  );
  const send = dialog.getByRole("button", { name: "Send feedback" });
  await send.click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(message).toHaveValue("Please add more maps.");
  await send.click();
  await expect(send).toBeEnabled();
  expect(ids).toHaveLength(2);
  expect(ids[1]).toBe(ids[0]);
  await message.fill("Please add more maps and filters.");
  await send.click();
  await expect(dialog.getByRole("heading")).toHaveText("Thank you!");
  expect(ids[2]).not.toBe(ids[0]);
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toHaveCount(0);
});

test("suggest a conference from the IT menu", async ({ page }) => {
  await page.goto("http://it.localhost:3137/");
  const menu = page.getByRole("button", { name: "Site menu" });
  await menu.click();
  await page
    .getByRole("navigation", { name: "Site links" })
    .getByRole("button", { name: "Suggest a conference" })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Conference name").fill("Example conference");
  await dialog
    .getByLabel("Official website or announcement")
    .fill("https://example.org");
  await dialog.getByRole("button", { name: "Send suggestion" }).click();
  await expect(dialog.getByRole("heading")).toHaveText("Thank you!");
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
});

test("a festival report identifies its edition", async ({ page }) => {
  await page.goto("/events/fictional-field-days/2027");
  await page.getByRole("button", { name: "Report an error" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Fictional Field Days 2027")).toBeVisible();
  await dialog.getByLabel("What needs to change?").fill("Check the dates.");
  const report = page.waitForRequest("**/api/feedback");
  await dialog.getByRole("button", { name: "Send report" }).click();
  expect((await report).postDataJSON().path).toBe(
    "/events/fictional-field-days/2027",
  );
  await expect(dialog.getByRole("heading")).toHaveText("Thank you!");
});
