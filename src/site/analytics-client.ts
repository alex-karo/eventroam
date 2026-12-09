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
let entryPage: { url: URL; title: string } | undefined;
let pendingCaptures: Array<{
  event: string;
  properties: Properties;
  cookiesAllowed: boolean;
}> | null = projectToken && host ? [] : null;

export function rememberAnalyticsEntry() {
  entryPage = { url: new URL(window.location.href), title: document.title };
}

export function startAnalytics() {
  if (started || !projectToken || !host) {
    return;
  }
  started = true;
  const { url, title } = entryPage ?? {
    url: new URL(window.location.href),
    title: document.title,
  };
  entryPage = undefined;
  // Let the browser paint between these callbacks before requesting the SDK.
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      void import("posthog-js")
        .then(({ default: posthog }) => {
          initializeAnalytics(posthog, projectToken, host, url, title);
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

function initializeAnalytics(
  posthog: PostHog,
  token: string,
  apiHost: string,
  entryUrl: URL,
  entryTitle: string,
) {
  let firstPageview = true;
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
      // The SDK tracks the current page. Also capture the entry page if it changed.
      if (entryUrl.pathname !== window.location.pathname) {
        client.capture(
          "$pageview",
          {
            $current_url: entryUrl.origin + entryUrl.pathname,
            $pathname: entryUrl.pathname,
            title: entryTitle,
          },
          { send_instantly: true },
        );
      }
    },
    before_send: (event) => {
      clearCookielessSessionStorage();
      const capture = disabling ? null : limitAnalyticsEvent(event);
      if (firstPageview && capture?.event === "$pageview") {
        firstPageview = false;
        for (const key of [
          "utm_source",
          "utm_medium",
          "utm_campaign",
          "utm_content",
          "utm_term",
        ]) {
          const value = entryUrl.searchParams.get(key);
          if (value) {
            capture.properties[key] = value;
          }
        }
      }
      return capture;
    },
    debug: process.env.NODE_ENV === "development",
  });
}

export function chooseAnalytics(choice: Exclude<AnalyticsChoice, null>) {
  // The SDK writes its consent value before it emits a transition page view.
  disabling = choice === "disabled";
  try {
    if (disabling) {
      setAnalyticsChoice(choice);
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
    clearCookielessSessionStorage();
    disabling = false;
  }
}

export function clearCookielessSessionStorage() {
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
