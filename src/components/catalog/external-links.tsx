import type { PublicEdition } from "@/catalog/read/contracts";
import { Icon } from "./icons";

export function linkLabel(kind: string): string {
  const labels: Record<string, string> = {
    official_site: "Official site",
    ticketing: "Tickets",
    x: "X (Twitter)",
    facebook: "Facebook",
    instagram: "Instagram",
    youtube: "YouTube",
    tiktok: "TikTok",
    other: "External link",
    spotify: "Spotify",
    soundcloud: "SoundCloud",
    telegram: "Telegram",
    email: "Email",
    map: "Open location",
  };
  return labels[kind] ?? kind.replaceAll("_", " ");
}
export function namedLinks(
  links: PublicEdition["links"],
  historicalYear?: number,
) {
  const unique = links.filter(
    (link, index) =>
      links.findIndex((other) => other.url === link.url) === index,
  );
  const names = unique.map((link) => {
    const base = link.label || linkLabel(link.kind);
    const year =
      link.kind === "ticketing" && historicalYear ? ` (${historicalYear})` : "";
    return `${base}${year}`;
  });
  const qualified = unique.map((link, index) => {
    if (names.filter((name) => name === names[index]).length < 2) {
      return names[index];
    }
    let host: string;
    try {
      host = new URL(link.url).hostname;
    } catch {
      host = link.url;
    }
    return `${names[index]} · ${host}`;
  });
  return unique.map((link, index) => ({
    ...link,
    name:
      qualified.filter((name) => name === qualified[index]).length > 1
        ? `${qualified[index]} · ${link.url}`
        : qualified[index],
  }));
}
export function ExternalLink({
  link,
  icon,
  primary = false,
  iconsOnly = false,
  arrow = false,
}: Readonly<{
  link: ReturnType<typeof namedLinks>[number];
  icon?: string | false;
  primary?: boolean;
  iconsOnly?: boolean;
  arrow?: boolean;
}>) {
  return (
    <a
      className={
        primary ? "external-link external-link-primary" : "external-link"
      }
      href={link.url}
      target="_blank"
      rel="noopener noreferrer"
      title={link.name}
      aria-label={link.name}
    >
      {icon !== false && (!arrow || iconsOnly) && (
        <Icon
          name={icon ?? (link.kind === "ticketing" ? "ticket" : link.kind)}
        />
      )}
      {!iconsOnly && <span>{link.name}</span>}
      {arrow && !iconsOnly && <Icon name="arrow-up-right" />}
    </a>
  );
}

export function ExternalLinks({
  links,
  historicalYear,
  primaryUrl,
  iconsOnly = false,
  arrow = false,
}: Readonly<{
  links: PublicEdition["links"];
  historicalYear?: number;
  primaryUrl?: string;
  iconsOnly?: boolean;
  arrow?: boolean;
}>) {
  if (!links.length) {
    return null;
  }
  const named = namedLinks(links, historicalYear).toSorted(
    (a, b) => Number(b.url === primaryUrl) - Number(a.url === primaryUrl),
  );
  return (
    <div
      className={
        iconsOnly ? "external-links external-links-icons" : "external-links"
      }
      aria-label="External links"
    >
      {named.map((link, index) => {
        const additionalSite =
          link.kind === "official_site" &&
          named.slice(0, index).some((item) => item.kind === "official_site");
        return (
          <ExternalLink
            key={link.url}
            link={link}
            icon={additionalSite ? "info" : undefined}
            primary={link.url === primaryUrl}
            iconsOnly={iconsOnly}
            arrow={arrow}
          />
        );
      })}
    </div>
  );
}
