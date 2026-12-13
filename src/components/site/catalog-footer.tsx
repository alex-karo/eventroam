import Link from "next/link";

export function CatalogFooter({
  apexHref,
  className,
}: Readonly<{
  apexHref: string;
  className?: string;
}>) {
  return (
    <footer
      className={className ? `catalog-footer ${className}` : "catalog-footer"}
    >
      <Link href="/privacy" prefetch={false}>
        Privacy policy
      </Link>
      <a href={apexHref}>About project</a>
    </footer>
  );
}
