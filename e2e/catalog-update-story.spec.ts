import { expect, test } from "./fixtures";

test("the catalog story starts after its scripts load", async ({ page }) => {
  const scripts = Promise.withResolvers<void>();
  await page.route(/\/_next\/static\/.*\.js(?:\?|$)/, async (route) => {
    await scripts.promise;
    await route.continue();
  });

  const websites = page.getByRole("button", { name: "Websites", exact: true });
  const quotes = page.getByRole("button", { name: "Quotes", exact: true });

  try {
    await page.goto("http://localhost:3137/", { waitUntil: "commit" });
    await expect(websites).toHaveAttribute("aria-current", "step");
    await expect(websites).toHaveCSS("animation-play-state", "paused");
  } finally {
    scripts.resolve();
  }

  await expect(quotes).toHaveAttribute("aria-current", "step", {
    timeout: 15_000,
  });
});
