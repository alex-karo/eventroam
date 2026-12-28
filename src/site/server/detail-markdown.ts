import type { PublicEdition, PublicEvent } from "@/catalog/read/contracts";
import { isPastEdition } from "@/catalog/domain/dates";
import { placeName, scheduleStatusLabels } from "@/components/catalog/format";
import { editionPath, eventPath } from "@/site/site";

function text(value: string) {
  return value
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[\\`*_[\]<>#~&]/g, "\\$&");
}

function link(label: string, url: string) {
  return `[${text(label)}](<${url}>)`;
}

function editionName(edition: PublicEdition) {
  return edition.name ?? `${edition.eventName} ${edition.year}`;
}

function editionStatus(edition: PublicEdition, now: Date) {
  const status = scheduleStatusLabels[edition.status];
  return isPastEdition(edition, now) ? `${status} · Past edition` : status;
}

function editionFacts(edition: PublicEdition, now: Date) {
  const dates =
    edition.startsOn === edition.endsOn
      ? edition.startsOn
      : `${edition.startsOn} to ${edition.endsOn}`;
  const dateLabel = edition.status === "postponed" ? "Previous dates" : "Dates";
  const tentative = edition.dateState === "provisional" ? " (tentative)" : "";
  const lines = [
    `- Status: ${editionStatus(edition, now)}`,
    `- ${dateLabel}: ${dates}${tentative}`,
    `- Location: ${text(placeName(edition))}`,
  ];
  if (edition.venueAddress?.trim()) {
    lines.push(`- Address: ${text(edition.venueAddress)}`);
  }
  for (const entry of edition.links) {
    if (entry.kind === "ticketing") {
      continue;
    }
    const url = URL.parse(entry.url);
    if (url?.protocol === "https:" || url?.protocol === "http:") {
      const label = entry.label || entry.kind.replaceAll("_", " ");
      lines.push(`- ${link(label, url.href)}`);
    }
  }
  return lines;
}

export function detailMarkdown(
  event: PublicEvent,
  edition: PublicEdition | null,
  origin: string,
  now: Date,
) {
  const eventUrl = origin + eventPath(event.slug);
  const canonical = edition
    ? origin + editionPath(event.slug, edition.key)
    : eventUrl;
  const lines = [
    `# ${text(edition ? editionName(edition) : event.name)}`,
    "",
    link("Canonical page", canonical),
  ];
  const description = event.description?.trim();
  if (description) {
    lines.push("", `**About** ${text(description)}`);
  }

  if (edition) {
    lines.push(
      "",
      ...editionFacts(edition, now),
      "",
      link("Event and Edition history", eventUrl),
    );
  } else {
    lines.push("", "## Published editions", "");
    for (const published of event.editions) {
      const url = origin + editionPath(event.slug, published.key);
      lines.push(
        `- ${link(editionName(published), url)} · ${editionStatus(published, now)}`,
      );
    }
  }
  return lines.join("\n") + "\n";
}
