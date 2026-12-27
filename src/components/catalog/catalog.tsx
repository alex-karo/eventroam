import type { PublicEdition } from "@/catalog/read/contracts";
import { durationDays, isPastEdition } from "@/catalog/domain/dates";
import { FactUncertainty } from "./fact-uncertainty";
import { Icon } from "./icons";
import {
  basePrice,
  dateRangeParts,
  placeName,
  scheduleStatusLabels,
} from "./format";
import locationStyles from "./location.module.css";

export function Dates({
  edition,
  tentativeIndicator = "text",
}: Readonly<{
  edition: Pick<PublicEdition, "startsOn" | "endsOn" | "status" | "dateState">;
  tentativeIndicator?: "text" | "icon";
}>) {
  const [first, last] = dateRangeParts(edition.startsOn, edition.endsOn);
  const tentative = edition.dateState === "provisional";
  const days = durationDays(edition.startsOn, edition.endsOn);
  return (
    <p className="fact">
      {tentative && tentativeIndicator === "icon" ? (
        <FactUncertainty kind="date" />
      ) : (
        <Icon name="calendar" />
      )}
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
        {tentative && tentativeIndicator === "text" && (
          <span className="date-badge">Tentative dates</span>
        )}
        <span className="fact-duration">
          {days} {days === 1 ? "day" : "days"}
        </span>
      </span>
    </p>
  );
}
export function Location({
  edition,
  preview = false,
  address,
}: Readonly<{
  edition: PublicEdition;
  preview?: boolean;
  address?: string;
}>) {
  const located = edition.latitude !== null && edition.longitude !== null;
  const approximate = located && edition.coordinatePrecision !== "exact";
  const place = placeName(edition, preview);
  return (
    <p className="fact">
      {preview && approximate ? (
        <FactUncertainty kind="location" />
      ) : (
        <Icon name="place" />
      )}
      <span className={preview ? locationStyles.line : undefined}>
        {preview ? (
          <span className={locationStyles.name} title={place}>
            {place}
          </span>
        ) : (
          place
        )}
        {address && <span className="fact-venue-address">{address}</span>}
        {preview && !located && (
          <>
            {" "}
            <span
              className={locationStyles.note}
              title="Map location unavailable"
            >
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

const statusIcons: Partial<Record<PublicEdition["status"], string>> = {
  cancelled: "circle-x",
  postponed: "calendar-clock",
};

export function Status({
  edition,
  now,
  showAnnounced = true,
}: Readonly<{
  edition: PublicEdition;
  now: Date;
  showAnnounced?: boolean;
}>) {
  const hideSchedule =
    edition.status === "scheduled" ||
    (edition.status === "announced" && !showAnnounced);
  const schedule = hideSchedule ? null : scheduleStatusLabels[edition.status];
  const past = isPastEdition(edition, now) ? "Past edition" : null;
  const label = [schedule, past].filter(Boolean).join(" · ");
  const icon = statusIcons[edition.status];

  return label ? (
    <p className={`edition-state state-${edition.status}`}>
      {icon && <Icon name={icon} />}
      <span>{label}</span>
    </p>
  ) : null;
}
export function TicketPrice({
  edition,
  now = new Date(),
  showLabel = true,
}: Readonly<{
  edition: PublicEdition;
  now?: Date;
  showLabel?: boolean;
}>) {
  const price = basePrice(edition);
  if (!price) {
    return null;
  }
  return (
    <p className="fact">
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
  firstFacet,
  limit = terms.length,
}: Readonly<{
  terms: PublicEdition["terms"];
  firstFacet?: "genre" | "topic";
  limit?: number;
}>) {
  if (terms.length === 0) {
    return null;
  }
  const sorted = firstFacet
    ? terms.toSorted(
        (a, b) =>
          Number(b.facet === firstFacet) - Number(a.facet === firstFacet),
      )
    : terms;
  const visibleCount = sorted.length === limit + 1 ? sorted.length : limit;
  const hidden = sorted.slice(visibleCount);
  const moreTerms = hidden.map(({ name }) => name).join(", ");
  return (
    <ul className="fact-tags" aria-label="Classifications">
      {sorted.slice(0, visibleCount).map((term) => (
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
