import { inArray } from "drizzle-orm";
import { seedDevelopmentFixtures } from "../../commands/development-fixtures";
import vocabulary from "@/catalog/taxonomy.json";
import { syncTaxonomy } from "@/catalog/write/sync-taxonomy";
import { openDatabase } from "@/db/connection";
import { migrateCatalogConnection } from "@/db/migrate";
import { events } from "@/db/schema";
import {
  addConferenceFixtures,
  conferenceFixtureSlugs,
} from "./conference-site-fixtures";
import { testFixtures } from "./fixtures";

const connection = openDatabase();
const { client, db } = connection;
try {
  migrateCatalogConnection(connection);
  client
    .transaction(() => {
      syncTaxonomy(connection, vocabulary, true);
      seedDevelopmentFixtures(client);
      const slugs = Object.values(conferenceFixtureSlugs);
      const existing = db
        .select({ homeScope: events.homeScope })
        .from(events)
        .where(inArray(events.slug, slugs))
        .all();
      if (existing.length === 0) {
        addConferenceFixtures(testFixtures(client));
      } else if (
        existing.length !== slugs.length ||
        existing.some(({ homeScope }) => homeScope !== "it")
      ) {
        throw new Error(
          "The IT fixture set is incomplete or its slugs are in use. Use a fresh DATABASE_PATH for development fixtures.",
        );
      }
    })
    .immediate();
  console.log("Development fixtures are ready for Festivals and IT.");
} finally {
  client.close();
}
