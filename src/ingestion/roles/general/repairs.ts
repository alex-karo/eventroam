import {
  assignedGroups,
  record,
  scopeGroups,
  type ProposalGroup,
} from "../../groups";
import type { ProposalRepairs, Repair } from "../../repairs";
import { editionSlotNames } from "../../research/contracts";
import { checkSemantics, type FailedChange } from "../failed-changes";
import type { RoleProposal } from "../invoke";
import { assignedChecksSchema } from "../contracts";
import {
  groupDiagnostic,
  invalidProposalReferences,
  RepairFailure,
  selectionTargets,
  type GroupIssue,
  type ProposalValidationContext,
} from "../proposal-validation";
import {
  announcementOutcomeSchema,
  generalQuestionsSchema,
  selectionCheck,
  targetSchema,
  type GeneralOutput,
  type Targets,
  type ValidatedTargets,
} from "./contracts";
import { generalSelectionGroups, validateGeneralReply } from "./validate";

export function checkedGeneralTargets(raw: unknown): Targets {
  // The merge checks the role schema before it saves the reply.
  const output = raw as GeneralOutput | undefined;
  if (output?.decision !== "targets") {
    throw new Error("Missing validated General targets");
  }
  return output;
}

export function affectedGroups(
  groups: ProposalGroup[],
  requested: Set<string>,
  issues: GroupIssue[],
) {
  const valid = requested.difference(
    new Set(issues.map(({ group }) => group.path)),
  );
  const affected = new Set(valid);
  for (const { target, field, path } of groups) {
    if (
      (field === "dates" && valid.has(`${target}.fields.scheduleStatus`)) ||
      (field === "scheduleStatus" && valid.has(`${target}.fields.dates`))
    ) {
      affected.add(path);
    }
  }
  return affected;
}

function generalSemanticGroups(
  groups: ProposalGroup[],
  issues: GroupIssue[],
  repairs?: Repair[],
) {
  const failedSlots = selectionTargets(issues);
  const eligible = groups.filter(({ target }) => !failedSlots.has(target));
  if (!repairs) {
    return eligible;
  }
  const revisedSlots = selectionTargets(repairs);
  const affected = affectedGroups(
    groups,
    new Set(repairs.map(({ group }) => group.path)),
    issues,
  );
  return eligible.filter(
    ({ path, target }) => revisedSlots.has(target) || affected.has(path),
  );
}

export async function checkGeneral(
  state: ProposalRepairs,
  reply: RoleProposal,
  ctx: ProposalValidationContext,
  signal: AbortSignal,
  {
    issues: pending,
    fixed,
    repairs,
    input,
  }: {
    issues: GroupIssue[];
    fixed?: true;
    repairs?: Repair[];
    input?: unknown;
  },
) {
  const { targets, groups, issues, output, raw } = validateGeneralReply(
    reply,
    ctx,
    repairs ? state.returnedPaths : undefined,
  );
  if (output) {
    reply.raw = issues.length ? raw : output;
  }
  if (targets.status !== "continue" || output?.decision !== "targets") {
    return { targets, groups, issues };
  }
  const targetContext = { ...ctx, targets: targets.value };
  if (fixed && issues.length) {
    state.rejectWithoutReturn(reply, issues, targetContext);
    throw new RepairFailure(groupDiagnostic(issues[0]));
  }
  const scope = ctx.input.effectiveScope ?? ctx.input.scope;
  const selections = generalSelectionGroups(scope);
  const localIssues = [...issues, ...pending];
  const selected = generalSemanticGroups(
    [...selections, ...groups],
    localIssues,
    repairs,
  );
  const semanticIssues = await checkSemantics(
    "general",
    {
      reply: { ...reply, raw: output },
      groups: selected,
      ctx: targetContext,
      localIssues,
    },
    state.failed,
    state.semantics,
    signal,
    input,
  );
  const current = selections.find(
    ({ target }) => target === "currentOrNextEdition",
  );
  const outcome = output.currentAnnouncementOutcome;
  if (
    current &&
    selected.includes(current) &&
    !localIssues.some(({ group }) => group.path === current.path) &&
    outcome &&
    (outcome === "eligible") !== Boolean(output.currentOrNextEdition)
  ) {
    semanticIssues.push({
      group: current,
      rule: "Make the currentAnnouncementOutcome agree with currentOrNextEdition. An eligible ongoing or future programme needs a selected Edition.",
    });
  }
  return { targets, groups, issues: [...localIssues, ...semanticIssues] };
}

export function applyRejectedScheduleGroups(
  value: ValidatedTargets,
  {
    input,
    savedEvent,
  }: Pick<ProposalValidationContext, "input" | "savedEvent">,
  rejectedPaths: ReadonlySet<string>,
) {
  const rejectedBySlot = Map.groupBy(
    assignedGroups(input.effectiveScope ?? input.scope, value).filter(
      (group) => group.temporal && rejectedPaths.has(group.path),
    ),
    ({ target }) => target,
  );
  for (const slot of editionSlotNames) {
    const target = value[slot];
    const rejected = rejectedBySlot.get(slot);
    if (!target || !rejected) {
      continue;
    }
    const saved = savedEvent?.editions.find(
      ({ editionKey }) => editionKey === target.editionKey,
    );
    const { year, dates } = target.fields;
    const keepYear =
      rejected.every(({ field }) => field === "dates") &&
      (!dates || dates.action === "keep") &&
      year?.action === "set" &&
      year.value !== saved?.editionYear &&
      saved?.dateState === "confirmed" &&
      saved.endsOn &&
      saved.startsOn?.startsWith(`${year.value}-`);
    value.rejectedEditionKeys ??= [];
    value.rejectedEditionKeys.push(target.editionKey);
    value[slot] = keepYear
      ? { ...target, fields: { year }, yearCorrectionOnly: true }
      : null;
    if (!keepYear && slot === "currentOrNextEdition") {
      value.currentAnnouncementOutcome = "unclear";
    }
  }
}

export function stageGeneralSlot(
  raw: Targets,
  correction: Record<string, unknown> | undefined,
  { group, entry }: Repair,
  ctx: ProposalValidationContext,
  failed: Map<string, FailedChange>,
): GroupIssue | undefined {
  const slot = group.target;
  if (
    slot === "event" ||
    correction?.decision !== "targets" ||
    !Object.hasOwn(correction, slot)
  ) {
    return { group, rule: "Return the requested Edition slot." };
  }
  const proposal = correction[slot];
  const previousKey = raw[slot]?.editionKey;
  const parsed = targetSchema.nullable().safeParse(proposal);
  if (!parsed.success) {
    return {
      group,
      rule: "Return a valid Edition slot with evidence, or null with an explanation.",
    };
  }
  const key = parsed.data?.editionKey;
  const fields = scopeGroups(
    ctx.input.effectiveScope ?? ctx.input.scope,
  ).filter((item) => item.owner === "general" && item.target === slot);
  if (
    Object.keys(parsed.data?.fields ?? {}).some(
      (field) => !fields.some((item) => item.field === field),
    )
  ) {
    return {
      group,
      rule: "Return only the fields assigned to this Edition slot.",
    };
  }
  const check = selectionCheck[slot];
  const matches = (item: unknown) => {
    const field = record(item)?.field;
    return field === check || field === slot;
  };
  const checks = assignedChecksSchema([check]).safeParse(
    Array.isArray(correction.checks)
      ? correction.checks.filter(
          (item: unknown) => record(item)?.check === check,
        )
      : [],
  );
  const questions = generalQuestionsSchema.safeParse(
    Array.isArray(correction.unresolved)
      ? correction.unresolved.filter(matches)
      : [],
  );
  if (!checks.success || !questions.success) {
    return {
      group,
      rule: "Return a valid selection check and any open question for this Edition slot.",
    };
  }
  entry.revision = proposal;
  if (proposal === null) {
    entry.omissionReason = checks.data[0]?.explanation;
    if (!entry.omissionReason) {
      return {
        group,
        rule: `Explain the empty slot in the ${check} check.`,
      };
    }
  }
  const [referenceError] = invalidProposalReferences(
    "general",
    { proposal, checks: checks.data },
    ctx.corpus,
  );
  if (referenceError) {
    return { group, rule: referenceError.message };
  }
  const outcome = announcementOutcomeSchema.safeParse(
    slot === "currentOrNextEdition"
      ? correction.currentAnnouncementOutcome
      : raw.currentAnnouncementOutcome,
  );
  if (!outcome.success) {
    return {
      group,
      rule: "Return an assigned currentAnnouncementOutcome value.",
    };
  }
  if (key !== previousKey) {
    for (const field of fields) {
      failed.delete(field.path);
    }
  }
  raw[slot] = parsed.data;
  raw.currentAnnouncementOutcome = outcome.data;
  raw.checks = [
    ...raw.checks.filter((item) => item.check !== check),
    ...checks.data,
  ];
  raw.unresolved = [
    ...raw.unresolved.filter((item) => !matches(item)),
    ...questions.data,
  ];
}

export function dropGeneralSlot(
  raw: Targets,
  group: ProposalGroup,
  rule: string,
) {
  const slot = group.target;
  if (slot === "event") {
    throw new Error("An Edition selection must target an Edition slot");
  }
  if (!Array.isArray(raw.checks) || !Array.isArray(raw.unresolved)) {
    return;
  }
  raw[slot] = null;
  if (slot === "currentOrNextEdition") {
    raw.currentAnnouncementOutcome = "unclear";
  }
  raw.checks = raw.checks.filter(({ check }) => check !== group.check);
  raw.unresolved = raw.unresolved.filter(
    ({ field }) => field !== group.check && field !== slot,
  );
  raw.unresolved.push({
    field: group.check ?? slot,
    message: rule,
  });
}
