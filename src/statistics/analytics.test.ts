// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://stats.eventroam.org/?analytics=on"}
import { expect, test, vi } from "vitest";

test("private statistics does not start analytics even with consent and a client error", async () => {
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_test");
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_HOST", "https://analytics.example.test");
  const frame = vi.fn();
  vi.stubGlobal("requestAnimationFrame", frame);
  try {
    localStorage.setItem("eventroam.analytics.choice", "0");
    await import("@/instrumentation-client");
    expect(localStorage.getItem("eventroam.analytics.choice")).toBe("0");
    localStorage.setItem("eventroam.analytics.choice", "1");
    const { reportClientError, startAnalytics } =
      await import("@/site/analytics-client");
    reportClientError(new Error("Private error"));
    startAnalytics();
    expect(frame).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});
