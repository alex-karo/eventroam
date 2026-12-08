"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import posthog from "posthog-js";
import { CatalogFooter } from "@/components/site/catalog-footer";
import { SiteHeader } from "@/components/site/site-header";
import type { HomeScope } from "@/catalog/domain/vocabulary";
import type { DiscoveryCatalog } from "@/catalog/read/contracts";
import { DiscoveryNotices } from "./components/discovery-notices";
import {
  DiscoveryResults,
  ResultsStatus,
} from "./components/discovery-results";
import { DiscoveryToolbar } from "./components/discovery-toolbar";
import { FilterPanel } from "./components/filter-panel";
import { MonthStrip } from "./components/month-strip";
import type { DiscoveryView } from "./hooks/discovery-url";
import { useDiscoveryCatalog } from "./hooks/use-discovery-catalog";
import { useDiscoveryFilters } from "./hooks/use-discovery-filters";
import { useDiscoveryVisit } from "./hooks/use-discovery-visit";
import { useSelectedEdition } from "./hooks/use-selected-edition";
import {
  filterSummaries,
  serializeFilters,
  type Filters,
} from "./model/discovery";
import { previewFilters } from "./model/filter-feedback";
import { filterMapArea, type MapArea } from "./model/map-area";

const searchErrorId = "search-error";

export function Discovery({
  apexHref,
  catalogHref,
  scope,
  initialCatalog,
  initialFilters,
  initialError,
  initialNow,
  initialView,
  initialCountry,
  initialWorldOverview = false,
}: Readonly<{
  apexHref: string;
  catalogHref: string;
  scope: HomeScope;
  initialCatalog: DiscoveryCatalog;
  initialFilters: Filters;
  initialError: string | null;
  initialNow: string;
  initialView: DiscoveryView;
  initialCountry: string | null;
  initialWorldOverview?: boolean;
}>) {
  const { catalog, status, retry } = useDiscoveryCatalog(initialCatalog);
  const catalogReady = status === "ready";
  const today = useMemo(() => new Date(initialNow), [initialNow]);
  const filters = useDiscoveryFilters({
    initialFilters,
    initialError,
    catalog,
    today,
  });
  const { applied, pending, panel, urlError } = filters;
  const invalidUrl = urlError !== null;
  const mapCountry =
    initialCountry && !invalidUrl && serializeFilters(applied).size === 0
      ? initialCountry
      : null;
  const viewToggle = useRef<HTMLButtonElement>(null);
  const selection = useSelectedEdition(() => viewToggle.current);
  const { selectedId } = selection;
  const visit = useDiscoveryVisit({
    initialView,
    applied,
    vocabulary: catalog,
    selectedId,
    catalogReady,
    restoreFilters: filters.restore,
    restoreSelection(id, restoredFilters) {
      const eligible = restoredFilters
        ? filterSummaries(catalog.summaries, restoredFilters, catalog, today)
        : [];
      if (id && eligible.some((item) => item.id === id)) {
        void selection.select(id);
      } else if (selectedId) {
        selection.close();
      }
    },
  });

  const [mapArea, setMapArea] = useState<MapArea | null>(null);
  const activeArea = catalogReady && visit.followMap ? mapArea : null;
  const results = useMemo(
    () =>
      invalidUrl
        ? []
        : filterSummaries(catalog.summaries, applied, catalog, today),
    [invalidUrl, catalog, applied, today],
  );
  const listResults = activeArea ? filterMapArea(results, activeArea) : results;
  const preview = useMemo(() => {
    if (!panel) {
      return null;
    }
    const summaries = activeArea
      ? filterMapArea(catalog.summaries, activeArea)
      : catalog.summaries;
    return previewFilters(summaries, pending, catalog, today);
  }, [panel, activeArea, catalog, pending, today]);

  const closeOnEscape = useEffectEvent(() => {
    if (panel) {
      filters.closePanel();
    } else {
      selection.close();
    }
  });
  useEffect(() => {
    if (!panel && !selectedId) {
      return;
    }
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        closeOnEscape();
      }
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [panel, selectedId]);

  const selectedEligible =
    !selectedId || results.some((item) => item.id === selectedId);
  const clearIneligibleSelection = useEffectEvent(() =>
    selection.close({
      restoreFocus:
        selection.panelRef.current?.contains(document.activeElement) ?? false,
    }),
  );
  useEffect(() => {
    if (!selectedEligible) {
      clearIneligibleSelection();
    }
  }, [selectedEligible]);

  function selectResult(id: string, source: "list" | "map") {
    visit.cancelSelectionRestore();
    visit.saveAndKeepListScroll();
    posthog.capture("edition_details_selected", { selection_source: source });
    visit.setPreserveSelectionCamera(false);
    void selection.select(id);
  }

  const clearFilters = () => filters.clear(visit.pushFilters);

  return (
    <div className="discovery">
      <SiteHeader scope={scope} catalogHref={catalogHref} />
      <div className="discovery-stage">
        <DiscoveryToolbar
          scope={scope}
          applied={applied}
          vocabulary={catalog}
          panel={panel}
          query={filters.query}
          searchError={filters.searchError}
          searchErrorId={searchErrorId}
          triggers={filters.triggers}
          disabled={!catalogReady}
          onQueryChange={filters.changeQuery}
          onSearch={() => filters.search(visit.pushFilters)}
          onOpenPanel={filters.openPanel}
          onClear={clearFilters}
        />
        {panel && (
          <FilterPanel
            scope={scope}
            group={panel}
            onGroupChange={filters.setPanel}
            pending={pending}
            setPending={filters.setPending}
            summaries={catalog.summaries}
            vocabulary={catalog}
            onApply={(next) => filters.apply(next, visit.pushFilters)}
            onCancel={filters.closePanel}
            error={preview?.error ?? filters.formError}
            previewCount={preview?.count ?? null}
          />
        )}
        <div className="discovery-months">
          <MonthStrip
            now={visit.visitReady ? new Date() : null}
            from={applied.from}
            to={applied.to}
            disabled={!catalogReady}
            onChange={(from, to) =>
              filters.apply(
                { ...applied, from, to },
                visit.pushFilters,
                "months",
              )
            }
          />
        </div>
        <DiscoveryResults
          scope={scope}
          results={results}
          initialCountry={mapCountry}
          initialSummaries={initialCatalog.summaries}
          initialWorldOverview={initialWorldOverview}
          catalogStatus={status}
          onCatalogRetry={retry}
          listResults={listResults}
          activeArea={activeArea}
          mapArea={mapArea}
          onAreaChange={setMapArea}
          viewToggle={viewToggle}
          selection={selection}
          visit={visit}
          onSelect={selectResult}
          onClear={clearFilters}
          urlError={urlError}
          notices={
            <DiscoveryNotices
              searchError={filters.searchError}
              searchErrorId={searchErrorId}
              urlError={urlError}
              disabled={!catalogReady}
              onClear={clearFilters}
            />
          }
          today={today}
        />
      </div>
      <CatalogFooter apexHref={apexHref}>
        {(catalogReady || invalidUrl) && (
          <ResultsStatus
            results={listResults}
            activeArea={activeArea}
            invalidUrl={invalidUrl}
          />
        )}
      </CatalogFooter>
    </div>
  );
}
