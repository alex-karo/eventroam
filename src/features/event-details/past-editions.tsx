"use client";

import { useId, useState } from "react";
import { Icon } from "@/components/catalog/icons";
import styles from "./past-editions.module.css";

type PastEdition = {
  year: number;
  href: string;
  title: string;
  dates: string;
  status: string | null;
};

const newTabTitle = "Open edition page in a new tab";

export function PastEditions({
  editions,
  showAllHref,
}: Readonly<{ editions: PastEdition[]; showAllHref: string }>) {
  const listId = useId();
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const years = [...new Set(editions.map(({ year }) => year))].sort(
    (a, b) => b - a,
  );
  const visibleEditions = editions.filter(({ year }) => year === selectedYear);

  return (
    <nav className={`past-editions ${styles.nav}`} aria-label="Past editions">
      <div className={styles.row}>
        <strong>Past editions</strong>
        <div className={styles.years}>
          {years.slice(0, 3).map((year) => {
            const matches = editions.filter((edition) => edition.year === year);
            const [edition] = matches;
            return matches.length === 1 ? (
              <span key={year}>
                <a
                  href={edition.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-describedby={
                    edition.status ? `${listId}-${year}` : undefined
                  }
                  title={
                    edition.status
                      ? `${edition.status}. ${newTabTitle}`
                      : newTabTitle
                  }
                >
                  {year}
                </a>
                {edition.status && (
                  <span className="sr-only" id={`${listId}-${year}`}>
                    {edition.status}
                  </span>
                )}
              </span>
            ) : (
              <button
                type="button"
                key={year}
                aria-controls={listId}
                aria-expanded={selectedYear === year}
                onClick={() =>
                  setSelectedYear((selected) =>
                    selected === year ? null : year,
                  )
                }
              >
                {year}
                <Icon name="chevron-down" />
              </button>
            );
          })}
        </div>
        {years.length > 3 && <a href={showAllHref}>Show all</a>}
      </div>
      <ul className={styles.list} id={listId} hidden={selectedYear === null}>
        {visibleEditions.map(({ title, href, dates, status }) => (
          <li key={href}>
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              title={newTabTitle}
              aria-label={`${title}, ${dates}`}
            >
              {title}
            </a>
            <small>{status ? `${status} · ${dates}` : dates}</small>
          </li>
        ))}
      </ul>
    </nav>
  );
}
