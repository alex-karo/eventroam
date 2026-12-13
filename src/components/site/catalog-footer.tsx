import Link from "next/link";
import styles from "./catalog-footer.module.css";

export function CatalogFooter({
  apexHref,
  layout,
}: Readonly<{
  apexHref: string;
  layout: "event" | "edition";
}>) {
  return (
    <footer className={`${styles.footer} ${styles[layout]}`}>
      <Link href="/privacy" prefetch={false}>
        Privacy policy
      </Link>
      <a href={apexHref}>About project</a>
    </footer>
  );
}
