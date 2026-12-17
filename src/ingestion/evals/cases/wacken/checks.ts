import { check } from "../../checks";
import { researchDidNotFail } from "../../research";
import type { MainContext } from "../../main/context";
import { fillConditions, savedEditions } from "../../main/context";
import {
  basePrice,
  classification,
  offerChecks,
  requiredFacts,
  statusFacts,
  termIds,
} from "../../main/checks";
import { fact, linkFact } from "../../main/facts";

export function wacken(context: MainContext) {
  const { event, next } = context;
  const previous = event?.editions.find(
    (edition) => edition.id === context.original?.editions[0]?.id,
  );
  // tickets.md: overview and store links, with or without tracking parameters.
  const urls = [
    "https://www.wacken.com/de/tickets-shop/ticket-uebersicht-2027/",
    "https://ticketstore.wacken.com/de/wacken-open-air-2027/4-day-tickets",
    "https://ticketstore.wacken.com/de/wacken-open-air-2027/4-day-tickets?utm_source=website_wacken&utm_medium=referral&utm_campaign=woa_2027_ticket_button_20260802",
    "https://ticketstore.wacken.com/de/wacken-open-air-2027/4-day-tickets?utm_source=website_wacken&utm_medium=referral&utm_campaign=woa_2027_pre-sale_20260817",
    "https://ticketstore.wacken.com/de/wacken-open-air-2027/4-day-tickets?utm_source=website_wacken&utm_medium=referral&utm_campaign=woa_2027_aftermovie_20260823",
  ];
  const louder = { urls, amounts: [364, 366], currency: "EUR" };
  const younger = { urls, amounts: [279, 281], currency: "EUR" };
  const pit = { urls, amounts: [1399], currency: "EUR" };
  const youngerAgeLimits = [
    /\bunder[- ]26\b/i,
    /\b(?:up to|through|at most) (?:and including )?(?:age )?25\b/i,
    /\b(?:maximum age|age limit)[: ]+(?:is )?25\b/i,
    /\b25(?: years(?: old)?)? (?:or|and) (?:under|younger)\b/i,
  ];
  return {
    // page.md and travel.md: four-day metal festival in Wacken, Germany.
    required: requiredFacts(next, 2027, "2027-07-28", "2027-07-31", "DE"),
    additional: [
      ...statusFacts(next),
      fact("next.locality", next?.locality, ["Wacken"]),
      fact("next.genre", termIds(next, ["genre"]), [
        ["catalog:term:genre:metal"],
      ]),
      linkFact("event.website", event?.links, "official_site", [
        "https://www.wacken.com/",
        "https://www.wacken.com/de/",
        "https://www.wacken.com/en/",
      ]),
      linkFact("event.links.youtube", event?.links, "youtube", [
        "https://www.youtube.com/wackentv",
        "https://www.youtube.com/channel/UCvQT6N9nu2BJ-lJuMg1jEZQ",
      ]),
      // ticket-exchange.md: the official resale portal also serves this Edition.
      linkFact("next.tickets", next?.links, "ticketing", [
        ...urls,
        "https://ticketcenter.wacken.com/",
      ]),
      // tickets.md: unrestricted LOUDER admission, EUR 364 plus mandatory EUR 2 fee.
      basePrice(next, "EUR", [36400, 36600], ["exact", "from"]),
    ],
    correctness: [
      // Full refresh can add these details to the selected completed Edition.
      savedEditions(context.original, event, {
        // aftermovie.md uses both names for the same Edition.
        displayName:
          previous?.displayName === "Wacken Open Air 2026"
            ? "Wacken Open Air 2026"
            : "W:O:A 2026",
        // aftermovie.md names Wacken Open Air 2026 and also supports metal.
        termIds: [
          "validation:festival",
          "validation:music",
          "validation:openair",
          ...termIds(previous, ["genre"]).filter(
            (id) => id === "catalog:term:genre:metal",
          ),
        ],
        publicationState: "published",
        locality: "Wacken",
        administrativeArea: "Schleswig-Holstein",
        latitude: 54.02078040137254,
        longitude: 9.375972747802734,
        coordinatePrecision: "locality",
      }),
      classification(next, ["catalog:term:genre:metal", "validation:openair"]),
      // Offers may quote the displayed amount or its total with the stated fee.
      // tickets.md: the 1049 EUR upgrade requires an existing admission ticket.
      ...offerChecks(
        next,
        [louder, younger, pit],
        // page.md lists the categories in order; aftermovie.md says the first three sold out.
        (offer) =>
          /^(loyalty|faster|harder)([ -]ticket)?$/i.test(offer.label.trim()) &&
          offer.availability === "sold_out",
      ),
    ],
    conditions: [
      ...context.conditions,
      ...researchDidNotFail(context.report),
      ...fillConditions(context),
      check(
        "next.offers.louder",
        next?.priceDetails.some(
          ({ amount, currency }) =>
            currency === louder.currency &&
            amount != null &&
            louder.amounts.includes(amount),
        ) === true,
        "Include the 2027 Louder admission offer at EUR 364 or EUR 366 with the fee",
      ),
      check(
        "next.offers.younger",
        next?.priceDetails.some(
          ({ amount, currency, label, terms }) =>
            currency === younger.currency &&
            amount != null &&
            younger.amounts.includes(amount) &&
            youngerAgeLimits.some((limit) =>
              limit.test(`${label} ${terms ?? ""}`),
            ),
        ) === true,
        "Include the 2027 Younger admission offer at EUR 279 or EUR 281 with the fee and state the age limit of 25",
      ),
      check(
        "next.offers.pit-ticket",
        next?.priceDetails.some(
          ({ amount, currency, label }) =>
            currency === pit.currency &&
            amount != null &&
            pit.amounts.includes(amount) &&
            /\bpit\b/i.test(label) &&
            !/\bupgrade\b/i.test(label),
        ) === true,
        "Include the standalone 2027 Pit Ticket at EUR 1399",
      ),
    ],
  };
}
