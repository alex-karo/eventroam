import type { CatalogResearchInput } from "../contracts";
import {
  scopeGroups,
  assignedGroups,
  type GroupOwner,
  type ProposalGroup,
} from "../groups";
import type { ResearchContext } from "../research/context";

const fieldRules: Record<string, string> = {
  description:
    "Collect the current festival format and announced changes for the full description.",
  shortDescription:
    "Collect the current festival format for the short description.",
  dates:
    "Collect the full programme date range, year and date certainty, not a news publication date.",
  scheduleStatus:
    "Collect announcements, cancellations and postponements for this Edition.",
  year: "Collect the programme year for this Edition.",
  displayName: "Collect the official name of this Edition.",
  sizeEstimate:
    "Collect attendance estimates and their year, population and qualifications. Capacity is not attendance.",
  location:
    "Collect the festival country and place from relevant known and linked pages. Distinguish the festival site from an office, hotel or parking area. Detailed address and precise coordinates are optional.",
  classification:
    "Collect programme, setting and continuity statements. Missing fresh genre names alone does not require another source.",
  tickets:
    "Collect admission prices, mandatory fees, pass duration and conditions from relevant known and linked pages. Exclude payment plans.",
  "links.tickets":
    "Collect the official ticket overview link for this Edition.",
};
export function fieldAssignments(groups: readonly ProposalGroup[]) {
  return groups.map((group) => ({
    key: group.path,
    field: group.field,
    target: group.target,
    required: group.required ?? true,
    rule: fieldRules[group.field] ?? "Collect this official public link slot.",
    ...(group.instruction === undefined
      ? {}
      : { instruction: group.instruction }),
  }));
}

export function buildAssignment(
  input: CatalogResearchInput,
  context: ResearchContext,
) {
  const savedEvent = context.catalog.at(0);
  const scope = refreshScope(input);
  const permissions = assignmentPermissions(scope);
  const fields = fieldAssignments(scopeGroups(scope));
  return {
    instructions:
      "Inspect relevant known official sources first. Follow the search rules only for assigned required gaps. Collect assigned facts and the context needed for identity, requested temporal selection and country guards. Do not audit unassigned facts. Optional fields use facts found during this work and cause no extra discovery. An assessed field can stay unchanged or absent. Supplied instructions add detail and grant no extra permission.",
    ...(input.mode === "add" ? { researchNote: input.input } : {}),
    fields,
    checks: [
      {
        key: "identity",
        instruction:
          "Establish the official Event identity and retain observed country contradictions.",
      },
      ...selectionChecks(scope).map((key) => ({
        key,
        instruction:
          key === "currentAnnouncement"
            ? "Collect evidence for the ongoing or nearest announced future festival, or an explicit absence. General selects the target."
            : "Collect dated history or recap passages and their completion statements. General decides which programme is the latest completed festival; do not require its result before completing collection. Do not audit every archive year.",
      })),
      ...fields.map((field) => ({
        key: field.key,
        instruction: field.rule,
        required: field.required,
        ...(field.instruction === undefined
          ? {}
          : { researchInstruction: field.instruction }),
      })),
    ],
    sourcePolicy: {
      discoveryAllowed: true,
      historicalTickets: false,
    },
    identityTask:
      input.mode === "refresh"
        ? "Confirm the supplied Event and select targets, or return uncertain if identity cannot be established. A match with this Event is expected and is not a duplicate add."
        : "Establish the Event identity from inspected sources and select targets, or return uncertain if identity cannot be established. Duplicate checks run before source collection. Return eventId null for add.",
    identityContext: {
      requestedName: savedEvent?.canonicalName,
      eventId: input.eventId ?? null,
      countryCodes: [
        ...new Set(
          savedEvent?.editions.flatMap((edition) =>
            edition.countryCode ? [edition.countryCode] : [],
          ) ?? [],
        ),
      ],
      localities: [
        ...new Set(
          savedEvent?.editions.flatMap((edition) =>
            edition.locality ? [edition.locality] : [],
          ) ?? [],
        ),
      ],
    },
    knownLinks: context.knownLinks,
    currentDate: context.currentDate,
    permissions,
  };
}

export function refreshScope(
  input: Pick<CatalogResearchInput, "mode" | "scope" | "effectiveScope">,
) {
  return (
    input.effectiveScope ?? (input.mode === "refresh" ? input.scope : undefined)
  );
}

export function assignmentPermissions(scope: CatalogResearchInput["scope"]) {
  const groups = scopeGroups(scope);
  return {
    eventFields: groups.some((g) => g.target === "event"),
    previousEdition: groups.some((g) => g.target === "previousEdition"),
    currentOrNextEdition: groups.some(
      (g) => g.target === "currentOrNextEdition",
    ),
  };
}
export function selectionChecks(scope: CatalogResearchInput["scope"]) {
  const permissions = assignmentPermissions(scope);
  return [
    ...(permissions.currentOrNextEdition ? ["currentAnnouncement"] : []),
    ...(permissions.previousEdition ? ["previousCompletedEdition"] : []),
  ];
}
export function generalChecks(
  scope: CatalogResearchInput["scope"],
  targets?: Pick<
    import("./general/contracts").Targets,
    "previousEdition" | "currentOrNextEdition"
  >,
): string[] {
  const groups = targets ? assignedGroups(scope, targets) : scopeGroups(scope);
  return [
    "identity",
    ...selectionChecks(scope),
    ...groups.filter((g) => g.owner === "general").map((g) => g.path),
  ];
}

export function specialistChecks(
  role: Exclude<GroupOwner, "location" | "general">,
  assignments: readonly ProposalGroup[],
): string[] {
  const groups = assignments.filter(
    (group): group is Exclude<ProposalGroup, { owner: "location" }> =>
      group.owner === role,
  );
  if (role === "classification") {
    // Classification lists Edition checks before the Event check.
    groups.sort(
      (a, b) => Number(a.target === "event") - Number(b.target === "event"),
    );
  }
  return [...new Set(groups.map(({ check }) => check))];
}
