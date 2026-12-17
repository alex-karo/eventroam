import { earlierEdition, proposedChronology } from "./research/guards";
import {
  atPath,
  locationGroupPath,
  proposalGroups,
  type ProposalGroup,
} from "./groups";
import { requireSupport, type FrozenCorpus } from "./evidence/contracts";
import { editionSlotNames } from "./research/contracts";
import type { ClassificationOutput } from "./roles/classification/contracts";
import { checkedClassification } from "./roles/classification/validate";
import type { Targets, ValidatedTargets } from "./roles/general/contracts";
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
type Changes<T> = { [K in keyof T]: Exclude<T[K], { action: "keep" }> };

function changesOnly<T extends object>(fields: T): Changes<T> {
  return Object.fromEntries(
    Object.entries(fields).filter(([, field]) => field?.action !== "keep"),
  ) as Changes<T>;
}

type LinkFields = Changes<Omit<LinksOutput["event"], "socials">> & {
  socials: Changes<LinksOutput["event"]["socials"]>;
};
type DescriptionFields = Changes<
  Pick<ClassificationOutput, "description" | "shortDescription">
>;
type EditionFields = Changes<
  NonNullable<Targets["currentOrNextEdition"]>["fields"] &
    TicketsOutput["currentOrNextEdition"] &
    NonNullable<ClassificationOutput["currentOrNextEdition"]>
> & {
  links?: Changes<NonNullable<LinksOutput["currentOrNextEdition"]>>;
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
  };
  previousEdition: EditionPlan | null;
  currentOrNextEdition: EditionPlan | null;
  unresolved: PlanDiagnostics["unresolved"];
};
export type AcceptedProposals = PlanDiagnostics & {
  eventName: string;
  plan: ApplicationPlan;
  location: MaterializedLocation;
  targets: ValidatedTargets;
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
    requireSupport(locationOutput, corpus, true);
  }
}
function eventFields(
  classification: ClassificationOutput | null,
  links: LinksOutput,
): ApplicationPlan["event"]["fields"] {
  const { description, shortDescription } = classification ?? {};
  const { socials, ...eventLinks } = links.event;
  return {
    ...changesOnly({ description, shortDescription }),
    links: { ...changesOnly(eventLinks), socials: changesOnly(socials) },
  };
}

function editionPlan(
  target: ValidatedTargets["currentOrNextEdition"],
): EditionPlan | null {
  if (!target) {
    return null;
  }
  const cloned = structuredClone(target);
  return { ...cloned, fields: changesOnly(cloned.fields) };
}

export type SpecialistOutputs = {
  tickets: TicketsOutput | null;
  classification: ClassificationOutput | null;
  links: LinksOutput;
};

function assertSubmittedScope(
  submitted: SpecialistOutputs & { general: ValidatedTargets },
  groups: readonly ProposalGroup[],
) {
  const allowed = new Set(groups.map(({ path }) => path));
  for (const { owner, path, rawPath } of proposalGroups) {
    if (
      owner !== "location" &&
      !allowed.has(path) &&
      atPath(submitted[owner], rawPath) != null
    ) {
      throw new Error(`Field is outside the assignment: ${path}`);
    }
  }
}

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
      ...targets.unresolved,
      ...(options.tickets?.unresolved ?? []),
      ...(options.classification?.unresolved ?? []),
      ...options.links.unresolved,
      ...options.location.unresolved,
    ],
  };
  const submitted = {
    general: targets,
    tickets: options.tickets,
    classification: options.classification,
    links: options.links,
  };
  try {
    assertSubmittedScope(submitted, groups);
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
      previousEdition: editionPlan(targets.previousEdition),
      currentOrNextEdition: editionPlan(targets.currentOrNextEdition),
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
        Object.assign(
          target.fields,
          changesOnly(options.tickets?.currentOrNextEdition ?? {}),
        );
        target.fields.links = changesOnly(
          options.links.currentOrNextEdition ?? {},
        );
      }
      if (classification?.action === "set") {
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
    discardRejectedReuse(
      plan,
      location,
      savedEvent,
      targets.rejectedEditionKeys,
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

function discardRejectedReuse(
  plan: ApplicationPlan,
  location: MaterializedLocation,
  savedEvent: SavedEvent | undefined,
  rejectedEditionKeys: readonly string[] | undefined,
  rejectedPaths?: ReadonlySet<string>,
) {
  const rejectedTargets = new Set(rejectedEditionKeys);
  const rejectedClassification = new Set(rejectedTargets);
  const saved = savedEvent?.editions ?? [];
  for (const slot of editionSlotNames) {
    const target = plan[slot];
    if (target && rejectedPaths?.has(`${slot}.fields.classification`)) {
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
