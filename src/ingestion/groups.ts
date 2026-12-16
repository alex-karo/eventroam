import type { HomeScope } from "@/catalog/domain/vocabulary";
import type {
  ScopeRequest,
  ScopeDefinition,
  EventScopeField,
  EditionScopeField,
} from "./scope";
import { editionSlotNames, type ResearchQuestion } from "./research/contracts";
import {
  generalFieldsSchema,
  type Targets,
  type ValidatedTargets,
} from "./roles/general/contracts";
import { linksOutputSchema } from "./roles/links/contracts";

type EditionSlot = (typeof editionSlotNames)[number];
export type GroupOwner =
  "general" | "tickets" | "classification" | "links" | "location";
export type ProposalGroup = Readonly<
  {
    path: string;
    rawPath: string;
    field: EventScopeField | EditionScopeField | "selection";
    homeScope?: HomeScope;
    temporal?: boolean;
    required?: boolean;
    instruction?: string;
  } & (
    | { owner: "location"; target: EditionSlot; check?: never }
    | {
        owner: Exclude<GroupOwner, "location">;
        target: "event" | EditionSlot;
        check: string;
      }
  )
>;
export type ReturnRequest = { group: ProposalGroup; note: string };
export const MAX_GROUP_RETURNS = 3;

const temporalFields = new Set(["year", "dates", "scheduleStatus"]);
const socials = linksOutputSchema.shape.event.shape.socials.shape;
const socialPath = "event.fields.links.socials.";

const eventGroups: ProposalGroup[] = [
  ...["description", "shortDescription"].map((field): ProposalGroup => ({
    owner: "classification",
    target: "event",
    path: `event.fields.${field}`,
    rawPath: field,
    field: field as "description" | "shortDescription",
    check: `event.fields.${field}`,
  })),
  {
    owner: "links",
    target: "event",
    path: "event.fields.links.website",
    rawPath: "event.website",
    field: "links.website",
    check: "event.fields.links.website",
  },
  ...Object.keys(socials).map((field): ProposalGroup => ({
    owner: "links",
    target: "event",
    path: socialPath + field,
    rawPath: `event.socials.${field}`,
    field: `links.socials.${field}` as EventScopeField,
    check: socialPath + field,
  })),
];

export function locationGroupPath(slot: EditionSlot) {
  return `${slot}.fields.location`;
}

function editionGroups(target: EditionSlot): ProposalGroup[] {
  const fields = `${target}.fields`;
  const groups: ProposalGroup[] = [
    ...Object.keys(generalFieldsSchema.shape).map((field): ProposalGroup => {
      const path = `${fields}.${field}`;
      return {
        owner: "general",
        target,
        path,
        rawPath: path,
        field: field as EditionScopeField,
        check: path,
        temporal: temporalFields.has(field),
        ...((field === "languages" || field === "attendanceMode") && {
          homeScope: "it",
        }),
      };
    }),
    {
      owner: "classification",
      target,
      path: `${fields}.classification`,
      rawPath: `${target}.classification`,
      field: "classification",
      check: `${fields}.classification`,
    },
    {
      owner: "location",
      target,
      path: locationGroupPath(target),
      rawPath: `decision.${target}`,
      field: "location",
    },
  ];
  if (target === "currentOrNextEdition") {
    groups.push(
      {
        owner: "tickets",
        target,
        path: `${fields}.tickets`,
        rawPath: `${target}.tickets`,
        field: "tickets",
        check: `${fields}.tickets`,
      },
      {
        owner: "links",
        target,
        path: `${fields}.links.tickets`,
        rawPath: `${target}.tickets`,
        field: "links.tickets",
        check: `${fields}.links.tickets`,
      },
    );
  }
  return groups;
}

export const proposalGroups: readonly ProposalGroup[] = [
  ...eventGroups,
  ...editionSlotNames.flatMap(editionGroups),
];

export function proposalGroup(path: string) {
  return proposalGroups.find((group) => group.path === path);
}

const scopeTargets = {
  event: "event",
  currentOrNext: "currentOrNextEdition",
  latestCompleted: "previousEdition",
} as const;

/** Presets contain tasks only. All execution rules use the resulting groups. */
export function scopeDefinition(
  scope: ScopeRequest | undefined,
  homeScope: HomeScope = "festivals",
): ScopeDefinition {
  if (typeof scope === "object") {
    return scope;
  }
  const targets =
    scope === "current"
      ? ["currentOrNext" as const]
      : (["event", "latestCompleted", "currentOrNext"] as const);
  return {
    version: 1,
    tasks: targets.map((target) => ({
      target,
      fields: proposalGroups
        .filter(
          (g) =>
            g.target === scopeTargets[target] &&
            (!g.homeScope || g.homeScope === homeScope),
        )
        .map((g) => g.field),
    })) as ScopeDefinition["tasks"],
  };
}

export function scopeGroups(scope: ScopeRequest | undefined): ProposalGroup[] {
  return scopeDefinition(scope).tasks.flatMap((task) =>
    task.fields.map((field) => {
      const group = proposalGroups.find(
        (g) => g.target === scopeTargets[task.target] && g.field === field,
      )!;
      return {
        ...group,
        required: task.required ?? true,
        ...(task.instruction === undefined
          ? {}
          : { instruction: task.instruction }),
      };
    }),
  );
}

export function assignedGroups(
  scope: ScopeRequest | undefined,
  targets?: Pick<ValidatedTargets, EditionSlot>,
): ProposalGroup[] {
  return scopeGroups(scope).filter(
    ({ target, field }) =>
      target === "event" ||
      (targets?.[target] &&
        (!targets[target].yearCorrectionOnly || field === "year")),
  );
}

export function isSocialLinkField(field: string) {
  return field.startsWith(socialPath) || Object.hasOwn(socials, field);
}

export function questionMatchesGroup(
  question: { field?: unknown; editionKey?: unknown },
  group: ProposalGroup,
  editionKey?: string,
) {
  if (question.field === group.path || question.field === group.rawPath) {
    return true;
  }
  if (question.editionKey !== undefined) {
    if (
      typeof question.editionKey !== "string" ||
      question.editionKey !== editionKey
    ) {
      return false;
    }
  }
  const shortField =
    question.field === group.field ||
    question.field === group.field.split(".").at(-1);
  return (
    shortField &&
    (group.target === "event" ||
      (editionKey !== undefined && question.editionKey === editionKey))
  );
}

/** Resolve role-local field names before questions from different owners meet. */
export function canonicalQuestions(
  questions: readonly ResearchQuestion[],
  owner: GroupOwner,
  targets?: Pick<Targets, EditionSlot>,
): ResearchQuestion[] {
  const groups = proposalGroups.filter((group) => group.owner === owner);
  return questions.map((question) => {
    const matches = groups.filter(
      (group) =>
        questionMatchesGroup(
          question,
          group,
          group.target === "event"
            ? undefined
            : targets?.[group.target]?.editionKey,
        ) ||
        (question.editionKey === undefined &&
          (question.field === group.field ||
            question.field === group.field.split(".").at(-1))),
    );
    return matches.length === 1
      ? { ...question, field: matches[0].path }
      : question;
  });
}

export function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

export function atPath(value: unknown, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>((value, key) => record(value)?.[key], value);
}

export function setPath(value: unknown, path: string, replacement: unknown) {
  const parts = path.split(".");
  const key = parts.pop()!;
  let parent = record(value)!;
  for (const part of parts) {
    const next = record(parent[part]) ?? {};
    parent[part] = next;
    parent = next;
  }
  if (replacement === undefined) {
    delete parent[key];
  } else {
    parent[key] = replacement;
  }
}
