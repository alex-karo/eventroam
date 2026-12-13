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
  const connect = vi.spyOn(chromium, "connectOverCDP").mockResolvedValue({
    close,
    newPage: vi.fn().mockResolvedValue({
      goto: vi.fn().mockResolvedValue({ status: () => 403 }),
    }),
  } as never);
  await expect(
    getLightpandaResponse(target, {
      endpoint,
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
  expect(connect).toHaveBeenCalledWith(endpoint, { timeout: 10_000 });
  expect(close).toHaveBeenCalledOnce();
});

type EvaluateHtml = (
  read: (root: Pick<Element, "outerHTML">, limit: number) => string | null,
  limit: number,
) => string | null;

function mockHtmlPage(evaluate: EvaluateHtml, contentType = "text/html") {
  const readHtml = vi.fn(evaluate);
  vi.spyOn(chromium, "connectOverCDP").mockResolvedValue({
    close: vi.fn().mockResolvedValue(undefined),
    newPage: vi.fn().mockResolvedValue({
      goto: vi.fn().mockResolvedValue({
        status: () => 200,
        headers: () => ({ "content-type": contentType }),
      }),
      url: () => target,
      locator: () => ({ evaluate: readHtml }),
    }),
  } as never);
  return readHtml;
}

it("rejects oversized UTF-8 HTML returned by the renderer", async () => {
  const outerHTML = `<html>${"é".repeat(5 * 512 * 1024)}</html>`;
  mockHtmlPage(() => outerHTML);
  await expect(
    getLightpandaResponse(target, { endpoint, resolver }),
  ).rejects.toMatchObject({ message: "oversized_response" });
});

it.each([0, 1])(
  "applies the 5 MiB DOM limit with %i extra bytes",
  async (extra) => {
    vi.stubEnv("LIGHTPANDA_URL", endpoint);
    const start = "<html><p>Festival dates</p><!--";
    const end = "--></html>";
    const padding = "x".repeat(5 * 1024 * 1024 - start.length - end.length - 1);
    const outerHTML = start + padding + (extra ? "é" : "x") + end;
    const readHtml = mockHtmlPage((read, limit) => read({ outerHTML }, limit));
    const page = await readPage(target, {
      budget: createResearchBudget(),
      resolver,
      firecrawlKey: "",
      request: vi.fn().mockResolvedValue({
        finalUrl: target,
        status: 403,
        contentType: "text/html",
        body: Buffer.from("Forbidden"),
      }),
    });
    if (extra) {
      expect(readHtml).toHaveReturnedWith(null);
      expect(page).toMatchObject({ status: "failed", reasonCode: "http_403" });
    } else {
      expect(page).toMatchObject({
        status: "ok",
        method: "lightpanda",
        markdown: expect.stringContaining("Festival dates"),
      });
      expect(page.reasonCode).toBeUndefined();
    }
  },
);

it("reads rendered HTML with a mixed-case content type after a direct 403", async () => {
  vi.stubEnv("LIGHTPANDA_URL", endpoint);
  mockHtmlPage(
    (read, limit) =>
      read({ outerHTML: "<html><p>Festival dates</p></html>" }, limit),
    "Text/HTML; Charset=UTF-8",
  );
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
