import type { HomeScope } from "@/catalog/domain/vocabulary";
import type { PublicEdition } from "@/catalog/read/contracts";
import { ExternalLinks } from "@/components/catalog/external-links";
import { basePrice, categoryPrice } from "@/components/catalog/format";
import { editionLinks } from "./edition-links";
import type { TicketOffer } from "./edition-ticket-offer";
import { OrganizerLinks } from "./organizer-links";
import styles from "./edition-booking.module.css";

function bookingPrice(
  edition: PublicEdition,
  past: boolean,
  offer: TicketOffer | null,
) {
  if (offer?.replacesPublishedPrice) {
    return {
      label: offer.category.label,
      amount: categoryPrice(offer.category),
      note: "Check availability and fees.",
    };
  }

  const amount = basePrice(edition);
  if (amount === null) {
    return null;
  }
  const { priceCoverage, priceQualification } = edition;
  const coverage =
    priceCoverage && priceCoverage !== "full_programme"
      ? `(${priceCoverage.replaceAll("_", " ")})`
      : null;
  return {
    label: past ? "Prices for this edition" : "Tickets",
    amount,
    note: [coverage, priceQualification].filter(Boolean).join(" "),
  };
}

export function EditionBooking({
  scope,
  edition,
  past,
  current,
  offer,
}: Readonly<{
  scope: HomeScope;
  edition: PublicEdition;
  past: boolean;
  current: boolean;
  offer: TicketOffer | null;
}>) {
  const { actions, organizers, primaryFirst } = editionLinks(edition.links, {
    current,
    soldOut: edition.soldOut,
  });
  const hasCategories = edition.ticketCategories.length > 0;
  const price = bookingPrice(edition, past, offer);
  const hasTicketContent =
    actions[0]?.kind === "ticketing" || hasCategories || price !== null;
  if (!hasTicketContent && actions.length === 0 && organizers.length === 0) {
    return null;
  }
  const Container = hasTicketContent ? "aside" : "div";

  return (
    <Container
      className={`edition-booking ${styles.booking}`}
      aria-label={hasTicketContent ? "Tickets" : undefined}
    >
      {price ? (
        <div>
          <p className="edition-offer-price">
            <span>{price.label}</span>
            <strong className="price-amount">{price.amount}</strong>
          </p>
          {price.note && <p className="price-qualification">{price.note}</p>}
        </div>
      ) : (
        hasCategories && (
          <p className="edition-price-missing">
            {scope === "it"
              ? "Individual full-programme price unknown"
              : "Price not available"}
          </p>
        )
      )}
      <ExternalLinks
        links={actions}
        historicalYear={past ? edition.year : undefined}
        primaryFirst={primaryFirst}
        appearance="label-and-arrow"
      />
      {organizers.length > 0 && <OrganizerLinks links={organizers} />}
    </Container>
  );
}
