import type { HomeScope } from "@/catalog/domain/vocabulary";
import { catalogLabels, editionPath } from "@/site/site";
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import type { PublicEdition } from "@/catalog/read/contracts";
import type { DetailState } from "@/features/discovery/hooks/use-selected-edition";
import { isPastEdition } from "@/catalog/domain/dates";
import {
  Attendance,
  Dates,
  Location,
  Status,
  TalkLanguages,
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

function useMapPreviewHeight(
  panelRef: RefObject<HTMLElement | null>,
  state: DetailState,
  inline: boolean,
) {
  const lastHeight = useRef(0);
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (
      inline ||
      !panel?.animate ||
      !window.matchMedia("(prefers-reduced-motion: no-preference)").matches
    ) {
      lastHeight.current = 0;
      return;
    }

    const from = lastHeight.current;
    if (state.status === "loading") {
      if (!from) {
        return;
      }
      // Keep the frame in place while the next event loads.
      panel.style.height = `${from}px`;
      return () => {
        panel.style.height = "";
      };
    }

    const to = panel.getBoundingClientRect().height;
    lastHeight.current = to;
    if (!from || from === to) {
      return;
    }
    const resize = panel.animate(
      { height: [`${from}px`, `${to}px`] },
      {
        id: "preview-height",
        duration: 200,
        easing: "ease-out",
      },
    );
    return () => {
      // A response or another selection can interrupt an active transition.
      if (resize.playState === "running") {
        lastHeight.current = panel.getBoundingClientRect().height;
      }
      resize.cancel();
    };
  }, [panelRef, state, inline]);
}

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
  const closeRef = useRef<HTMLButtonElement>(null);
  const selectedId = detailState.status === "idle" ? null : detailState.id;
  useMapPreviewHeight(panelRef, detailState, inline);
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
  const facets =
    scope === "it" ? ["topic", "technology"] : ["topic", "genre", "format"];
  const terms = facets.flatMap(
    (facet) => detail?.terms.filter((term) => term.facet === facet) ?? [],
  );
  return (
    <section
      ref={panelRef}
      className={`${styles.detailPanel} ${inline ? styles.inlinePreview : layoutStyles.previewPlacement}`}
      data-loading={detailState.status === "loading"}
      aria-live="polite"
      aria-label="Selected edition details"
    >
      {!inline && (
        <header className={styles.cardHeader}>
          <h2 key={detailState.status} className={styles.cardTitle}>
            {detail?.eventName ?? "Edition details"}
          </h2>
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
        key={`${selectedId}-${detailState.status}`}
        className={styles.cardScroll}
        role="group"
        aria-label="Edition information"
        tabIndex={detail && !inline ? 0 : undefined}
      >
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
              <Terms terms={terms} firstFacet="topic" limit={7} />
              <div className={styles.previewDate}>
                <Dates edition={detail} tentativeIndicator="icon" />
                <Status
                  edition={detail}
                  now={now}
                  showScheduled={false}
                  showAnnounced={false}
                />
              </div>
              <Location
                edition={detail}
                compact="venue"
                singleLine
                showPrecision="icon"
              />
              <TicketPrice edition={detail} now={now} />
              <div className={styles.extraFacts}>
                <Attendance mode={detail.attendanceMode} />
                {scope === "it" && (
                  <TalkLanguages languages={detail.languages} />
                )}
                <Size edition={detail} showLabel={false} />
              </div>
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
            Details <Icon name="new-page" />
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
