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

test("the video plays inline and follows the catalog steps", async ({
  page,
}) => {
  await page.goto("http://localhost:3137/");
  const quotes = page.getByRole("button", { name: "Quotes", exact: true });
  await quotes.click();
  await expect(quotes).toHaveAttribute("aria-current", "step");

  await expect(
    page.getByText("Agents save a quote for each event detail."),
  ).toBeVisible();

  const playStory = page.getByRole("button", { name: "Play story" });
  await expect(playStory).toBeVisible();

  const watch = page.getByRole("button", {
    name: /From website to catalog.*Watch video/,
  });
  const video = page.locator("video");
  await expect(video).toHaveCount(0);
  await watch.click();
  await expect(video).toBeVisible();
  await expect(playStory).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(video).toBeFocused();
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeGreaterThan(0);
  await video.evaluate((v: HTMLVideoElement) => {
    v.textTracks[0].mode = "showing";
  });
  await expect
    .poll(() =>
      video.evaluate((v: HTMLVideoElement) => v.textTracks[0].cues?.length),
    )
    .toBeGreaterThan(0);

  await quotes.click();
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeGreaterThanOrEqual(12.65);
  await expect(quotes).toHaveAttribute("aria-current", "step");
  await video.evaluate((v: HTMLVideoElement) => {
    v.pause();
    v.currentTime = 40;
  });
  await expect(
    page.getByRole("button", { name: "Catalog", exact: true }),
  ).toHaveAttribute("aria-current", "step");
  await video.evaluate((v: HTMLVideoElement) => {
    v.currentTime = 5;
  });
  await expect(
    page.getByRole("button", { name: "Websites", exact: true }),
  ).toHaveAttribute("aria-current", "step");
});
