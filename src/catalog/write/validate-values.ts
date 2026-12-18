import { editionRulesFor } from "@/catalog/domain/edition-publication";
import { validateTermsInCatalog } from "@/catalog/domain/taxonomy";
import {
  validateTaxonomyTerm,
  validateTermAssignments,
  validateTermAssignmentAncestry,
} from "@/catalog/domain/classification";
import type Database from "better-sqlite3";
import { and, asc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { z } from "zod";
import { editionTerms, editions, events, taxonomyTerms } from "@/db/schema";
import {
  validateEventRecord,
  validateLinkRecord,
  validateAliasRecord,
} from "@/catalog/domain/validation";

const termSchema = z.object({
  id: z.string(),
  facet: z.string(),
  parentId: z.string().nullish(),
});
type ValidatedTable =
  | "events"
  | "editions"
  | "external_links"
  | "url_aliases"
  | "taxonomy_terms"
  | "edition_terms";

function eventHomeScope(client: Database.Database, eventId: string) {
  const event = drizzle(client)
    .select({ homeScope: events.homeScope })
    .from(events)
    .where(eq(events.id, eventId))
    .get();
  if (!event) {
    throw new Error("events record not found");
  }
  return event.homeScope ?? "festivals";
}

export function validateEditionRecord(
  client: Database.Database,
  row: Record<string, unknown> & { eventId: string },
) {
  editionRulesFor(eventHomeScope(client, row.eventId)).validateRecord(row);
}

export function validateEventPublication(
  client: Database.Database,
  eventId: string,
) {
  const edition = drizzle(client)
    .select({ id: editions.id })
    .from(editions)
    .where(
      and(
        eq(editions.eventId, eventId),
        eq(editions.publicationState, "published"),
      ),
    )
    .get();
  if (!edition) {
    throw new Error("Event publication needs a published edition");
  }
}

export function editionTermIds(client: Database.Database, editionId: string) {
  return drizzle(client)
    .select({ id: editionTerms.termId })
    .from(editionTerms)
    .where(eq(editionTerms.editionId, editionId))
    .orderBy(asc(editionTerms.termId))
    .all()
    .map(({ id }) => id);
}

/** Call inside the same transaction as the proposed write or preview. */
export function validateEditionTerms(
  client: Database.Database,
  eventId: string,
  ids: readonly string[],
  publicationState?: typeof editions.$inferSelect.publicationState,
) {
  if (new Set(ids).size !== ids.length) {
    throw new Error("Duplicate term ID");
  }
  const homeScope = eventHomeScope(client, eventId);
  const taxonomy = new Map(
    drizzle(client)
      .select()
      .from(taxonomyTerms)
      .all()
      .map((term) => [term.id, term]),
  );
  const terms = ids.map((id) => {
    const term = taxonomy.get(id);
    if (!term) {
      throw new Error("Unknown taxonomy term");
    }
    return term;
  });
  validateTermsInCatalog(terms, homeScope);
  validateTermAssignments(terms);
  validateTermAssignmentAncestry(terms, taxonomy);
  if (publicationState === "published") {
    editionRulesFor(homeScope).validateFacets(terms);
  }
}

function validateAncestry(
  client: Database.Database,
  term: z.infer<typeof termSchema>,
) {
  const db = drizzle(client);
  const seen = new Set([term.id]);
  let ancestor = term.parentId;
  while (ancestor != null) {
    if (seen.has(ancestor)) {
      throw new Error("Taxonomy parent cycle");
    }
    seen.add(ancestor);
    const row = db
      .select()
      .from(taxonomyTerms)
      .where(eq(taxonomyTerms.id, ancestor))
      .get();
    if (!row) {
      throw new Error("Unknown taxonomy parent");
    }
    ancestor = row.parentId;
  }
}

/** Validate seed values without changing defaults or nulls. Call inside the write transaction. */
export function validateCatalogValues<T extends Record<string, unknown>>(
  client: Database.Database,
  table: ValidatedTable,
  values: T,
): T {
  if (!client.inTransaction) {
    throw new Error("Catalog value validation needs a write transaction");
  }
  if (table === "events" || table === "editions") {
    z.number().int().positive().default(1).parse(values.version);
  }
  switch (table) {
    case "events":
      validateEventRecord(values);
      break;
    case "editions":
      validateEditionRecord(client, {
        ...values,
        eventId: z.string().parse(values.eventId),
      });
      break;
    case "external_links":
      validateLinkRecord(values);
      if ((values.eventId != null) === (values.editionId != null)) {
        throw new Error("Link must have exactly one owner");
      }
      break;
    case "url_aliases": {
      validateAliasRecord(values);
      eventHomeScope(client, z.string().parse(values.eventId));
      if (values.editionId != null) {
        const edition = drizzle(client)
          .select()
          .from(editions)
          .where(eq(editions.id, z.string().parse(values.editionId)))
          .get();
        if (!edition || edition.eventId !== values.eventId) {
          throw new Error("Alias edition must belong to event");
        }
      }
      break;
    }
    case "taxonomy_terms": {
      const term = termSchema.parse(values);
      const db = drizzle(client);
      const parent =
        term.parentId == null
          ? undefined
          : db
              .select()
              .from(taxonomyTerms)
              .where(eq(taxonomyTerms.id, term.parentId))
              .get();
      const children = db
        .select()
        .from(taxonomyTerms)
        .where(eq(taxonomyTerms.parentId, term.id))
        .all();
      validateTaxonomyTerm(term, parent, children);
      validateAncestry(client, term);
      break;
    }
    case "edition_terms": {
      const { editionId, termId } = z
        .object({ editionId: z.string(), termId: z.string() })
        .parse(values);
      const db = drizzle(client);
      const owner = db
        .select({ eventId: editions.eventId })
        .from(editions)
        .where(eq(editions.id, editionId))
        .get();
      if (!owner) {
        throw new Error("editions record not found");
      }
      validateEditionTerms(client, owner.eventId, [
        ...editionTermIds(client, editionId),
        termId,
      ]);
      break;
    }
  }
  return values;
}
