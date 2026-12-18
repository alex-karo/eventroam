import type { Metadata } from "next";
import styles from "@/features/statistics/statistics.module.css";

export const metadata: Metadata = {
  title: "Statistics · Eventroam",
  robots: { index: false, follow: false },
};

export default function StatisticsLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={styles.document}>
      <body className={styles.body}>{children}</body>
    </html>
  );
}
