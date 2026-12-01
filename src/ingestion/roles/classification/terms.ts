import { findTaxonomyTerm } from "@/catalog/domain/taxonomy";
import type { HomeScope } from "@/catalog/domain/vocabulary";
import type { ResearchContext } from "../../research/context";
import { editionSlotNames } from "../../research/contracts";
import type { SavedEdition, SpecialistContext } from "../options";
import {
  classificationFacets,
  maxClassificationTerms,
  type ClassificationOutput,
  type ClassificationReply,
  type ClassificationReplyChange,
} from "./contracts";

type Terms = ResearchContext["terms"];

export function classificationVocabulary(
  terms: Terms,
  homeScope: HomeScope = "festivals",
) {
  const slugsById = new Map(terms.map(({ id, slug }) => [id, slug]));
  return Object.fromEntries(
    classificationFacets
      .filter(([, facet]) =>
        homeScope === "it"
          ? ["technology", "event_type", "topic"].includes(facet)
          : facet !== "technology",
      )
      .map(([field, facet]) => [
        field,
        terms
          .filter((term) => term.facet === facet)
          .map(({ slug, parentId, description, aliases, name }) => ({
            slug,
            ...(name && { name }),
            ...(aliases && { aliases }),
            parentSlug: parentId ? slugsById.get(parentId) : undefined,
            ...(description != null && { description }),
          })),
      ]),
  );
}

export function resolveClassificationChange(
  change: ClassificationReplyChange,
  saved: SavedEdition | undefined,
  terms: Terms,
) {
  const savedTerms = saved?.terms ?? [];
  const unknown: string[] = [];
  const ids = classificationFacets.flatMap(([field, facet]) => {
    const selection = change.value[field];
    if (selection == null) {
      return savedTerms
        .filter((term) => term.facet === facet)
        .map((term) => term.id);
    }
    const slugs = typeof selection === "string" ? [selection] : selection;
    return slugs.flatMap((slug) => {
      const term = findTaxonomyTerm(terms, facet, slug);
      if (!term) {
        unknown.push(`${field} ${JSON.stringify(slug)}`);
        return [];
      }
      return [term.id];
    });
  });
  if (unknown.length) {
    throw new Error(
      `Unknown classification slugs in ${unknown.join(", ")}. Use only slugs for each facet from the supplied vocabulary.`,
    );
  }
  if (ids.length > maxClassificationTerms) {
    throw new Error(
      `Classification allows at most ${maxClassificationTerms} terms across all facets.`,
    );
  }
  return { ...change, value: ids };
}

export function materializeClassificationReply(
  reply: ClassificationReply,
  savedEditions: SpecialistContext["savedEditions"],
  terms: Terms,
): ClassificationOutput {
  const output: ClassificationOutput = {
    ...reply,
    previousEdition: null,
    currentOrNextEdition: null,
  };
  for (const name of editionSlotNames) {
    const slot = reply[name];
    if (slot === null) {
      continue;
    }
    output[name] = slot.classification
      ? {
          classification: resolveClassificationChange(
            slot.classification,
            savedEditions[name],
            terms,
          ),
        }
      : {};
  }
  return output;
}
