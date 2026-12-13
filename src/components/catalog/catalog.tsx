import type { ReactElement } from "react";
import type { PublicEdition } from "@/catalog/read/contracts";
import { durationDays, isPastEdition } from "@/catalog/domain/dates";
import { Icon } from "./icons";
import {
  basePrice,
  dateRangeParts,
  placeName,
  scheduleStatusLabels,
} from "./format";

export function Dates({
  edition,
  tentativeIndicator = "text",
}: Readonly<{
  edition: Pick<PublicEdition, "startsOn" | "endsOn" | "status" | "dateState">;
  tentativeIndicator?: "text" | "icon";
}>) {
  const [first, last] = dateRangeParts(edition.startsOn, edition.endsOn);
  return (
    <p className="fact">
      <Icon name="calendar" />
      <span className="date-facts">
        {edition.status === "postponed" && (
          <>
            <strong>Postponed — new dates TBA. </strong>Previous dates:{" "}
          </>
        )}
        <span className="date-range">
          <time dateTime={edition.startsOn}>{first}</time>
          {edition.endsOn !== edition.startsOn && (
            <>
              –<time dateTime={edition.endsOn}>{last}</time>
            </>
          )}
        </span>
        {edition.dateState === "provisional" &&
          (tentativeIndicator === "icon" ? (
            <FactWarning label="Tentative dates" />
          ) : (
            <span className="date-badge">Tentative dates</span>
          ))}
        <Duration edition={edition} />
      </span>
    </p>
  );
}
function Duration({
  edition,
}: Readonly<{ edition: Pick<PublicEdition, "startsOn" | "endsOn"> }>) {
  const days = durationDays(edition.startsOn, edition.endsOn);
  return (
    <span className="fact-duration">
      {days} {days === 1 ? "day" : "days"}
    </span>
  );
}
function FactWarning({ label }: Readonly<{ label: string }>) {
  return (
    <span className="fact-warning" role="img" aria-label={label} title={label}>
      <Icon name="warning" />
    </span>
  );
}
export function Location({
  edition,
  showPrecision = false,
  showUnmapped = true,
  compact = false,
  singleLine = false,
  address,
}: Readonly<{
  edition: PublicEdition;
  showPrecision?: boolean | "icon";
  showUnmapped?: boolean;
  compact?: boolean | "venue";
  singleLine?: boolean;
  address?: string;
}>) {
  const located = edition.latitude !== null && edition.longitude !== null;
  const place = placeName(edition, compact);
  return (
    <p className="fact">
      <Icon name="place" />
      <span className={singleLine ? "fact-location-line" : undefined}>
        {singleLine ? (
          <span className="fact-location-name" title={place}>
            {place}
          </span>
        ) : (
          place
        )}
        {address && <span className="fact-venue-address">{address}</span>}
        {showPrecision &&
          located &&
          edition.coordinatePrecision !== "exact" &&
          (showPrecision === "icon" ? (
            <>
              {" "}
              <FactWarning label="Approximate location" />
            </>
          ) : (
            " · Approximate location"
          ))}
        {showUnmapped && !located && (
          <>
            {" "}
            <span className="location-note" title="Map location unavailable">
              · Not mapped
            </span>
          </>
        )}
      </span>
    </p>
  );
}
export function Attendance({
  mode,
}: Readonly<{ mode: PublicEdition["attendanceMode"] }>) {
  if (mode !== "in_person" && mode !== "hybrid") {
    return null;
  }
  return (
    <p className="fact">
      <Icon name={mode === "hybrid" ? "hybrid" : "people"} />
      <span>{mode === "hybrid" ? "Hybrid" : "In person"}</span>
    </p>
  );
}

const languageNames = new Intl.DisplayNames("en", { type: "language" });

export function TalkLanguages({
  languages,
}: Readonly<{ languages: PublicEdition["languages"] }>) {
  if (!languages?.length) {
    return null;
  }
  return (
    <p className="fact">
      <Icon name="languages" />
      <span>
        <span className="sr-only">Talk languages: </span>
        <span>
          {languages.map((code) => languageNames.of(code)).join(", ")}
        </span>
      </span>
    </p>
  );
}

export function Status({
  edition,
  now = new Date(),
  showScheduled = true,
  showAnnounced = true,
}: Readonly<{
  edition: PublicEdition;
  now?: Date;
  showScheduled?: boolean;
  showAnnounced?: boolean;
}>) {
  const hideSchedule =
    (edition.status === "scheduled" && !showScheduled) ||
    (edition.status === "announced" && !showAnnounced);
  const schedule = hideSchedule ? null : scheduleStatusLabels[edition.status];
  const past = isPastEdition(edition, now) ? "Past edition" : null;
  const label = [schedule, past].filter(Boolean).join(" · ");

  return label ? (
    <p className={`edition-state state-${edition.status}`}>{label}</p>
  ) : null;
}
export function TicketPrice({
  edition,
  now = new Date(),
  showLabel = true,
  className,
  fallback = null,
}: Readonly<{
  edition: PublicEdition;
  now?: Date;
  showLabel?: boolean;
  className?: string;
  fallback?: ReactElement | null;
}>) {
  const price = basePrice(edition);
  if (!price) {
    return fallback;
  }
  return (
    <p className={className ? `fact ${className}` : "fact"}>
      <Icon name="ticket" />
      <span>
        {showLabel && (
          <>
            {isPastEdition(edition, now)
              ? "Prices for this edition"
              : "Tickets"}
            :{" "}
          </>
        )}
        <strong className="price-amount">{price}</strong>
        {edition.priceCoverage && edition.priceCoverage !== "full_programme"
          ? ` (${edition.priceCoverage.replaceAll("_", " ")})`
          : ""}
        {edition.priceQualification && (
          <small className="price-qualification">
            {edition.priceQualification}
          </small>
        )}
      </span>
    </p>
  );
}
export function Terms({
  terms,
  firstFacet = "genre",
  limit = terms.length,
}: Readonly<{
  terms: PublicEdition["terms"];
  firstFacet?: "genre" | "topic";
  limit?: number;
}>) {
  if (terms.length === 0) {
    return null;
  }
  const sorted = terms.toSorted(
    (a, b) => Number(b.facet === firstFacet) - Number(a.facet === firstFacet),
  );
  const hidden = sorted.slice(limit);
  const moreTerms = hidden.map(({ name }) => name).join(", ");
  return (
    <ul className="fact-tags" aria-label="Classifications">
      {sorted.slice(0, limit).map((term) => (
        <li
          className={
            term.facet === "genre" || term.facet === "topic"
              ? `term-${term.facet}`
              : "term-general"
          }
          key={`${term.facet}:${term.name}`}
        >
          {term.name}
        </li>
      ))}
      {hidden.length > 0 && (
        <li title={moreTerms}>
          <span aria-hidden="true">+{hidden.length}</span>
          <span className="sr-only">More classifications: {moreTerms}</span>
        </li>
      )}
    </ul>
  );
}
export function Size({
  edition,
  showLabel = true,
}: Readonly<{ edition: PublicEdition; showLabel?: boolean }>) {
  return edition.sizeEstimate !== null ? (
    <p className="fact">
      <Icon name="people" />
      <span title={showLabel ? undefined : "Estimated number of people"}>
        {showLabel ? "Estimated size: " : "≈"}
        {edition.sizeEstimate.toLocaleString("en")} people
      </span>
    </p>
  ) : null;
}
