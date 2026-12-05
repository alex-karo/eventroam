import type { PublicEdition } from "@/catalog/read/contracts";
import {
  namedLinks,
  uniqueLinksByUrl,
  type NamedLink,
} from "@/components/catalog/external-links";

type Links = PublicEdition["links"];

export type OrganizerLink = NamedLink & { icon: string | null };

const socialKinds = new Set([
  "facebook",
  "instagram",
  "youtube",
  "tiktok",
  "x",
]);

function labelTicketLinks(links: Links, current: boolean, soldOut: boolean) {
  if (!current || links.length === 0) {
    return links;
  }
  if (soldOut) {
    return links.map((link) => ({ ...link, label: "Sold out" }));
  }
  const [first, ...others] = links;
  return [{ ...first, label: "Get tickets" }, ...others];
}

export function editionLinks(
  links: Links,
  { current, soldOut }: Readonly<{ current: boolean; soldOut: boolean }>,
) {
  const tickets = links.filter(({ kind }) => kind === "ticketing");
  const [firstSite, ...additionalSites] = links.filter(
    ({ kind }) => kind === "official_site",
  );
  const socials = links.filter(({ kind }) => socialKinds.has(kind));
  const website = firstSite ? { ...firstSite, label: "Website" } : undefined;
  const primarySite = website ? [website] : [];
  const priority = current
    ? [...tickets, ...primarySite]
    : [...primarySite, ...tickets];
  const visible = uniqueLinksByUrl([
    ...priority,
    ...additionalSites,
    ...socials,
  ]);

  // Website is a primary action only if the edition has no ticket links.
  const websiteIsAction = tickets.length === 0;
  const actions = websiteIsAction
    ? primarySite
    : labelTicketLinks(
        visible.filter(({ kind }) => kind === "ticketing"),
        current,
        soldOut,
      );
  const channels = visible.filter(
    (link) =>
      link.kind !== "ticketing" &&
      !(websiteIsAction && link.url === website?.url),
  );

  const organizers: OrganizerLink[] = namedLinks(channels).map((link) => {
    if (link.url === website?.url) {
      return { ...link, icon: null };
    }
    return {
      ...link,
      icon: link.kind === "official_site" ? "info" : link.kind,
    };
  });
  const primaryFirst =
    actions.length > 0 && (websiteIsAction || (current && !soldOut));
  return { actions, organizers, primaryFirst };
}
