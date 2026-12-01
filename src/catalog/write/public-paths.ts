import type Database from "better-sqlite3";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { editions, urlAliases, type events } from "@/db/schema";
import type { HomeScope } from "@/catalog/domain/vocabulary";
import { validateCatalogValues } from "./validate-values";

type Event = Pick<
  typeof events.$inferSelect,
  "id" | "slug" | "homeScope" | "publicationState"
>;
type Edition = Pick<
  typeof editions.$inferSelect,
  "id" | "editionKey" | "publicationState"
>;

function reserve(
  client: Database.Database,
  scope: HomeScope,
  path: string,
  eventId: string,
  editionId: string | null,
  now: string,
) {
  validateCatalogValues(client, "url_aliases", { scope, eventId, editionId });
  const db = drizzle(client);
  const existing = db
    .select({ eventId: urlAliases.eventId, editionId: urlAliases.editionId })
    .from(urlAliases)
    .where(and(eq(urlAliases.scope, scope), eq(urlAliases.path, path)))
    .get();
  if (!existing) {
    db.insert(urlAliases)
      .values({ scope, path, eventId, editionId, createdAt: now })
      .run();
  } else if (existing.eventId !== eventId || existing.editionId !== editionId) {
    throw new Error("Public URL is reserved by another identity");
  }
}

export function reserveEditionPath(
  client: Database.Database,
  event: Event,
  edition: Edition,
  now: string,
) {
  if (
    event.publicationState === "published" &&
    edition.publicationState === "published" &&
    event.homeScope
  ) {
    reserve(
      client,
      event.homeScope,
      `/events/${event.slug}/${edition.editionKey}`,
      event.id,
      edition.id,
      now,
    );
  }
}

export function reserveEventPaths(
  client: Database.Database,
  event: Event,
  now: string,
) {
  if (event.publicationState !== "published" || event.homeScope == null) {
    throw new Error("Public paths need a published Event with a home scope");
  }
  reserve(
    client,
    event.homeScope,
    `/events/${event.slug}`,
    event.id,
    null,
    now,
  );
  const children = drizzle(client)
    .select({
      id: editions.id,
      editionKey: editions.editionKey,
      publicationState: editions.publicationState,
    })
    .from(editions)
    .where(eq(editions.eventId, event.id))
    .all();
  for (const edition of children) {
    reserveEditionPath(client, event, edition, now);
  }
}
