"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { HomeScope } from "@/catalog/domain/vocabulary";
import { Icon } from "@/components/catalog/icons";
import { catalogLabels } from "@/site/site";

import styles from "./catalog-search.module.css";

export function CatalogSearch({
  scope,
  activeQuery = "",
  query,
  searchError,
  searchErrorId,
  disabled,
  onQueryChange,
  onSearch,
}: Readonly<{
  scope: HomeScope;
  activeQuery?: string;
  query?: string;
  searchError?: string | null;
  searchErrorId?: string;
  disabled?: boolean;
  onQueryChange?: (value: string) => void;
  onSearch?: () => void;
}>) {
  const { item } = catalogLabels[scope];
  const [mobileExpanded, setMobileExpanded] = useState<boolean | null>(null);
  const expanded = mobileExpanded ?? Boolean(activeQuery);
  const openButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);

  function showMobileSearch(open: boolean) {
    // Focus during the user action so mobile browsers can open the keyboard.
    flushSync(() => setMobileExpanded(open));
    if (open) {
      (input.current?.disabled ? closeButton.current : input.current)?.focus();
    } else {
      openButton.current?.focus();
    }
  }

  return (
    <div
      className={styles.headerSearch}
      data-search-expanded={expanded}
      onKeyDown={(event) => {
        if (
          event.key === "Escape" &&
          closeButton.current?.getClientRects().length
        ) {
          event.preventDefault();
          showMobileSearch(false);
        }
      }}
    >
      <button
        ref={openButton}
        className={styles.openSearch}
        type="button"
        aria-label="Open search"
        aria-expanded={expanded}
        aria-controls="catalog-search"
        aria-describedby={activeQuery ? "active-search-query" : undefined}
        onClick={() => showMobileSearch(true)}
      >
        <Icon name="search" />
        {activeQuery && <span id="active-search-query">{activeQuery}</span>}
      </button>
      <div
        id="catalog-search"
        className={styles.searchControls}
        data-search-opened={mobileExpanded === true ? "true" : undefined}
      >
        <button
          ref={closeButton}
          className={styles.closeSearch}
          type="button"
          aria-label="Close search"
          onClick={() => showMobileSearch(false)}
        >
          <Icon name="arrow-left" />
        </button>
        <form
          action="/"
          method="get"
          className={styles.nameSearch}
          role="search"
          onSubmit={
            onSearch &&
            ((event) => {
              event.preventDefault();
              if (!disabled) {
                onSearch();
              }
            })
          }
        >
          <label className="sr-only" htmlFor="name-search">
            Search {item} names
          </label>
          <input
            ref={input}
            id="name-search"
            name="q"
            disabled={disabled}
            value={query}
            onChange={
              onQueryChange && ((event) => onQueryChange(event.target.value))
            }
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
      </div>
    </div>
  );
}
