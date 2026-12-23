import { CatalogFooter } from "@/components/site/catalog-footer";
import { SiteHeader } from "@/components/site/site-header";
import type { PublicEvent, SimilarFestival } from "@/catalog/read/contracts";
import { Dates } from "@/components/catalog/catalog";
import { EditionHistory } from "@/components/catalog/edition-history";
import { placeName } from "@/components/catalog/format";
import { Icon } from "@/components/catalog/icons";
import { editionPath, eventPath, siteOrigins } from "@/site/site";
import { DetailActions } from "./detail-actions";
import styles from "./detail-pages.module.css";

export function EventDetailsPage({
  event,
  alternatives,
}: Readonly<{ event: PublicEvent; alternatives: SimilarFestival[] }>) {
  const description = event.description?.trim();
  const { apex } = siteOrigins();
  return (
    <>
      <SiteHeader scope={event.homeScope} apexHref={apex} />
      <main className={`catalog ${styles.details} ${styles.event}`}>
        <DetailActions
          scope={event.homeScope}
          name={event.name}
          path={eventPath(event.slug)}
        />
        <h1>{event.name}</h1>
        {description && <p>{description}</p>}
        {alternatives.length > 0 && (
          <section aria-labelledby="similar-festivals-heading">
            <h2 id="similar-festivals-heading">Festivals like {event.name}</h2>
            <ul className="similar-festivals">
              {alternatives.map(({ edition, sharedGenreName }) => (
                <li key={edition.id}>
                  <h3>
                    <a href={editionPath(edition.eventSlug, edition.key)}>
                      {edition.eventName}
                    </a>
                  </h3>
                  <Dates edition={edition} />
                  <p className="fact">
                    <Icon name="place" />
                    <span>{placeName(edition)}</span>
                  </p>
                  <p>Shared genre · {sharedGenreName}</p>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section id="editions">
          <h2>Published editions and history</h2>
          <EditionHistory editions={event.editions} />
        </section>
      </main>
      <CatalogFooter apexHref={apex} layout="event" />
    </>
  );
}
