import type { HomeScope } from "@/catalog/domain/vocabulary";
import type { PublicEdition } from "@/catalog/read/contracts";

type TicketCategory = PublicEdition["ticketCategories"][number];
type TicketOfferInput = Pick<
  PublicEdition,
  | "soldOut"
  | "ticketCategories"
  | "priceKind"
  | "priceCurrency"
  | "priceMinMinor"
  | "priceCoverage"
>;

export type TicketOffer = {
  category: TicketCategory;
  replacesPublishedPrice: boolean;
};

export function ticketIsUnavailable({ availability }: TicketCategory) {
  return availability === "sold_out" || availability === "closed";
}

function isPaid({ amount }: TicketCategory) {
  return (amount ?? 0) > 0;
}

function publishedProgrammePrice(edition: TicketOfferInput) {
  const { priceCurrency, priceMinMinor, priceKind, priceCoverage } = edition;
  if (
    (priceKind !== "exact" && priceKind !== "from") ||
    priceCoverage !== "full_programme" ||
    !priceCurrency ||
    priceMinMinor === null
  ) {
    return null;
  }

  const formatter = new Intl.NumberFormat("en", {
    style: "currency",
    currency: priceCurrency,
  });
  const digits = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  return { amount: priceMinMinor / 10 ** digits, currency: priceCurrency };
}

export function selectTicketOffer(
  edition: TicketOfferInput,
  { current, scope }: Readonly<{ current: boolean; scope: HomeScope }>,
): TicketOffer | null {
  const { ticketCategories, priceKind, soldOut } = edition;
  if (!current || soldOut || ticketCategories.length === 0) {
    return null;
  }
  const publishedPrice = publishedProgrammePrice(edition);
  if (!publishedPrice) {
    return null;
  }

  const sameCurrency = ticketCategories.filter(
    ({ currency }) => currency === publishedPrice.currency,
  );
  const matching = sameCurrency.filter(
    ({ amount }) => amount === publishedPrice.amount,
  );
  const eligible = matching.filter(
    (category) => isPaid(category) && !ticketIsUnavailable(category),
  );
  if (eligible.length === 1) {
    return { category: eligible[0], replacesPublishedPrice: false };
  }

  if (
    scope !== "festivals" ||
    priceKind !== "from" ||
    matching.length === 0 ||
    !matching.every(ticketIsUnavailable)
  ) {
    return null;
  }

  const replacements = sameCurrency.filter(
    (category) => category.availability === "available" && isPaid(category),
  );
  return replacements.length === 1
    ? { category: replacements[0], replacesPublishedPrice: true }
    : null;
}
