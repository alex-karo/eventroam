import type { PublicEdition } from "@/catalog/read/contracts";
import { TicketCategories, TicketPrice } from "@/components/catalog/catalog";
import { categoryPrice } from "@/components/catalog/format";
import { ticketIsUnavailable, type TicketOffer } from "./edition-ticket-offer";

export function EditionTickets({
  edition,
  now,
  past,
  offer,
}: Readonly<{
  edition: PublicEdition;
  now: Date;
  past: boolean;
  offer: TicketOffer | null;
}>) {
  if (edition.ticketCategories.length === 0) {
    return null;
  }

  const featured = offer?.category;
  const others = featured
    ? edition.ticketCategories
        .filter((ticket) => ticket !== featured)
        .toSorted(
          (a, b) =>
            Number(ticketIsUnavailable(a)) - Number(ticketIsUnavailable(b)),
        )
    : edition.ticketCategories;

  return (
    <section id="tickets">
      <h2>Ticket categories</h2>
      {past && <p>Prices for this edition</p>}
      {featured ? (
        <div
          className={
            others.length
              ? "edition-featured-tickets has-alternatives"
              : "edition-featured-tickets"
          }
        >
          <div className="edition-featured-ticket">
            <h3>{featured.label}</h3>
            <p className="edition-featured-price">{categoryPrice(featured)}</p>
            {featured.availability === "available" && (
              <p className="edition-featured-availability">Available</p>
            )}
            {featured.terms && (
              <p className="edition-featured-terms">{featured.terms}</p>
            )}
          </div>
          {others.length > 0 && (
            <div className="edition-other-tickets">
              <TicketCategories
                edition={edition}
                now={now}
                categories={others}
              />
              {offer?.replacesPublishedPrice && (
                <div className="edition-published-price">
                  <p>Published starting price</p>
                  <TicketPrice edition={edition} now={now} showLabel={false} />
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <TicketCategories edition={edition} now={now} />
      )}
    </section>
  );
}
