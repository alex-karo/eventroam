import type { HomeScope } from "@/catalog/domain/vocabulary";
import { catalogLabels } from "@/site/site";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type RefObject,
} from "react";
import { flushSync } from "react-dom";
import { Icon } from "@/components/catalog/icons";
import type { DiscoverySummary } from "@/catalog/read/contracts";
import { DiscoveryMap, type MapLayout } from "../map/discovery-map";
import type { MapCategories } from "../map/festival-genres";
import type { CatalogStatus } from "../hooks/use-discovery-catalog";
import type { MapArea } from "../model/map-area";
import type { useDiscoveryVisit } from "../hooks/use-discovery-visit";
import type { useSelectedEdition } from "../hooks/use-selected-edition";
import { ResultsList } from "./results-list";
import { SelectedPreview } from "./selected-preview";

import styles from "../discovery.module.css";

type ResultsVisit = Pick<
  ReturnType<typeof useDiscoveryVisit>,
  | "view"
  | "switchView"
  | "openList"
  | "clearListArea"
  | "visitReady"
  | "followMap"
  | "setFollowMap"
  | "restoreCamera"
  | "preserveSelectionCamera"
  | "setPreserveSelectionCamera"
  | "changeCamera"
  | "listColumn"
  | "saveListScroll"
  | "listLimit"
  | "showMore"
  | "revealListResult"
>;

export function DiscoveryResults({
  panelRef,
  mapLayout,
  scope,
  results,
  mapTopics,
  festivalGenres,
  initialFitSummaries,
  catalogStatus,
  onCatalogRetry,
  listResults,
  isMobile,
  mobileAreaCount,
  mobileListInMapArea,
  activeArea,
  mapArea,
  onAreaChange,
  viewToggle,
  selection,
  visit,
  onSelect,
  onClear,
  urlError,
  notices,
  today,
}: Readonly<{
  panelRef: RefObject<HTMLDivElement | null>;
  mapLayout: MapLayout;
  scope: HomeScope;
  results: DiscoverySummary[];
  mapTopics: MapCategories;
  festivalGenres?: MapCategories;
  initialFitSummaries: DiscoverySummary[];
  catalogStatus: CatalogStatus;
  onCatalogRetry: () => void;
  listResults: DiscoverySummary[];
  isMobile: boolean;
  mobileAreaCount: number | null;
  mobileListInMapArea: boolean;
  activeArea: MapArea | null;
  mapArea: MapArea | null;
  onAreaChange: (area: MapArea | null) => void;
  viewToggle: RefObject<HTMLButtonElement | null>;
  selection: ReturnType<typeof useSelectedEdition>;
  visit: ResultsVisit;
  onSelect: (id: string, source: "list" | "map") => void;
  onClear: () => void;
  urlError: string | null;
  notices: ReactNode;
  today: Date;
}>) {
  const { title, item } = catalogLabels[scope];
  const { view, followMap, listColumn, listLimit, showMore } = visit;
  const { selectedId, panelRef: cardRef } = selection;
  const inlinePreview = isMobile && view === "list";
  const catalogReady = catalogStatus === "ready";
  const count = mobileAreaCount ?? listResults.length;
  const countItem = count === 1 ? item : `${item}s`;
  const countLabel = `${count.toLocaleString("en")} ${countItem}`;
  const emptyMobileArea = catalogReady && mobileListInMapArea && count === 0;
  const inMapArea = isMobile
    ? mobileAreaCount !== null || emptyMobileArea
    : activeArea !== null;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const shouldFocusHeading = useRef(false);
  const revealListId = useRef<string | null>(null);
  const selectedRowRef = useRef<HTMLButtonElement>(null);
  const rowAnchor = useRef<{ row: HTMLButtonElement; top: number } | null>(
    null,
  );

  useLayoutEffect(() => {
    const anchor = rowAnchor.current;
    rowAnchor.current = null;
    const column = listColumn.current;
    if (anchor && column?.contains(anchor.row)) {
      const shift = anchor.row.getBoundingClientRect().top - anchor.top;
      if (shift) {
        column.scrollBy({ top: shift, behavior: "instant" });
      }
    }
  }, [selectedId, listColumn]);

  useEffect(() => {
    if (shouldFocusHeading.current) {
      shouldFocusHeading.current = false;
      headingRef.current?.focus({ preventScroll: true });
    }
  }, [view, mobileListInMapArea]);

  useEffect(() => {
    if (!selectedId || revealListId.current !== selectedId) {
      revealListId.current = null;
      return;
    }
    if (isMobile && view === "map") {
      return;
    }
    const index = listResults.findIndex(({ id }) => id === selectedId);
    if (index === -1 || visit.revealListResult(index, selectedRowRef.current)) {
      revealListId.current = null;
    }
  });

  function switchMobileView() {
    if (
      isMobile &&
      document.startViewTransition &&
      window.matchMedia("(prefers-reduced-motion: no-preference)").matches
    ) {
      const transition = document.startViewTransition(() =>
        flushSync(changeView),
      );
      // The view still changes when the browser skips the animation.
      void transition.ready.catch(() => undefined);
    } else {
      changeView();
    }
  }

  function changeView() {
    if (view === "list") {
      visit.switchView("map");
      selection.close({ restoreFocus: false });
    } else {
      visit.openList(mapArea);
      if (selectedId) {
        revealListId.current = selectedId;
        visit.setPreserveSelectionCamera(true);
      }
    }
  }

  function selectListRow(id: string, row: HTMLButtonElement) {
    if (inlinePreview || id !== selectedId) {
      rowAnchor.current = { row, top: row.getBoundingClientRect().top };
    }
    if (inlinePreview && id === selectedId) {
      selection.close({ restoreFocus: false });
      return;
    }
    onSelect(id, "list");
  }

  const preview = (
    <SelectedPreview
      scope={scope}
      key={selectedId}
      layout={isMobile ? view : "desktop"}
      detailState={selection.state}
      panelRef={cardRef}
      onClose={selection.close}
      onRetry={(id) => void selection.select(id)}
      now={today}
    />
  );

  return (
    <div
      className={`${styles.discoveryResultsShell} ${view === "list" ? styles.viewList : styles.viewMap}`}
    >
      <button
        ref={viewToggle}
        type="button"
        className={styles.sheetToggle}
        aria-label={view === "list" ? "Show map" : "Expand list"}
        aria-expanded={view === "list"}
        aria-controls="edition-results"
        onClick={switchMobileView}
      >
        <span className={styles.toggleLabel} aria-hidden={view === "list"}>
          <Icon name="list" />
          List
        </span>
        <span className={styles.toggleLabel} aria-hidden={view === "map"}>
          <Icon name="map" />
          Map
        </span>
      </button>
      <div
        ref={panelRef}
        data-testid="results-panel"
        className={styles.resultsPanel}
      >
        <div className={styles.resultsHeading}>
          <h1 ref={headingRef} tabIndex={isMobile ? -1 : undefined}>
            {isMobile && catalogReady ? countLabel : title}
            <span className={styles.resultsArea}>
              {catalogStatus === "loading" ? (
                <span role="status">Loading all events…</span>
              ) : (
                catalogReady &&
                inMapArea && (
                  <span className={styles.resultsAreaLabel}> in map area</span>
                )
              )}
            </span>
          </h1>
          {!isMobile && (
            <>
              <label className={styles.followMap}>
                <input
                  type="checkbox"
                  checked={followMap}
                  disabled={!catalogReady || mapArea === null}
                  onChange={(event) => visit.setFollowMap(event.target.checked)}
                  aria-describedby="follow-map-help"
                />
                Follow map
              </label>
              <span id="follow-map-help" className="sr-only">
                Limit the list to the map area. Turn off to include events
                without map locations.
              </span>
            </>
          )}
          {mobileListInMapArea && (
            <button
              type="button"
              className={styles.mobileAreaAction}
              aria-label={
                emptyMobileArea ? undefined : "Remove map area filter"
              }
              onClick={() => {
                shouldFocusHeading.current = true;
                visit.clearListArea();
              }}
            >
              {emptyMobileArea ? (
                "Show all"
              ) : (
                <>
                  Map area
                  <span className={styles.mobileAreaDismiss}>
                    <Icon name="close" />
                  </span>
                </>
              )}
            </button>
          )}
        </div>
        <div className={styles.resultsContent}>
          {catalogStatus === "error" && (
            <div className={styles.catalogLoadStatus}>
              <span role="alert">Could not load all events.</span>
              <button type="button" onClick={onCatalogRetry}>
                Retry
              </button>
            </div>
          )}
          <div
            id="edition-results"
            className={styles.listColumn}
            ref={listColumn}
            onScroll={visit.saveListScroll}
          >
            {notices}
            <ResultsList
              results={listResults.slice(0, listLimit)}
              now={today}
              topics={mapTopics.terms}
              genres={festivalGenres?.terms}
              incomplete={!catalogReady}
              areaEmpty={Boolean(activeArea) && results.length > 0}
              areaEmptyDescription={
                mobileListInMapArea
                  ? "Select Show all to see results outside this area."
                  : undefined
              }
              selectedId={selectedId}
              selectedRowRef={selectedRowRef}
              inlinePreview={inlinePreview ? preview : undefined}
              error={urlError}
              onSelect={selectListRow}
              onClear={onClear}
            />
            {listResults.length > listLimit && (
              <button
                type="button"
                className={styles.showMoreResults}
                onClick={showMore}
              >
                Show more
              </button>
            )}
          </div>
        </div>
      </div>
      <section className={styles.mapRegion} aria-label="Map results">
        {visit.visitReady && (
          <DiscoveryMap
            summaries={results}
            mapTopics={mapTopics}
            festivalGenres={festivalGenres}
            onOpenGroup={() => selection.close({ restoreFocus: false })}
            initialFitSummaries={initialFitSummaries}
            selectedId={selectedId}
            onSelect={(id) => {
              revealListId.current = id;
              onSelect(id, "map");
            }}
            cardRef={cardRef}
            layout={mapLayout}
            viewToggle={viewToggle}
            restoreCamera={visit.restoreCamera}
            preserveSelectionCamera={visit.preserveSelectionCamera}
            onCameraInteraction={() => visit.setPreserveSelectionCamera(true)}
            followMap={followMap}
            onAreaChange={onAreaChange}
            onCameraChange={visit.changeCamera}
          />
        )}
      </section>
      {!inlinePreview && preview}
    </div>
  );
}
