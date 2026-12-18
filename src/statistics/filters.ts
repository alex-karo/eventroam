export const statisticsHost = "stats.eventroam.org";
export const catalogs = ["all", "festivals", "it"] as const;
export const periods = ["today", "7d", "30d", "90d", "all"] as const;
export const modes = ["all", "add", "refresh"] as const;
export type Filters = {
  catalog: (typeof catalogs)[number];
  period: (typeof periods)[number];
  mode: (typeof modes)[number];
};

function choice<T extends string>(
  value: unknown,
  values: readonly T[],
  fallback: T,
): T {
  if (value === undefined) {
    return fallback;
  }
  if (typeof value === "string" && values.some((item) => item === value)) {
    return value as T;
  }
  throw new Error("Invalid statistics filters");
}

export function parseStatisticsFilters(
  params: Record<string, unknown>,
): Filters {
  return {
    catalog: choice(params.catalog, catalogs, "all"),
    period: choice(params.period, periods, "7d"),
    mode: choice(params.mode, modes, "all"),
  };
}

const lisbonDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Lisbon",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export function lisbonDay(date: Date | string) {
  return lisbonDate.format(new Date(date));
}

export function shiftDay(day: string, days: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function periodStart(period: Filters["period"], today: string) {
  const lengths = { today: 1, "7d": 7, "30d": 30, "90d": 90 };
  return period === "all" ? null : shiftDay(today, 1 - lengths[period]);
}

export function dayAge(today: string, day: string) {
  return (Date.parse(today) - Date.parse(day)) / 86_400_000;
}
