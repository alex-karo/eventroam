// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";

vi.mock("posthog-js", () => ({
  default: {
    init: vi.fn(),
    capture: vi.fn(),
    captureException: vi.fn(),
    opt_in_capturing: vi.fn(),
    opt_out_capturing: vi.fn(),
  },
}));

let instanceNumber = 0;
let client: import("posthog-js").PostHog | undefined;
const frames: FrameRequestCallback[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  vi.resetModules();
  localStorage.clear();
  sessionStorage.clear();
  for (const cookie of document.cookie.split(";")) {
    document.cookie = `${cookie.split("=")[0]}=; Max-Age=0; path=/`;
  }
  window.history.replaceState(null, "", "/");
  document.title = "";
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_test");
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_HOST", "https://analytics.example.test");
  vi.stubEnv("NODE_ENV", "test");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}")));
  frames.length = 0;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
    frames.push(callback),
  );
});
afterEach(async () => {
  await client?.shutdown();
  client = undefined;
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function nextFrame() {
  for (const callback of frames.splice(0)) {
    callback(performance.now());
  }
}

async function initialize(
  beforeLoad?: () => void | Promise<void>,
  {
    beforeStart,
    afterLoaded,
  }: {
    beforeStart?: () => void | Promise<void>;
    afterLoaded?: () => void;
  } = {},
) {
  const { PostHog } =
    await vi.importActual<typeof import("posthog-js")>("posthog-js");
  const { default: posthog } = await import("posthog-js");
  vi.mocked(posthog.init).mockImplementation((token, config) => {
    client = new PostHog().init(
      token,
      {
        ...config,
        request_batching: false,
        disable_external_dependency_loading: true,
        loaded: (instance) => {
          config?.loaded?.(instance);
          afterLoaded?.();
        },
      },
      `privacy_test_${instanceNumber++}`,
    );
    return client!;
  });
  vi.mocked(posthog.captureException).mockImplementation((error) =>
    client!.captureException(error),
  );
  vi.mocked(posthog.opt_in_capturing).mockImplementation((options) =>
    client!.opt_in_capturing(options),
  );
  vi.mocked(posthog.opt_out_capturing).mockImplementation(() =>
    client!.opt_out_capturing(),
  );
  vi.mocked(posthog.capture).mockImplementation((...args) =>
    client!.capture(...args),
  );
  const previousStarts = vi.mocked(posthog.init).mock.calls.length;
  await import("./instrumentation-client");
  expect(frames).toHaveLength(0);
  await beforeStart?.();
  const { startAnalytics } = await import("./site/analytics-client");
  startAnalytics();
  nextFrame();
  await vi.dynamicImportSettled();
  expect(posthog.init).toHaveBeenCalledTimes(previousStarts);
  await beforeLoad?.();
  nextFrame();
  await vi.dynamicImportSettled();
  return posthog;
}

async function observePageviews() {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  const { PostHog } =
    await vi.importActual<typeof import("posthog-js")>("posthog-js");
  const capture = vi.spyOn(PostHog.prototype, "capture");
  return () =>
    capture.mock.results.flatMap((result, index) =>
      capture.mock.contexts[index] === client &&
      result.value?.event === "$pageview"
        ? [result.value.properties]
        : [],
    );
}

function expectOnlyConsentStorage() {
  expect(
    Object.keys(localStorage).filter(
      (key) =>
        key !== "eventroam.analytics.choice" &&
        key !== "eventroam.analytics.choice_out_at",
    ),
  ).toEqual([]);
  const optOutAt = localStorage.getItem("eventroam.analytics.choice_out_at");
  if (optOutAt !== null) {
    expect(optOutAt).toMatch(/^\d+$/);
  }
  expect(Object.keys(sessionStorage)).toEqual([]);
  expect(document.cookie).toBe("");
}

function expectCookieless() {
  const page = client!.capture("$pageview");
  expect(page?.properties.distinct_id).toBe("$posthog_cookieless");
  expect(page?.properties.$process_person_profile).toBe(false);
  expectOnlyConsentStorage();
}

test("pending and rejected visitors get cookieless events with limited payloads", async () => {
  window.history.replaceState(
    null,
    "",
    "/?q=private-search&utm_source=github&utm_medium=readme&utm_campaign=eventroam&utm_content=eventroam&gclid=private-ad&fbclid=private-social#private-fragment",
  );
  await initialize();
  expectCookieless();
  expect(client!.get_explicit_consent_status()).toBe("pending");
  expect(localStorage.length).toBe(0);
  const page = client!.capture("$pageview");
  expect(page?.properties.$current_url).toBe(window.location.origin + "/");
  for (const secret of [
    "private-search",
    "private-fragment",
    "private-ad",
    "private-social",
  ]) {
    expect(JSON.stringify(page)).not.toContain(secret);
  }
  const campaign = {
    utm_source: "github",
    utm_medium: "readme",
    utm_campaign: "eventroam",
    utm_content: "eventroam",
  };
  expect(page?.properties).toMatchObject(campaign);
  expect(
    client!.capture("$pageview", { ph_keyword: "private-term" })?.properties
      .ph_keyword,
  ).toBeUndefined();
  expect(
    client!.capture("discovery_filters_applied", { result_count: 3 })
      ?.properties.result_count,
  ).toBe(3);
  expect(client!.capture("$autocapture")).toBeUndefined();
  expect(client!.capture("$exception")).toBeUndefined();
  const { chooseAnalytics } = await import("./site/analytics-client");
  chooseAnalytics("rejected");
  expectCookieless();
  expect(client!.capture("$pageview")?.properties).toMatchObject(campaign);
  expect(client!.get_explicit_consent_status()).toBe("denied");
});

test("page leaves and Web Vitals work without cookies and respect full opt-out", async () => {
  await initialize();
  expect(client!.config.capture_pageleave).toBe(true);
  expect(client!.config.capture_performance).toEqual({
    web_vitals: true,
    web_vitals_attribution: false,
    network_timing: false,
  });
  const url = `${window.location.origin}/?private-query#private-fragment`;
  expect(
    client!.capture("$pageleave", { $current_url: url })?.properties,
  ).toMatchObject({
    distinct_id: "$posthog_cookieless",
    $current_url: `${window.location.origin}/`,
  });
  const vitals = client!.capture("$web_vitals", {
    $web_vitals_LCP_value: 350,
    $web_vitals_LCP_event: {
      $current_url: url,
      navigationURL: url,
      attribution: { target: "private-selector" },
      value: 350,
    },
  });
  expect(vitals?.properties).toMatchObject({
    distinct_id: "$posthog_cookieless",
    $web_vitals_LCP_value: 350,
    $web_vitals_LCP_event: {
      $current_url: `${window.location.origin}/`,
      navigationURL: `${window.location.origin}/`,
      value: 350,
    },
  });
  expect(JSON.stringify(vitals)).not.toContain("private-");

  const { chooseAnalytics } = await import("./site/analytics-client");
  chooseAnalytics("disabled");
  expect(client!.capture("$pageleave")).toBeUndefined();
  expect(client!.capture("$web_vitals")).toBeUndefined();
});

test("Web Vitals sent in Basic statistics omit buffered cookie session IDs", async () => {
  await initialize();
  const { chooseAnalytics } = await import("./site/analytics-client");
  chooseAnalytics("accepted");
  const accepted = client!.capture("$pageview")!.properties;
  expect(accepted.$session_id).toEqual(expect.any(String));
  expect(accepted.$window_id).toEqual(expect.any(String));

  chooseAnalytics("rejected");
  const report = client!.capture("$web_vitals", {
    $web_vitals_FCP_event: {
      value: 250,
      $session_id: accepted.$session_id,
      $window_id: accepted.$window_id,
    },
    $web_vitals_CLS_event: { value: 0.1 },
  });
  expect(report?.properties).toMatchObject({
    distinct_id: "$posthog_cookieless",
    $web_vitals_FCP_event: { value: 250 },
    $web_vitals_CLS_event: { value: 0.1 },
  });
  expect(JSON.stringify(report)).not.toContain(accepted.$session_id);
  expect(JSON.stringify(report)).not.toContain(accepted.$window_id);
});

test("browser error reports use one safe code location and require Allow cookies", async () => {
  window.history.replaceState(null, "", "/?utm_source=private-campaign");
  const posthog = await initialize();
  const { chooseAnalytics, reportClientError } =
    await import("./site/analytics-client");
  const chunk = `${window.location.origin}/_next/static/chunks/0cz1d0mv5g_q7.js`;
  const error = new TypeError("private-message", {
    cause: new Error("private-cause"),
  });
  const nonAppStack = [
    "TypeError: private-message",
    "    at foreign (https://analytics.example.test/_next/static/chunks/0cz1d0mv5g_q7.js:2:5)",
    `    at dynamic (${window.location.origin}/private-script.js:2:5)`,
  ].join("\n");
  error.stack = [
    nonAppStack,
    `    at privateFunction (${chunk}?private-query#private-fragment:1:42)`,
    `    at caller (${chunk}:3:200)`,
  ].join("\n");

  expect(client!.captureException(error)).toBeUndefined();
  chooseAnalytics("rejected");
  expect(client!.captureException(error)).toBeUndefined();
  chooseAnalytics("accepted");
  reportClientError(error);
  expect(posthog.captureException).toHaveBeenCalledOnce();
  const report = vi.mocked(posthog.captureException).mock.results[0]?.value;
  expect(JSON.stringify(report)).not.toContain("private");
  expect(JSON.stringify(report)).not.toContain(
    "https://analytics.example.test/",
  );
  expect(report).toMatchObject({
    event: "$exception",
    properties: {
      $process_person_profile: false,
      $exception_list: [
        {
          type: "TypeError",
          value: "Frontend error",
          stacktrace: {
            frames: [{ filename: chunk, lineno: 1, colno: 42, function: "?" }],
          },
        },
      ],
    },
  });
  error.stack = nonAppStack;
  expect(client!.captureException(error)).toBeUndefined();
  error.stack = `TypeError: private-message\n    at caller (${chunk}:3:200)`;
  expect(client!.captureException("private-rejection")).toBeUndefined();
  reportClientError(Object.assign(error, { digest: "server-error" }));
  expect(posthog.captureException).toHaveBeenCalledOnce();

  localStorage.setItem("eventroam.analytics.choice", "0");
  expect(client!.captureException(error)).toBeUndefined();
  chooseAnalytics("disabled");
  expect(client!.captureException(error)).toBeUndefined();
});

test("an uncaught browser error is reported without URL.parse", async () => {
  vi.stubGlobal("URL", class extends URL {});
  Object.defineProperty(URL, "parse", { value: undefined });
  vi.stubGlobal("__PosthogExtensions__", {});
  await import("posthog-js/lib/src/entrypoints/exception-autocapture.js");
  await initialize();
  const { chooseAnalytics } = await import("./site/analytics-client");
  const capture = vi.spyOn(client!, "capture");
  const chunk = `${window.location.origin}/_next/static/chunks/0cz1d0mv5g_q7.js`;
  const error = new Error("private-message");
  error.name = "private-error-name";
  error.stack = `${error.name}: ${error.message}\n    at render (${chunk}:1:42)`;
  function triggerError() {
    window.onerror?.(error.message, chunk, 1, 42, error);
  }
  triggerError();
  expect(
    capture.mock.results.some(({ value }) => value?.event === "$exception"),
  ).toBe(false);

  chooseAnalytics("accepted");
  triggerError();
  const report = capture.mock.results.find(
    ({ value }) => value?.event === "$exception",
  )?.value;
  expect(report?.properties.$exception_list).toMatchObject([
    { type: "Error", value: "Frontend error" },
  ]);
  expect(JSON.stringify(report)).not.toContain("private");
});

test.each([true, false])(
  "an early browser error is reported if consent stays active (%s)",
  async (keepCookies) => {
    const error = new Error("Early render error");
    const chunk = `${window.location.origin}/_next/static/chunks/0cz1d0mv5g_q7.js`;
    error.stack = `Error: Early render error\n    at render (${chunk}:1:42)`;
    const posthog = await initialize(async () => {
      const { chooseAnalytics, reportClientError } =
        await import("./site/analytics-client");
      chooseAnalytics("accepted");
      reportClientError(error);
      if (!keepCookies) {
        chooseAnalytics("rejected");
        chooseAnalytics("accepted");
      }
    });

    const reports = vi.mocked(posthog.captureException).mock.results;
    expect(
      reports.flatMap(({ value }) => (value ? [value.event] : [])),
    ).toEqual(keepCookies ? ["$exception"] : []);
  },
);

test("Accept creates a persistent ID; Reject removes it; accepting again creates a new ID", async () => {
  await initialize();
  const { chooseAnalytics, startAnalytics } =
    await import("./site/analytics-client");
  chooseAnalytics("accepted");
  const id = client!.get_distinct_id();
  expect(id).not.toBe("$posthog_cookieless");
  expect(localStorage.getItem("ph_phc_test_posthog")).toContain(id);
  expect(decodeURIComponent(document.cookie)).toContain(id);
  expect(client!.config.person_profiles).toBe("never");
  expect(client!.config.disable_session_recording).toBe(true);
  client!.identify("must-not-create-a-profile");
  expect(client!.get_distinct_id()).toBe(id);
  expect(client!.capture("$pageview")?.properties.$process_person_profile).toBe(
    false,
  );
  chooseAnalytics("rejected");
  expectCookieless();
  chooseAnalytics("accepted");
  expect(client!.get_distinct_id()).not.toBe(id);
  startAnalytics();
  expect(frames).toHaveLength(0);
  const { default: posthog } = await import("posthog-js");
  expect(posthog.init).toHaveBeenCalledOnce();
});

test("early navigation preserves the entry page view and queued actions", async () => {
  window.history.replaceState(null, "", "/?utm_source=github&q=private");
  document.title = "Catalog";
  const readPageviews = await observePageviews();
  const posthog = await initialize(undefined, {
    beforeStart: async () => {
      const { captureAnalytics } = await import("./site/analytics-client");
      captureAnalytics("discovery_view_changed", { view: "list" });
      window.history.pushState(null, "", "/privacy?utm_medium=other");
      document.title = "Privacy";
    },
  });
  await vi.waitFor(() => {
    const pageviews = readPageviews();
    expect(pageviews).toHaveLength(2);
    expect(pageviews[0]).toMatchObject({
      $current_url: window.location.origin + "/",
      $pathname: "/",
      distinct_id: "$posthog_cookieless",
      title: "Catalog",
      utm_source: "github",
    });
    expect(pageviews[0]?.utm_medium).toBeUndefined();
    expect(pageviews[1]).toMatchObject({
      $current_url: window.location.origin + "/privacy",
      $pathname: "/privacy",
      title: "Privacy",
      utm_medium: "other",
    });
  });
  expect(posthog.capture).toHaveBeenCalledExactlyOnceWith(
    "discovery_view_changed",
    expect.objectContaining({ $pathname: "/", view: "list" }),
  );
});

test("a route change during SDK startup still captures the entry and destination page views", async () => {
  window.history.replaceState(null, "", "/?utm_source=github");
  const readPageviews = await observePageviews();
  await initialize(undefined, {
    afterLoaded: () => window.history.pushState(null, "", "/privacy"),
  });
  let destinationId: string | undefined;
  await vi.waitFor(() => {
    const pageviews = readPageviews();
    expect(pageviews).toHaveLength(2);
    expect(pageviews[0]).toMatchObject({
      $pathname: "/",
      utm_source: "github",
    });
    expect(pageviews[0]?.$prev_pageview_id).toBeUndefined();
    expect(pageviews[1]).toMatchObject({
      $pathname: "/privacy",
      $prev_pageview_id: pageviews[0]?.$pageview_id,
      $prev_pageview_pathname: "/",
    });
    expect(pageviews[1]?.utm_source ?? null).toBeNull();
    expect(pageviews[1]?.$pageview_id).toEqual(expect.any(String));
    destinationId = pageviews[1]?.$pageview_id;
  });
  expect(client!.capture("promo_link_clicked")?.properties.$pageview_id).toBe(
    destinationId,
  );
});

test("enabling analytics while the SDK loads does not capture an opted-out entry", async () => {
  window.history.replaceState(null, "", "/?analytics=off&utm_source=github");
  const readPageviews = await observePageviews();
  await initialize(() => {
    localStorage.setItem("eventroam.analytics.choice", "0");
    window.history.pushState(null, "", "/privacy");
  });
  await vi.waitFor(() => {
    const pages = readPageviews();
    expect(pages).toHaveLength(1);
    expect(pages[0]?.$pathname).toBe("/privacy");
    expect(pages[0]?.utm_source ?? null).toBeNull();
  });
});

test("accepting cookies on the destination does not attach an ID to the earlier basic view", async () => {
  window.history.replaceState(null, "", "/?utm_source=github");
  const readPageviews = await observePageviews();
  await initialize(async () => {
    window.history.pushState(null, "", "/privacy");
    const { chooseAnalytics } = await import("./site/analytics-client");
    chooseAnalytics("accepted");
  });
  await vi.waitFor(() => {
    const pages = readPageviews();
    expect(pages).toHaveLength(1);
    expect(pages[0]?.$pathname).toBe("/privacy");
    expect(pages[0]?.distinct_id).not.toBe("$posthog_cookieless");
    expect(pages[0]?.utm_source ?? null).toBeNull();
  });
});

test.each([
  { previous: "0", next: "disabled" },
  { previous: "1", next: "0" },
])(
  "another tab clears pending events on $previous to $next even when the choice is restored",
  async ({ previous, next }) => {
    const posthog = await initialize(async () => {
      const { captureAnalytics, syncAnalyticsStorage } =
        await import("./site/analytics-client");
      const key = "eventroam.analytics.choice";
      localStorage.setItem(key, previous);
      captureAnalytics("discovery_view_changed", { view: "list" });
      localStorage.setItem(key, next);
      localStorage.setItem(key, previous);
      syncAnalyticsStorage(
        new StorageEvent("storage", {
          key,
          oldValue: previous,
          newValue: next,
          storageArea: localStorage,
        }),
      );
      captureAnalytics("discovery_view_changed", { view: "map" });
    });
    expect(posthog.capture).toHaveBeenCalledExactlyOnceWith(
      "discovery_view_changed",
      expect.objectContaining({ view: "map" }),
    );
  },
);

test("revoking cookies clears pending events even when the user accepts again", async () => {
  const posthog = await initialize(async () => {
    const { captureAnalytics, chooseAnalytics } =
      await import("./site/analytics-client");
    chooseAnalytics("accepted");
    captureAnalytics("discovery_view_changed", { view: "list" });
    chooseAnalytics("rejected");
    chooseAnalytics("accepted");
    captureAnalytics("discovery_view_changed", { view: "map" });
  });
  expect(posthog.capture).toHaveBeenCalledExactlyOnceWith(
    "discovery_view_changed",
    expect.objectContaining({ view: "map" }),
  );
});

test("disabling analytics before the SDK loads drops pending events and the pageview", async () => {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  const posthog = await initialize(async () => {
    const { captureAnalytics, chooseAnalytics } =
      await import("./site/analytics-client");
    captureAnalytics("discovery_view_changed", { view: "list" });
    chooseAnalytics("disabled");
  });
  expect(localStorage.getItem("eventroam.analytics.choice")).toBe("disabled");
  expect(posthog.capture).not.toHaveBeenCalled();
  expect(client!.capture("$pageview")).toBeUndefined();
  expect(fetch).not.toHaveBeenCalled();
});

test("accepting cookies before the SDK loads does not identify earlier events", async () => {
  const readPageviews = await observePageviews();
  const posthog = await initialize(async () => {
    const { captureAnalytics, chooseAnalytics } =
      await import("./site/analytics-client");
    captureAnalytics("discovery_view_changed", { view: "list" });
    chooseAnalytics("accepted");
  });
  expect(posthog.capture).not.toHaveBeenCalled();
  await vi.waitFor(() => {
    const pageviews = readPageviews();
    expect(pageviews).toHaveLength(1);
    expect(pageviews[0]?.distinct_id).not.toBe("$posthog_cookieless");
  });
});

test("saved acceptance restores the same ID on reload", async () => {
  await initialize();
  const { chooseAnalytics } = await import("./site/analytics-client");
  chooseAnalytics("accepted");
  const id = client!.get_distinct_id();
  await client!.shutdown();
  vi.resetModules();
  await initialize();
  expect(client!.get_distinct_id()).toBe(id);
});

test("URL controls persist rejection and acceptance across reloads", async () => {
  window.history.replaceState(null, "", "/?analytics=basic");
  await initialize();
  expectCookieless();
  expect(localStorage.getItem("eventroam.analytics.choice")).toBe("0");
  await client!.shutdown();
  vi.resetModules();
  window.history.replaceState(null, "", "/");
  await initialize();
  expectCookieless();
  expect(client!.get_explicit_consent_status()).toBe("denied");
  await client!.shutdown();
  vi.resetModules();
  window.history.replaceState(null, "", "/?analytics=on");
  await initialize();
  expect(client!.get_distinct_id()).not.toBe("$posthog_cookieless");
  expect(localStorage.getItem("eventroam.analytics.choice")).toBe("1");
});

test("shared choice changes reconcile identity before later events in another tab", async () => {
  await initialize();
  localStorage.setItem("eventroam.analytics.choice", "1");
  expect(client!.capture("$pageview")?.properties.distinct_id).not.toBe(
    "$posthog_cookieless",
  );
  localStorage.setItem("eventroam.analytics.choice", "0");
  expectCookieless();
});

test("blocked storage keeps the page choice and uses cookieless capture", async () => {
  await initialize();
  const blocked = vi
    .spyOn(Storage.prototype, "setItem")
    .mockImplementation(() => {
      throw new Error("Blocked");
    });
  try {
    const { chooseAnalytics } = await import("./site/analytics-client");
    const { getAnalyticsChoice } = await import("./site/analytics");
    chooseAnalytics("accepted");
    expect(getAnalyticsChoice()).toBe("accepted");
    expectCookieless();
    chooseAnalytics("rejected");
    expect(getAnalyticsChoice()).toBe("rejected");
    expectCookieless();
  } finally {
    blocked.mockRestore();
  }
});

test("missing configuration does not initialize analytics", async () => {
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "");
  const posthog = await initialize();
  expect(posthog.init).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

test("accepted events exclude query, fragment, and referrer search data across reloads and navigation", async () => {
  vi.spyOn(document, "referrer", "get").mockReturnValue(
    "https://www.google.com/search?q=private-referrer-term#private-referrer-fragment",
  );
  window.history.replaceState(
    null,
    "",
    "/?q=private-search&utm_source=github&gclid=private-ad#private-fragment",
  );
  await initialize();
  const { chooseAnalytics } = await import("./site/analytics-client");
  chooseAnalytics("accepted");
  function checkPayload() {
    const page = client!.capture("$pageview");
    expect(page?.properties.distinct_id).not.toBe("$posthog_cookieless");
    expect(page?.properties.utm_source).toBe("github");
    const payload = JSON.stringify(page);
    for (const secret of [
      "private-search",
      "private-referrer-term",
      "private-referrer-fragment",
      "private-ad",
      "private-fragment",
      "private-next-search",
      "private-next-fragment",
    ]) {
      expect(payload).not.toContain(secret);
    }
    return page;
  }
  const first = checkPayload();
  expect(first?.properties.$session_entry_url).toBe(
    window.location.origin + "/",
  );
  expect(first?.properties.$session_entry_referrer).toBe(
    "https://www.google.com/search",
  );
  expect(first?.properties.$session_entry_ph_keyword).toBeUndefined();
  await client!.shutdown();
  vi.resetModules();
  await initialize();
  checkPayload();
  window.history.replaceState(
    null,
    "",
    "/privacy?q=private-next-search#private-next-fragment",
  );
  checkPayload();
});

test("full opt-out blocks capture from each mode and can be reversed", async () => {
  await initialize();
  const { chooseAnalytics } = await import("./site/analytics-client");
  for (const previous of ["rejected", "accepted"] as const) {
    chooseAnalytics(previous);
    vi.mocked(fetch).mockClear();
    chooseAnalytics("disabled");
    expect(client!.capture("$pageview")).toBeUndefined();
    expect(
      client!.capture("discovery_filters_applied", { result_count: 3 }),
    ).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
    expectOnlyConsentStorage();
    expect(localStorage.getItem("eventroam.analytics.choice")).toBe("disabled");
    chooseAnalytics("rejected");
    expectCookieless();
    chooseAnalytics("accepted");
    expect(client!.capture("$pageview")?.properties.distinct_id).not.toBe(
      "$posthog_cookieless",
    );
  }
});

test("off URL blocks the first page view, clears identity, and survives reload", async () => {
  await initialize();
  const { chooseAnalytics } = await import("./site/analytics-client");
  chooseAnalytics("accepted");
  const savedCookies = document.cookie;
  const savedStorage = { ...localStorage };
  await client!.shutdown();
  for (const [key, value] of Object.entries(savedStorage)) {
    localStorage.setItem(key, value);
  }
  for (const cookie of savedCookies.split("; ")) {
    document.cookie = `${cookie}; path=/`;
  }
  vi.resetModules();
  window.history.replaceState(null, "", "/privacy?analytics=off");
  vi.mocked(fetch).mockClear();
  await initialize(() => {
    expect(document.cookie).toBe("");
    expect(localStorage.getItem("ph_phc_test_posthog")).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
  expect(client!.capture("$pageview")).toBeUndefined();
  expect(fetch).not.toHaveBeenCalled();
  expect(document.cookie).toBe("");
  expect(Object.keys(sessionStorage)).toEqual([]);
  await client!.shutdown();
  vi.resetModules();
  window.history.replaceState(null, "", "/");
  await initialize();
  expect(client!.capture("$pageview")).toBeUndefined();
  expect(fetch).not.toHaveBeenCalled();
});

test("full opt-out in another tab blocks subsequent captures", async () => {
  await initialize();
  const { chooseAnalytics } = await import("./site/analytics-client");
  chooseAnalytics("accepted");
  localStorage.setItem("eventroam.analytics.choice", "disabled");
  vi.mocked(fetch).mockClear();
  expect(client!.capture("$pageview")).toBeUndefined();
  expect(client!.capture("promo_link_clicked")).toBeUndefined();
  expect(fetch).not.toHaveBeenCalled();
  expect(document.cookie).toBe("");
  expect(Object.keys(sessionStorage)).toEqual([]);
});

test("full opt-out blocks capture when preference storage is blocked", async () => {
  await initialize();
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("Blocked");
  });
  const { chooseAnalytics } = await import("./site/analytics-client");
  chooseAnalytics("disabled");
  vi.mocked(fetch).mockClear();
  expect(client!.capture("$pageview")).toBeUndefined();
  expect(fetch).not.toHaveBeenCalled();
  const { getAnalyticsChoice } = await import("./site/analytics");
  expect(getAnalyticsChoice()).toBe("disabled");
});
