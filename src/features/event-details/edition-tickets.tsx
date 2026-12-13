import type { PublicEdition } from "@/catalog/read/contracts";
import { TicketPrice } from "@/components/catalog/catalog";
import { categoryPrice } from "@/components/catalog/format";
import { EditionTicketStrip } from "./edition-ticket-strip";
import { ticketIsUnavailable, type TicketOffer } from "./edition-ticket-offer";
import styles from "./edition-tickets.module.css";

const availabilityLabels = {
  available: "Available",
  sold_out: "Sold out",
  closed: "Ticket sales closed",
};

export function EditionTickets({
  edition,
  past,
  offer,
}: Readonly<{
  edition: PublicEdition;
  past: boolean;
  offer: TicketOffer | null;
}>) {
  const { ticketCategories } = edition;
  if (ticketCategories.length === 0) {
    return null;
  }

  const featured = offer?.category;
  const categories = past
    ? ticketCategories
    : ticketCategories.toSorted(
        (a, b) =>
          Number(b === featured) - Number(a === featured) ||
          Number(ticketIsUnavailable(a)) - Number(ticketIsUnavailable(b)),
      );

  return (
    <section
      id="tickets"
      className={styles.section}
      aria-labelledby="ticket-categories-heading"
    >
      <EditionTicketStrip past={past}>
        {categories.map((category, index) => {
          const availability = category.availability ?? "unknown";
          const showStatus =
            availability !== "unknown" &&
            !(past && availability === "available");

          return (
            <li
              key={`${category.label}:${index}`}
              className={
                category === featured ? "edition-featured-ticket" : undefined
              }
            >
              <div className="ticket-category-body">
                <h3>{category.label}</h3>
                {category.terms && <p>{category.terms}</p>}
              </div>
              <div className={styles.stub}>
                <span className="ticket-category-price">
                  {categoryPrice(category)}
                </span>
                {showStatus && (
                  <span
                    className="ticket-status"
                    data-availability={availability}
                  >
                    {availabilityLabels[availability]}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </EditionTicketStrip>
      {offer?.replacesPublishedPrice && (
        <div className="edition-published-price">
          <p>Published starting price</p>
          <TicketPrice edition={edition} showLabel={false} />
        </div>
      )}
    </section>
  );
}
