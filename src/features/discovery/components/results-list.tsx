import { FeedbackButton } from "@/components/site/feedback";
import { Icon } from "@/components/catalog/icons";
import { durationDays, localTodayByZone } from "@/catalog/domain/dates";
import { placeName, dateRangeParts } from "@/components/catalog/format";
import type { DiscoverySummary, DiscoveryTerm } from "@/catalog/read/contracts";
import { editionPath } from "@/site/site";
import { useId, type ReactNode, type RefObject } from "react";
import { hasMapPoint } from "../model/map-area";
import { ResultCategoryBadges, resultCategories } from "./result-categories";

import layoutStyles from "../discovery.module.css";
import styles from "./results-list.module.css";

export function ResultsList({
  results,
  now,
  topics,
  genres,
  selectedId,
  selectedRowRef,
  error,
  onSelect,
  onClear,
  inlinePreview,
  incomplete = false,
  areaEmpty = false,
  areaEmptyDescription = "Move the map or turn Follow map off to see more events.",
}: Readonly<{
  results: DiscoverySummary[];
  now: Date;
  topics: readonly DiscoveryTerm[];
  genres?: readonly DiscoveryTerm[];
  selectedId: string | null;
  selectedRowRef?: RefObject<HTMLButtonElement | null>;
  error: string | null;
  onSelect: (id: string, row: HTMLButtonElement) => void;
  onClear: () => void;
  inlinePreview?: ReactNode;
  areaEmpty?: boolean;
  areaEmptyDescription?: string;
  incomplete?: boolean;
}>) {
  const expandable = inlinePreview !== undefined;
  const listId = useId();
  const categoriesFor = resultCategories(topics, genres);
  const todayInZone = localTodayByZone(now);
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
              const today = todayInZone(edition.timeZone);
              const showYear =
                edition.startsOn < today ||
                durationDays(today, edition.endsOn) - 1 > 365;
              const [first, last] = dateRangeParts(
                edition.startsOn,
                edition.endsOn,
                showYear,
              );
              const notMapped = !hasMapPoint(edition);
              const selected = selectedId === edition.id;
              const expanded = expandable && selected;
              const mapAction = notMapped ? "Select" : "Show on map:";
              const action = expandable ? "Preview:" : mapAction;
              const categories = categoriesFor(edition);
              const categoriesId =
                !expanded && categories.visible.length
                  ? `${listId}-categories-${edition.id}`
                  : undefined;
              const name = (
                <span className={styles.editionName} data-testid="result-name">
                  {edition.eventName}
                </span>
              );
              return (
                <li
                  key={edition.id}
                  className={selected ? styles.selectedEdition : undefined}
                >
                  <button
                    ref={selected ? selectedRowRef : undefined}
                    className={styles.editionSelect}
                    type="button"
                    onClick={(event) =>
                      onSelect(edition.id, event.currentTarget)
                    }
                    aria-label={`${action} ${detailLabel}`}
                    aria-describedby={categoriesId}
                    aria-expanded={expandable ? expanded : undefined}
                    aria-pressed={!expandable ? selected : undefined}
                  >
                    <span className={styles.editionMeta}>
                      {expanded ? (
                        name
                      ) : (
                        <span className={styles.editionDate}>
                          <time dateTime={edition.startsOn}>{first}</time>
                          {edition.endsOn !== edition.startsOn && (
                            <>
                              –<wbr />
                              <time dateTime={edition.endsOn}>{last}</time>
                            </>
                          )}
                        </span>
                      )}
                      {categoriesId && (
                        <ResultCategoryBadges
                          id={categoriesId}
                          {...categories}
                        />
                      )}
                      {expandable && (
                        <span className={styles.editionDisclosure}>
                          <Icon name="chevron-down" />
                        </span>
                      )}
                    </span>
                    {!expanded && (
                      <>
                        {name}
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
                      </>
                    )}
                  </button>
                  <a
                    className={styles.editionLink}
                    href={editionPath(edition.eventSlug, edition.key)}
                    aria-label={`Details for ${detailLabel}`}
                  >
                    Details
                  </a>
                  {expanded && (
                    <div className={styles.editionPreview}>{inlinePreview}</div>
                  )}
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
                  <FeedbackButton type="suggestion" />
                </>
              )}
            </div>
          )
        ))}
    </section>
  );
}
