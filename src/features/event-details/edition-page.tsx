import Link from "next/link";
import { CatalogFooter } from "@/components/site/catalog-footer";
import { SiteHeader } from "@/components/site/site-header";
import type { PublicEvent, PublicEdition } from "@/catalog/read/contracts";
import { isPastEdition } from "@/catalog/domain/dates";
import { editionPath, eventPath, siteOrigins } from "@/site/site";
import { dateRange, scheduleStatusLabels } from "@/components/catalog/format";
import { Icon } from "@/components/catalog/icons";
import {
  Attendance,
  Dates,
  Location,
  Status,
  Terms,
  Size,
} from "@/components/catalog/catalog";
import { EditionBooking } from "./edition-booking";
import { EditionLocation } from "./edition-location";
import { selectTicketOffer } from "./edition-ticket-offer";
import { EditionTickets } from "./edition-tickets";
import { PastEditions } from "./past-editions";

const languageNames = new Intl.DisplayNames("en", { type: "language" });

function pastEditionLinks(
  editions: PublicEdition[],
  selected: PublicEdition,
  now: Date,
) {
  return editions
    .filter(
      (edition) =>
        edition.endsOn < selected.startsOn && isPastEdition(edition, now),
    )
    .map((edition) => {
      const {
        year,
        eventSlug,
        key,
        name,
        eventName,
        startsOn,
        endsOn,
        status,
      } = edition;
      const prefix = status === "postponed" ? "Previous dates: " : "";
      const suffix = edition.dateState === "provisional" ? " (tentative)" : "";
      return {
        year,
        href: editionPath(eventSlug, key),
        title: name ?? `${eventName} ${year}`,
        dates: `${prefix}${dateRange(startsOn, endsOn)}${suffix}`,
        status:
          status === "cancelled" || status === "postponed"
            ? scheduleStatusLabels[status]
            : null,
      };
    });
}

export function EditionDetailsPage({
  event,
  edition,
  now = new Date(),
}: Readonly<{
  event: PublicEvent;
  edition: PublicEdition;
  now?: Date;
}>) {
  const { latitude, longitude } = edition;
  const located = latitude !== null && longitude !== null;
  const past = isPastEdition(edition, now);
  const current =
    !past && edition.status !== "cancelled" && edition.status !== "postponed";
  const scope = event.homeScope;
  const offer = selectTicketOffer(edition, { current, scope });
  const description = event.description?.trim();
  const pastEditions = pastEditionLinks(event.editions, edition, now);
  return (
    <>
      <link
        rel="preload"
        href="/fonts/space-grotesk.ttf"
        as="font"
        type="font/ttf"
        crossOrigin="anonymous"
      />
      <SiteHeader scope={scope} className="edition-site-header" />
      <main className="catalog festival-details edition-details">
        <Link className="edition-back" href="/">
          <Icon name="arrow-left" />
          All {scope === "it" ? "IT conferences" : "festivals"}
        </Link>
        <header className="edition-opening edition-columns">
          <div className="edition-headline">
            <h1>{edition.name ?? `${event.name} ${edition.year}`}</h1>
            <Terms
              terms={edition.terms}
              scrollable
              firstFacet={scope === "it" ? "topic" : "genre"}
            />
          </div>
          <div className="edition-facts">
            <Status edition={edition} now={now} showScheduled={false} />
            <div className="edition-key-facts">
              <Dates edition={edition} />
              <Location
                edition={edition}
                showUnmapped={false}
                address={
                  located ? undefined : (edition.venueAddress ?? undefined)
                }
              />
            </div>
            <div className="edition-extra-facts">
              <Attendance mode={edition.attendanceMode} />
              {edition.languages && edition.languages.length > 0 && (
                <p className="fact">
                  <Icon name="languages" />
                  <span className="sr-only">Talk languages: </span>
                  <span>
                    {edition.languages
                      .map((code) => languageNames.of(code))
                      .join(", ")}
                  </span>
                </p>
              )}
              <Size edition={edition} />
            </div>
            {(description || pastEditions.length > 0) && (
              <div className="edition-about">
                {description && <p>{description}</p>}
                {pastEditions.length > 0 && (
                  <PastEditions
                    editions={pastEditions}
                    showAllHref={`${eventPath(event.slug)}#editions`}
                  />
                )}
              </div>
            )}
          </div>
          <EditionBooking
            scope={scope}
            edition={edition}
            past={past}
            current={current}
            offer={offer}
          />
        </header>
        <EditionTickets edition={edition} now={now} past={past} offer={offer} />
        {located && (
          <EditionLocation
            edition={edition}
            latitude={latitude}
            longitude={longitude}
          />
        )}
      </main>
      <CatalogFooter apexHref={siteOrigins().apex} className="edition-footer" />
    </>
  );
}
