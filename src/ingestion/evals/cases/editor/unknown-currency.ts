import type { RegressionCaseDefinition } from "../../regression";
import {
  researchStatus,
  editionSlots,
  editionByKey,
  returned,
} from "../../research";
import { check } from "../../checks";
import { fixedHandoff, setField } from "./fixture";
import { sourceReplay } from "../fixture";
import {
  soundTrailFixture,
  soundTrailSource,
  soundTrailReaderPage,
  soundTrailGeneral,
  soundTrailClassification,
  soundTrailHomePage,
} from "./sound-trail";

export const editorUnknownCurrencyCase: RegressionCaseDefinition = {
  moduleUrl: import.meta.url,
  fixture: {
    id: "editor-unknown-currency",
    ...soundTrailFixture,
    task: "Check editor unknown currency",
    provenance: {
      kind: "captured-research-editor-regression",
      note: "Adapted research handoff from the unknown-currency editor failure. The selected offers isolate currency review. Editor input uses fixed source-backed Reader passages. Research and Reader do not call a model.",
    },
    sources: [
      soundTrailSource,
      sourceReplay(
        "https://sound-trail.example/checkout",
        "2026-10-14T12:00:00Z",
        "../source-regressions/empty.md",
        { status: "failed", reasonCode: "http_401" },
      ),
      sourceReplay(
        "https://sound-trail.example/extras",
        "2026-10-14T12:00:00Z",
        "../source-regressions/empty.md",
        { status: "failed", reasonCode: "firecrawl_http_429" },
      ),
    ],
    roleHandoff: fixedHandoff(
      "Adapted source-known-offers-blocked-checkout research from narrow-current-verify-2026-10-15T11-47-11-170Z.json. The ticket proposal retains the literal price with unknown currency and the sold-out pass. It omits the optional stay. The Edition ticket link uses the inspected overview. Fixed Reader passages come from the standard-tier 2026-11-02 run. Capture: fc2d9fed-1ac5-4337-87fc-691723a3b0fc:s1. Collection reads only the fixed pages. Editor and eligible Location run live. Empty page-coverage lists isolate Editor review from Research navigation.",
      [
        soundTrailReaderPage,
        { url: "https://sound-trail.example/checkout", sourceId: "s2" },
        { url: "https://sound-trail.example/extras", sourceId: "s3" },
      ],
      {
        general: soundTrailGeneral([
          {
            message:
              "What additional ticket categories and offers are listed on the linked checkout and extras pages, and what are their availability states? Those relevant official pages could not be inspected.",
            editionKey: "2027",
            field: "tickets",
          },
        ]),
        tickets: {
          currentOrNextEdition: {
            tickets: setField(
              {
                variants: [
                  {
                    label: "Three-concert pass",
                    amount: 9.99,
                    currency: "GBP",
                    terms:
                      "Access to three paid concerts of the holder’s choice; does not cover the full programme. Other activities are free.",
                    availability: "sold_out",
                  },
                  {
                    label: "All-programme pass",
                    terms:
                      "The page gives a price of $615.35 but provides no country or currency code; the currency cannot be established.",
                    availability: "unknown",
                  },
                ],
                basePrice: null,
              },
              "The official page lists a sold-out GBP 9.99 three-concert pass and an all-programme pass at $615.35 with unknown currency and availability. The optional stay is excluded. The all-programme pass does not support a base price. The linked checkout and extras could not be inspected.",
              ["s1-e2", "s1-e3", "s1-e4", "s1-e5"],
            ),
          },
          checks: [],
          unresolved: [],
        },
        classification: soundTrailClassification,
        links: {
          event: { socials: {} },
          currentOrNextEdition: {
            tickets: setField(
              soundTrailHomePage,
              "The official overview lists the published offers for the 2027 Edition.",
              ["s1-e1", "s1-e2", "s1-e3"],
            ),
          },
          checks: [],
          unresolved: [],
        },
      },
    ),
  },
  evaluate: (context) => {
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
        "Keep the sold-out GBP 9.99 Three-concert pass",
      ),
      check(
        "catalog.edition.2027.price_details.exclude.optional_stay",
        !changes.edition(
          { key: "2027" },
          "price_details",
          (value) =>
            value?.some(
              (item) => item.label === "Stay package" || item.amount === 899,
            ) === true,
        ),
        "Exclude the optional stay package",
      ),
      check(
        "catalog.edition.2027.price_details.set.3",
        changes.edition(
          { key: "2027" },
          "price_details",
          (value) =>
            value?.some(
              (item) =>
                item.label === "All-programme pass" &&
                item.amount == null &&
                item.currency == null &&
                item.terms?.includes("$615.35") === true &&
                item.availability === "unknown",
            ) === true,
        ),
        "Keep the literal $615.35 on the All-programme pass with unknown currency and availability",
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
        "catalog.edition.2027.price_details.count",
        changes.edition(
          { key: "2027" },
          "price_details",
          (value) => value?.length === 2,
        ),
        "Keep the two supported admission offers",
      ),
      researchStatus(context, "partial"),
      ...editionSlots(context, null, "2027"),
      returned("research.2027.tickets", edition?.tickets, { basePrice: null }),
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
