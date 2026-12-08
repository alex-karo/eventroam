import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import type { TermOption } from "@/features/discovery/model/discovery";

import styles from "./filter-panel.module.css";

const pickerLabels = {
  genre: {
    list: "Genre list",
    name: "genre",
    plural: "genres",
    subterms: "subgenres",
    empty: "No music genres listed yet.",
  },
  technology: {
    list: "Technology list",
    name: "technology",
    plural: "technologies",
    subterms: "technologies",
    empty: "No technologies listed yet.",
  },
  topic: {
    list: "Topic list",
    name: "topic",
    plural: "topics",
    subterms: "subtopics",
    empty: "No topics listed yet.",
  },
} as const;

export function TermChoices({
  facet,
  options,
  searchable = facet !== "topic",
  selected,
  onChange,
}: Readonly<{
  facet: keyof typeof pickerLabels;
  options: TermOption[];
  searchable?: boolean;
  selected: string[];
  onChange: (slugs: string[]) => void;
}>) {
  const labels = pickerLabels[facet];
  const searchLabel = `Search ${labels.plural}`;
  const branchSpacer =
    facet === "technology" ? null : (
      <span className={styles.termBranchSpace} aria-hidden="true" />
    );
  const searchId = useId();
  const searchInput = useRef<HTMLInputElement>(null);
  const clearButton = useRef<HTMLButtonElement>(null);
  const [search, setSearch] = useState("");
  const nodes = useMemo(() => {
    const index = new Map<string, { name: string; ancestors: string[] }>();
    function visit(items: TermOption[], ancestors: string[]) {
      for (const { term, children } of items) {
        index.set(term.slug, { name: term.name, ancestors });
        visit(children, [...ancestors, term.slug]);
      }
    }
    visit(options, []);
    return index;
  }, [options]);
  const [expanded, setExpanded] = useState(
    () => new Set(selected.flatMap((slug) => nodes.get(slug)?.ancestors ?? [])),
  );
  const query = search.trim().toLocaleLowerCase("en");
  function change(next: string[]) {
    onChange(
      next.filter(
        (slug) =>
          !nodes.get(slug)?.ancestors.some((parent) => next.includes(parent)),
      ),
    );
  }
  function removeBranch(slug: string) {
    change(
      selected.filter(
        (value) =>
          value !== slug && !nodes.get(value)?.ancestors.includes(slug),
      ),
    );
  }
  function matches(option: TermOption): boolean {
    return (
      option.term.name.toLocaleLowerCase("en").includes(query) ||
      option.term.aliases?.some((alias) =>
        alias.toLocaleLowerCase("en").includes(query),
      ) ||
      option.children.some(matches)
    );
  }
  function renderOptions(items: TermOption[], parentMatch = false) {
    return items
      .filter((option) => parentMatch || matches(option))
      .map(({ term, children }) => {
        const inherited = nodes
          .get(term.slug)
          ?.ancestors.some((slug) => selected.includes(slug));
        const checked = selected.includes(term.slug) || Boolean(inherited);
        const count = selected.filter((slug) =>
          nodes.get(slug)?.ancestors.includes(term.slug),
        ).length;
        const partial = !checked && count > 0;
        const hasChildren = children.length > 0;
        const isOpen = Boolean(query) || expanded.has(term.slug);
        let detail = "";
        if (inherited) {
          detail = "Included";
        } else if (checked && hasChildren) {
          detail = `All ${labels.subterms}`;
        } else if (partial) {
          detail = `${count} selected`;
        }
        return (
          <li key={term.slug}>
            <div
              className={
                checked && !inherited
                  ? `${styles.termRow} ${styles.isSelected}`
                  : styles.termRow
              }
            >
              {hasChildren ? (
                <button
                  type="button"
                  className={styles.termBranch}
                  aria-label={`${isOpen ? "Collapse" : "Expand"} ${term.name}`}
                  aria-expanded={isOpen}
                  disabled={Boolean(query)}
                  onClick={() =>
                    setExpanded((current) => {
                      const next = new Set(current);
                      if (next.has(term.slug)) {
                        next.delete(term.slug);
                      } else {
                        next.add(term.slug);
                      }
                      return next;
                    })
                  }
                >
                  <span aria-hidden="true">{isOpen ? "⌄" : "›"}</span>
                </button>
              ) : (
                branchSpacer
              )}
              <label>
                <input
                  type="checkbox"
                  aria-label={term.name}
                  checked={checked}
                  disabled={Boolean(inherited)}
                  ref={(input) => {
                    if (input) {
                      input.indeterminate = partial;
                    }
                  }}
                  onChange={() => {
                    if (checked) {
                      removeBranch(term.slug);
                    } else {
                      change([...selected, term.slug]);
                      setExpanded(
                        (current) =>
                          new Set([
                            ...current,
                            ...(nodes.get(term.slug)?.ancestors ?? []),
                          ]),
                      );
                    }
                  }}
                />
                <span className={styles.termName}>{term.name}</span>
                {detail && (
                  <span className={styles.termSelectionDetail}>{detail}</span>
                )}
              </label>
            </div>
            {hasChildren && isOpen && (
              <ul>
                {renderOptions(
                  children,
                  parentMatch ||
                    (Boolean(query) &&
                      term.name.toLocaleLowerCase("en").includes(query)),
                )}
              </ul>
            )}
          </li>
        );
      });
  }
  let choices: ReactNode;
  if (options.length === 0) {
    choices = <p>{labels.empty}</p>;
  } else if (options.some(matches)) {
    choices = <ul className={styles.termTree}>{renderOptions(options)}</ul>;
  } else {
    choices = <p role="status">No {labels.plural} match your search.</p>;
  }
  return (
    <div className={styles.termPicker}>
      <div className={styles.termControls}>
        {searchable && (
          <>
            <label className="sr-only" htmlFor={searchId}>
              {searchLabel}
            </label>
            <input
              ref={searchInput}
              id={searchId}
              type="search"
              placeholder={searchLabel}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </>
        )}
        <button
          ref={clearButton}
          type="button"
          className={styles.termClear}
          onClick={() => onChange([])}
        >
          Clear
        </button>
      </div>
      {selected.length > 0 && (
        <div
          className={styles.termSelected}
          aria-label={`Selected ${labels.plural}`}
        >
          {selected.map((slug) => (
            <button
              key={slug}
              type="button"
              onClick={() => {
                removeBranch(slug);
                (searchInput.current ?? clearButton.current)?.focus();
              }}
              aria-label={`Remove ${nodes.get(slug)?.name ?? slug} selection`}
            >
              {nodes.get(slug)?.name ?? slug} <span aria-hidden="true">×</span>
            </button>
          ))}
        </div>
      )}
      <div className={styles.termListScroll} aria-label={labels.list}>
        {choices}
      </div>
    </div>
  );
}
