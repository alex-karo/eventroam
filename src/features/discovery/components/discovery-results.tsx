import type { HomeScope } from "@/catalog/domain/vocabulary";
import { catalogLabels } from "@/site/site";
import type { ReactNode, RefObject } from "react";
import { Icon } from "@/components/catalog/icons";
import type { DiscoverySummary } from "@/catalog/read/contracts";
import { DiscoveryMap, hasMapPoint } from "../map/discovery-map";
import type { CatalogStatus } from "../hooks/use-discovery-catalog";
import type { MapArea } from "../model/map-area";
import type { useDiscoveryVisit } from "../hooks/use-discovery-visit";
import type { useSelectedEdition } from "../hooks/use-selected-edition";
import { ResultsList } from "./results-list";
import { SelectedPreview } from "./selected-preview";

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
  scope,
  results,
  initialCountry,
  initialSummaries,
  initialWorldOverview,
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
  scope: HomeScope;
  results: DiscoverySummary[];
  initialCountry: string | null;
  initialSummaries: DiscoverySummary[];
  initialWorldOverview: boolean;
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
  const { selectedId, panelRef } = selection;
  const catalogReady = catalogStatus === "ready";
  const itemLabel = listResults.length === 1 ? item : `${item}s`;
  return (
    <div
      className={`discovery-results-shell view-${view}`}
      data-selected={selectedId !== null}
    >
      <div className="results-panel">
        <div className="results-heading">
          <h1>
            <span className="results-total">
              {catalogReady ? `${listResults.length} ${itemLabel}` : title}
            </span>
            <span className="results-area">
              {catalogReady && activeArea && " in map area"}
            </span>
          </h1>
          <label className="follow-map">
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
            className="sheet-toggle"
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
          <div className="catalog-load-status">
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
          className="list-column"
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
              className="show-more-results"
              onClick={showMore}
            >
              Show more
            </button>
          )}
        </div>
      </div>
      <section className="map-region" aria-label="Map results">
        {visit.visitReady && (
          <DiscoveryMap
            summaries={results}
            initialCountry={initialCountry}
            initialSummaries={initialSummaries}
            initialWorldOverview={initialWorldOverview}
            selectedId={selectedId}
            onSelect={(id) => onSelect(id, "map")}
            cardRef={panelRef}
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
        panelRef={panelRef}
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
}: Readonly<{
  results: DiscoverySummary[];
  activeArea: MapArea | null;
  invalidUrl: boolean;
}>) {
  const eventLabel = results.length === 1 ? "event" : "events";
  const status = `${results.length} ${eventLabel}${activeArea ? " in map area" : ""}`;
  const mapped = results.filter(hasMapPoint).length;
  return (
    <div className="results-status" role="status" aria-live="polite">
      <span className="results-count">
        {invalidUrl ? "Invalid filters" : status}
      </span>
      {results.length > 0 && (
        <span className="results-geography">
          On map: {mapped} ·{" "}
          <span title="Map location unavailable">Not mapped</span>:{" "}
          {results.length - mapped}
        </span>
      )}
    </div>
  );
}
