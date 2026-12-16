import { earlierEdition, proposedChronology } from "./research/guards";
import {
  atPath,
  canonicalQuestions,
  locationGroupPath,
  proposalGroups,
  type ProposalGroup,
} from "./groups";
import { requireSupport, type FrozenCorpus } from "./evidence/contracts";
import { editionSlotNames } from "./research/contracts";
import type { ClassificationOutput } from "./roles/classification/contracts";
import { checkedClassification } from "./roles/classification/validate";
import type { Targets } from "./roles/general/contracts";
import type {
  SavedEdition,
  SavedEvent,
  SpecialistContext,
} from "./roles/options";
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
  yearCorrectionOnly?: true;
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
export type AcceptedProposals = PlanDiagnostics & {
  eventName: string;
  plan: ApplicationPlan;
  location: MaterializedLocation;
  targets: Targets;
};
function inspectProposalSupport(
  value: unknown,
  corpus: FrozenCorpus,
  returnedChanges: ReadonlySet<unknown>,
) {
  if (!value || typeof value !== "object") {
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((part) =>
      inspectProposalSupport(part, corpus, returnedChanges),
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
  }
  Object.values(record).forEach((part) =>
    inspectProposalSupport(part, corpus, returnedChanges),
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
      "targets" | "corpus" | "savedEvent" | "savedEditions" | "terms" | "groups"
    >;
    location: MaterializedLocation;
    points: RegisteredPoint[];
    returnedPaths?: ReadonlySet<string>;
    rejectedPaths?: ReadonlySet<string>;
  },
): StageResult<AcceptedProposals> {
  const { selection, returnedPaths } = options;
  const { targets, corpus, savedEvent, savedEditions, terms, groups } =
    selection;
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
    const returnedChanges = new Set(
      groups.flatMap(({ owner, path, rawPath }) =>
        owner !== "location" && returnedPaths?.has(path)
          ? [atPath(submitted[owner], rawPath)]
          : [],
      ),
    );
    inspectProposalSupport(submitted, corpus, returnedChanges);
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
          target,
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
    const location = structuredClone(options.location);
    discardRejectedDependencies(
      plan,
      location,
      savedEvent,
      groups,
      options.rejectedPaths,
    );
    return {
      status: "continue",
      value: {
        ...diagnostics,
        eventName: targets.observedEventName,
        targets,
        plan,
        location,
      },
    };
  } catch (error) {
    return rejectProposal(
      diagnostics,
      error instanceof Error ? error.message : "Invalid proposals",
    );
  }
}

function yearCorrectionAfterRejectedDates(
  target: EditionPlan,
  edition: SavedEdition | undefined,
  rejected: readonly ProposalGroup[],
): EditionPlan | null {
  const { year, dates } = target.fields;
  if (
    rejected.every(({ field }) => field === "dates") &&
    !dates &&
    year?.action === "set" &&
    year.value !== edition?.editionYear &&
    edition?.dateState === "confirmed" &&
    edition.endsOn &&
    edition.startsOn?.startsWith(`${year.value}-`)
  ) {
    return { ...target, fields: { year }, yearCorrectionOnly: true };
  }
  return null;
}

function discardRejectedDependencies(
  plan: ApplicationPlan,
  location: MaterializedLocation,
  savedEvent: SavedEvent | undefined,
  groups: SpecialistContext["groups"],
  rejectedPaths?: ReadonlySet<string>,
) {
  const rejectedClassification = new Set<string>();
  const rejectedTargets = new Set<string>();
  const saved = savedEvent?.editions ?? [];
  for (const slot of editionSlotNames) {
    const target = plan[slot];
    if (!target) {
      continue;
    }
    const temporalRejected = groups.filter(
      ({ target, temporal, path }) =>
        target === slot && temporal && rejectedPaths?.has(path),
    );
    if (temporalRejected.length) {
      rejectedTargets.add(target.editionKey);
      rejectedClassification.add(target.editionKey);
      plan[slot] = yearCorrectionAfterRejectedDates(
        target,
        saved.find(({ editionKey }) => editionKey === target.editionKey),
        temporalRejected,
      );
      delete location.slots[slot];
      delete location.reusedFrom?.[slot];
    } else if (rejectedPaths?.has(`${slot}.fields.classification`)) {
      rejectedClassification.add(target.editionKey);
    }
  }
  const proposed = editionSlotNames.flatMap((slot) => plan[slot] ?? []);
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
    const target = plan[slot];
    const dates = proposedChronology(
      target ?? undefined,
      saved.find((item) => item.editionKey === target?.editionKey),
    );
    const classification = target?.fields.classification;
    if (
      classification?.action === "set" &&
      classification.reuseFrom &&
      (rejectedClassification.has(classification.reuseFrom.editionKey) ||
        !earlierEdition(chronology(classification.reuseFrom.editionKey), dates))
    ) {
      delete plan[slot]!.fields.classification;
    }
    const reused = location.reusedFrom?.[slot];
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
    const fields = location.slots[slot];
    if (fields) {
      location.slots[slot] = Object.fromEntries(
        Object.keys(fields).map((key) => [
          key,
          {
            action: "keep",
            reason: "The earlier Edition is no longer an eligible source",
          },
        ]),
      ) as typeof fields;
    }
    delete location.reusedFrom![slot];
  }
  const active = new Set(
    Object.values(location.reusedFrom ?? {}).map((point) => point.id),
  );
  location.previousPoints = location.previousPoints.filter((point) =>
    active.has(point.id),
  );
}

/** Check logical groups before replacement operations preserve sibling values. */
export function assertPlanScope(
  plan: ApplicationPlan,
  location: MaterializedLocation,
  groups: readonly ProposalGroup[],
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
