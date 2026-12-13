"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { getAnalyticsChoice, type AnalyticsChoice } from "@/site/analytics";
import {
  chooseAnalytics,
  startAnalytics,
  syncAnalyticsStorage,
} from "@/site/analytics-client";
import styles from "./analytics-banner.module.css";

export function AnalyticsBanner() {
  const [choice, setChoice] = useState<AnalyticsChoice | "loading">("loading");
  const banner = useRef<HTMLElement>(null);

  useEffect(() => {
    const syncChoice = () => setChoice(getAnalyticsChoice());
    const storageChanged = (event: StorageEvent) => {
      syncAnalyticsStorage(event);
      syncChoice();
    };
    syncChoice();
    window.addEventListener("storage", storageChanged);
    startAnalytics();
    return () => window.removeEventListener("storage", storageChanged);
  }, []);

  useEffect(() => {
    const element = banner.current;
    if (!element) {
      return;
    }
    const resize = new ResizeObserver(() => {
      document.documentElement.style.setProperty(
        "--analytics-banner-height",
        `${element.offsetHeight}px`,
      );
    });
    resize.observe(element);
    return () => {
      resize.disconnect();
      document.documentElement.style.removeProperty(
        "--analytics-banner-height",
      );
    };
  }, [choice]);

  if (choice !== null) {
    return null;
  }

  function choose(next: Exclude<AnalyticsChoice, null>) {
    chooseAnalytics(next);
    setChoice(next);
  }

  return (
    <aside
      ref={banner}
      className={styles.banner}
      data-analytics-banner=""
      aria-label="Analytics choice"
    >
      <p>
        We use basic statistics to improve Eventroam. Allow cookies to help us
        understand return visits and diagnose browser errors.{" "}
        <Link href="/privacy" prefetch={false}>
          Learn more
        </Link>
      </p>
      <div className={styles.actions}>
        <button type="button" onClick={() => choose("disabled")}>
          Disable analytics
        </button>
        <button type="button" onClick={() => choose("rejected")}>
          Basic statistics
        </button>
        <button type="button" onClick={() => choose("accepted")}>
          Allow cookies
        </button>
      </div>
    </aside>
  );
}
