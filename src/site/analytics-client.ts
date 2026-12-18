import type { PostHog, Properties } from "posthog-js";
import {
  getAnalyticsChoice,
  limitAnalyticsEvent,
  preferenceKey,
  setAnalyticsChoice,
  type AnalyticsChoice,
} from "@/site/analytics";

const projectToken = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const host = process.env.NEXT_PUBLIC_POSTHOG_HOST;

let sdk: PostHog | undefined;
let started = false;
let disabling = false;
let pendingError: Error | undefined;
type EntryPage = { url: URL; title: string; cookiesAllowed: boolean };
const entryPageview: {
  pending?: EntryPage;
  sending: boolean;
  previous?: { id: string; path: string };
} = { sending: false };
let pendingCaptures: Array<{
  event: string;
  properties: Properties;
  cookiesAllowed: boolean;
}> | null = projectToken && host ? [] : null;

export function rememberAnalyticsEntry() {
  if (!projectToken || !host) {
    return;
  }
  const choice = getAnalyticsChoice();
  if (choice !== "disabled") {
    entryPageview.pending = {
      url: new URL(window.location.href),
      title: document.title,
      cookiesAllowed: choice === "accepted",
    };
  }
  if (choice !== "accepted") {
    clearUnloadedIdentity();
  }
}

export function startAnalytics() {
  if (window.location.hostname === "stats.eventroam.org") {
    return;
  }
  if (started || !projectToken || !host) {
    return;
  }
  started = true;
  // Let the browser paint between these callbacks before requesting the SDK.
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      void import("posthog-js")
        .then(({ default: posthog }) => {
          initializeAnalytics(posthog, projectToken, host);
          sdk = posthog;
          flushPendingAnalytics(posthog);
        })
        .catch(() => {
          // A failed analytics request must not affect the page.
        })
        .finally(() => {
          pendingCaptures = null;
          pendingError = undefined;
        });
    });
  });
}

function flushPendingAnalytics(posthog: PostHog) {
  const choice = getAnalyticsChoice();
  if (choice === "disabled") {
    return;
  }
  const cookiesAllowed = choice === "accepted";
  if (cookiesAllowed && pendingError) {
    posthog.captureException(pendingError);
  }
  for (const capture of pendingCaptures ?? []) {
    if (capture.cookiesAllowed === cookiesAllowed) {
      posthog.capture(capture.event, capture.properties);
    }
  }
}

export function captureAnalytics(event: string, properties: Properties) {
  const choice = getAnalyticsChoice();
  if (choice === "disabled") {
    return;
  }
  if (sdk) {
    sdk.capture(event, properties);
  } else {
    const { origin, pathname } = window.location;
    pendingCaptures?.push({
      event,
      properties: {
        ...properties,
        $current_url: origin + pathname,
        $pathname: pathname,
      },
      cookiesAllowed: choice === "accepted",
    });
  }
}

function applyEntryPageview(
  properties: Properties,
  entry: EntryPage,
  restored: boolean,
) {
  properties.$current_url = entry.url.origin + entry.url.pathname;
  properties.$pathname = entry.url.pathname;
  if (restored) {
    if (entry.title) {
      properties.title = entry.title;
    }
    if (typeof properties.$pageview_id === "string") {
      entryPageview.previous = {
        id: properties.$pageview_id,
        path: entry.url.pathname,
      };
    }
  }
  for (const key of [
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_content",
    "utm_term",
  ]) {
    const value = entry.url.searchParams.get(key);
    if (value) {
      properties[key] = value;
    } else {
      delete properties[key];
    }
  }
}

function captureEntryAfterNavigation(client: Pick<PostHog, "capture">) {
  const entry = entryPageview.pending;
  const choice = getAnalyticsChoice();
  if (
    !entry ||
    entry.url.pathname === window.location.pathname ||
    choice === "disabled" ||
    entry.cookiesAllowed !== (choice === "accepted")
  ) {
    return;
  }
  entryPageview.sending = true;
  try {
    client.capture("$pageview", {}, { send_instantly: true });
  } finally {
    entryPageview.sending = false;
    entryPageview.pending = undefined;
  }
}

function scheduleLivePageview(
  posthog: PostHog,
  choice: AnalyticsChoice,
  path: string,
) {
  // The SDK already assigned an ID to the entry view. Send the live page next.
  queueMicrotask(() => {
    if (getAnalyticsChoice() === choice && window.location.pathname === path) {
      posthog.capture("$pageview", {}, { send_instantly: true });
    }
  });
}

function restoreEntryPageview(
  posthog: PostHog,
  properties: Properties,
  choice: AnalyticsChoice,
) {
  const { previous, sending, pending: entry } = entryPageview;
  if (previous?.id && properties.$prev_pageview_id === previous.id) {
    properties.$prev_pageview_pathname = previous.path;
    entryPageview.previous = undefined;
  }
  entryPageview.pending = undefined;
  if (entry?.cookiesAllowed !== (choice === "accepted")) {
    return;
  }
  const livePath = window.location.pathname;
  const displacedView = !sending && livePath !== entry.url.pathname;
  if (displacedView && !properties.navigation_type) {
    scheduleLivePageview(posthog, choice, livePath);
  }
  applyEntryPageview(properties, entry, sending || displacedView);
}

function initializeAnalytics(posthog: PostHog, token: string, apiHost: string) {
  posthog.init(token, {
    api_host: apiHost,
    ui_host: apiHost.startsWith("/") ? "https://eu.posthog.com" : undefined,
    defaults: "2026-01-30",
    cookieless_mode: "on_reject",
    opt_out_capturing_by_default: true,
    consent_persistence_name: preferenceKey,
    cross_subdomain_cookie: false,
    person_profiles: "never",
    mask_personal_data_properties: true,
    disable_session_recording: true,
    autocapture: false,
    capture_exceptions: true,
    capture_performance: {
      web_vitals: true,
      web_vitals_attribution: false,
      network_timing: false,
    },
    capture_heatmaps: false,
    capture_dead_clicks: false,
    rageclick: false,
    capture_pageview: "history_change",
    capture_pageleave: true,
    disable_surveys: true,
    disable_conversations: true,
    disable_product_tours: true,
    advanced_disable_flags: true,
    loaded: captureEntryAfterNavigation,
    before_send: (event) => {
      clearCookielessSessionStorage();
      const choice = getAnalyticsChoice();
      if (choice === "disabled") {
        entryPageview.pending = undefined;
      }
      const capture = disabling ? null : limitAnalyticsEvent(event);
      if (capture?.event === "$pageview") {
        restoreEntryPageview(posthog, capture.properties, choice);
      }
      return capture;
    },
    debug: process.env.NODE_ENV === "development",
  });
}

export function reportClientError(error: unknown) {
  if (
    window.location.hostname === "stats.eventroam.org" ||
    !(error instanceof Error) ||
    "digest" in error ||
    getAnalyticsChoice() !== "accepted"
  ) {
    return;
  }
  if (sdk) {
    sdk.captureException(error);
  } else if (pendingCaptures) {
    pendingError = error;
    startAnalytics();
  }
}

export function syncAnalyticsStorage(event: StorageEvent) {
  if (
    (event.key !== preferenceKey && event.key !== null) ||
    (event.storageArea && event.storageArea !== window.localStorage)
  ) {
    return;
  }
  discardPendingAnalytics({
    disabled: event.key === null || event.newValue === "disabled",
    cookiesWithdrawn: event.oldValue === "1",
  });
  clearIdentityForChoice(getAnalyticsChoice());
}

export function chooseAnalytics(choice: Exclude<AnalyticsChoice, null>) {
  // The SDK writes its consent value before it emits a transition page view.
  disabling = choice === "disabled";
  try {
    if (disabling) {
      setAnalyticsChoice(choice);
    }
    discardPendingAnalytics({
      disabled: disabling,
      cookiesWithdrawn:
        choice === "rejected" && getAnalyticsChoice() === "accepted",
    });
    if (sdk) {
      if (choice === "accepted") {
        sdk.opt_in_capturing({ captureEventName: false });
      } else {
        sdk.opt_out_capturing();
      }
    }
  } finally {
    setAnalyticsChoice(choice);
    clearIdentityForChoice(choice);
    disabling = false;
  }
}

function discardPendingAnalytics({
  disabled,
  cookiesWithdrawn,
}: {
  disabled: boolean;
  cookiesWithdrawn: boolean;
}) {
  if (disabled) {
    entryPageview.pending = undefined;
  }
  if (disabled || cookiesWithdrawn) {
    pendingCaptures?.splice(0);
    pendingError = undefined;
  }
}

function clearIdentityForChoice(choice: AnalyticsChoice) {
  if (!sdk && choice !== "accepted") {
    clearUnloadedIdentity();
  } else {
    clearCookielessSessionStorage();
  }
}

function clearUnloadedIdentity() {
  if (!projectToken || !host) {
    return;
  }
  // Match the SDK's default identity key while the SDK is still loading.
  const token = projectToken
    .replaceAll("+", "PL")
    .replaceAll("/", "SL")
    .replaceAll("=", "EQ");
  const key = `ph_${token}_posthog`;
  try {
    document.cookie = `${key}=; Max-Age=0; Path=/`;
  } catch {
    // Cookies can be blocked by the browser.
  }
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Storage can be blocked by the browser.
  }
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Storage can be blocked by the browser.
  }
  clearCookielessSessionStorage();
}

function clearCookielessSessionStorage() {
  if (getAnalyticsChoice() === "accepted" || !projectToken) {
    return;
  }
  try {
    window.sessionStorage.removeItem(`ph_${projectToken}_window_id`);
    window.sessionStorage.removeItem(
      `ph_${projectToken}_primary_window_exists`,
    );
  } catch {
    // Storage can be blocked by the browser.
  }
}
