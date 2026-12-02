import { z } from "zod";
import vocabulary from "../taxonomy.json";
import { facets, scopes, type HomeScope } from "./vocabulary";

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const taxonomyEntrySchema = z.strictObject({
  facet: z.enum(facets),
  slug,
  name: z.string().trim().min(1),
  parentSlug: slug.optional(),
  description: z.string().trim().min(1).optional(),
  homeScope: z.enum(scopes).optional(),
  aliases: z.array(z.string().trim().min(1)).optional(),
});

export type TaxonomyEntry = z.infer<typeof taxonomyEntrySchema>;
type TermKey = { facet: string; slug: string };
type TermMetadata = { homeScope: HomeScope; aliases?: string[] };

export function taxonomyTermKey(term: TermKey) {
  return `${term.facet}/${term.slug}`;
}

const metadataByKey = new Map(
  taxonomyEntrySchema
    .array()
    .parse(vocabulary)
    .map((entry) => [
      taxonomyTermKey(entry),
      {
        homeScope: entry.homeScope ?? "festivals",
        ...(entry.aliases && { aliases: entry.aliases }),
      },
    ]),
);

export function taxonomyTermMetadata(term: TermKey): TermMetadata {
  return metadataByKey.get(taxonomyTermKey(term)) ?? { homeScope: "festivals" };
}

export function validateTermsInCatalog(
  terms: readonly TermKey[],
  homeScope: HomeScope,
) {
  for (const term of terms) {
    if (taxonomyTermMetadata(term).homeScope !== homeScope) {
      throw new Error(
        `Taxonomy term ${taxonomyTermKey(term)} does not belong to the ${homeScope} catalog`,
      );
    }
  }
}

export function findTaxonomyTerm<
  Term extends TermKey & { name?: string; aliases?: readonly string[] },
>(terms: readonly Term[], facet: string, value: string): Term | undefined {
  const search = value.trim().toLowerCase();
  const candidates = terms.filter((term) => term.facet === facet);
  return (
    candidates.find((term) => term.slug === search) ??
    candidates.find(
      (term) =>
        term.name?.toLowerCase() === search ||
        term.aliases?.some((alias) => alias.toLowerCase() === search),
    )
  );
}
