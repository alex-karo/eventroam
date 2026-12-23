import Link from "next/link";
import type { HomeScope } from "@/catalog/domain/vocabulary";
import { Icon } from "@/components/catalog/icons";
import { FeedbackButton } from "@/components/site/feedback";
import styles from "./detail-pages.module.css";

export function DetailActions({
  scope,
  name,
  path,
}: Readonly<{ scope: HomeScope; name: string; path: string }>) {
  return (
    <div className={styles.pageActions}>
      <Link className={styles.back} href="/">
        <Icon name="arrow-left" />
        All {scope === "it" ? "IT conferences" : "festivals"}
      </Link>
      <FeedbackButton type="correction" name={name} path={path} />
    </div>
  );
}
