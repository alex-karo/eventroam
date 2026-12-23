import Link from "next/link";
import type { ReactNode } from "react";
import type { HomeScope } from "@/catalog/domain/vocabulary";
import { catalogLabels } from "@/site/site";
import { CatalogSearch } from "./catalog-search";
import { SiteMenu } from "./site-menu";
import styles from "./site-header.module.css";

export function SiteHeader({
  scope,
  catalogHref,
  apexHref,
  search,
}: Readonly<{
  scope: HomeScope;
  catalogHref?: string;
  apexHref: string;
  search?: ReactNode;
}>) {
  const { title } = catalogLabels[scope];
  // Reload the discovery page to clear its active filters and map selection.
  const HomeLink = catalogHref ? "a" : Link;
  return (
    <header className={styles.header}>
      <SiteMenu scope={scope} apexHref={apexHref} />
      <HomeLink
        className={styles.brand}
        href={catalogHref ?? "/"}
        aria-label={`Eventroam ${scope === "it" ? title : "festivals"}`}
      >
        Eventroam<span aria-hidden="true">.</span>
        {scope === "it" ? "IT" : "Fest"}
      </HomeLink>
      {search ?? <CatalogSearch scope={scope} />}
    </header>
  );
}
