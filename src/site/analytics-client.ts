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
type EntryPage = { url: URL; title: string; cookiesAllowed: boolean };
let entryPage: EntryPage | undefined;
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
    entryPage = {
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
          const choice = getAnalyticsChoice();
          for (const capture of pendingCaptures ?? []) {
            if (
              choice !== "disabled" &&
              capture.cookiesAllowed === (choice === "accepted")
            ) {
              posthog.capture(capture.event, capture.properties);
            }
          }
        })
        .catch(() => {
          // A failed analytics request must not affect the page.
        })
        .finally(() => {
          pendingCaptures = null;
        });
    });
  });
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

function applyEntryPage(
  properties: Properties,
  entry: EntryPage,
  restoreTitle: boolean,
) {
  properties.$current_url = entry.url.origin + entry.url.pathname;
  properties.$pathname = entry.url.pathname;
  if (restoreTitle && entry.title) {
    properties.title = entry.title;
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

function initializeAnalytics(posthog: PostHog, token: string, apiHost: string) {
  let sendingEntry: EntryPage | undefined;
  let restoredView: { id: string; path: string } | undefined;
  function captureEntry(client: Pick<PostHog, "capture">, entry: EntryPage) {
    entryPage = undefined;
    sendingEntry = entry;
    try {
      client.capture("$pageview", {}, { send_instantly: true });
    } finally {
      sendingEntry = undefined;
    }
  }
  posthog.init(token, {
    api_host: apiHost,
    defaults: "2026-01-30",
    cookieless_mode: "on_reject",
    opt_out_capturing_by_default: true,
    consent_persistence_name: preferenceKey,
    cross_subdomain_cookie: false,
    person_profiles: "never",
    mask_personal_data_properties: true,
    disable_session_recording: true,
    autocapture: false,
    capture_exceptions: false,
    capture_performance: false,
    capture_heatmaps: false,
    capture_dead_clicks: false,
    rageclick: false,
    capture_pageview: "history_change",
    capture_pageleave: false,
    disable_surveys: true,
    disable_conversations: true,
    disable_product_tours: true,
    advanced_disable_flags: true,
    loaded: (client) => {
      const choice = getAnalyticsChoice();
      if (
        entryPage &&
        entryPage.url.pathname !== window.location.pathname &&
        choice !== "disabled" &&
        entryPage.cookiesAllowed === (choice === "accepted")
      ) {
        captureEntry(client, entryPage);
      }
    },
    before_send: (event) => {
      clearCookielessSessionStorage();
      const choice = getAnalyticsChoice();
      if (choice === "disabled") {
        entryPage = undefined;
      }
      const capture = disabling ? null : limitAnalyticsEvent(event);
      if (capture?.event !== "$pageview") {
        return capture;
      }
      const { properties } = capture;
      if (
        restoredView?.id &&
        properties.$prev_pageview_id === restoredView.id
      ) {
        properties.$prev_pageview_pathname = restoredView.path;
        restoredView = undefined;
      }
      const entry = sendingEntry ?? entryPage;
      entryPage = undefined;
      if (entry?.cookiesAllowed !== (choice === "accepted")) {
        return capture;
      }
      const livePath = window.location.pathname;
      const displacedView = !sendingEntry && livePath !== entry.url.pathname;
      if (displacedView && !properties.navigation_type) {
        // The SDK already assigned an ID to this view. Send the live page next.
        queueMicrotask(() => {
          if (
            getAnalyticsChoice() === choice &&
            window.location.pathname === livePath
          ) {
            posthog.capture("$pageview", {}, { send_instantly: true });
          }
        });
      }
      const restored = Boolean(sendingEntry) || displacedView;
      if (restored && typeof properties.$pageview_id === "string") {
        restoredView = {
          id: properties.$pageview_id,
          path: entry.url.pathname,
        };
      }
      applyEntryPage(properties, entry, restored);
      return capture;
    },
    debug: process.env.NODE_ENV === "development",
  });
}

export function syncAnalyticsStorage(event: StorageEvent) {
  if (
    (event.key !== preferenceKey && event.key !== null) ||
    (event.storageArea && event.storageArea !== window.localStorage)
  ) {
    return;
  }
  const withdrawn = event.key === null || event.newValue === "disabled";
  if (withdrawn) {
    entryPage = undefined;
  }
  if (withdrawn || event.oldValue === "1") {
    pendingCaptures?.splice(0);
  }
  if (!sdk && getAnalyticsChoice() !== "accepted") {
    clearUnloadedIdentity();
  } else {
    clearCookielessSessionStorage();
  }
}

export function chooseAnalytics(choice: Exclude<AnalyticsChoice, null>) {
  // The SDK writes its consent value before it emits a transition page view.
  disabling = choice === "disabled";
  try {
    if (disabling) {
      setAnalyticsChoice(choice);
      pendingCaptures?.splice(0);
      entryPage = undefined;
    } else if (getAnalyticsChoice() === "accepted" && choice === "rejected") {
      pendingCaptures?.splice(0);
    }
    if (sdk) {
      if (choice === "accepted") {
        sdk.opt_in_capturing({ captureEventName: false });
      } else {
        sdk.opt_out_capturing();
      }
    }
  } finally {
    setAnalyticsChoice(choice);
    if (!sdk && choice !== "accepted") {
      clearUnloadedIdentity();
    } else {
      clearCookielessSessionStorage();
    }
    disabling = false;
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
