import { afterEach, expect, it, vi } from "vitest";
import { chromium } from "playwright-core";
import { getLightpandaResponse } from "./lightpanda";

afterEach(() => vi.restoreAllMocks());

it("treats a rendered 403 as a render failure that permits fallback", async () => {
  const close = vi.fn().mockResolvedValue(undefined);
  vi.spyOn(chromium, "connectOverCDP").mockResolvedValue({
    close,
    newPage: vi.fn().mockResolvedValue({
      goto: vi.fn().mockResolvedValue({ status: () => 403 }),
    }),
  } as never);
  const error = await getLightpandaResponse("https://festival.example/", {
    endpoint: "ws://lightpanda:9222/",
    maxBytes: 1024,
    timeoutMs: 10000,
    resolver: async () => [{ address: "8.8.8.8", family: 4 }],
  }).catch((failure: unknown) => failure);
  expect(error).toMatchObject({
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
