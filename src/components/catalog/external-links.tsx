import type { PublicEdition } from "@/catalog/read/contracts";
import { Icon } from "./icons";

type Links = PublicEdition["links"];

function linkLabel(kind: string): string {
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
export function uniqueLinksByUrl(links: Links) {
  const seen = new Set<string>();
  return links.filter(({ url }) => {
    if (seen.has(url)) {
      return false;
    }
    seen.add(url);
    return true;
  });
}

export function namedLinks(links: Links, historicalYear?: number) {
  const unique = uniqueLinksByUrl(links);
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

export type NamedLink = ReturnType<typeof namedLinks>[number];
type LinkAppearance = "label" | "icon" | "icon-and-label" | "label-and-arrow";

export function ExternalLink({
  link,
  icon = link.kind === "ticketing" ? "ticket" : link.kind,
  primary = false,
  appearance = "icon-and-label",
}: Readonly<{
  link: NamedLink;
  icon?: string;
  primary?: boolean;
  appearance?: LinkAppearance;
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
      {(appearance === "icon" || appearance === "icon-and-label") && (
        <Icon name={icon} />
      )}
      {appearance !== "icon" && <span>{link.name}</span>}
      {appearance === "label-and-arrow" && <Icon name="arrow-up-right" />}
    </a>
  );
}

export function ExternalLinks({
  links,
  historicalYear,
  primaryFirst = false,
  appearance,
}: Readonly<{
  links: Links;
  historicalYear?: number;
  primaryFirst?: boolean;
  appearance: "icon" | "label-and-arrow";
}>) {
  if (!links.length) {
    return null;
  }
  return (
    <div
      className={
        appearance === "icon"
          ? "external-links external-links-icons"
          : "external-links"
      }
      aria-label="External links"
    >
      {namedLinks(links, historicalYear).map((link, index) => (
        <ExternalLink
          key={link.url}
          link={link}
          primary={primaryFirst && index === 0}
          appearance={appearance}
        />
      ))}
    </div>
  );
}
