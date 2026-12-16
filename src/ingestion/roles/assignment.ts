import type { RepairRound } from "../repairs";
import type { FailedChange } from "./failed-changes";
import { generalSelectionRepairInstruction } from "./general/prompt";
import { locationRepairInstruction } from "./location/prompt";
import { ticketRepairContext } from "./tickets/prompt";
import type { HomeScope } from "@/catalog/domain/vocabulary";
import { conferenceRules } from "./conference-rules";
import type { CatalogResearchInput } from "../contracts";
import {
  scopeDefinition,
  scopeGroups,
  type GroupOwner,
  type ProposalGroup,
} from "../groups";
import type { ResearchContext } from "../research/context";
import type { EditionScopeField, EventScopeField } from "../scope";

type NonLinkField = Exclude<
  EventScopeField | EditionScopeField,
  `links.${string}`
>;
const fieldRules: Record<NonLinkField, string> = {
  attendanceMode: conferenceRules.attendanceMode,
  languages: conferenceRules.languages,
  description:
    "Assess the current festival format and announced changes for the full description.",
  shortDescription:
    "Assess the current festival format for the short description.",
  dates:
    "Assess the full programme date range, year and date certainty, not a news publication date.",
  scheduleStatus:
    "Check the full date range, including saved dates, and any cancellation or postponement. A completed Edition with a confirmed range needs scheduled even when its dates stay unchanged.",
  year: "Assess the programme year for this Edition.",
  displayName: "Assess the official name of this Edition.",
  sizeEstimate:
    "Assess attendance estimates and their year, population and qualifications. Capacity is not attendance.",
  location:
    "Assess the festival country and place from relevant known and linked pages. Distinguish the festival site from an office, hotel or parking area. Detailed address and precise coordinates are optional.",
  classification:
    "Check the Event type first. Use an explicit type shared by several named Events for each of those Events. For example, two named festivals each have the festival type. Check programme, setting and continuity separately. Missing fresh genre names alone does not require another source.",
  tickets:
    "Assess admission prices, mandatory fees, pass duration and conditions from relevant known and linked pages. Exclude payment plans.",
};

function fieldRule(
  field: EventScopeField | EditionScopeField,
  homeScope?: HomeScope,
) {
  if (homeScope === "it" && field in conferenceRules) {
    return conferenceRules[field as keyof typeof conferenceRules];
  }
  if (field === "links.tickets") {
    return "Assess the official ticket overview link for this Edition.";
  }
  if (field.startsWith("links.")) {
    return "Assess this official public link slot.";
  }
  return fieldRules[field as NonLinkField];
}

export function fieldAssignments(
  groups: readonly ProposalGroup[],
  homeScope?: HomeScope,
) {
  return groups.flatMap((group) => {
    const { field } = group;
    if (field === "selection") {
      return [];
    }
    return [
      {
        key: group.path,
        field,
        target: group.target,
        required: group.required ?? true,
        rule: fieldRule(field, homeScope),
        ...(group.instruction === undefined
          ? {}
          : { instruction: group.instruction }),
      },
    ];
  });
}

export function assignmentIdentity(
  input: Pick<CatalogResearchInput, "mode" | "eventId">,
  savedEvent: ResearchContext["catalog"][number] | undefined,
) {
  return {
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
  };
}

export function buildAssignment(
  input: CatalogResearchInput,
  context: ResearchContext,
) {
  const groups = scopeGroups(refreshScope(input));
  const permissions = permissionsForGroups(groups);
  const fields = fieldAssignments(groups, input.homeScope);
  const isConference = input.homeScope === "it";
  const eventType = isConference ? "conference" : "festival";
  const currentAnnouncement = isConference
    ? "Collect evidence for this conference's ongoing or nearest announced future Edition, including an online-only Edition, or an explicit absence. General selects the target."
    : "Collect evidence for the ongoing or nearest announced future festival, or an explicit absence. General selects the target.";
  return {
    ...(isConference && { homeScope: "it" as const }),
    instructions:
      "Assess the assigned fields. Required means an assessment is needed, not that a value must be found or changed. Inspect relevant known and linked sources first. Use web search only for the questions permitted by the search rules. Retain context for identity, requested temporal selection and country guards. Do not audit unassigned facts. Optional fields use facts found during this work and cause no extra discovery. Supplied instructions add detail and grant no extra permission.",
    ...(input.mode === "add" ? { researchNote: input.input } : {}),
    fields,
    checks: [
      {
        key: "identity",
        instruction: isConference
          ? "Confirm the same conference from its organizer and programme. The country can change between Editions."
          : "Establish the official Event identity and retain observed country contradictions.",
      },
      ...selectionChecks(permissions).map((key) => ({
        key,
        instruction:
          key === "currentAnnouncement"
            ? currentAnnouncement
            : `Collect evidence that a past ${eventType} took place. General selects the latest completed Edition. Do not audit every archive year.`,
      })),
      ...fields.map((field) => ({
        key: field.key,
        required: field.required,
      })),
    ],
    sourcePolicy: {
      discoveryAllowed: true,
      historicalTickets: false,
    },
    ...assignmentIdentity(input, context.catalog.at(0)),
    knownLinks: context.knownLinks,
    currentDate: context.currentDate,
    permissions,
  };
}

export function refreshScope(
  input: Pick<
    CatalogResearchInput,
    "mode" | "scope" | "effectiveScope" | "homeScope"
  >,
) {
  return (
    input.effectiveScope ??
    scopeDefinition(
      input.mode === "refresh" ? input.scope : undefined,
      input.homeScope,
    )
  );
}

export function assignmentPermissions(scope: CatalogResearchInput["scope"]) {
  return permissionsForGroups(scopeGroups(scope));
}

function permissionsForGroups(groups: readonly ProposalGroup[]) {
  return {
    eventFields: groups.some((g) => g.target === "event"),
    previousEdition: groups.some((g) => g.target === "previousEdition"),
    currentOrNextEdition: groups.some(
      (g) => g.target === "currentOrNextEdition",
    ),
  };
}
export const selectionCheck = {
  currentOrNextEdition: "currentAnnouncement",
  previousEdition: "previousCompletedEdition",
} as const;

function selectionChecks(permissions: ReturnType<typeof permissionsForGroups>) {
  return (Object.keys(selectionCheck) as (keyof typeof selectionCheck)[])
    .filter((slot) => permissions[slot])
    .map((slot) => selectionCheck[slot]);
}
export function identityAndSelectionChecks(
  permissions: ReturnType<typeof permissionsForGroups>,
) {
  return ["identity", ...selectionChecks(permissions)];
}

export function generalScopeAssignment(scope: CatalogResearchInput["scope"]) {
  const groups = scopeGroups(scope);
  const permissions = permissionsForGroups(groups);
  const generalGroups = groups.filter((group) => group.owner === "general");
  const checks = [
    ...identityAndSelectionChecks(permissions),
    ...generalGroups.map((group) => group.path),
  ];
  return { generalGroups, permissions, checks };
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

export function repairInput(
  { owner, repairs, ctx }: RepairRound,
  failed: ReadonlyMap<string, FailedChange>,
) {
  const instructions = [
    "Use the normal role response format. Update only the assigned fields and their checks. To withdraw a change, leave its value empty and explain why in its check or in an open question with the exact field path.",
  ];
  if (owner === "location") {
    instructions.push(locationRepairInstruction);
  }
  if (repairs.some(({ group }) => group.field === "selection")) {
    instructions.push(generalSelectionRepairInstruction);
  }
  const input = {
    instructions: instructions.join(" "),
    assignment: repairs.map(
      ({ group: { path, rawPath, required, instruction } }) => ({
        path,
        field: rawPath,
        required: required ?? true,
        ...(instruction !== undefined && { instruction }),
      }),
    ),
    groups: repairs.map(({ entry: { path, note, original } }) => {
      const approved =
        (owner === "tickets" || owner === "location") &&
        failed.get(path)?.retained;
      return { path, note, original, ...(approved ? { approved } : {}) };
    }),
  };
  if (owner !== "tickets") {
    return input;
  }
  return {
    ...input,
    ...ticketRepairContext(
      ctx.currentDate,
      ctx.corpus,
      repairs.map(({ entry }) => entry.original),
    ),
  };
}
