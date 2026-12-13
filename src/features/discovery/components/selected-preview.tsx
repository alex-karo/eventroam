import type { HomeScope } from "@/catalog/domain/vocabulary";
import { catalogLabels, editionPath } from "@/site/site";
import { useEffect, useRef, type RefObject } from "react";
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
  layout = "desktop",
  detailState,
  panelRef,
  onClose,
  onRetry,
  now,
}: Readonly<{
  scope?: HomeScope;
  layout?: "desktop" | "list" | "map";
  detailState: DetailState;
  panelRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  onRetry: (id: string) => void;
  now: Date;
}>) {
  const { item } = catalogLabels[scope];
  const inline = layout === "list";
  const compactMap = layout === "map";
  const desktop = layout === "desktop";
  const closeRef = useRef<HTMLButtonElement>(null);
  const selectedId = detailState.status === "idle" ? null : detailState.id;
  useEffect(() => {
    if (selectedId && !inline) {
      closeRef.current?.focus({ preventScroll: true });
    }
  }, [selectedId, inline]);

  if (detailState.status === "idle") {
    return null;
  }
  const detail = detailState.status === "ready" ? detailState.data : null;
  const path = detail ? editionPath(detail.eventSlug, detail.key) : "";
  const description = detail?.shortDescription?.trim();
  const past = detail && isPastEdition(detail, now);
  const terms = detail?.terms.filter(
    ({ facet }) =>
      facet === "topic" || facet === (scope === "it" ? "technology" : "genre"),
  );
  const title = !inline && (
    <h2 className={styles.cardTitle}>
      {detail?.eventName ?? "Edition details"}
    </h2>
  );
  return (
    <section
      ref={panelRef}
      className={`${styles.detailPanel} ${inline ? styles.inlinePreview : layoutStyles.previewPlacement} ${desktop ? styles.desktopPreview : ""}`}
      aria-live="polite"
      aria-label="Selected edition details"
    >
      {!inline && (
        <header className={styles.cardHeader}>
          {desktop && title}
          {detail && compactMap && (
            <div className={styles.previewDate}>
              <Dates edition={detail} />
              {(detail.status !== "scheduled" || past) && (
                <Status edition={detail} now={now} />
              )}
            </div>
          )}
          <button
            ref={closeRef}
            className={styles.cardClose}
            type="button"
            onClick={onClose}
            aria-label="Close details"
            title="Close details"
          >
            <Icon name="close" />
          </button>
        </header>
      )}
      <div
        className={styles.cardScroll}
        role="group"
        aria-label="Edition information"
        tabIndex={detail && !inline ? 0 : undefined}
      >
        {compactMap && title}
        {detailState.status === "loading" && <p>Loading edition details…</p>}
        {detailState.status === "error" && (
          <div role="alert">
            <p>Could not load edition details.</p>
            <button type="button" onClick={() => onRetry(detailState.id)}>
              Retry details
            </button>
          </div>
        )}
        {detail && (
          <>
            <div className={styles.previewFacts}>
              {inline && (
                <Status
                  edition={detail}
                  now={now}
                  showScheduled={false}
                  showAnnounced={false}
                />
              )}
              {terms && !compactMap && (
                <Terms
                  terms={terms}
                  firstFacet="topic"
                  limit={desktop ? 7 : undefined}
                />
              )}
              {desktop && (
                <div className={styles.previewDate}>
                  <Dates edition={detail} tentativeIndicator="icon" />
                  <Status
                    edition={detail}
                    now={now}
                    showScheduled={false}
                    showAnnounced={false}
                  />
                </div>
              )}
              <div className={styles.previewPlace}>
                {!inline && (
                  <Location
                    edition={detail}
                    compact
                    showPrecision={desktop ? "icon" : false}
                  />
                )}
                {!compactMap && <Attendance mode={detail.attendanceMode} />}
                {compactMap && <TicketPrice edition={detail} now={now} />}
              </div>
              {!compactMap && <Size edition={detail} showLabel={false} />}
              {!compactMap && <TicketPrice edition={detail} now={now} />}
            </div>
            {description && !compactMap && (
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
            Details <Icon name="new-page" />
          </a>
          {!compactMap && (
            <ExternalLinks
              links={previewLinks(detail.links)}
              appearance="icon"
              historicalYear={past ? detail.year : undefined}
            />
          )}
        </footer>
      )}
    </section>
  );
}
