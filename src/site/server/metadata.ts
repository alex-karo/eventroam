import type { Metadata } from "next";
import type { PublicEdition, PublicEvent } from "@/catalog/read/contracts";
import { isPastEdition } from "@/catalog/domain/dates";
import {
  dateRange,
  placeName,
  scheduleStatusLabels,
} from "@/components/catalog/format";
import {
  eventDescription,
  eventPreviewDescription,
} from "@/site/event-description";
import { editionPath, eventPath, markdownPath } from "@/site/site";

const socialImageAlt = {
  eventroam: "Eventroam. A catalog of structured data.",
  festivals: "Eventroam. Find your next festival.",
  it: "Eventroam. Find your next IT conference.",
};

export function pageMetadata(
  title: string,
  description: string,
  url: string,
  {
    index = true,
    image = "eventroam",
  }: { index?: boolean; image?: keyof typeof socialImageAlt } = {},
): Metadata {
  const socialImage = {
    url: new URL(`/social/${image}.png`, url).href,
    width: 1200,
    height: 630,
    type: "image/png",
    alt: socialImageAlt[image],
  };
  return {
    title,
    description,
    alternates: { canonical: url },
    robots: { index, follow: true },
    openGraph: {
      type: "website",
      siteName: "Eventroam",
      url,
      images: [socialImage],
    },
  };
}

export function eventMetadata(event: PublicEvent, origin: string): Metadata {
  const text = eventPreviewDescription(event) ?? eventDescription(event);
  const nameLength = event.name.length;
  const startsWithName =
    text.slice(0, nameLength).toLowerCase() === event.name.toLowerCase() &&
    !/^[\p{L}\p{N}]/u.test(text.slice(nameLength));
  return catalogMarkdownMetadata(
    `${event.name} | Eventroam`,
    startsWithName ? text : `${event.name}. ${text}`,
    origin,
    eventPath(event.slug),
    event.homeScope,
  );
}

export function editionMetadata(
  event: PublicEvent,
  edition: PublicEdition,
  origin: string,
  now: Date,
): Metadata {
  const name = edition.name ?? event.name;
  const status = [
    scheduleStatusLabels[edition.status],
    isPastEdition(edition, now) ? "Past edition" : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const dateLabel = edition.status === "postponed" ? "Previous dates" : "Dates";
  const tentative =
    edition.dateState === "provisional" ? "Tentative dates. " : "";
  const postponement = edition.status === "postponed" ? " New dates TBA." : "";
  const dates = dateRange(edition.startsOn, edition.endsOn);
  const preview = eventPreviewDescription(event);
  const text =
    event.homeScope === "it"
      ? `${placeName(edition, true)}. ${preview ?? eventDescription(event)}`
      : (preview ?? `${placeName(edition)}.`);
  return catalogMarkdownMetadata(
    `${event.name} ${edition.year} | ${status} | Eventroam`,
    `${name}, ${edition.year}. ${status}.${postponement} ${tentative}${dateLabel}: ${dates}. ${text}`,
    origin,
    editionPath(event.slug, edition.key),
    event.homeScope,
  );
}

export function catalogMarkdownMetadata(
  title: string,
  description: string,
  origin: string,
  path: string,
  image: PublicEvent["homeScope"],
): Metadata {
  const canonical = origin + path;
  return {
    ...pageMetadata(title, description, canonical, { image }),
    alternates: {
      canonical,
      types: { "text/markdown": origin + markdownPath(path) },
    },
  };
}
