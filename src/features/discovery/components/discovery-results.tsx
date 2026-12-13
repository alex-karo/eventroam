import type { HomeScope } from "@/catalog/domain/vocabulary";
import { catalogLabels } from "@/site/site";
import { useEffect, useRef, type ReactNode, type RefObject } from "react";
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
  onListThisArea,
  onShowAll,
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
  onListThisArea: () => void;
  onShowAll: () => void;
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
  const catalogReady = catalogStatus === "ready";
  const mobileMapCount = isMobile && view === "map" ? mobileAreaCount : null;
  const count = mobileMapCount ?? listResults.length;
  const countItem = count === 1 ? item : `${item}s`;
  const countLabel = `${count.toLocaleString("en")} ${countItem}`;
  const inMapArea = isMobile
    ? mobileMapCount !== null || mobileListInMapArea
    : activeArea !== null;
  const areaAction =
    view === "list"
      ? {
          show: isMobile && mobileListInMapArea,
          text: "Show all",
          label: undefined,
          run: onShowAll,
        }
      : {
          show: catalogReady && (mobileMapCount ?? 0) > 0,
          text: "List these",
          label: `List these ${countLabel}`,
          run: onListThisArea,
        };
  const nextView = view === "list" ? "map" : "list";
  const headingRef = useRef<HTMLHeadingElement>(null);
  const shouldFocusHeading = useRef(false);

  useEffect(() => {
    if (shouldFocusHeading.current) {
      shouldFocusHeading.current = false;
      headingRef.current?.focus({ preventScroll: true });
    }
  }, [view, mobileListInMapArea]);

  function openMapGroup() {
    if (selectedId !== null && view === "list" && isMobile) {
      visit.switchView("map");
    }
    selection.close({ restoreFocus: false });
  }

  return (
    <div
      className={`${styles.discoveryResultsShell} ${view === "list" ? styles.viewList : styles.viewMap}`}
      data-selected={selectedId !== null}
    >
      <button
        ref={viewToggle}
        type="button"
        className={styles.sheetToggle}
        aria-label={view === "list" ? "Show map" : "Expand list"}
        aria-expanded={view === "list"}
        aria-controls="edition-results"
        onClick={() => visit.switchView(nextView)}
      >
        <Icon name={view === "list" ? "map" : "list"} />
        {view === "list" ? "Map" : "List"}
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
                catalogReady && inMapArea && " in map area"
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
          {areaAction.show && (
            <button
              type="button"
              className={styles.mobileAreaAction}
              aria-label={areaAction.label}
              onClick={() => {
                shouldFocusHeading.current = true;
                areaAction.run();
              }}
            >
              {areaAction.text}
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
              scope={scope}
              results={listResults.slice(0, listLimit)}
              incomplete={!catalogReady}
              areaEmpty={Boolean(activeArea) && results.length > 0}
              areaEmptyDescription={
                mobileListInMapArea
                  ? "Select Show all to see results outside this area."
                  : undefined
              }
              selectedId={selectedId}
              error={urlError}
              onSelect={(id) => onSelect(id, "list")}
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
            onOpenGroup={openMapGroup}
            initialFitSummaries={initialFitSummaries}
            selectedId={selectedId}
            onSelect={(id) => onSelect(id, "map")}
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
      <SelectedPreview
        scope={scope}
        key={selectedId}
        detailState={selection.state}
        panelRef={cardRef}
        onClose={selection.close}
        onRetry={(id) => void selection.select(id)}
        now={today}
      />
    </div>
  );
}
