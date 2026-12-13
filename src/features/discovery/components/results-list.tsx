import { Icon } from "@/components/catalog/icons";
import { durationDays } from "@/catalog/domain/dates";
import { placeName, dateRangeParts } from "@/components/catalog/format";
import type { DiscoverySummary } from "@/catalog/read/contracts";
import type { ReactNode } from "react";
import { hasMapPoint } from "../model/map-area";

import layoutStyles from "../discovery.module.css";
import styles from "./results-list.module.css";

const compactSize = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumSignificantDigits: 3,
});

export function ResultsList({
  results,
  selectedId,
  error,
  onSelect,
  onClear,
  inlinePreview,
  incomplete = false,
  areaEmpty = false,
  areaEmptyDescription = "Move the map or turn Follow map off to see more events.",
}: Readonly<{
  results: DiscoverySummary[];
  selectedId: string | null;
  error: string | null;
  onSelect: (id: string) => void;
  onClear: () => void;
  inlinePreview?: ReactNode;
  areaEmpty?: boolean;
  areaEmptyDescription?: string;
  incomplete?: boolean;
}>) {
  const expandable = inlinePreview !== undefined;
  return (
    <section
      className={`${layoutStyles.listRegion} ${styles.results}`}
      aria-label="List results"
    >
      {!error &&
        (results.length ? (
          <ul className={styles.editionList}>
            {results.map((edition) => {
              const detailLabel =
                edition.name ?? `${edition.eventName} ${edition.year}`;
              const place = placeName({ ...edition, venueName: null });
              const [first, last] = dateRangeParts(
                edition.startsOn,
                edition.endsOn,
              );
              const days = durationDays(edition.startsOn, edition.endsOn);
              const notMapped = !hasMapPoint(edition);
              const selected = selectedId === edition.id;
              const mapAction = notMapped ? "Select" : "Show on map:";
              const action = expandable ? "Preview:" : mapAction;
              return (
                <li
                  key={edition.id}
                  className={selected ? styles.selectedEdition : undefined}
                >
                  <button
                    className={styles.editionSelect}
                    type="button"
                    onClick={() => onSelect(edition.id)}
                    aria-label={`${action} ${detailLabel}`}
                    aria-expanded={expandable ? selected : undefined}
                    aria-pressed={!expandable ? selected : undefined}
                  >
                    <span className={styles.editionMeta}>
                      <span className={styles.editionDate}>
                        <time dateTime={edition.startsOn}>{first}</time>
                        {edition.endsOn !== edition.startsOn && (
                          <>
                            –<time dateTime={edition.endsOn}>{last}</time>
                          </>
                        )}
                      </span>
                      <span>
                        · {days} {days === 1 ? "day" : "days"}
                      </span>
                      {edition.sizeEstimate !== null && (
                        <span
                          className={styles.editionSize}
                          title={`Estimated size: ${edition.sizeEstimate.toLocaleString("en")} people`}
                        >
                          <Icon name="people" />≈
                          {compactSize.format(edition.sizeEstimate)}
                        </span>
                      )}
                    </span>
                    <span className={styles.editionNameRow}>
                      <span
                        className={styles.editionName}
                        data-testid="result-name"
                      >
                        {edition.eventName}
                      </span>
                      {expandable && (
                        <Icon name={selected ? "chevron-up" : "chevron-down"} />
                      )}
                    </span>
                    <span className={styles.editionPlace}>
                      {place || "Location not announced"}
                    </span>
                    {(edition.dateState === "provisional" || notMapped) && (
                      <span className={styles.editionStatuses}>
                        {edition.dateState === "provisional" && (
                          <span>Tentative dates</span>
                        )}
                        {notMapped && (
                          <span title="Map location unavailable">
                            Not mapped
                          </span>
                        )}
                      </span>
                    )}
                  </button>
                  {selected && inlinePreview}
                </li>
              );
            })}
          </ul>
        ) : (
          !incomplete && (
            <div className={`${layoutStyles.notice} ${styles.emptyResults}`}>
              {areaEmpty ? (
                <>
                  <p>No events in this map area.</p>
                  <p>{areaEmptyDescription}</p>
                </>
              ) : (
                <>
                  <p>No events match these filters.</p>
                  <button type="button" onClick={onClear}>
                    <Icon name="reset" />
                    Clear all filters
                  </button>
                </>
              )}
            </div>
          )
        ))}
    </section>
  );
}
