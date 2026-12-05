import { expect, test } from "vitest";
import type { PublicEdition } from "@/catalog/read/contracts";
import { selectTicketOffer } from "./edition-ticket-offer";

const promotion = {
  label: "Early Bird",
  amount: 69.9,
  currency: "EUR",
  availability: "sold_out",
} as const;
const regular = {
  label: "Regular",
  amount: 99.9,
  currency: "EUR",
  availability: "available",
} as const;

function editionAtStartingPrice(
  ticketCategories: PublicEdition["ticketCategories"],
) {
  return {
    soldOut: false,
    priceKind: "from",
    priceCurrency: "EUR",
    priceMinMinor: 6990,
    priceCoverage: "full_programme",
    ticketCategories,
  };
}

test("Only a festival can replace an unavailable starting price", () => {
  const edition = editionAtStartingPrice([promotion, regular]);
  const festival = selectTicketOffer(edition, {
    current: true,
    scope: "festivals",
  });

  expect(festival?.category).toBe(regular);
  expect(festival?.replacesPublishedPrice).toBe(true);
  expect(selectTicketOffer(edition, { current: true, scope: "it" })).toBeNull();
});

test.each([
  {
    name: "no category at the published price",
    categories: [regular],
  },
  {
    name: "more than one available replacement",
    categories: [promotion, regular, { ...regular, label: "Weekend pass" }],
  },
  {
    name: "no confirmed availability for the replacement",
    categories: [promotion, { ...regular, availability: "unknown" }],
  },
] satisfies {
  name: string;
  categories: PublicEdition["ticketCategories"];
}[])("A festival keeps the published price with $name", ({ categories }) => {
  const edition = editionAtStartingPrice(categories);
  expect(
    selectTicketOffer(edition, { current: true, scope: "festivals" }),
  ).toBeNull();
});
