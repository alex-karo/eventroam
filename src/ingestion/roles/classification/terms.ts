import { normalizeProposedAssignments } from "@/catalog/domain/classification";
import { findTaxonomyTerm } from "@/catalog/domain/taxonomy";
import type { HomeScope } from "@/catalog/domain/vocabulary";
import type { ResearchContext } from "../../research/context";
import { editionSlotNames } from "../../research/contracts";
import type { SavedEdition, SpecialistContext } from "../options";
import {
  classificationFacets,
  classificationReplyValuesByScope,
  maxClassificationTerms,
  type ClassificationOutput,
  type ClassificationReply,
  type ClassificationReplyChange,
} from "./contracts";

type Terms = ResearchContext["terms"];
type Term = Pick<Terms[number], "id" | "slug">;
type TermField = (typeof classificationFacets)[number][0];

export type ClassificationEdit = { field: TermField } & (
  { add: Term; remove?: Term } | { add?: undefined; remove: Term }
);

function singleChoice(field: TermField): field is "eventType" | "format" {
  return field === "eventType" || field === "format";
}

export function classificationVocabulary(
  terms: Terms,
  homeScope: HomeScope = "festivals",
) {
  const { shape } = classificationReplyValuesByScope[homeScope];
  const slugsById = new Map(terms.map(({ id, slug }) => [id, slug]));
  return Object.fromEntries(
    classificationFacets
      .filter(([field]) => Object.hasOwn(shape, field))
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

export function classificationTermEdits(
  change: ClassificationReplyChange,
  saved: SavedEdition | undefined,
  terms: Terms,
): ClassificationEdit[] {
  const savedTerms = saved?.terms ?? [];
  const savedIds = new Set(savedTerms.map(({ id }) => id));
  const { retained } = normalizeProposedAssignments(
    resolveClassificationChange(change, saved, terms).value,
    terms,
  );
  const selectedIds = new Set(retained);
  // A selected descendant also represents a saved multi-choice ancestor.
  const combined = new Set(retained);
  for (const term of savedTerms) {
    if (term.facet !== "event_type" && term.facet !== "format") {
      combined.add(term.id);
    }
  }
  const ancestors = new Set(
    normalizeProposedAssignments([...combined], terms).removed,
  );
  return classificationFacets.flatMap(
    ([field, facet]): ClassificationEdit[] => {
      const add = terms.filter(
        (term) =>
          term.facet === facet &&
          selectedIds.has(term.id) &&
          !savedIds.has(term.id),
      );
      const remove = savedTerms.filter(
        (term) =>
          term.facet === facet &&
          !selectedIds.has(term.id) &&
          (singleChoice(field) || !ancestors.has(term.id)),
      );
      if (singleChoice(field)) {
        return add.map((term) => ({ field, add: term, remove: remove[0] }));
      }
      return [
        ...add.map((term) => ({ field, add: term })),
        ...remove.map((term) => ({ field, remove: term })),
      ];
    },
  );
}

export function classificationEditId({
  field,
  add,
  remove,
}: ClassificationEdit) {
  if (!add) {
    return `edition-terms.${field}.remove.${remove.slug}`;
  }
  const action = remove ? "replace" : "add";
  return `edition-terms.${field}.${action}.${add.slug}`;
}

export function applyClassificationEdits(
  change: ClassificationReplyChange,
  edits: readonly ClassificationEdit[],
  saved: SavedEdition | undefined,
  terms: Terms,
): ClassificationReplyChange | undefined {
  const savedTerms = saved?.terms ?? [];
  const ids = new Set(savedTerms.map(({ id }) => id));
  for (const { add, remove } of edits) {
    if (remove) {
      ids.delete(remove.id);
    }
    if (add) {
      ids.add(add.id);
    }
  }
  const byId = new Map(terms.map((term) => [term.id, term]));
  if ([...ids].some((id) => !byId.has(id))) {
    return;
  }
  const normalized = () =>
    normalizeProposedAssignments([...ids], terms).retained;
  let retained = normalized();
  // A restored saved term can use a place that an approved addition needs.
  for (const { add, remove } of [...edits].reverse()) {
    if (retained.length <= maxClassificationTerms) {
      break;
    }
    if (add && !remove) {
      ids.delete(add.id);
      retained = normalized();
    }
  }
  if (retained.length > maxClassificationTerms) {
    return;
  }
  const selected = retained.map((id) => byId.get(id)!);
  const value = changedFacetSlugs(selected, savedTerms);
  if (!Object.keys(value).length) {
    return;
  }
  return {
    ...change,
    value,
    finding: "unfinished",
    reason:
      "Kept supported classification changes. Some terms remain unresolved.",
  };
}

function changedFacetSlugs(
  selected: Terms,
  savedTerms: SavedEdition["terms"],
): ClassificationReplyChange["value"] {
  const value: ClassificationReplyChange["value"] = {};
  for (const [field, facet] of classificationFacets) {
    const next = selected.filter((term) => term.facet === facet);
    const previous = savedTerms.filter((term) => term.facet === facet);
    if (
      next.length === previous.length &&
      next.every(({ id }) => previous.some((term) => term.id === id))
    ) {
      continue;
    }
    if (singleChoice(field)) {
      value[field] = next[0].slug;
    } else {
      value[field] = next.map(({ slug }) => slug);
    }
  }
  return value;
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
    const classification = slot.classification;
    if (classification?.action === "set") {
      output[name] = {
        classification: resolveClassificationChange(
          classification,
          savedEditions[name],
          terms,
        ),
      };
    } else {
      output[name] = classification ? { classification } : {};
    }
  }
  return output;
}
