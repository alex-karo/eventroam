import Link from "next/link";
import type { HomeScope } from "@/catalog/domain/vocabulary";
import { catalogLabels } from "@/site/site";

export function SiteHeader({
  scope,
  catalogHref,
  className,
}: Readonly<{ scope: HomeScope; catalogHref?: string; className?: string }>) {
  const { title } = catalogLabels[scope];
  // Reload the discovery page to clear its active filters and map selection.
  const HomeLink = catalogHref ? "a" : Link;
  return (
    <header
      className={
        className ? `discovery-header ${className}` : "discovery-header"
      }
    >
      <HomeLink
        className="discovery-brand"
        href={catalogHref ?? "/"}
        aria-label={`Eventroam ${scope === "it" ? title : "festivals"}`}
      >
        Eventroam<span aria-hidden="true">.</span>
      </HomeLink>
      <span className="discovery-scope">{title}</span>
    </header>
  );
}
