import type { z } from "zod";
import type { ResearchError } from "../research/contracts";
import { shrinkText } from "../runtime/logging";
import {
  assignedGroups,
  atPath,
  record,
  type GroupOwner,
  type ProposalGroup,
} from "../groups";
import type { ProposalRepairs } from "../repairs";
import {
  initialDiagnostics,
  type StageResult,
  type PlanDiagnostics,
} from "../stage";
import { validateClassificationReply } from "./classification/validate";
import { checkSemantics, dropGroup } from "./failed-changes";
import type {
  GeneralOutput,
  Targets,
  ValidatedTargets,
} from "./general/contracts";
import {
  checkGeneral,
  checkedGeneralTargets,
  applyRejectedScheduleGroups,
  dropGeneralSlot,
} from "./general/repairs";
import {
  generalSelectionGroups,
  requireFixedGeneralTargets,
  validateGeneralGroups,
} from "./general/validate";
import { validateGeneral } from "./general/validate-targets";
import type { Role, RoleValidation } from "./invoke";
import { validateLinksReply } from "./links/validate";
import { validateLocationGroups } from "./location/group-validation";
import { validateLocation } from "./location/validate";
import type { SpecialistContext } from "./options";
import {
  groupDiagnostic,
  groupReferenceIssue,
  RepairFailure,
  type GroupIssue,
  type GroupValidationInput,
  type ProposalValidationContext,
} from "./proposal-validation";
import { validateTicketsReply } from "./tickets/validate";

export type ReplyValidation<T> =
  | { status: "accepted"; output: T }
  | { status: "failed"; errors: ResearchError[] }
  | { status: "retry"; errors: ResearchError[]; instructions: string };

export function validateSchema<T>(
  schema: z.ZodType<T>,
  reply: unknown,
  role: Role,
  correctionInstructions?: string,
): ReplyValidation<T> {
  const parsed = schema.safeParse(reply);
  if (parsed.success) {
    return { status: "accepted", output: parsed.data };
  }
  const rules = parsed.error.issues.slice(0, 3).map((issue) => {
    const path = shrinkText(issue.path.join("."), 200) || "reply";
    return `${path}:${issue.code} ${shrinkText(issue.message, 400)}`;
  });
  const errors: ResearchError[] = [
    {
      code: "invalid_candidate",
      stage: "research",
      message: `${role}: ${rules.join(", ")}`,
    },
  ];
  return correctionInstructions
    ? { status: "retry", instructions: correctionInstructions, errors }
    : { status: "failed", errors };
}

const validators = {
  general: validateGeneralGroups,
  tickets: validateTicketsReply,
  classification: validateClassificationReply,
  links: validateLinksReply,
  location: validateLocationGroups,
} satisfies Record<GroupOwner, (options: GroupValidationInput) => unknown>;

type RepairContext = Omit<
  ProposalValidationContext,
  "location" | "targets" | "savedEditions"
>;
type TargetedRepairContext = RepairContext & {
  targets: Targets;
  groups: readonly ProposalGroup[];
  savedEditions: SpecialistContext["savedEditions"];
};

export function generalValidation(
  state: ProposalRepairs,
  context: RepairContext,
) {
  type Selection = StageResult<ValidatedTargets & PlanDiagnostics> | null;
  let targets: Selection = null;
  return {
    get targets() {
      return targets;
    },
    async *validate(reply, signal, options) {
      const ctx = { ...context, targets: null };
      const raw = reply.raw as GeneralOutput | undefined;
      const scope = ctx.input.effectiveScope ?? ctx.input.scope;
      const references =
        raw?.decision === "targets"
          ? dropInvalidGroupReferences(reply, ctx, [
              ...assignedGroups(scope, raw).filter(
                (group) => group.owner === "general",
              ),
              ...generalSelectionGroups(scope),
            ])
          : [];
      try {
        const checked = await checkGeneral(state, reply, ctx, signal, {
          issues: references,
          fixed: options?.fixed,
        });
        let result = checked.targets;
        if (result.status === "continue" && checked.issues.length) {
          yield* state.rounds(
            "general",
            reply,
            checked.issues,
            checked.groups,
            { ...ctx, targets: result.value },
            signal,
            options,
          );
          result = validateGeneral(checkedGeneralTargets(reply.raw), ctx);
          if (result.status === "continue") {
            applyRejectedScheduleGroups(result.value, ctx, state.rejectedPaths);
          }
        }
        targets = result;
      } catch (error) {
        if (
          !(error instanceof RepairFailure) ||
          error.diagnostic.code !== "invalid_plan" ||
          error.diagnostic.field !== "identity"
        ) {
          throw error;
        }
        const unresolved = [{ field: "identity", message: error.message }];
        targets = {
          status: "reject",
          diagnostics: {
            ...initialDiagnostics(),
            errors: [error.diagnostic],
            unresolved,
          },
        };
        return {
          output: { decision: "uncertain", reason: error.message, unresolved },
        };
      }
      return { output: reply.raw };
    },
  } satisfies RoleValidation & { targets: Selection };
}

export function specialistValidation(
  state: ProposalRepairs,
  owner: Exclude<GroupOwner, "general">,
  context: TargetedRepairContext,
): RoleValidation {
  const groups = context.groups.filter((group) => group.owner === owner);
  return {
    async *validate(reply, signal, options) {
      const { location, fixed } = options ?? {};
      const ctx = {
        ...context,
        location,
        corpus: {
          ...context.corpus,
          evidence: [
            ...context.corpus.evidence,
            ...(reply.supplementalEvidence ?? []),
          ],
        },
      };
      const { parsed, issues, references } = checkCandidate(owner, {
        reply,
        groups,
        ctx,
      });
      if (fixed && issues.length) {
        state.rejectWithoutReturn(reply, issues, ctx);
        throw new RepairFailure(groupDiagnostic(issues[0]));
      }
      const localIssues = [...references, ...issues];
      if (!issues.length && parsed.success) {
        reply.raw = parsed.data;
      }
      const semanticIssues = await checkSemantics(
        owner,
        { reply, groups, ctx, localIssues },
        state.failed,
        state.semantics,
        signal,
      );
      yield* state.rounds(
        owner,
        reply,
        [...localIssues, ...semanticIssues],
        groups,
        ctx,
        signal,
        options,
      );
      return {
        output: location
          ? validateLocation(
              reply.raw,
              location.input,
              location.session,
              state.returnedPaths,
            )
          : reply.raw,
        ...((localIssues.length || !parsed.success) && {
          responseFailed: true as const,
        }),
      };
    },
  };
}

export function discardGroup(raw: unknown, group: ProposalGroup, rule: string) {
  if (group.field === "selection") {
    dropGeneralSlot(checkedGeneralTargets(raw), group, rule);
  } else {
    dropGroup(raw, group);
  }
}

function dropInvalidGroupReferences(
  reply: GroupValidationInput["reply"],
  ctx: ProposalValidationContext,
  groups: ProposalGroup[],
) {
  const issues: GroupIssue[] = [];
  for (const group of groups) {
    const proposal = atPath(reply.raw, group.rawPath);
    const checks = record(reply.raw)?.checks;
    const issue = groupReferenceIssue(
      group,
      group.field === "selection"
        ? {
            evidenceIds: record(proposal)?.evidenceIds ?? [],
            sourceIds: record(proposal)?.sourceIds ?? [],
            checks: Array.isArray(checks)
              ? checks.filter((check) => record(check)?.check === group.check)
              : [],
          }
        : proposal,
      ctx.corpus,
    );
    if (issue) {
      issues.push(issue);
    }
  }
  if (issues.length) {
    reply.raw = structuredClone(reply.raw);
    for (const { group, rule } of issues) {
      discardGroup(reply.raw, group, rule);
    }
  }
  return issues;
}

function checkCandidate(owner: GroupOwner, validation: GroupValidationInput) {
  const { reply, ctx, groups } = validation;
  const references = dropInvalidGroupReferences(reply, ctx, groups);
  return { ...validators[owner](validation), references };
}

export function revisionGroups(
  owner: GroupOwner,
  raw: unknown,
  ctx: ProposalValidationContext,
  groups: ProposalGroup[],
) {
  if (owner !== "general") {
    return groups;
  }
  ctx.targets = checkedGeneralTargets(raw);
  return assignedGroups(
    ctx.input.effectiveScope ?? ctx.input.scope,
    ctx.targets,
  ).filter((group) => group.owner === "general");
}

export function validateMergedRevision(
  owner: GroupOwner,
  validation: GroupValidationInput,
  only: ReadonlySet<string>,
  issues: GroupIssue[],
) {
  const checked = checkCandidate(owner, validation);
  const candidateIssues = [...checked.references, ...checked.issues];
  if (
    owner === "general" &&
    checked.issues.some(({ group }) => group.field === "dates")
  ) {
    requireFixedGeneralTargets(
      validation.reply.raw,
      validation.ctx,
      checked.issues,
    );
  }
  for (const issue of candidateIssues) {
    if (!only.has(issue.group.path) && owner !== "general") {
      throw new RepairFailure(groupDiagnostic(issue));
    }
    issues.push(issue);
    dropGroup(validation.reply.raw, issue.group);
  }
  const { parsed, issues: remaining } = checked.issues.length
    ? validators[owner](validation)
    : checked;
  if (
    remaining.some(
      (issue) => owner !== "general" || issue.kind !== "schedule_pair",
    )
  ) {
    throw new RepairFailure(groupDiagnostic(remaining[0]));
  }
  if (owner === "general") {
    requireFixedGeneralTargets(validation.reply.raw, validation.ctx, issues);
  }
  return parsed.data;
}
