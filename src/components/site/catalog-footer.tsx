import type { ReactNode } from "react";

export function CatalogFooter({
  apexHref,
  children,
  className,
}: Readonly<{
  apexHref: string;
  children?: ReactNode;
  className?: string;
}>) {
  return (
    <footer
      className={className ? `catalog-footer ${className}` : "catalog-footer"}
    >
      {children}
      <a href="/privacy">Privacy policy</a>
      <a href={apexHref}>About project</a>
    </footer>
  );
}
