import type { HomeScope } from "@/catalog/domain/vocabulary";
import { catalogLabels } from "@/site/site";
import { Icon } from "@/components/catalog/icons";
import type { RefObject } from "react";
import type { DiscoveryVocabulary } from "@/catalog/read/contracts";
import type { Filters } from "../model/discovery";
import { filterSelections } from "../model/filter-feedback";
import { filterGroups, type FilterGroup } from "./filter-groups";

export function DiscoveryToolbar({
  scope,
  applied,
  vocabulary,
  panel,
  query,
  searchError,
  searchErrorId,
  triggers,
  onQueryChange,
  onSearch,
  onOpenPanel,
  onClear,
}: Readonly<{
  scope: HomeScope;
  applied: Filters;
  vocabulary: DiscoveryVocabulary;
  panel: FilterGroup | null;
  query: string;
  searchError: string | null;
  searchErrorId: string;
  triggers: RefObject<Partial<Record<FilterGroup, HTMLButtonElement | null>>>;
  onQueryChange: (value: string) => void;
  onSearch: () => void;
  onOpenPanel: (group: FilterGroup, opener: HTMLButtonElement) => void;
  onClear: () => void;
}>) {
  const { item } = catalogLabels[scope];
  const active = filterSelections(applied, vocabulary);
  const groupSelections = {
    topic: active.filter((item) => item.field === "topics"),
    technology: active.filter((item) => item.field === "technologies"),
    genre: active.filter((item) => item.field === "genres"),
    more: active.filter((item) =>
      ["date", "formats", "duration", "sizes"].includes(item.field),
    ),
  };
  const secondaryGroups = new Set(
    groupSelections.more.map((item) => item.field),
  ).size;
  return (
    <div className="discovery-controls">
      <form
        className="name-search"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          onSearch();
        }}
      >
        <label className="sr-only" htmlFor="name-search">
          Search {item} names
        </label>
        <input
          id="name-search"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          aria-invalid={searchError ? true : undefined}
          aria-describedby={searchError ? searchErrorId : undefined}
          placeholder={`Find a ${item}…`}
        />
        <button type="submit" aria-label={`Search ${item} names`}>
          <Icon name="search" />
        </button>
      </form>
      <div
        className="filter-toolbar"
        role="group"
        aria-label="Discovery filters"
      >
        {filterGroups(scope).map(({ id: group, label, icon }) => {
          const values = groupSelections[group];
          const summary = values.map((item) => item.label).join(", ");
          const name = summary ? `${label}: ${summary}` : label;
          return (
            <button
              key={group}
              ref={(button) => {
                triggers.current[group] = button;
              }}
              className={`filter-trigger filter-trigger-${group}`}
              type="button"
              aria-expanded={panel === group}
              aria-controls="filter-panel"
              aria-label={name}
              title={name}
              data-active={values.length > 0}
              onClick={(event) => onOpenPanel(group, event.currentTarget)}
            >
              <Icon name={icon} />
              <span className="filter-trigger-value">
                {group === "more" || !values.length ? label : values[0].label}
              </span>
              {group !== "more" && values.length > 1 && (
                <span className="filter-trigger-count">
                  +{values.length - 1}
                </span>
              )}
              {group === "more" && secondaryGroups > 0 && (
                <span className="filter-trigger-count">
                  · {secondaryGroups}
                </span>
              )}
              <span className="filter-chevron">
                <Icon name="chevron-down" />
              </span>
            </button>
          );
        })}
        <button
          className="clear-filters"
          type="button"
          aria-label="Clear all"
          title="Clear all filters"
          onClick={onClear}
        >
          <Icon name="reset" />
        </button>
      </div>
    </div>
  );
}
