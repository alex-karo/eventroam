import { check } from "../../checks";
import { descriptionFields } from "../../description-format";
import type { MainCaseDefinition } from "../../main";
import { basePrice } from "../../main/checks";
import { fillConditions } from "../../main/context";
import { fact, linkFact } from "../../main/facts";
import { researchDidNotFail } from "../../research";
import { refreshInput, sourceReplay } from "../fixture";
import { candidate, forward } from "../geocoding";

const website = "https://ep2025.europython.eu/";
const tickets = website + "tickets/";
const eventId = "eval:europython";
const captured = "2026-12-01T20:44:00Z";
const prague = candidate({
  name: "Prague",
  label: "Prague",
  locality: "Prague",
  countryCode: "CZ",
  placeId: "geonames:3067696",
  objectType: "locality",
  latitude: 50.08804,
  longitude: 14.42076,
});

export const euroPythonCase = {
  moduleUrl: import.meta.url,
  fixture: {
    id: "europython-2025",
    suite: "main",
    origin: "captured",
    task: "fill",
    input: refreshInput(eventId),
    todayUtc: "2025-06-15",
    initial: {
      event: {
        id: eventId,
        slug: "europython",
        canonicalName: "EuroPython",
        homeScope: "it",
        links: [{ kind: "official_site", url: website, official: true }],
        editions: [],
      },
      terms: [
        {
          id: "it:conference",
          facet: "event_type",
          slug: "conference",
          name: "Conference",
        },
        {
          id: "it:software-engineering",
          facet: "topic",
          slug: "software-engineering",
          name: "Software Engineering",
        },
        {
          id: "it:open-source",
          facet: "topic",
          slug: "open-source",
          name: "Open Source",
        },
        {
          id: "it:python",
          facet: "technology",
          slug: "python",
          name: "Python",
        },
        { id: "it:rust", facet: "technology", slug: "rust", name: "Rust" },
      ],
    },
    sources: [
      sourceReplay(website, captured, "programme.md"),
      sourceReplay(tickets, captured, "tickets.md"),
      sourceReplay(website + "faq/", "2026-12-01T21:03:00Z", "faq.md"),
      sourceReplay(website + "venue/", captured, "venue.md"),
    ],
    geocoding: [
      "Prague",
      "Prague, CZ",
      "Praha",
      "Praha, CZ",
      "Prague, Czech Republic",
      "Praha, Czech Republic",
      "Prague, Czechia",
      "Praha, Czechia",
    ].map((query) =>
      forward(
        query,
        "CZ",
        [prague],
        "GeoNames 3067696, https://www.geonames.org/3067696/prague.html. City coordinates from GeoNames, CC BY. This is a fixed locality response.",
      ),
    ),
    provenance: {
      kind: "captured",
      note: "The URLs identify the organizer's 2025 programme, FAQ, venue and ticket pages read on 1 December 2026. The programme keeps the organizer’s activity headings and descriptions. The FAQ extract describes the usual session formats and audience. The venue and ticket extracts transcribe the published addresses, pass coverage and regular and late prices. These are shortened extracts, with ticket tiers in one table. The replay uses the pre-event programme and the regular prices in effect on 15 June 2025. Post-event messages, participant comments and photos are excluded. The city point comes from GeoNames.",
    },
  },
  descriptionReference: null,
  evaluate(context) {
    const { next, event, report } = context;
    const classificationCheck =
      report.scopeResults.fields.find(
        (field) => field.path === "currentOrNextEdition.fields.classification",
      )?.explanation ?? "";
    return {
      required: [
        fact("event.catalog", event?.homeScope, ["it"]),
        fact("report.catalog", report.homeScope, ["it"]),
        fact("event.description", Boolean(event?.description?.trim()), [true]),
        fact(
          "event.shortDescription",
          Boolean(event?.shortDescription?.trim()),
          [true],
        ),
        fact("next.year", next?.editionYear, [2025]),
        fact("next.startsOn", next?.startsOn, ["2025-07-14"]),
        fact("next.endsOn", next?.endsOn, ["2025-07-20"]),
        fact("next.country", next?.countryCode, ["CZ"]),
        fact("next.city", next?.locality, ["Prague", "Praha"]),
        fact("next.attendanceMode", next?.attendanceMode, ["hybrid"]),
        fact(
          "next.conference",
          next?.terms.some((term) => term.id === "it:conference"),
          [true],
        ),
        fact(
          "next.python",
          next?.terms.some((term) => term.id === "it:python"),
          [true],
        ),
        fact(
          "next.unlistedSummits",
          classificationCheck.includes(website) &&
            classificationCheck.includes("C-API summit, and WASM summit"),
          [true],
        ),
        basePrice(next, "EUR", [45000]),
        fact(
          "next.selfFundedPrice",
          /self[- ]fund|self[- ]pay|own (way|ticket|money|expense)|pay.*(themselves|personally)|privately[- ]funded|individually paid/i.test(
            next?.priceQualification ?? "",
          ),
          [true],
        ),
        fact(
          "next.combinedPass",
          next?.priceDetails.some(
            (offer) =>
              offer.amount === 450 &&
              offer.currency === "EUR" &&
              /combined/i.test(`${offer.label} ${offer.terms ?? ""}`),
          ),
          [true],
        ),
        fact(
          "next.noLateCombinedPrice",
          next?.priceDetails.every(({ amount }) => amount !== 675),
          [true],
        ),
        fact(
          "next.remoteOfferExcluded",
          next?.priceDetails.every(
            (offer) =>
              offer.amount !== 80 &&
              offer.amount !== 150 &&
              !/remote|stream.only|online.only/i.test(offer.label),
          ),
          [true],
        ),
        linkFact("next.tickets", next?.links, "ticketing", [tickets]),
        ...[website, tickets].map((url) =>
          fact(
            "source." + url,
            report.sources.some(
              (source) => source.finalUrl === url && source.outcome === "ok",
            ),
            [true],
          ),
        ),
      ],
      additional: [],
      conditions: [
        ...context.conditions,
        ...researchDidNotFail(report),
        ...fillConditions(context),
        ...descriptionFields.map((field) =>
          check(
            `event.${field}.name`,
            !/\bEuroPython\b/i.test(event?.[field] ?? ""),
            "Omit EuroPython from the Event description",
          ),
        ),
      ],
    };
  },
} satisfies MainCaseDefinition;
