import Link from "next/link";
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
      <Link href="/privacy" prefetch={false}>
        Privacy policy
      </Link>
      <a href={apexHref}>About project</a>
    </footer>
  );
}
