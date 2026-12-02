import type { HomeScope } from "@/catalog/domain/vocabulary";
import type { PublicEdition } from "@/catalog/read/contracts";
import { TicketPrice } from "@/components/catalog/catalog";
import { ExternalLinks } from "@/components/catalog/external-links";

type Links = PublicEdition["links"];
type BookingLinks = { links: Links; primaryUrl?: string };

export function editionLinkGroups(
  edition: Pick<PublicEdition, "links" | "status" | "soldOut">,
  past: boolean,
) {
  const bookingLinks: Links = [];
  const otherLinks: Links = [];
  const ticketLinks: Links = [];
  const officialLinks: Links = [];
  for (const link of edition.links) {
    if (link.kind === "ticketing") {
      ticketLinks.push(link);
    } else if (link.kind === "official_site") {
      officialLinks.push(link);
    } else {
      otherLinks.push(link);
      continue;
    }
    bookingLinks.push(link);
  }

  const preferTicketLink =
    !past && edition.status !== "cancelled" && edition.status !== "postponed";
  const ticketLink = preferTicketLink ? ticketLinks[0] : undefined;
  const booking: BookingLinks =
    ticketLink && edition.soldOut
      ? {
          // Keep the ticket label when an official link uses the same URL.
          links: [
            ...ticketLinks.map((link) => ({ ...link, label: "Sold out" })),
            ...officialLinks,
          ],
        }
      : {
          links: bookingLinks,
          primaryUrl: (ticketLink ?? officialLinks[0])?.url,
        };
  return { booking, otherLinks };
}

export function EditionBooking({
  scope,
  edition,
  past,
  booking,
}: Readonly<{
  scope: HomeScope;
  edition: PublicEdition;
  past: boolean;
  booking: BookingLinks;
}>) {
  const hasTicketCategories = edition.ticketCategories.length > 0;
  const unknownPrice =
    scope === "it"
      ? "Individual full-programme price unknown"
      : "Price not available";

  return (
    <aside
      className="edition-booking"
      aria-labelledby="edition-booking-heading"
    >
      <h2 id="edition-booking-heading">
        {past ? "Prices for this edition" : "Tickets"}
      </h2>
      <TicketPrice
        edition={edition}
        showLabel={false}
        fallback={
          <p className="edition-price-missing">
            {hasTicketCategories
              ? unknownPrice
              : "Ticket information not available"}
          </p>
        }
      />
      <ExternalLinks
        links={booking.links}
        historicalYear={past ? edition.year : undefined}
        primaryUrl={booking.primaryUrl}
      />
      {hasTicketCategories && (
        <a className="edition-ticket-details" href="#tickets">
          Ticket categories and terms
        </a>
      )}
    </aside>
  );
}
