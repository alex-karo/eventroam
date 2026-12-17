import { setTimeout as wait } from "node:timers/promises";
import { afterEach, expect, it, vi } from "vitest";
import { createResearchBudget } from "./budget";
import { decisionModel, scoreDecisions } from "./openrouter-decisions";

vi.mock("node:timers/promises", () => ({
  setTimeout: vi.fn().mockResolvedValue(undefined),
}));
const waitMock = vi.mocked(wait);

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function providerError(status: number, retryAfter?: string) {
  return Response.json(
    { error: { code: status, message: "Provider details" } },
    { status, headers: retryAfter ? { "Retry-After": retryAfter } : undefined },
  );
}

function fixture(durationMs = 10_000) {
  const budget = createResearchBudget({ durationMs });
  const fetchMock = vi.fn<typeof fetch>();
  const abort = new AbortController();
  const options = { apiKey: "test-key", budget, signal: abort.signal };
  vi.stubGlobal("fetch", fetchMock);
  return {
    abort,
    budget,
    fetchMock,
    run() {
      budget.consumeModelCall();
      return scoreDecisions(
        { output: "Example" },
        { check: "Example?" },
        options,
      );
    },
  };
}

it("recovers after honoring Retry-After in seconds and as a date", async () => {
  vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-17T12:00:00Z"));
  const { budget, fetchMock, run } = fixture();
  fetchMock
    .mockResolvedValueOnce(providerError(429, "2"))
    .mockResolvedValueOnce(providerError(429, "Thu, 17 Dec 2026 12:00:03 GMT"))
    .mockResolvedValueOnce(
      Response.json({
        model: decisionModel,
        answers: { check: { type: "noul", noul: 1 } },
        usage: { input_tokens: 10, output_tokens: 1 },
      }),
    );
  await expect(run()).resolves.toEqual({
    model: decisionModel,
    scores: { check: 1 },
  });
  expect(waitMock.mock.calls.map(([ms]) => ms)).toEqual([2000, 3000]);
  expect(fetchMock).toHaveBeenCalledTimes(3);
  expect(budget.snapshot().modelCalls).toBe(3);
});

it("reports HTTP 429 after three retries, including when its body is unreadable", async () => {
  const { budget, fetchMock, run } = fixture();
  fetchMock.mockResolvedValueOnce(providerError(429, "-1")).mockImplementation(
    async () =>
      new Response("{", {
        status: 429,
        headers: { "Content-Type": "application/json" },
      }),
  );
  await expect(run()).resolves.toEqual({
    error: "OpenRouter returned HTTP 429",
  });
  expect(waitMock.mock.calls.map(([ms]) => ms)).toEqual([500, 1000, 2000]);
  expect(fetchMock).toHaveBeenCalledTimes(4);
  expect(budget.snapshot().modelCalls).toBe(4);
});

it.each([
  [429, "20"],
  [503, "0"],
] as const)(
  "stops on HTTP %s when there is no eligible retry",
  async (status, header) => {
    const { budget, fetchMock, run } = fixture();
    fetchMock.mockResolvedValueOnce(providerError(status, header));
    await expect(run()).resolves.toEqual({
      error: `OpenRouter returned HTTP ${status}`,
    });
    expect(waitMock).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(budget.snapshot().modelCalls).toBe(1);
  },
);

it("stops waiting to retry when ingestion is canceled", async () => {
  const { abort, fetchMock, run } = fixture();
  fetchMock.mockResolvedValueOnce(providerError(429, "1"));
  waitMock.mockImplementationOnce(async (_ms, _value, options) => {
    abort.abort();
    options?.signal?.throwIfAborted();
  });
  await expect(run()).resolves.toHaveProperty("error");
  expect(waitMock.mock.calls[0]?.[2]?.signal?.aborted).toBe(true);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("rechecks the deadline after waiting", async () => {
  const now = vi.spyOn(Date, "now").mockReturnValue(0);
  const { budget, fetchMock, run } = fixture(2000);
  fetchMock.mockResolvedValueOnce(providerError(429, "1"));
  waitMock.mockImplementationOnce(async () => {
    now.mockReturnValue(budget.deadline);
  });
  await expect(run()).resolves.toHaveProperty("error");
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(budget.snapshot().modelCalls).toBe(1);
});
