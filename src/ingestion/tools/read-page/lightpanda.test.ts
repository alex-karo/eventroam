import { afterEach, expect, it, vi } from "vitest";
import { chromium } from "playwright-core";
import { createResearchBudget } from "../../runtime/budget";
import { getLightpandaResponse } from "./lightpanda";
import { readPage } from "./read";

const target = "https://festival.example/";
const endpoint = "ws://lightpanda:9222/";
const resolver = async () => [{ address: "8.8.8.8", family: 4 }];

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

it("treats a rendered 403 as a render failure that permits fallback", async () => {
  const close = vi.fn().mockResolvedValue(undefined);
  vi.spyOn(chromium, "connectOverCDP").mockResolvedValue({
    close,
    newPage: vi.fn().mockResolvedValue({
      goto: vi.fn().mockResolvedValue({ status: () => 403 }),
    }),
  } as never);
  await expect(
    getLightpandaResponse(target, {
      endpoint,
      maxBytes: 1024,
      timeoutMs: 10_000,
      resolver,
    }),
  ).rejects.toMatchObject({
    message: "lightpanda_render_failed",
    stopsFallback: false,
    details: {
      renderStage: "navigate",
      renderFailure: "http_status",
      renderHttpStatus: 403,
    },
  });
  expect(close).toHaveBeenCalledOnce();
});

it("reports a robots restriction from the browser as a stop reason", async () => {
  const close = vi.fn().mockResolvedValue(undefined);
  vi.spyOn(chromium, "connectOverCDP").mockResolvedValue({
    close,
    newPage: vi.fn().mockResolvedValue({
      goto: vi
        .fn()
        .mockRejectedValue(new Error("Page.navigate: RobotsBlocked")),
    }),
  } as never);
  await expect(
    getLightpandaResponse(target, {
      endpoint,
      maxBytes: 1024,
      timeoutMs: 10_000,
      resolver,
    }),
  ).rejects.toMatchObject({
    message: "lightpanda_robots",
    stopsFallback: true,
  });
  expect(close).toHaveBeenCalledOnce();
});

it("reads rendered HTML with a mixed-case content type after a direct 403", async () => {
  vi.stubEnv("LIGHTPANDA_URL", endpoint);
  vi.spyOn(chromium, "connectOverCDP").mockResolvedValue({
    close: vi.fn().mockResolvedValue(undefined),
    newPage: vi.fn().mockResolvedValue({
      goto: vi.fn().mockResolvedValue({
        status: () => 200,
        headers: () => ({ "content-type": "Text/HTML; Charset=UTF-8" }),
      }),
      url: () => target,
      locator: () => ({
        evaluate: vi
          .fn()
          .mockResolvedValue("<html><p>Festival dates</p></html>"),
      }),
    }),
  } as never);
  const page = await readPage(target, {
    budget: createResearchBudget(),
    resolver,
    request: vi.fn().mockResolvedValue({
      finalUrl: target,
      status: 403,
      contentType: "text/html",
      body: Buffer.from("Forbidden"),
    }),
  });
  expect(page).toMatchObject({
    status: "ok",
    method: "lightpanda",
    markdown: expect.stringContaining("Festival dates"),
  });
});
