import type { PublicEdition } from "@/catalog/read/contracts";
import { editionPath } from "@/site/site";
import { dateRange } from "./format";
import styles from "./edition-history.module.css";

export function EditionHistory({
  editions,
}: Readonly<{
  editions: PublicEdition[];
}>) {
  const sorted = [...editions].sort(
    (a, b) => b.startsOn.localeCompare(a.startsOn) || a.id.localeCompare(b.id),
  );
  return (
    <ul className={`edition-history ${styles.history}`}>
      {sorted.map((edition) => {
        const repeated =
          editions.filter((item) => item.year === edition.year).length > 1;
        const name = edition.name ?? `${edition.eventName} ${edition.year}`;
        const label = repeated
          ? `${name} · ${dateRange(edition.startsOn, edition.endsOn)}`
          : `${edition.year}`;
        return (
          <li key={edition.id}>
            <a
              href={editionPath(edition.eventSlug, edition.key)}
              target="_blank"
              rel="noopener noreferrer"
              title="Open edition page in a new tab"
            >
              {label}
            </a>
            {(edition.status === "cancelled" ||
              edition.status === "postponed") && (
              <small>
                {edition.status === "cancelled" ? "Cancelled" : "Postponed"}
              </small>
            )}
          </li>
        );
      })}
    </ul>
  );
}
