import Link from "next/link";
import { CatalogFooter } from "@/components/site/catalog-footer";
import { SiteHeader } from "@/components/site/site-header";
import type { PublicEvent, PublicEdition } from "@/catalog/read/contracts";
import { isPastEdition } from "@/catalog/domain/dates";
import { editionPath, eventPath, siteOrigins } from "@/site/site";
import {
  dateRange,
  placeName,
  scheduleStatusLabels,
} from "@/components/catalog/format";
import { Icon } from "@/components/catalog/icons";
import {
  Attendance,
  Dates,
  Location,
  Status,
  Terms,
  Size,
} from "@/components/catalog/catalog";
import {
  EditionBooking,
  editionDestinations,
  festivalPrice,
} from "./edition-booking";
import { EditionTickets } from "./edition-tickets";
import { LocationMap } from "./location-map";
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
  const approximate = located && edition.coordinatePrecision !== "exact";
  const past = isPastEdition(edition, now);
  const description = event.description?.trim();
  const pastEditions = pastEditionLinks(event.editions, edition, now);
  const destinations = editionDestinations(edition, past);
  const festivalOffer =
    event.homeScope === "festivals" && destinations.active && !edition.soldOut
      ? festivalPrice(edition)
      : null;
  const area = placeName({ ...edition, venueName: null });
  const venue = edition.venueName ?? area;
  const address = [edition.venueAddress, edition.venueName && area]
    .filter(Boolean)
    .join(", ");
  return (
    <>
      <link
        rel="preload"
        href="/fonts/space-grotesk.ttf"
        as="font"
        type="font/ttf"
        crossOrigin="anonymous"
      />
      <SiteHeader scope={event.homeScope} className="edition-site-header" />
      <main className="catalog festival-details edition-details">
        <Link className="edition-back" href="/">
          <Icon name="arrow-left" />
          All {event.homeScope === "it" ? "IT conferences" : "festivals"}
        </Link>
        <header className="edition-opening edition-columns">
          <div className="edition-headline">
            <h1>{edition.name ?? `${event.name} ${edition.year}`}</h1>
            <Terms
              terms={edition.terms}
              scrollable
              firstFacet={event.homeScope === "it" ? "topic" : "genre"}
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
            scope={event.homeScope}
            edition={edition}
            past={past}
            destinations={destinations}
            festivalOffer={festivalOffer}
          />
        </header>
        <EditionTickets
          edition={edition}
          now={now}
          past={past}
          active={destinations.active}
          festivalOffer={festivalOffer}
        />
        {located && (
          <section id="location" aria-labelledby="edition-location-heading">
            <h2 id="edition-location-heading">Location</h2>
            <div className="edition-location-card">
              <div className="edition-venue">
                <Icon name="place" />
                <div>
                  <p className="edition-venue-name">{venue}</p>
                  {address && (
                    <p className="edition-venue-address">{address}</p>
                  )}
                  {approximate && (
                    <p
                      className="edition-venue-note"
                      id="edition-map-precision"
                    >
                      Approximate location
                    </p>
                  )}
                </div>
              </div>
              <LocationMap
                latitude={latitude}
                longitude={longitude}
                precision={edition.coordinatePrecision}
              />
              <div className="edition-map-footer">
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-describedby={
                    approximate ? "edition-map-precision" : undefined
                  }
                >
                  Open in Google Maps <Icon name="arrow-up-right" />
                </a>
              </div>
            </div>
          </section>
        )}
      </main>
      <CatalogFooter apexHref={siteOrigins().apex} className="edition-footer" />
    </>
  );
}
