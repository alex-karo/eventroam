"use client";

import {
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { captureAnalytics } from "@/site/analytics-client";
import { SiteHeader } from "@/components/site/site-header";
import type { HomeScope } from "@/catalog/domain/vocabulary";
import type { DiscoveryCatalog } from "@/catalog/read/contracts";
import { DiscoveryNotices } from "./components/discovery-notices";
import { DiscoveryResults } from "./components/discovery-results";
import { DiscoverySearch } from "./components/discovery-search";
import { DiscoveryToolbar } from "./components/discovery-toolbar";
import { FilterPanel } from "./components/filter-panel";
import { MonthStrip } from "./components/month-strip";
import type { DiscoveryView } from "./hooks/discovery-url";
import { useDiscoveryCatalog } from "./hooks/use-discovery-catalog";
import { useDiscoveryFilters } from "./hooks/use-discovery-filters";
import { useDiscoveryVisit } from "./hooks/use-discovery-visit";
import { useSelectedEdition } from "./hooks/use-selected-edition";
import type { MapLayout } from "./map/discovery-map";
import { filterSummaries, type Filters } from "./model/discovery";
import { previewFilters } from "./model/filter-feedback";
import { filterMapArea, type MapArea } from "./model/map-area";

import styles from "./discovery.module.css";

const searchErrorId = "search-error";
const wideLayout = "(min-width: 741px)";
const mobileLayout = "(max-width: 740px)";

function subscribeToMobileLayout(listener: () => void) {
  const query = window.matchMedia(mobileLayout);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

function readMobileLayout() {
  return window.matchMedia(mobileLayout).matches;
}

function readServerLayout() {
  return false;
}

export function Discovery({
  apexHref,
  catalogHref,
  scope,
  initialCatalog,
  initialFilters,
  initialError,
  initialNow,
  initialView,
  initialWorldOverview,
}: Readonly<{
  apexHref: string;
  catalogHref: string;
  scope: HomeScope;
  initialCatalog: DiscoveryCatalog;
  initialFilters: Filters;
  initialError: string | null;
  initialNow: string;
  initialView: DiscoveryView;
  initialWorldOverview: boolean;
}>) {
  const { catalog, status, retry } = useDiscoveryCatalog(initialCatalog);
  const catalogReady = status === "ready";
  const isMobile = useSyncExternalStore(
    subscribeToMobileLayout,
    readMobileLayout,
    readServerLayout,
  );
  const today = useMemo(() => new Date(initialNow), [initialNow]);
  const filters = useDiscoveryFilters({
    initialFilters,
    initialError,
    catalog,
    today,
  });
  const { applied, pending, panel, urlError } = filters;
  const invalidUrl = urlError !== null;
  const viewToggle = useRef<HTMLButtonElement>(null);
  const selection = useSelectedEdition(() => viewToggle.current);
  const { selectedId, panelRef } = selection;
  const rootRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const monthsRef = useRef<HTMLDivElement>(null);
  const resultsPanelRef = useRef<HTMLDivElement>(null);
  const mapLayout = useMemo<MapLayout>(
    () => ({
      readViewport(canvas) {
        const wide = window.matchMedia(wideLayout).matches;
        if (!wide) {
          return { viewport: canvas, wide, cardRect: null };
        }

        const results = resultsPanelRef.current?.getBoundingClientRect();
        const toolbar = toolbarRef.current?.getBoundingClientRect();
        const months = monthsRef.current?.getBoundingClientRect();
        const card = panelRef.current;
        return {
          viewport: {
            left: Math.max(canvas.left, results?.right ?? canvas.left),
            right: canvas.right,
            top: Math.max(canvas.top, toolbar?.bottom ?? canvas.top),
            bottom: Math.min(canvas.bottom, months?.top ?? canvas.bottom),
          },
          wide,
          cardRect: card?.getClientRects().length
            ? card.getBoundingClientRect()
            : null,
        };
      },
      readFitLeftPadding(canvasWidth) {
        const root = rootRef.current;
        if (!root || !window.matchMedia(wideLayout).matches) {
          return 40;
        }
        const resultsWidth =
          getComputedStyle(root).getPropertyValue("--results-width");
        return Math.min(canvasWidth / 2, Number.parseFloat(resultsWidth) + 48);
      },
    }),
    [panelRef],
  );
  const visit = useDiscoveryVisit({
    initialView,
    isMobile,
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
  const mobileListArea =
    isMobile && visit.view === "list" ? visit.listArea : null;
  const desktopArea =
    catalogReady && !isMobile && visit.followMap ? mapArea : null;
  const activeArea = mobileListArea ?? desktopArea;
  const mobileMapArea =
    isMobile && visit.view === "map" && catalogReady ? mapArea : null;
  const previewArea = mobileMapArea ?? activeArea;
  const results = useMemo(
    () =>
      invalidUrl
        ? []
        : filterSummaries(catalog.summaries, applied, catalog, today),
    [invalidUrl, catalog, applied, today],
  );
  const listResults = activeArea ? filterMapArea(results, activeArea) : results;
  const mobileAreaCount = useMemo(
    () => (mobileMapArea ? filterMapArea(results, mobileMapArea).length : null),
    [mobileMapArea, results],
  );
  const preview = useMemo(() => {
    if (!panel) {
      return null;
    }
    const summaries = previewArea
      ? filterMapArea(catalog.summaries, previewArea)
      : catalog.summaries;
    return previewFilters(summaries, pending, catalog, today);
  }, [panel, previewArea, catalog, pending, today]);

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
    captureAnalytics("edition_details_selected", { selection_source: source });
    visit.setPreserveSelectionCamera(false);
    void selection.select(id);
  }

  const clearFilters = () => filters.clear(visit.pushFilters);

  function showMobileAreaList() {
    if (mobileMapArea && mobileAreaCount) {
      visit.switchView("list", mobileMapArea);
    }
  }

  return (
    <div ref={rootRef} className={styles.discovery}>
      <SiteHeader
        scope={scope}
        catalogHref={catalogHref}
        apexHref={apexHref}
        search={
          <DiscoverySearch
            scope={scope}
            activeQuery={applied.q}
            query={filters.query}
            searchError={filters.searchError}
            searchErrorId={searchErrorId}
            disabled={!catalogReady}
            onQueryChange={filters.changeQuery}
            onSearch={() => filters.search(visit.pushFilters)}
          />
        }
      />
      <div className={styles.discoveryStage}>
        <DiscoveryToolbar
          toolbarRef={toolbarRef}
          scope={scope}
          applied={applied}
          vocabulary={catalog}
          panel={panel}
          triggers={filters.triggers}
          disabled={!catalogReady}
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
        <div
          ref={monthsRef}
          data-testid="discovery-months"
          className={styles.discoveryMonths}
        >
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
          panelRef={resultsPanelRef}
          mapLayout={mapLayout}
          scope={scope}
          results={results}
          mapTopics={{ terms: catalog.topics, selected: applied.topics }}
          festivalGenres={
            scope === "festivals"
              ? { terms: catalog.genres ?? [], selected: applied.genres }
              : undefined
          }
          initialFitSummaries={
            initialWorldOverview ? [] : initialCatalog.summaries
          }
          catalogStatus={status}
          onCatalogRetry={retry}
          isMobile={isMobile}
          listResults={listResults}
          activeArea={activeArea}
          mobileAreaCount={mobileAreaCount}
          mobileListInMapArea={mobileListArea !== null}
          onListThisArea={showMobileAreaList}
          onShowAll={() => visit.switchView("list")}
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
    </div>
  );
}
