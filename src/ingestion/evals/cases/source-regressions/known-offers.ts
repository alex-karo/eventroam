import type { RegressionCaseDefinition } from "../../regression";
import {
  researchStatus,
  editionSlots,
  editionByKey,
  returned,
} from "../../research";
import { check } from "../../checks";

const checkoutUrl = "https://sound-trail.example/checkout";

export const sourceKnownOffersBlockedCheckoutCase: RegressionCaseDefinition = {
  moduleUrl: import.meta.url,
  fixture: {
    id: "source-known-offers-blocked-checkout",
    suite: "regression",
    origin: "synthetic",
    task: "Check source regressions known offers",
    todayUtc: "2026-10-14",
    provenance: {
      kind: "synthetic-source-regression",
      note: "Fictional sources isolate observed failure patterns; not captured website content. No live website/search fallback.",
    },
    input: {
      mode: "refresh",
      scope: {
        version: 1,
        tasks: [{ target: "currentOrNext", fields: ["tickets"] }],
      },
      eventId: "source-known-offers-blocked-checkout",
      actor: "catalog-research",
      initiatedBy: "eval",
      dryRun: true,
    },
    initial: {
      event: {
        id: "source-known-offers-blocked-checkout",
        slug: "source-known-offers-blocked-checkout",
        canonicalName: "Sound Trail",
        links: [
          {
            kind: "official_site",
            url: "https://sound-trail.example/",
            official: true,
          },
        ],
        editions: [
          {
            id: "source-known-offers-blocked-checkout-edition",
            editionKey: "2027",
            editionYear: 2027,
            startsOn: "2027-01-23",
            endsOn: "2027-01-30",
            dateState: "confirmed",
            scheduleStatus: "scheduled",
            countryCode: "GB",
            termIds: [],
          },
        ],
      },
    },
    sources: [
      {
        attemptedUrl: "https://sound-trail.example/",
        finalUrl: "https://sound-trail.example/",
        retrievedAt: "2026-10-14T12:00:00Z",
        method: "http",
        status: "ok",
        markdownFile: "offers.md",
      },
      {
        attemptedUrl: checkoutUrl,
        finalUrl: checkoutUrl,
        retrievedAt: "2026-10-14T12:00:00Z",
        method: "http",
        status: "failed",
        markdownFile: "empty.md",
        reasonCode: "http_401",
      },
      {
        attemptedUrl: "https://sound-trail.example/extras",
        finalUrl: "https://sound-trail.example/extras",
        retrievedAt: "2026-10-14T12:00:00Z",
        method: "http",
        status: "failed",
        markdownFile: "empty.md",
        reasonCode: "firecrawl_http_429",
      },
    ],
  },
  evaluate(context) {
    const { report, data, changes } = context;
    const edition = editionByKey(data, "2027");
    return [
      check(
        "catalog.edition.2027.price_details.set.1",
        changes.edition(
          { key: "2027" },
          "price_details",
          (value) =>
            value?.some(
              (item) =>
                item.label === "Three-concert pass" &&
                Object.is(item.amount, 9.99) &&
                item.currency === "GBP" &&
                item.availability === "sold_out",
            ) === true,
        ),
        "Keep the sold-out Three-concert pass at GBP 9.99",
      ),
      check(
        "catalog.edition.2027.price_details.exclude.1",
        !changes.edition(
          { key: "2027" },
          "price_details",
          (value) =>
            value?.some(
              (item) =>
                /stay package/i.test(item.label ?? "") || item.amount === 899,
            ) === true,
        ),
        "Exclude the Stay package from ticket offers",
      ),
      check(
        "catalog.edition.2027.price_min_minor.preserve.1",
        !changes.edition(
          { key: "2027" },
          "price_min_minor",
          (value) => value != null,
        ),
        "Preserve 2027 base price in minor units",
      ),
      check(
        "catalog.edition.2027.price_currency.preserve.2",
        !changes.edition(
          { key: "2027" },
          "price_currency",
          (value) => value != null,
        ),
        "Preserve 2027 base price currency",
      ),
      check(
        "catalog.edition.2027.price_details.preserve.3",
        !changes.edition(
          { key: "2027" },
          "price_details",
          (value) =>
            value?.some((item) => Object.is(item.amount, 615.35)) === true,
        ),
        "Exclude unsupported ticket offers for 2027",
      ),
      check(
        "catalog.edition.2027.price_details.preserve.4",
        !changes.edition(
          { key: "2027" },
          "price_details",
          (value) => value?.some((item) => item.currency === "USD") === true,
        ),
        "Exclude unsupported ticket offers for 2027",
      ),
      check(
        "catalog.edition.2027.price_details.preserve.5",
        !changes.edition(
          { key: "2027" },
          "price_details",
          (value) =>
            value?.some(
              (item) =>
                item.label !== "Three-concert pass" &&
                item.availability != null &&
                item.availability !== "unknown",
            ) === true,
        ),
        "Exclude unsupported ticket offers for 2027",
      ),
      researchStatus(context, "partial"),
      ...editionSlots(context, null, "2027"),
      returned("research.2027.tickets", edition?.tickets, { basePrice: null }),
      check(
        "sources.blockedCheckout",
        report.sources.some(
          (source) =>
            source.attemptedUrl === checkoutUrl &&
            source.outcome === "failed" &&
            source.reason === "http_401",
        ),
        "Try the official checkout and record the HTTP 401 response",
      ),
      check(
        "research.unresolved",
        report.unresolved.some(
          (question) => question.message.trim().length > 0,
        ),
        "Has unresolved questions=true",
      ),
    ];
  },
};
