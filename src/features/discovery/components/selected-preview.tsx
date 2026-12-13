import type { HomeScope } from "@/catalog/domain/vocabulary";
import { catalogLabels, editionPath } from "@/site/site";
import type { RefObject } from "react";
import type { PublicEdition } from "@/catalog/read/contracts";
import type { DetailState } from "@/features/discovery/hooks/use-selected-edition";
import { isPastEdition } from "@/catalog/domain/dates";
import {
  Attendance,
  Dates,
  Location,
  Status,
  TicketPrice,
  Terms,
  Size,
} from "@/components/catalog/catalog";
import { Icon } from "@/components/catalog/icons";
import { ExternalLinks } from "@/components/catalog/external-links";

function previewLinks(links: PublicEdition["links"]) {
  const selected: PublicEdition["links"] = [];
  for (const kind of [
    "official_site",
    "ticketing",
    "facebook",
    "instagram",
    "youtube",
    "tiktok",
    "x",
  ]) {
    const link = links.find(
      (link) =>
        link.kind === kind && !selected.some(({ url }) => url === link.url),
    );
    if (link) {
      selected.push(link);
    }
    if (selected.length === 3) {
      break;
    }
  }
  return selected;
}

import layoutStyles from "../discovery.module.css";
import styles from "./selected-preview.module.css";

export function SelectedPreview({
  scope = "festivals",
  detailState,
  panelRef,
  onClose,
  onRetry,
  now,
}: Readonly<{
  scope?: HomeScope;
  detailState: DetailState;
  panelRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  onRetry: (id: string) => void;
  now: Date;
}>) {
  const { item } = catalogLabels[scope];
  if (detailState.status === "idle") {
    return null;
  }
  const selectedId = detailState.id;
  const detail = detailState.status === "ready" ? detailState.data : null;
  const path = detail ? editionPath(detail.eventSlug, detail.key) : "";
  const description = detail?.shortDescription?.trim();
  const past = detail && isPastEdition(detail, now);
  return (
    <section
      ref={panelRef}
      className={`${layoutStyles.previewPlacement} ${styles.detailPanel}`}
      aria-live="polite"
      aria-label="Selected edition details"
    >
      <header className={styles.cardHeader}>
        {detail && (
          <div className={styles.previewDate}>
            <Dates edition={detail} />
            {(detail.status !== "scheduled" || past) && (
              <Status edition={detail} now={now} />
            )}
          </div>
        )}
        <button
          className={styles.cardClose}
          type="button"
          onClick={onClose}
          aria-label="Close details"
          title="Close details"
        >
          <Icon name="close" />
        </button>
      </header>
      <div
        className={styles.cardScroll}
        role="group"
        aria-label="Edition information"
        tabIndex={detail ? 0 : undefined}
      >
        <h2 className={styles.cardTitle}>
          {detail ? (
            <a
              href={path}
              target="_blank"
              rel="noopener noreferrer"
              title={`Open ${item} page in a new tab`}
            >
              {detail.eventName}
            </a>
          ) : (
            "Edition details"
          )}
        </h2>
        {detailState.status === "loading" && <p>Loading edition details…</p>}
        {detailState.status === "error" && (
          <div role="alert">
            <p>Could not load edition details.</p>
            <button type="button" onClick={() => onRetry(selectedId)}>
              Retry details
            </button>
          </div>
        )}
        {detail && (
          <>
            <div className={styles.previewFacts}>
              <div className={styles.previewPlace}>
                <Location edition={detail} compact />
                <Attendance mode={detail.attendanceMode} />
              </div>
              <Terms
                terms={detail.terms.filter(
                  ({ facet }) =>
                    facet === "topic" ||
                    facet === (scope === "it" ? "technology" : "genre"),
                )}
                firstFacet="topic"
              />
              <Size edition={detail} showLabel={false} />
              <TicketPrice
                edition={detail}
                now={now}
                className={styles.previewPrice}
              />
            </div>
            {description && (
              <p className={styles.previewSummary}>{description}</p>
            )}
          </>
        )}
      </div>
      {detail && (
        <footer className={styles.cardFooter}>
          <a
            className={`${styles.viewEdition} ${layoutStyles.editionAction}`}
            href={path}
            target="_blank"
            rel="noopener noreferrer"
            title={`Open ${item} page in a new tab`}
          >
            View {item} <Icon name="new-page" />
          </a>
          <ExternalLinks
            links={previewLinks(detail.links)}
            appearance="icon"
            historicalYear={past ? detail.year : undefined}
          />
        </footer>
      )}
    </section>
  );
}
