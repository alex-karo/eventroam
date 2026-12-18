import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { parseStatisticsFilters, statisticsHost } from "@/statistics/filters";
import { readStatistics } from "@/statistics/read";
import { Dashboard, StatisticsError } from "@/features/statistics/dashboard";

export const dynamic = "force-dynamic";

export default async function StatisticsPage({
  searchParams,
}: Readonly<{
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>) {
  if ((await headers()).get("host") !== statisticsHost) {
    notFound();
  }
  let filters;
  try {
    filters = parseStatisticsFilters(await searchParams);
  } catch {
    return (
      <StatisticsError message="Invalid filters. Select a catalog, period and mode." />
    );
  }
  let statistics;
  try {
    statistics = await readStatistics(filters, new Date());
  } catch {
    return (
      <StatisticsError message="Statistics are unavailable. Try again later." />
    );
  }
  return <Dashboard data={statistics} filters={filters} />;
}
