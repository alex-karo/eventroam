import type { HomeScope } from "@/catalog/domain/vocabulary";
import { catalogLabels } from "@/site/site";
import { Icon } from "@/components/catalog/icons";
import type { RefObject } from "react";
import type { DiscoveryVocabulary } from "@/catalog/read/contracts";
import type { Filters } from "../model/discovery";
import { filterSelections } from "../model/filter-feedback";
import { filterGroups, type FilterGroup } from "./filter-groups";

export function DiscoveryToolbar({
  toolbarRef,
  scope,
  applied,
  vocabulary,
  panel,
  query,
  searchError,
  searchErrorId,
  triggers,
  disabled,
  onQueryChange,
  onSearch,
  onOpenPanel,
  onClear,
}: Readonly<{
  toolbarRef: RefObject<HTMLDivElement | null>;
  scope: HomeScope;
  applied: Filters;
  vocabulary: DiscoveryVocabulary;
  panel: FilterGroup | null;
  query: string;
  searchError: string | null;
  searchErrorId: string;
  triggers: RefObject<Partial<Record<FilterGroup, HTMLButtonElement | null>>>;
  disabled?: boolean;
  onQueryChange: (value: string) => void;
  onSearch: () => void;
  onOpenPanel: (group: FilterGroup, opener: HTMLButtonElement) => void;
  onClear: () => void;
}>) {
  const { item } = catalogLabels[scope];
  const active = filterSelections(applied, vocabulary);
  return (
    <div ref={toolbarRef} className="discovery-controls">
      <form
        className="name-search"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          if (!disabled) {
            onSearch();
          }
        }}
      >
        <label className="sr-only" htmlFor="name-search">
          Search {item} names
        </label>
        <input
          id="name-search"
          disabled={disabled}
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          aria-invalid={searchError ? true : undefined}
          aria-describedby={searchError ? searchErrorId : undefined}
          placeholder={`Find a ${item}…`}
        />
        <button
          type="submit"
          disabled={disabled}
          aria-label={`Search ${item} names`}
        >
          <Icon name="search" />
        </button>
      </form>
      <div
        className="filter-toolbar"
        role="group"
        aria-label="Discovery filters"
      >
        {filterGroups(scope).map((group) => {
          const { id, label, icon } = group;
          const isMore = id === "more";
          const values = active.filter(({ field }) =>
            isMore
              ? group.fields.some((groupField) => groupField === field)
              : group.field === field,
          );
          const summary = values.map((item) => item.label).join(", ");
          const name = summary ? `${label}: ${summary}` : label;
          const count = isMore
            ? new Set(values.map((item) => item.field)).size
            : values.length;
          return (
            <button
              key={id}
              ref={(button) => {
                triggers.current[id] = button;
              }}
              className={`filter-trigger filter-trigger-${id}`}
              type="button"
              disabled={disabled}
              aria-expanded={panel === id}
              aria-controls="filter-panel"
              aria-label={name}
              title={name}
              data-active={values.length > 0}
              onClick={(event) => onOpenPanel(id, event.currentTarget)}
            >
              <Icon name={icon} />
              <span>{label}</span>
              {count > 0 && (
                <span className="filter-trigger-count" aria-hidden="true">
                  · {count}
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
          disabled={disabled}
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
