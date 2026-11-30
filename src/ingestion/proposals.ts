import { earlierEdition, proposedChronology } from "./research/guards";
import {
  atPath,
  canonicalQuestions,
  locationGroupPath,
  proposalGroups,
  setPath,
} from "./groups";
import { requireSupport, type FrozenCorpus } from "./evidence/contracts";
import { editionSlotNames } from "./research/contracts";
import type { ClassificationOutput } from "./roles/classification/contracts";
import { checkedClassification } from "./roles/classification/validate";
import type { ReviewDecisions } from "./roles/editor/contracts";
import { rejectedEdition, rejectedItem } from "./roles/editor/review";
import type { Targets } from "./roles/general/contracts";
import type { SavedEvent, SpecialistContext } from "./roles/options";
import type { LinksOutput } from "./roles/links/contracts";
import type { MaterializedLocation } from "./roles/location/validate";
import type { RegisteredPoint } from "./roles/location/contracts";
import type { TicketsOutput } from "./roles/tickets/contracts";
import {
  diagnosticsOnly,
  rejectProposal,
  type PlanDiagnostics,
  type StageResult,
} from "./stage";
type LinkFields = LinksOutput["event"];
type DescriptionFields = Pick<
  ClassificationOutput,
  "description" | "shortDescription"
>;
type EditionFields = NonNullable<Targets["currentOrNextEdition"]>["fields"] &
  TicketsOutput["currentOrNextEdition"] &
  NonNullable<ClassificationOutput["currentOrNextEdition"]> & {
    links?: NonNullable<LinksOutput["currentOrNextEdition"]>;
  };
type EditionPlan = {
  editionKey: string;
  reason?: string;
  evidenceIds?: string[];
  fields: EditionFields;
};
/** Host application values after proposal validation. No model result contract. */
export type ApplicationPlan = {
  status: "ready";
  event: {
    reason?: string;
    fields: DescriptionFields & { links?: LinkFields };
  } | null;
  previousEdition: EditionPlan | null;
  currentOrNextEdition: EditionPlan | null;
  unresolved: { message: string; editionKey?: string; field?: string }[];
};
export type PreparedProposals = PlanDiagnostics & {
  eventName: string;
  plan: ApplicationPlan;
  location: MaterializedLocation;
  targets: Targets;
  basis: {
    savedEvent: SavedEvent | null;
    evidence: FrozenCorpus["evidence"];
    points: RegisteredPoint[];
  };
};
export type AcceptedProposals = Omit<PreparedProposals, "basis">;
function inspectProposalSupport(
  value: unknown,
  corpus: FrozenCorpus,
  cited: Set<string>,
  returnedChanges: ReadonlySet<unknown>,
) {
  if (!value || typeof value !== "object") {
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((part) =>
      inspectProposalSupport(part, corpus, cited, returnedChanges),
    );
    return;
  }
  const record = value as Record<string, unknown>;
  const change = record.action === "clear" || record.action === "set";
  if (change || Array.isArray(record.evidenceIds)) {
    const ids = (record.evidenceIds ?? []) as string[];
    requireSupport(
      ids,
      corpus,
      !change ||
        returnedChanges.has(value) ||
        !!record.reuseFrom ||
        Array.isArray(record.value),
    );
    ids.forEach((id) => cited.add(id));
  }
  Object.values(record).forEach((part) =>
    inspectProposalSupport(part, corpus, cited, returnedChanges),
  );
}

function validateLocationSupport(
  location: MaterializedLocation,
  points: RegisteredPoint[],
  corpus: FrozenCorpus,
  returnedPaths?: ReadonlySet<string>,
) {
  for (const slot of editionSlotNames) {
    const fields = location.slots[slot];
    if (!fields) {
      continue;
    }
    const changedText = Object.entries(fields).some(
      ([field, action]) => field !== "coordinates" && action.action !== "keep",
    );
    const locationOutput = points
      .filter((point) => point.kind === "source")
      .flatMap((point) => point.evidenceIds ?? []);
    requireSupport(
      location.support[slot] ?? [],
      corpus,
      !changedText || returnedPaths?.has(locationGroupPath(slot)),
    );
    locationOutput.forEach((id) => requireSupport([id], corpus));
  }
}
function eventFields(
  classification: ClassificationOutput | null,
  links: LinksOutput,
): NonNullable<ApplicationPlan["event"]>["fields"] {
  const { description, shortDescription } = classification ?? {};
  return {
    ...(description && { description }),
    ...(shortDescription && { shortDescription }),
    links: links.event,
  };
}

function assertAssignedChecks(
  submitted: SpecialistOutputs,
  groups: readonly import("./groups").ProposalGroup[],
) {
  for (const owner of ["classification", "links", "tickets"] as const) {
    const allowed = new Set(
      groups.filter((g) => g.owner === owner).map((g) => g.path),
    );
    for (const check of submitted[owner]?.checks ?? []) {
      if (!allowed.has(check.check)) {
        throw new Error(`Field is outside the assignment: ${check.check}`);
      }
    }
  }
}

export type SpecialistOutputs = {
  tickets: TicketsOutput | null;
  classification: ClassificationOutput | null;
  links: LinksOutput;
};

export function assembleProposals(
  options: SpecialistOutputs & {
    selection: Pick<
      SpecialistContext,
      | "targets"
      | "corpus"
      | "savedEvent"
      | "savedEditions"
      | "terms"
      | "groups"
      | "scope"
    >;
    revisedTargets?: Targets & PlanDiagnostics;
    location: MaterializedLocation;
    points: RegisteredPoint[];
    returnedPaths?: ReadonlySet<string>;
  },
): StageResult<PreparedProposals> {
  const { selection, returnedPaths } = options;
  const {
    targets: originalTargets,
    corpus,
    savedEvent,
    savedEditions,
    terms,
    groups,
  } = selection;
  const targets = options.revisedTargets ?? originalTargets;
  const diagnostics: PlanDiagnostics = {
    ...diagnosticsOnly(targets),
    unresolved: [
      ...canonicalQuestions(targets.unresolved, "general", targets),
      ...canonicalQuestions(
        options.tickets?.unresolved ?? [],
        "tickets",
        targets,
      ),
      ...canonicalQuestions(
        options.classification?.unresolved ?? [],
        "classification",
        targets,
      ),
      ...canonicalQuestions(options.links.unresolved, "links", targets),
      ...canonicalQuestions(options.location.unresolved, "location", targets),
    ],
  };
  const submitted = {
    general: targets,
    tickets: options.tickets,
    classification: options.classification,
    links: options.links,
  };
  try {
    assertAssignedChecks(submitted, groups);
    const cited = new Set(Object.values(options.location.support).flat());
    const returnedChanges = new Set(
      groups.flatMap(({ owner, path, rawPath }) =>
        owner !== "location" && returnedPaths?.has(path)
          ? [atPath(submitted[owner], rawPath)]
          : [],
      ),
    );
    inspectProposalSupport(submitted, corpus, cited, returnedChanges);
    validateLocationSupport(
      options.location,
      options.points,
      corpus,
      returnedPaths,
    );
    if (
      !targets.currentOrNextEdition &&
      (options.tickets || options.links.currentOrNextEdition)
    ) {
      throw new Error("Proposal for an absent target");
    }
    const plan: ApplicationPlan = {
      status: "ready",
      event: {
        reason: targets.reason,
        fields: eventFields(options.classification, options.links),
      },
      previousEdition: structuredClone(targets.previousEdition),
      currentOrNextEdition: structuredClone(targets.currentOrNextEdition),
      unresolved: diagnostics.unresolved,
    };
    for (const slot of editionSlotNames) {
      const target = plan[slot];
      const classification = options.classification?.[slot]?.classification;
      if (!target) {
        if (classification || options.location.slots[slot]) {
          throw new Error("Proposal for an absent target");
        }
        continue;
      }
      if (slot === "currentOrNextEdition") {
        target.fields.tickets = options.tickets?.currentOrNextEdition.tickets;
        target.fields.links = options.links.currentOrNextEdition
          ? { tickets: options.links.currentOrNextEdition.tickets }
          : undefined;
      }
      if (classification) {
        target.fields.classification = checkedClassification(
          originalTargets[slot] ?? target,
          classification,
          savedEvent,
          savedEditions[slot],
          terms,
          corpus,
          returnedPaths?.has(`${slot}.fields.classification`),
        );
      }
    }
    assertPlanScope(plan, options.location, groups);
    return {
      status: "continue",
      value: {
        ...diagnostics,
        eventName: targets.observedEventName,
        targets,
        plan,
        location: options.location,
        basis: {
          savedEvent: savedEvent ?? null,
          evidence: corpus.evidence.filter((item) => cited.has(item.id)),
          points: options.points,
        },
      },
    };
  } catch (error) {
    return rejectProposal(
      diagnostics,
      error instanceof Error ? error.message : "Invalid proposals",
    );
  }
}

function discardRejectedDependencies(
  prepared: PreparedProposals,
  accepted: AcceptedProposals,
  review: ReviewDecisions,
) {
  const rejected = new Set<string>();
  const rejectedTargets = new Set<string>();
  for (const slot of editionSlotNames) {
    const source = prepared.plan[slot];
    if (source && !accepted.plan[slot]) {
      rejectedTargets.add(source.editionKey);
    }
    if (
      source &&
      (!accepted.plan[slot] ||
        review.get(`${slot}.fields.classification`)?.decision === "reject")
    ) {
      rejected.add(source.editionKey);
    }
  }
  const saved = prepared.basis.savedEvent?.editions ?? [];
  const proposed = editionSlotNames.flatMap(
    (slot) => accepted.plan[slot] ?? [],
  );
  const chronology = (key: string) => {
    const edition = saved.find((item) => item.editionKey === key);
    return edition
      ? proposedChronology(
          proposed.find((item) => item.editionKey === key),
          edition,
        )
      : undefined;
  };
  for (const slot of editionSlotNames) {
    const target = accepted.plan[slot];
    const dates = proposedChronology(
      target ?? undefined,
      saved.find((item) => item.editionKey === target?.editionKey),
    );
    const classification = target?.fields.classification;
    if (
      classification?.action === "set" &&
      classification.reuseFrom &&
      (rejected.has(classification.reuseFrom.editionKey) ||
        !earlierEdition(chronology(classification.reuseFrom.editionKey), dates))
    ) {
      delete accepted.plan[slot]!.fields.classification;
    }
    const reused = accepted.location.reusedFrom?.[slot];
    if (!reused?.editionKey) {
      continue;
    }
    const donor = chronology(reused.editionKey);
    if (
      !rejectedTargets.has(reused.editionKey) &&
      (!donor || earlierEdition(donor, dates))
    ) {
      continue;
    }
    const fields = accepted.location.slots[slot];
    if (fields) {
      accepted.location.slots[slot] = Object.fromEntries(
        Object.keys(fields).map((key) => [
          key,
          {
            action: "keep",
            reason: "The reviewed earlier Edition premise no longer applies",
          },
        ]),
      ) as typeof fields;
    }
    delete accepted.location.reusedFrom![slot];
  }
  const active = new Set(
    Object.values(accepted.location.reusedFrom ?? {}).map((point) => point.id),
  );
  accepted.location.previousPoints = accepted.location.previousPoints.filter(
    (point) => active.has(point.id),
  );
}

export function applyReview(
  prepared: PreparedProposals,
  review: ReviewDecisions,
): StageResult<AcceptedProposals> {
  const rejection = rejectedItem(review);
  if (rejection) {
    return rejectProposal(prepared, rejection.note, "editor_rejected");
  }
  const accepted: AcceptedProposals = structuredClone({
    ...diagnosticsOnly(prepared),
    eventName: prepared.eventName,
    targets: prepared.targets,
    plan: prepared.plan,
    location: prepared.location,
  });
  for (const slot of editionSlotNames) {
    if (rejectedEdition(review, slot)) {
      accepted.plan[slot] = null;
      delete accepted.location.slots[slot];
      continue;
    }
    if (review.get(locationGroupPath(slot))?.decision === "reject") {
      const old = accepted.location.slots[slot];
      if (old) {
        accepted.location.slots[slot] = Object.fromEntries(
          Object.keys(old).map((key) => [
            key,
            {
              action: "keep",
              reason: "Editor rejected proposed place changes",
            },
          ]),
        ) as typeof old;
      }
      delete accepted.location.reusedFrom?.[slot];
    }
  }
  for (const { owner, path } of proposalGroups) {
    if (
      owner !== "location" &&
      review.get(path)?.decision === "reject" &&
      atPath(accepted.plan, path) !== undefined
    ) {
      setPath(accepted.plan, path, undefined);
    }
  }
  discardRejectedDependencies(prepared, accepted, review);
  return { status: "continue", value: accepted };
}

/** Check logical groups before replacement operations preserve sibling values. */
export function assertPlanScope(
  plan: ApplicationPlan,
  location: MaterializedLocation,
  groups: readonly import("./groups").ProposalGroup[],
) {
  const allowed = new Set(groups.map((g) => g.path));
  for (const group of proposalGroups) {
    const value =
      group.owner === "location"
        ? location.slots[group.target]
        : atPath(plan, group.path);
    if (value != null && !allowed.has(group.path)) {
      throw new Error(`Field is outside the assignment: ${group.path}`);
    }
  }
  for (const slot of editionSlotNames) {
    if (plan[slot] && !groups.some((g) => g.target === slot)) {
      throw new Error("Edition is outside the assignment");
    }
  }
}
