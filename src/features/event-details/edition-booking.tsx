import type { HomeScope } from "@/catalog/domain/vocabulary";
import type { PublicEdition } from "@/catalog/read/contracts";
import { ExternalLinks, namedLinks } from "@/components/catalog/external-links";
import { basePrice, categoryPrice } from "@/components/catalog/format";
import { OrganizerLinks } from "./organizer-links";

const socialKinds = new Set([
  "facebook",
  "instagram",
  "youtube",
  "tiktok",
  "x",
]);

export function editionDestinations(edition: PublicEdition, past: boolean) {
  const active =
    !past && edition.status !== "cancelled" && edition.status !== "postponed";
  const tickets = edition.links.filter((link) => link.kind === "ticketing");
  const [website, ...additionalSites] = edition.links.filter(
    (link) => link.kind === "official_site",
  );
  const primarySite = website ? [website] : [];
  const socials = edition.links.filter((link) => socialKinds.has(link.kind));
  const ordered = active
    ? [...tickets, ...primarySite]
    : [...primarySite, ...tickets];
  const used = new Set<string>();
  const actions: PublicEdition["links"] = [];
  const channels: PublicEdition["links"] = [];
  const websiteGroup = tickets.length === 0 ? actions : channels;

  for (const link of [...ordered, ...additionalSites, ...socials]) {
    if (used.has(link.url)) {
      continue;
    }
    used.add(link.url);
    if (link.kind === "ticketing") {
      let label = link.label;
      if (active && edition.soldOut) {
        label = "Sold out";
      } else if (active && actions.length === 0) {
        label = "Get tickets";
      }
      actions.push({ ...link, label });
    } else if (link === website) {
      websiteGroup.push({ ...link, label: "Website" });
    } else {
      channels.push(link);
    }
  }

  const firstAction = actions[0];
  const primaryUrl =
    firstAction?.kind === "official_site" || (active && !edition.soldOut)
      ? firstAction?.url
      : undefined;
  return { actions, channels, active, primaryUrl, websiteUrl: website?.url };
}

function publishedProgrammeOffer(edition: PublicEdition) {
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
  const amount = priceMinMinor / 10 ** digits;
  const matching = edition.ticketCategories.filter(
    (ticket) => ticket.currency === priceCurrency && ticket.amount === amount,
  );
  return { matching, currency: priceCurrency };
}

export function currentProgrammeCategory(edition: PublicEdition) {
  const programmeOffer = publishedProgrammeOffer(edition);
  const plausible = programmeOffer?.matching.filter(
    (ticket) =>
      ticket.availability !== "sold_out" &&
      ticket.availability !== "closed" &&
      (ticket.amount ?? 0) > 0,
  );
  return plausible?.length === 1 ? plausible[0] : null;
}

export function festivalPrice(edition: PublicEdition) {
  if (edition.priceKind !== "from") {
    return null;
  }
  const offer = publishedProgrammeOffer(edition);
  if (!offer) {
    return null;
  }
  const { matching: atStartingPrice, currency } = offer;
  if (
    atStartingPrice.length === 0 ||
    !atStartingPrice.every(
      ({ availability }) =>
        availability === "sold_out" || availability === "closed",
    )
  ) {
    return null;
  }

  const available = edition.ticketCategories.filter(
    (ticket) =>
      ticket.availability === "available" &&
      ticket.currency === currency &&
      ticket.amount !== undefined &&
      ticket.amount > 0,
  );
  return available.length === 1 ? available[0] : null;
}

export function EditionBooking({
  scope,
  edition,
  past,
  destinations,
  festivalOffer,
}: Readonly<{
  scope: HomeScope;
  edition: PublicEdition;
  past: boolean;
  destinations: ReturnType<typeof editionDestinations>;
  festivalOffer: ReturnType<typeof festivalPrice>;
}>) {
  const { actions, channels, primaryUrl, websiteUrl } = destinations;
  const organizerLinks = namedLinks(channels);
  const hasCategories = edition.ticketCategories.length > 0;
  const price = festivalOffer
    ? categoryPrice(festivalOffer)
    : basePrice(edition);
  const hasBooking =
    actions[0]?.kind === "ticketing" || hasCategories || price !== null;
  if (!hasBooking && actions.length === 0 && organizerLinks.length === 0) {
    return null;
  }
  const Container = hasBooking ? "aside" : "div";

  const priceLabel = past ? "Prices for this edition" : "Tickets";
  const qualification = festivalOffer
    ? "Check availability and fees."
    : edition.priceQualification;
  const coverage =
    !festivalOffer &&
    edition.priceCoverage &&
    edition.priceCoverage !== "full_programme"
      ? edition.priceCoverage.replaceAll("_", " ")
      : null;

  return (
    <Container
      className="edition-booking"
      aria-label={hasBooking ? "Tickets" : undefined}
    >
      {price ? (
        <div>
          <p className="edition-offer-price">
            <span>{festivalOffer?.label ?? priceLabel}</span>
            <strong className="price-amount">{price}</strong>
          </p>
          {(coverage || qualification) && (
            <p className="price-qualification">
              {coverage && `(${coverage})`}
              {coverage && qualification && " "}
              {qualification}
            </p>
          )}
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
        primaryUrl={primaryUrl}
        arrow
      />
      {organizerLinks.length > 0 && (
        <OrganizerLinks links={organizerLinks} websiteUrl={websiteUrl} />
      )}
    </Container>
  );
}
