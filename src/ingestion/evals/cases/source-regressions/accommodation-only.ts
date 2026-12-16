import type { RegressionCaseDefinition } from "../../regression";
import { editionByKey, returned } from "../../research";
import { check } from "../../checks";
import { refreshInput, sourceReplay } from "../fixture";

const id = "source-accommodation-only";
const website = "https://harbour-music-weekend.example/";
const edition = { key: "2027" };

export const sourceAccommodationOnlyCase: RegressionCaseDefinition = {
  moduleUrl: import.meta.url,
  fixture: {
    id,
    suite: "regression",
    origin: "synthetic",
    task: "Keep one full-programme package when admission requires accommodation",
    todayUtc: "2026-10-14",
    input: refreshInput(id, {
      version: 1,
      tasks: [{ target: "currentOrNext", fields: ["tickets"] }],
    }),
    initial: {
      event: {
        id,
        slug: id,
        canonicalName: "Harbour Music Weekend",
        links: [{ kind: "official_site", url: website, official: true }],
        editions: [
          {
            id: `${id}-edition`,
            editionKey: edition.key,
            editionYear: 2027,
            startsOn: "2027-05-07",
            endsOn: "2027-05-10",
            scheduleStatus: "scheduled",
            dateState: "confirmed",
            countryCode: "GB",
            termIds: [],
            tickets: {
              priceDetails: [
                {
                  label: "Standard room package",
                  amount: 699,
                  currency: "GBP",
                },
              ],
              basePrice: {
                kind: "exact",
                currency: "GBP",
                minMinor: 69900,
                maxMinor: 69900,
                coverage: "full_programme",
              },
            },
          },
        ],
      },
    },
    sources: [
      sourceReplay(website, "2026-10-14T12:00:00Z", "accommodation-only.md"),
    ],
  },
  evaluate({ changes, data }) {
    return [
      check(
        "catalog.edition.2027.price_details.package",
        changes.edition(edition, "price_details", (value) => {
          const [offer] = value ?? [];
          return (
            value?.length === 1 &&
            /\b(?:accommodation|hotel|stay|room)\b/i.test(offer?.label ?? "") &&
            /\b(?:pass|ticket|admission|festival (?:entry|access))\b/i.test(
              offer?.label ?? "",
            ) &&
            (offer?.amount === 699 || offer?.amount === 999) &&
            offer.currency === "GBP" &&
            offer.availability === "available"
          );
        }),
        "Keep one clearly labelled full-programme package with its price and sale status",
      ),
      check(
        "catalog.edition.2027.price_details.package_terms",
        changes.edition(edition, "price_details", (value) => {
          const terms = value?.[0]?.terms ?? "";
          return (
            /\bper (?:person|guest|adult)\b|\b(?:699|999)\s*(?:each|pp)\b/i.test(
              terms,
            ) &&
            /\bdouble[ -]occupancy\b|\b(?:two|2)(?: (?:people|guests|adults))? (?:sharing|share|per room)\b|\bshared by (?:two|2)\b/i.test(
              terms,
            ) &&
            /\b(?:four|4)[ -](?:hotel )?nights?\b/i.test(terms)
          );
        }),
        "Keep the per-person price, shared room for two, and four hotel nights",
      ),
      check(
        "catalog.edition.2027.price_kind.clear",
        changes.edition(edition, "price_kind", (value) => value === null),
        "Clear the saved base price for the accommodation package",
      ),
      returned(
        "research.2027.tickets",
        editionByKey(data, edition.key)?.tickets,
        {
          basePrice: null,
        },
      ),
    ];
  },
};
