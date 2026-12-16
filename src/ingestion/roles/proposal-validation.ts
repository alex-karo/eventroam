import { checksSchema, questionsSchema, type CheckFinding } from "./contracts";
import type { CatalogResearchInput } from "../contracts";
import type { FrozenCorpus } from "../evidence/contracts";
import {
  atPath,
  proposalGroups,
  questionMatchesGroup,
  scopeGroups,
  record,
  type GroupOwner,
  type ProposalGroup,
} from "../groups";
import type { ResearchError } from "../research/contracts";
import type { ResearchContext } from "../research/context";
import type { Targets } from "./general/contracts";
import type { RoleProposal } from "./invoke";
import type { SavedEvent, SpecialistContext } from "./options";
import type { LocationValidationContext } from "./location/group-validation";

export type Reply = Pick<RoleProposal, "raw" | "schema">;
export type GroupIssue = {
  group: ProposalGroup;
  rule: string;
  kind?: "schedule_pair" | "repeat";
  ruleId?: string;
};
export type ProposalValidationContext = {
  corpus: FrozenCorpus;
  targets: Targets | null;
  currentDate: string;
  terms: ResearchContext["terms"];
  input: Pick<
    CatalogResearchInput,
    "mode" | "scope" | "effectiveScope" | "homeScope"
  >;
  savedEvent: SavedEvent | undefined;
  savedEditions?: SpecialistContext["savedEditions"];
  location?: LocationValidationContext;
};

export class RepairFailure extends Error {
  constructor(readonly diagnostic: ResearchError) {
    super(diagnostic.message);
  }
}

export function failProposal(
  message: string,
  field?: string,
  code: ResearchError["code"] = "invalid_candidate",
): never {
  throw new RepairFailure({
    code,
    stage: code === "location_failed" ? "location" : "validation",
    message,
    ...(field && { field }),
  });
}

export function groupDiagnostic({ group, rule }: GroupIssue): ResearchError {
  const code = {
    general: "invalid_candidate",
    tickets: "invalid_candidate",
    links: "invalid_candidate",
    classification: "invalid_plan",
    location: "location_failed",
  } as const;
  return {
    code: code[group.owner],
    stage: group.owner === "location" ? "location" : "validation",
    field: group.path,
    message: rule,
  };
}

export function replyReferences(value: unknown, key: string): unknown[] {
  if (Array.isArray(value)) {
    return value.flatMap((entry) => replyReferences(entry, key));
  }
  return Object.entries(record(value) ?? {}).flatMap(([name, entry]) => {
    if (name === key) {
      return Array.isArray(entry) ? entry : [entry];
    }
    return replyReferences(entry, key);
  });
}

function invalidReference(
  owner: GroupOwner,
  raw: unknown,
  key: string,
  ids: readonly string[],
  description: string,
): ResearchError | undefined {
  const invalid = replyReferences(raw, key).filter(
    (id) => typeof id !== "string" || !ids.includes(id),
  );
  if (!invalid.length) {
    return;
  }
  const labels = [...new Set(invalid)]
    .filter(
      (id) => typeof id === "string" && /^s\d{1,8}(?:-e\d{1,8})?$/.test(id),
    )
    .slice(0, 5);
  const label = labels.length ? ` ${labels.join(", ")}` : "";
  return {
    code: owner === "location" ? "location_failed" : "invalid_candidate",
    stage: owner === "location" ? "location" : "validation",
    message: `${owner}: unknown ${description} reference${label}`,
    field: key,
  };
}

export function requireKnownReferences(
  ...args: Parameters<typeof invalidReference>
) {
  const error = invalidReference(...args);
  if (error) {
    throw new RepairFailure(error);
  }
}

export function invalidProposalReferences(
  owner: GroupOwner,
  raw: unknown,
  corpus: FrozenCorpus,
) {
  return [
    invalidReference(
      owner,
      raw,
      "evidenceIds",
      corpus.evidence.map(({ id }) => id),
      "evidence",
    ),
    invalidReference(
      owner,
      raw,
      "sourceIds",
      corpus.sources.map(({ id }) => id),
      "source",
    ),
  ].filter((error) => error !== undefined);
}

function requireAssignedFields(
  owner: GroupOwner,
  raw: unknown,
  ctx: ProposalValidationContext,
) {
  const allowed = new Set(
    scopeGroups(ctx.input.effectiveScope ?? ctx.input.scope).map((g) => g.path),
  );
  for (const group of proposalGroups.filter((g) => g.owner === owner)) {
    if (!allowed.has(group.path) && atPath(raw, group.rawPath) != null) {
      failProposal(`${owner}: Field is outside the assignment`, group.path);
    }
  }
}

export type GroupValidationInput = {
  reply: Reply;
  groups: ProposalGroup[];
  ctx: ProposalValidationContext;
  only?: ReadonlySet<string>;
  returnedPaths?: ReadonlySet<string>;
};

export function missingChangeEvidence(
  group: ProposalGroup,
  { reply, returnedPaths }: GroupValidationInput,
) {
  const change = record(atPath(reply.raw, group.rawPath));
  if (
    !returnedPaths?.has(group.path) &&
    ["set", "clear"].includes(String(change?.action)) &&
    Array.isArray(change?.evidenceIds) &&
    change.evidenceIds.length === 0
  ) {
    return "Missing evidence reference. Cite a supplied passage that supports the change.";
  }
}

export function checkGroups(
  owner: GroupOwner,
  options: GroupValidationInput,
  checkGroup: (group: ProposalGroup) => string | undefined = (group) =>
    missingChangeEvidence(group, options),
  checkBoundary?: () => void,
) {
  const { reply, groups, only } = options;
  const parsed = reply.schema.safeParse(reply.raw);
  const issues = (parsed.error?.issues ?? []).map<GroupIssue>((issue) => {
    const path = issue.path.join(".");
    const group = groups.find(
      ({ rawPath }) => path === rawPath || path.startsWith(rawPath + "."),
    );
    if (!group) {
      failProposal(
        owner === "location"
          ? `${path}:${issue.code}`
          : `${owner}: ${path}:${issue.code}`,
        undefined,
        owner === "location" ? "location_failed" : "invalid_candidate",
      );
    }
    return { group, rule: `${path}:${issue.code} ${issue.message}` };
  });
  checkBoundary?.();
  for (const group of groups) {
    if (
      (only && !only.has(group.path)) ||
      issues.some((i) => i.group === group)
    ) {
      continue;
    }
    const rule = checkGroup(group);
    if (rule) {
      issues.push({ group, rule });
    }
  }
  return {
    parsed,
    issues: only ? issues.filter(({ group }) => only.has(group.path)) : issues,
  };
}

export function validateProposalBoundary(
  owner: GroupOwner,
  { reply, ctx }: GroupValidationInput,
) {
  const [error] = invalidProposalReferences(owner, reply.raw, ctx.corpus);
  if (error) {
    throw new RepairFailure(error);
  }
  requireAssignedFields(owner, reply.raw, ctx);
}

export function selectionTargets(items: { group: ProposalGroup }[]) {
  return new Set(
    items
      .filter(({ group }) => group.field === "selection")
      .map(({ group }) => group.target),
  );
}

export function revisionDiagnostics(
  correction: Record<string, unknown> | undefined,
  groups: ProposalGroup[],
  editionKey: string | undefined,
) {
  const keys = new Set<unknown>(groups.map(({ check }) => check));
  const rawChecks = Array.isArray(correction?.checks)
    ? correction.checks.filter((item: unknown) => keys.has(record(item)?.check))
    : [];
  const matches = (item: unknown, key?: string) => {
    const question = record(item);
    return (
      question &&
      groups.some(
        (group) =>
          question.field === group.check ||
          questionMatchesGroup(question, group, key),
      )
    );
  };
  const questions = questionsSchema.safeParse(
    Array.isArray(correction?.unresolved)
      ? correction.unresolved.filter((item: unknown) =>
          matches(item, editionKey),
        )
      : [],
  );
  const checks = checksSchema.safeParse(rawChecks);
  const unique =
    checks.success &&
    new Set(checks.data.map(({ check }) => check)).size === checks.data.length;
  return {
    keys,
    matches,
    rawChecks,
    checks: unique ? checks.data : undefined,
    questions: questions.data,
  };
}

export function finding(raw: unknown, path: string) {
  const checks = record(raw)?.checks;
  return Array.isArray(checks)
    ? checks.map(record).find((c) => c?.check === path)
    : undefined;
}

export function mergeFinding(
  merged: unknown,
  path: string,
  finding: CheckFinding | undefined,
) {
  const checks = record(merged)?.checks;
  const previous = Array.isArray(checks) ? checks : [];
  const index = previous.findIndex((c) => record(c)?.check === path);
  const latest = previous.filter((c) => record(c)?.check !== path);
  if (finding) {
    latest.splice(index < 0 ? latest.length : index, 0, finding);
  }
  record(merged)!.checks = latest;
}

export function mergeQuestions(
  merged: unknown,
  group: ProposalGroup,
  editionKey: string | undefined,
  supplied: string[],
) {
  const questions = (record(merged)?.unresolved as unknown[]) ?? [];
  record(merged)!.unresolved = [
    ...questions.filter((item) => {
      const question = record(item);
      return !question || !questionMatchesGroup(question, group, editionKey);
    }),
    ...supplied.map((message) => ({
      field: group.path,
      ...(editionKey && { editionKey }),
      message,
    })),
  ];
}

export function validationRequests(issues: GroupIssue[]) {
  const rejectedSlots = selectionTargets(issues);
  const grouped = Map.groupBy(
    issues.filter(
      ({ group }) =>
        group.field === "selection" || !rejectedSlots.has(group.target),
    ),
    ({ group }) => group.path,
  );
  return Array.from(grouped.values(), (groupIssues) => ({
    group: groupIssues[0].group,
    repeat:
      groupIssues[0].kind === "repeat" &&
      groupIssues[0].group.field !== "selection",
    note: [...new Set(groupIssues.map(({ rule }) => rule))].join("\n"),
  }));
}
