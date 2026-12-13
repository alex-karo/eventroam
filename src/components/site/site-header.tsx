import Link from "next/link";
import type { ReactNode } from "react";
import type { HomeScope } from "@/catalog/domain/vocabulary";
import { catalogLabels } from "@/site/site";
import { SiteMenu } from "./site-menu";

export function SiteHeader({
  scope,
  catalogHref,
  className,
  apexHref,
  search,
}: Readonly<{
  scope: HomeScope;
  catalogHref?: string;
  className?: string;
  apexHref?: string;
  search?: ReactNode;
}>) {
  const { title } = catalogLabels[scope];
  // Reload the discovery page to clear its active filters and map selection.
  const HomeLink = catalogHref ? "a" : Link;
  return (
    <header
      className={
        className ? `discovery-header ${className}` : "discovery-header"
      }
    >
      {apexHref && <SiteMenu apexHref={apexHref} />}
      <HomeLink
        className="discovery-brand"
        href={catalogHref ?? "/"}
        aria-label={`Eventroam ${scope === "it" ? title : "festivals"}`}
      >
        Eventroam<span aria-hidden="true">.</span>
        {scope === "it" ? "IT" : "Fest"}
      </HomeLink>
      {search}
    </header>
  );
}
