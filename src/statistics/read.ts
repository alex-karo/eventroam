import "server-only";
import { openReadDatabase } from "@/db/connection";
import { readActivity } from "./activity";
import { countQueue } from "./queue";
import { catalogHealth } from "./catalog";
import type { Filters } from "./filters";

export async function readStatistics(filters: Filters, now: Date) {
  const { client } = openReadDatabase();
  try {
    client.exec("BEGIN");
    const { publishedIds, ...catalog } = catalogHealth(
      client,
      filters.catalog,
      now,
    );
    const queue = countQueue(client, filters, now);
    const activity = await readActivity(client, filters, now, publishedIds);
    return { catalog, queue, activity, updated: now.toISOString() };
  } finally {
    if (client.inTransaction) {
      client.exec("ROLLBACK");
    }
    client.close();
  }
}
export type Statistics = Awaited<ReturnType<typeof readStatistics>>;
