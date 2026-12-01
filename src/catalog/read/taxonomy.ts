import type Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { taxonomyTermMetadata } from "@/catalog/domain/taxonomy";
import type { HomeScope } from "@/catalog/domain/vocabulary";
import { taxonomyTerms } from "@/db/schema";

/** Match stored terms to the application vocabulary by facet and slug. */
export function readCatalogTerms(
  client: Database.Database,
  homeScope: HomeScope = "festivals",
) {
  return drizzle(client)
    .select()
    .from(taxonomyTerms)
    .all()
    .flatMap((term) => {
      const metadata = taxonomyTermMetadata(term);
      return metadata.homeScope === homeScope
        ? [{ ...term, ...(metadata.aliases && { aliases: metadata.aliases }) }]
        : [];
    });
}
