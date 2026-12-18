import { applyAnalyticsUrlChoice } from "@/site/analytics";
import { rememberAnalyticsEntry } from "@/site/analytics-client";

if (window.location.hostname !== "stats.eventroam.org") {
  applyAnalyticsUrlChoice();
  rememberAnalyticsEntry();
}
