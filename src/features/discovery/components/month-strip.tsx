import { Icon } from "@/components/catalog/icons";

import styles from "./month-strip.module.css";

export function nearbyMonths(now: Date) {
  return Array.from({ length: 12 }, (_, offset) => {
    const start = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    const year = start.getFullYear();
    const month = String(start.getMonth() + 1).padStart(2, "0");
    const last = new Date(year, start.getMonth() + 1, 0).getDate();
    return {
      year,
      label: new Intl.DateTimeFormat("en", { month: "short" }).format(start),
      from: `${year}-${month}-01`,
      to: `${year}-${month}-${String(last).padStart(2, "0")}`,
    };
  });
}

export function MonthStrip({
  now,
  from,
  to,
  disabled,
  onChange,
}: Readonly<{
  now: Date | null;
  from: string;
  to: string;
  disabled?: boolean;
  onChange: (from: string, to: string) => void;
}>) {
  const months = now ? nearbyMonths(now) : [];
  return (
    <div className={styles.monthStrip} role="group" aria-label="Nearby months">
      <button
        type="button"
        className={styles.monthAll}
        disabled={disabled}
        aria-pressed={!from && !to}
        onClick={() => onChange("", "")}
      >
        <Icon name="calendar" />
        All
      </button>
      <div className={styles.monthScroll}>
        <div className={styles.monthButtons}>
          {months.map((month) => (
            <button
              type="button"
              disabled={disabled}
              key={month.from}
              aria-label={`${month.label} ${month.year}`}
              aria-pressed={from === month.from && to === month.to}
              onClick={() => onChange(month.from, month.to)}
            >
              {month.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
