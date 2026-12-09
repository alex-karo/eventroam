import type { HomeScope } from "@/catalog/domain/vocabulary";
import { catalogLabels } from "@/site/site";
import type { ReactNode, Ref, RefObject } from "react";
import { Icon } from "@/components/catalog/icons";
import type { DiscoverySummary } from "@/catalog/read/contracts";
import { DiscoveryMap, type MapLayout } from "../map/discovery-map";
import type { FestivalGenres } from "../map/festival-genres";
import type { MapTopics } from "../map/map-topics";
import type { CatalogStatus } from "../hooks/use-discovery-catalog";
import { hasMapPoint, type MapArea } from "../model/map-area";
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
  legendHost,
  scope,
  results,
  mapTopics,
  festivalGenres,
  initialFitSummaries,
  catalogStatus,
  onCatalogRetry,
  listResults,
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
  legendHost: HTMLDivElement | null;
  scope: HomeScope;
  results: DiscoverySummary[];
  mapTopics: MapTopics;
  festivalGenres?: FestivalGenres;
  initialFitSummaries: DiscoverySummary[];
  catalogStatus: CatalogStatus;
  onCatalogRetry: () => void;
  listResults: DiscoverySummary[];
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
  const { item, title } = catalogLabels[scope];
  const { view, followMap, listColumn, listLimit, showMore } = visit;
  const { selectedId, panelRef: cardRef } = selection;
  const catalogReady = catalogStatus === "ready";
  const itemLabel = listResults.length === 1 ? item : `${item}s`;
  return (
    <div
      className={`${styles.discoveryResultsShell} ${view === "list" ? styles.viewList : styles.viewMap}`}
      data-selected={selectedId !== null}
    >
      <div
        ref={panelRef}
        data-testid="results-panel"
        className={styles.resultsPanel}
      >
        <div className={styles.resultsHeading}>
          <h1>
            <span className={styles.resultsTotal}>
              {catalogReady ? `${listResults.length} ${itemLabel}` : title}
            </span>
            <span className={styles.resultsArea}>
              {catalogReady && activeArea && " in map area"}
            </span>
          </h1>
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
          <button
            ref={viewToggle}
            type="button"
            className={styles.sheetToggle}
            aria-label={view === "list" ? "Show map" : "Expand list"}
            aria-expanded={view === "list"}
            aria-controls="edition-results"
            onClick={() => visit.switchView(view === "list" ? "map" : "list")}
          >
            {view === "list" ? "Map" : "List"}
            <Icon name={view === "list" ? "chevron-down" : "chevron-up"} />
          </button>
          <span id="follow-map-help" className="sr-only">
            Limit the list to the map area. Turn off to include events without
            map locations.
          </span>
        </div>
        {!catalogReady && (
          <div className={styles.catalogLoadStatus}>
            {catalogStatus === "error" ? (
              <>
                <span role="alert">Could not load all events.</span>
                <button type="button" onClick={onCatalogRetry}>
                  Retry
                </button>
              </>
            ) : (
              <span role="status">Loading all events…</span>
            )}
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
      <section className={styles.mapRegion} aria-label="Map results">
        {visit.visitReady && (
          <DiscoveryMap
            summaries={results}
            mapTopics={mapTopics}
            festivalGenres={festivalGenres}
            onOpenGroup={() => selection.close({ restoreFocus: false })}
            initialFitSummaries={initialFitSummaries}
            selectedId={selectedId}
            onSelect={(id) => onSelect(id, "map")}
            cardRef={cardRef}
            layout={mapLayout}
            legendHost={legendHost}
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

export function ResultsStatus({
  results,
  activeArea,
  invalidUrl,
  legendRef,
}: Readonly<{
  results: DiscoverySummary[];
  activeArea: MapArea | null;
  invalidUrl: boolean;
  legendRef: Ref<HTMLDivElement>;
}>) {
  const eventLabel = results.length === 1 ? "event" : "events";
  const status = `${results.length} ${eventLabel}${activeArea ? " in map area" : ""}`;
  const mapped = results.filter(hasMapPoint).length;
  return (
    <div className={styles.resultsStatus}>
      <div className={styles.resultsNumbers} role="status" aria-live="polite">
        <span className={styles.resultsCount} data-testid="results-count">
          {invalidUrl ? "Invalid filters" : status}
        </span>
        {results.length > 0 && (
          <span className={styles.resultsGeography}>
            On map: {mapped} ·{" "}
            <span title="Map location unavailable">Not mapped</span>:{" "}
            {results.length - mapped}
          </span>
        )}
      </div>
      <div ref={legendRef} className={styles.legendHost} />
    </div>
  );
}
