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
import type { StageResult, PlanDiagnostics } from "../stage";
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
import type { Role, RoleProposal, RoleValidation } from "./invoke";
import { validateLinksReply } from "./links/validate";
import {
  materializeLocationReply,
  validateLocationGroups,
} from "./location/group-validation";
import type { SpecialistContext } from "./options";
import {
  groupDiagnostic,
  invalidProposalReferences,
  mergeFinding,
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
          ? dropInvalidGroupReferences(
              "general",
              reply,
              ctx,
              [
                ...assignedGroups(scope, raw).filter(
                  (group) => group.owner === "general",
                ),
                ...generalSelectionGroups(scope),
              ],
              (options?.roundsUsed ?? 0) > 0,
            )
          : [];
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
      const references = dropInvalidGroupReferences(owner, reply, ctx, groups);
      const { parsed, issues } = validators[owner]({ reply, groups, ctx });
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
          ? materializeLocationReply(reply.raw, location, state.returnedPaths)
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
  owner: GroupOwner,
  reply: RoleProposal,
  ctx: ProposalValidationContext,
  groups: ProposalGroup[],
  includeSources = false,
) {
  const referenceError = (value: unknown) =>
    invalidProposalReferences(owner, value, ctx.corpus).find(
      ({ field }) => field === "evidenceIds" || includeSources,
    );
  if (!referenceError(reply.raw)) {
    return [];
  }
  const raw = structuredClone(reply.raw);
  const issues: GroupIssue[] = [];
  for (const group of groups) {
    const checkKey = group.check;
    const currentChecks = record(raw)?.checks;
    const checks =
      checkKey && Array.isArray(currentChecks)
        ? currentChecks.filter((check) => record(check)?.check === checkKey)
        : [];
    const proposal = atPath(raw, group.rawPath);
    const error = referenceError({
      proposal:
        group.field === "selection"
          ? {
              evidenceIds: record(proposal)?.evidenceIds ?? [],
              sourceIds: record(proposal)?.sourceIds ?? [],
            }
          : proposal,
      checks,
    });
    if (!error) {
      continue;
    }
    issues.push({ group, rule: error.message });
    discardGroup(raw, group, error.message);
    if (checkKey && checks.length && group.field !== "selection") {
      mergeFinding(raw, checkKey, undefined);
    }
  }
  if (issues.length) {
    reply.raw = raw;
  }
  return issues;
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
  const validate = () => validators[owner](validation);
  const checked = validate();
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
  for (const issue of checked.issues) {
    if (!only.has(issue.group.path) && owner !== "general") {
      throw new RepairFailure(groupDiagnostic(issue));
    }
    issues.push(issue);
    dropGroup(validation.reply.raw, issue.group);
  }
  const { parsed, issues: remaining } = checked.issues.length
    ? validate()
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
