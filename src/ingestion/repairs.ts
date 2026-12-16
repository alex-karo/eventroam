import {
  evidencePacket,
  topics,
  type Evidence,
  type FrozenCorpus,
} from "./evidence/contracts";
import {
  MAX_GROUP_RETURNS,
  assignedGroups,
  atPath,
  record,
  questionMatchesGroup,
  scopeGroups,
  setPath,
  type GroupOwner,
  type ProposalGroup,
  type ReturnRequest,
} from "./groups";
import { editionSlotNames, type ResearchError } from "./research/contracts";
import { validateClassificationReply } from "./roles/classification/validate";
import {
  keepsChanges,
  proposedFacts,
  retainedChange,
} from "./roles/failed-changes";
import {
  announcementOutcomeSchema,
  targetSchema,
  type GeneralOutput,
  type Targets,
  type ValidatedTargets,
} from "./roles/general/contracts";
import { validateGeneral } from "./roles/general/validate-targets";
import {
  requireFixedGeneralTargets,
  generalSelectionGroups,
  validateGeneralGroups,
  validateGeneralReply,
} from "./roles/general/validate";
import type { RoleProposal, RoleValidation } from "./roles/invoke";
import {
  checksSchema,
  questionsSchema,
  type CheckFinding,
} from "./roles/contracts";
import { validateLinksReply } from "./roles/links/validate";
import {
  materializeLocationReply,
  validateLocationGroups,
} from "./roles/location/group-validation";
import { locationTextFields } from "./roles/location/contracts";
import {
  groupDiagnostic,
  invalidProposalReferences,
  failProposal,
  RepairFailure,
  replyReferences,
  type GroupIssue,
  type GroupValidationInput,
  type ProposalValidationContext,
} from "./roles/proposal-validation";
import { normalizeRoleWire } from "./roles/wire";
import {
  validateRoleSemantics,
  type SemanticRuntime,
} from "./roles/semantic-validation";
import type { SpecialistContext } from "./roles/options";
import {
  failedTicketPrices,
  filterRepeatedTicketPrices,
  mergeApprovedTickets,
  validateTicketsReply,
} from "./roles/tickets/validate";
import type { StageResult, PlanDiagnostics } from "./stage";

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

export type RepairRecord = {
  path: string;
  owner: GroupOwner;
  target: { eventId: string | null; editionKey?: string };
  trigger: "validation" | "editor";
  note: string;
  /** The validator checked the proposal without calling its owner. */
  returned?: false;
  original: unknown;
  revision?: unknown;
  retained?: true;
  omissionReason?: string;
  evidence?: Evidence[];
  decision?: {
    path: string;
    decision: "approve" | "reject" | "return";
    note: string;
  };
  failure?: ResearchError;
};

function ownGroups(groups: readonly ProposalGroup[], owner: GroupOwner) {
  return groups.filter((group) => group.owner === owner);
}

function checkedGeneralTargets(raw: unknown): Targets {
  // The merge checks the role schema before it saves the reply.
  const output = raw as GeneralOutput | undefined;
  if (output?.decision !== "targets") {
    throw new Error("Missing validated General targets");
  }
  return output;
}

function affectedGroups(
  owner: GroupOwner,
  groups: ProposalGroup[],
  requested: Set<string>,
  issues: GroupIssue[],
) {
  const only = requested.difference(
    new Set(issues.map(({ group }) => group.path)),
  );
  const affected = new Set(only);
  if (owner === "general") {
    for (const group of groups) {
      const { target, field } = group;
      if (
        (field === "dates" && only.has(`${target}.fields.scheduleStatus`)) ||
        (field === "scheduleStatus" && only.has(`${target}.fields.dates`))
      ) {
        affected.add(group.path);
      }
    }
  }
  return affected;
}

function generalSemanticGroups(
  groups: ProposalGroup[],
  issues: GroupIssue[],
  requests?: ReturnRequest[],
) {
  const failedSlots = new Set(
    issues
      .filter(({ group }) => group.field === "selection")
      .map(({ group }) => group.target),
  );
  const eligible = groups.filter(({ target }) => !failedSlots.has(target));
  if (!requests) {
    return eligible;
  }
  const revisedSlots = new Set(
    requests
      .filter(({ group }) => group.field === "selection")
      .map(({ group }) => group.target),
  );
  const affected = affectedGroups(
    "general",
    groups,
    new Set(requests.map(({ group }) => group.path)),
    issues,
  );
  return eligible.filter(
    ({ path, target }) => revisedSlots.has(target) || affected.has(path),
  );
}

function slotDiagnostics(
  correction: Record<string, unknown>,
  groups: ProposalGroup[],
  editionKey: string | undefined,
) {
  const keys = new Set<unknown>(groups.map(({ check }) => check));
  const checks = checksSchema.safeParse(
    Array.isArray(correction.checks)
      ? correction.checks.filter((item: unknown) =>
          keys.has(record(item)?.check),
        )
      : [],
  );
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
    Array.isArray(correction.unresolved)
      ? correction.unresolved.filter((item: unknown) =>
          matches(item, editionKey),
        )
      : [],
  );
  if (
    checks.success &&
    questions.success &&
    new Set(checks.data.map(({ check }) => check)).size === checks.data.length
  ) {
    return { checks: checks.data, questions: questions.data, keys, matches };
  }
}

function revisionDiagnostics(
  owner: GroupOwner,
  reply: Record<string, unknown> | undefined,
  group: ProposalGroup,
  editionKey: string | undefined,
) {
  // Location keeps checks and open questions inside its slot value.
  if (owner === "location") {
    return { rawFindings: [], rawQuestions: [] };
  }
  const rawFindings = Array.isArray(reply?.checks)
    ? reply.checks.filter((check) => record(check)?.check === group.path)
    : [];
  const rawQuestions = Array.isArray(reply?.unresolved)
    ? reply.unresolved.filter((item) => {
        const question = record(item);
        return question && questionMatchesGroup(question, group, editionKey);
      })
    : [];
  return { rawFindings, rawQuestions };
}

export class ProposalRepairs {
  private failed = new Map<
    string,
    {
      history: Map<string, string>;
      retained: unknown;
      ticketPrices: Set<string>;
    }
  >();
  readonly records: RepairRecord[] = [];

  constructor(private readonly semantics: SemanticRuntime) {}

  get returnedPaths() {
    return new Set(
      this.records
        .filter(({ returned }) => returned !== false)
        .map(({ path }) => path),
    );
  }

  get rejectedPaths() {
    const latest = new Map(this.records.map((entry) => [entry.path, entry]));
    return new Set(
      Array.from(latest.values())
        .filter((entry) => entry.decision?.decision === "reject")
        .map((entry) => entry.path),
    );
  }

  clear() {
    this.failed.clear();
  }

  forGeneral(context: RepairContext) {
    type Selection = StageResult<ValidatedTargets & PlanDiagnostics> | null;
    let targets: Selection = null;
    const validate = this.validateGeneral.bind(this, context);
    return {
      get targets() {
        return targets;
      },
      async *validate(reply, signal, options) {
        targets = yield* validate(
          reply,
          signal,
          options?.fixed,
          options?.roundsUsed,
        );
        return { output: reply.raw };
      },
    } satisfies RoleValidation & { targets: Selection };
  }

  private async *validateGeneral(
    context: RepairContext,
    reply: RoleProposal,
    signal: AbortSignal,
    fixed?: true,
    roundsUsed = 0,
  ): AsyncGenerator<
    unknown,
    StageResult<ValidatedTargets & PlanDiagnostics>,
    unknown
  > {
    const ctx = { ...context, targets: null };
    const raw = reply.raw as GeneralOutput | undefined;
    const scope = ctx.input.effectiveScope ?? ctx.input.scope;
    const referenceIssues =
      raw?.decision === "targets"
        ? this.dropInvalidGroupReferences(
            "general",
            reply,
            ctx,
            [
              ...ownGroups(assignedGroups(scope, raw), "general"),
              ...generalSelectionGroups(scope),
            ],
            roundsUsed > 0,
          )
        : [];
    const { targets, groups, issues } = await this.checkGeneral(
      reply,
      ctx,
      signal,
      fixed,
      { issues: referenceIssues },
    );
    if (targets.status !== "continue" || !issues.length) {
      return targets;
    }
    const targetContext = { ...ctx, targets: targets.value };
    if (fixed) {
      this.rejectWithoutReturn(reply, issues, targetContext);
    } else {
      yield* this.rounds(
        "general",
        reply,
        this.validationRequests(issues),
        groups,
        targetContext,
        signal,
        roundsUsed,
      );
    }
    const result = validateGeneral(checkedGeneralTargets(reply.raw), ctx);
    if (result.status === "continue") {
      this.applyRejectedScheduleGroups(result.value, ctx);
    }
    return result;
  }

  private applyRejectedScheduleGroups(
    value: ValidatedTargets,
    { input, savedEvent }: RepairContext,
  ) {
    const rejectedPaths = this.rejectedPaths;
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
        !dates &&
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

  private async checkGeneral(
    reply: RoleProposal,
    ctx: ProposalValidationContext,
    signal: AbortSignal,
    fixed: true | undefined,
    {
      issues: pending,
      repair,
    }: {
      issues: GroupIssue[];
      repair?: { requests: ReturnRequest[]; input: unknown };
    },
  ) {
    const { targets, groups, issues, output, raw } = validateGeneralReply(
      reply,
      ctx,
      repair ? this.returnedPaths : undefined,
    );
    if (output) {
      reply.raw = issues.length ? raw : output;
    }
    if (targets.status !== "continue" || output?.decision !== "targets") {
      return { targets, groups, issues };
    }
    const targetContext = { ...ctx, targets: targets.value };
    if (fixed && issues.length) {
      this.rejectWithoutReturn(reply, issues, targetContext);
      throw new RepairFailure(groupDiagnostic(issues[0]));
    }
    const scope = ctx.input.effectiveScope ?? ctx.input.scope;
    const selections = generalSelectionGroups(scope);
    const localIssues = [...issues, ...pending];
    const selected = generalSemanticGroups(
      [...selections, ...groups],
      localIssues,
      repair?.requests,
    );
    const semanticIssues = await this.checkSemantics(
      "general",
      { ...reply, raw: output },
      selected,
      targetContext,
      localIssues,
      signal,
      repair?.input,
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

  private dropInvalidGroupReferences(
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
      if (group.field === "selection") {
        this.dropGeneralSlot(checkedGeneralTargets(raw), group, error.message);
        continue;
      }
      this.dropGroup(raw, group);
      if (checkKey && checks.length) {
        this.mergeFinding(raw, checkKey, undefined);
      }
    }
    if (issues.length) {
      reply.raw = raw;
    }
    return issues;
  }

  private stageGeneralSlot(
    raw: Targets,
    correction: Record<string, unknown> | undefined,
    group: ProposalGroup,
    entry: RepairRecord,
    groups: ProposalGroup[],
    ctx: ProposalValidationContext,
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
    const fields = groups.filter((item) => item.target === slot);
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
    const diagnostics = slotDiagnostics(correction, [group, ...fields], key);
    if (!diagnostics) {
      return {
        group,
        rule: "Return valid checks and open questions for this Edition slot.",
      };
    }
    const { checks, questions, keys, matches } = diagnostics;
    entry.revision = proposal;
    if (proposal === null) {
      entry.omissionReason = checks.find(
        ({ check }) => check === group.check,
      )?.explanation;
      if (!entry.omissionReason) {
        return {
          group,
          rule: `Explain the empty slot in the ${group.check} check.`,
        };
      }
    }
    const [referenceError] = invalidProposalReferences(
      "general",
      { proposal, checks },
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
        this.failed.delete(field.path);
      }
    }
    raw[slot] = parsed.data;
    raw.currentAnnouncementOutcome = outcome.data;
    raw.checks = [
      ...raw.checks.filter(({ check }) => !keys.has(check)),
      ...checks,
    ];
    raw.unresolved = [
      ...raw.unresolved.filter((item) => !matches(item, previousKey)),
      ...questions,
    ];
  }

  forSpecialist(
    owner: Exclude<GroupOwner, "general">,
    context: TargetedRepairContext,
  ): RoleValidation {
    const groups = ownGroups(context.groups, owner);
    return {
      validate: this.validateSpecialist.bind(this, owner, context, groups),
    };
  }

  private async *validateSpecialist(
    owner: Exclude<GroupOwner, "general">,
    context: TargetedRepairContext,
    groups: ProposalGroup[],
    reply: RoleProposal,
    signal: AbortSignal,
    {
      location,
      fixed,
      roundsUsed,
    }: Parameters<RoleValidation["validate"]>[2] = {},
  ) {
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
    const references = this.dropInvalidGroupReferences(
      owner,
      reply,
      ctx,
      groups,
    );
    const { parsed, issues } = validators[owner]({ reply, groups, ctx });
    if (fixed && issues.length) {
      this.rejectWithoutReturn(reply, issues, ctx);
      throw new RepairFailure(groupDiagnostic(issues[0]));
    }
    const responseFailed =
      references.length > 0 || issues.length > 0 || !parsed.success;
    if (!issues.length && parsed.success) {
      reply.raw = parsed.data;
    }
    const semanticIssues = await this.checkSemantics(
      owner,
      reply,
      groups,
      ctx,
      [...references, ...issues],
      signal,
    );
    if (fixed) {
      this.rejectWithoutReturn(reply, [...references, ...semanticIssues], ctx);
    } else {
      yield* this.rounds(
        owner,
        reply,
        this.validationRequests([...references, ...issues, ...semanticIssues]),
        groups,
        ctx,
        signal,
        roundsUsed,
      );
    }
    return {
      output: location
        ? materializeLocationReply(reply.raw, location, this.returnedPaths)
        : reply.raw,
      ...(responseFailed && { responseFailed: true as const }),
    };
  }

  private validationRequests(issues: GroupIssue[]): ReturnRequest[] {
    const rejectedSlots = new Set(
      issues
        .filter(({ group }) => group.field === "selection")
        .map(({ group }) => group.target),
    );
    const grouped = Map.groupBy(
      issues.filter(
        ({ group }) =>
          group.field === "selection" || !rejectedSlots.has(group.target),
      ),
      ({ group }) => group.path,
    );
    return Array.from(grouped.values(), (groupIssues) => ({
      group: groupIssues[0].group,
      note: [...new Set(groupIssues.map(({ rule }) => rule))].join("\n"),
    }));
  }

  private async checkSemantics(
    owner: GroupOwner,
    reply: RoleProposal,
    groups: ProposalGroup[],
    ctx: ProposalValidationContext,
    localIssues: GroupIssue[],
    signal: AbortSignal,
    repairInput?: unknown,
  ) {
    const facts = (group: ProposalGroup) =>
      proposedFacts(
        group,
        reply.raw,
        this.finding(reply.raw, group.check ?? group.path),
      );
    const repeated: GroupIssue[] = [];
    const selected = groups.filter((group) => {
      if (localIssues.some((issue) => issue.group.path === group.path)) {
        return false;
      }
      const previous = this.failed.get(group.path);
      if (!previous) {
        return true;
      }
      const reason = previous.history.get(facts(group));
      if (reason) {
        repeated.push({
          group,
          kind: "repeat",
          rule: "Repeated facts. Earlier validation feedback: " + reason,
        });
        return false;
      }
      if (
        group.field !== "tickets" &&
        previous.retained &&
        !keepsChanges(group, previous.retained, reply.raw, ctx)
      ) {
        repeated.push({
          group,
          rule: "The revision changed or dropped approved data. Copy the approved proposal fields exactly and correct only the disputed part.",
        });
        return false;
      }
      return true;
    });
    const ticketGroup = selected.find(({ field }) => field === "tickets");
    const approvedTickets =
      ticketGroup && this.failed.get(ticketGroup.path)?.retained;
    const issues = await validateRoleSemantics(
      owner,
      { reply, groups: selected, ctx, approvedTickets },
      this.semantics,
      signal,
      repairInput,
    );
    const failed = Map.groupBy(issues, ({ group }) => group.path);
    for (const group of selected) {
      const path = group.path;
      const failures = failed.get(path);
      if (!failures) {
        this.failed.delete(path);
        continue;
      }
      this.saveRejection(group, reply.raw, ctx, facts(group), failures);
    }
    return [...issues, ...repeated];
  }

  private saveRejection(
    group: ProposalGroup,
    raw: unknown,
    ctx: ProposalValidationContext,
    facts: string,
    failures: GroupIssue[],
  ) {
    const previous = this.failed.get(group.path);
    const history = previous?.history ?? new Map<string, string>();
    const ticketPrices = previous?.ticketPrices ?? new Set<string>();
    history.set(facts, failures.map((issue) => issue.rule).join("\n"));
    if (group.field === "tickets") {
      const ruleIds = new Set(
        failures.flatMap(({ ruleId }) => (ruleId ? [ruleId] : [])),
      );
      for (const price of failedTicketPrices(
        atPath(raw, group.rawPath),
        ruleIds,
      )) {
        ticketPrices.add(price);
      }
    }
    this.failed.set(group.path, {
      history,
      retained: retainedChange(group, raw, failures, ctx, previous?.retained),
      ticketPrices,
    });
  }

  private settleFailure(
    raw: unknown,
    group: ProposalGroup,
    entry: RepairRecord,
    rule: string,
  ) {
    entry.failure = groupDiagnostic({ group, rule });
    const retained = this.failed.get(group.path)?.retained;
    if (group.field === "tickets") {
      const finding = this.finding(raw, group.path);
      if (finding) {
        finding.finding = "unfinished";
        finding.explanation = retained
          ? "Kept the supported ticket details. Some proposed prices or terms did not pass validation."
          : "No proposed ticket block passed validation.";
      }
    }
    if (retained) {
      setPath(raw, group.rawPath, retained);
      entry.retained = true;
      return;
    }
    if (group.field === "selection") {
      this.dropGeneralSlot(checkedGeneralTargets(raw), group, rule);
    } else {
      this.dropGroup(raw, group);
    }
    entry.decision = { path: group.path, decision: "reject", note: rule };
  }

  private dropGeneralSlot(raw: Targets, group: ProposalGroup, rule: string) {
    const slot = group.target;
    if (slot === "event") {
      throw new Error("An Edition selection must target an Edition slot");
    }
    if (!Array.isArray(raw.checks) || !Array.isArray(raw.unresolved)) {
      return;
    }
    const key = raw[slot]?.editionKey;
    raw[slot] = null;
    if (slot === "currentOrNextEdition") {
      raw.currentAnnouncementOutcome = "unclear";
    }
    const prefix = slot + ".";
    raw.checks = raw.checks.filter(
      ({ check }) => check !== group.check && !check.startsWith(prefix),
    );
    raw.unresolved = raw.unresolved.filter(
      ({ field, editionKey }) =>
        (!key || editionKey !== key) &&
        field !== group.check &&
        field !== slot &&
        !field?.startsWith(prefix),
    );
    raw.unresolved.push({
      field: group.check ?? slot,
      message: rule,
    });
  }

  private rejectWithoutReturn(
    reply: RoleProposal,
    issues: GroupIssue[],
    ctx: ProposalValidationContext,
  ) {
    for (const request of this.validationRequests(issues)) {
      const entry = this.repairRecord(request, ctx, reply.raw);
      entry.returned = false;
      this.settleFailure(reply.raw, request.group, entry, request.note);
      this.records.push(entry);
    }
  }

  private repairRecord(
    { group, note }: ReturnRequest,
    ctx: ProposalValidationContext,
    raw: unknown,
  ): RepairRecord {
    const { owner, path, target: slot } = group;
    const previous = this.records.findLast((entry) => entry.path === path);
    return {
      owner,
      path,
      target: {
        eventId: ctx.savedEvent?.id ?? null,
        ...(slot !== "event" && {
          editionKey: ctx.targets?.[slot]?.editionKey,
        }),
      },
      trigger: "validation",
      note,
      original:
        atPath(raw, group.rawPath) ??
        (previous?.failure ? previous.revision : null) ??
        null,
    };
  }

  private async *rounds(
    owner: GroupOwner,
    reply: RoleProposal,
    requests: ReturnRequest[],
    groups: ProposalGroup[],
    ctx: ProposalValidationContext,
    signal: AbortSignal,
    round = 0,
  ): AsyncGenerator<unknown, void, unknown> {
    let pending = requests;
    while (pending.length) {
      round += 1;
      const issues = yield* this.reviseGroups(
        owner,
        reply,
        pending,
        groups,
        ctx,
        signal,
      );
      const requested = new Set(pending.map(({ group }) => group.path));
      pending = this.validationRequests(issues)
        .filter(({ group, note }) => {
          const issue = issues.find((item) => item.group.path === group.path)!;
          if (
            (issue.kind !== "repeat" || group.field === "selection") &&
            round < MAX_GROUP_RETURNS
          ) {
            return true;
          }
          let entry = this.records.findLast(({ path }) => path === group.path);
          if (!entry || (owner === "general" && !requested.has(group.path))) {
            entry = this.repairRecord({ group, note }, ctx, reply.raw);
            entry.returned = false;
            this.records.push(entry);
          } else if (!entry.failure) {
            throw new RepairFailure(groupDiagnostic(issue));
          }
          this.settleFailure(reply.raw, group, entry, note);
          return false;
        })
        .map((request) => {
          const firstNote = requests.find(
            ({ group }) => group.path === request.group.path,
          )?.note;
          if (!firstNote) {
            return request;
          }
          const notes = `${firstNote}\n${request.note}`.split("\n");
          return {
            ...request,
            note: [...new Set(notes)].join("\n"),
          };
        });
      if (owner === "general") {
        ctx.targets = checkedGeneralTargets(reply.raw);
        groups = ownGroups(
          assignedGroups(
            ctx.input.effectiveScope ?? ctx.input.scope,
            ctx.targets,
          ),
          owner,
        );
      }
    }
  }

  private async *reviseGroups(
    owner: GroupOwner,
    original: RoleProposal,
    requests: ReturnRequest[],
    groups: ProposalGroup[],
    ctx: ProposalValidationContext,
    signal: AbortSignal,
  ) {
    const records = requests.map((request) =>
      this.repairRecord(request, ctx, original.raw),
    );
    this.records.push(...records);
    try {
      signal.throwIfAborted();
      const citedTicketIds =
        owner === "tickets"
          ? new Set(
              records.flatMap(({ original: change }) =>
                replyReferences(change, "evidenceIds"),
              ),
            )
          : undefined;
      const repairInput = {
        instructions: [
          "Use the normal role response format. Update only the assigned fields and their checks. To withdraw a change, leave its value empty and explain why in its check or in an open question with the exact field path.",
          ...(owner === "location"
            ? [
                "Return the requested Location slot with any applicable keep actions and open questions. Copy the set or clear text actions from approved fields. You can revise keep actions.",
              ]
            : []),
          ...(requests.some(({ group }) => group.field === "selection")
            ? [
                "A requested Edition slot includes its assigned General fields and checks. When you select an Edition, include the supported changes for its assigned fields. An Edition key does not set the programme year.",
              ]
            : []),
        ].join(" "),
        assignment: requests.map(({ group }) => ({
          path: group.path,
          field: group.rawPath,
          required: group.required ?? true,
          ...(group.instruction === undefined
            ? {}
            : { instruction: group.instruction }),
        })),
        groups: records.map(({ path, note, original }) => {
          const approved =
            (owner === "tickets" || owner === "location") &&
            this.failed.get(path)?.retained;
          return {
            path,
            note,
            original,
            ...(approved ? { approved } : {}),
          };
        }),
        ...(citedTicketIds && {
          currentDate: ctx.currentDate,
          priceInstructions:
            "Use the price table, buyer eligibility and seller cutoff for this date. Cite both the offer and the applicable sale period when the seller gives a cutoff. Return only new or corrected offers and any previously unapproved base price. Use [] for variants or null for basePrice when that part has no changes. The validator keeps the approved offers and base price.",
          citedPassages: evidencePacket(
            {
              ...ctx.corpus,
              evidence: ctx.corpus.evidence.filter(({ id }) =>
                citedTicketIds.has(id),
              ),
            },
            topics,
          ).evidence,
        }),
      };
      const revision: unknown = yield repairInput;
      signal.throwIfAborted();
      if (!record(revision)) {
        return requests.map<GroupIssue>(({ group }, index) => {
          const issue = {
            group,
            rule: "Return a JSON object in the role response format.",
          };
          records[index].failure = groupDiagnostic(issue);
          return issue;
        });
      }
      return await this.mergeRevision(
        owner,
        original,
        revision,
        requests,
        groups,
        records,
        ctx,
        signal,
        repairInput,
      );
    } catch (error) {
      if (error instanceof RepairFailure) {
        for (const entry of records) {
          entry.failure = error.diagnostic;
        }
      } else if (signal.aborted) {
        for (const entry of records) {
          entry.failure = {
            code: "workflow_failed",
            stage: "workflow",
            message: "Repair cancelled",
          };
        }
      }
      throw error;
    }
  }

  private async mergeRevision(
    owner: GroupOwner,
    original: RoleProposal,
    revision: unknown,
    requests: ReturnRequest[],
    groups: ProposalGroup[],
    records: RepairRecord[],
    ctx: ProposalValidationContext,
    signal: AbortSignal,
    repairInput: unknown,
  ) {
    if (requests.some(({ group }) => group.field === "selection")) {
      return this.mergeGeneralRevision(
        original,
        revision,
        requests,
        records,
        ctx,
        signal,
        repairInput,
      );
    }
    const validation = { groups, ctx, returnedPaths: this.returnedPaths };
    const only = new Set(requests.map(({ group }) => group.path));
    const merged = structuredClone(original.raw);
    const { patches, issues } = this.stageRevision(
      owner,
      normalizeRoleWire(owner, revision),
      merged,
      requests,
      records,
      ctx.corpus,
    );
    if (owner === "tickets") {
      for (const patch of patches) {
        this.applyTicketRevision(merged, patch, ctx.corpus, issues);
      }
    }
    let candidate = this.validateMergedRevision(
      owner,
      {
        ...validation,
        reply: {
          schema: original.schema,
          raw: normalizeRoleWire(owner, merged),
        },
      },
      only,
      issues,
    );
    if (owner !== "location") {
      for (const { group, entry, finding, questions } of patches) {
        if (!issues.some((issue) => issue.group.path === group.path)) {
          this.mergeFinding(candidate, group.path, finding);
          this.mergeQuestions(
            candidate,
            group,
            entry.target.editionKey,
            questions,
          );
        }
      }
      const withDiagnostics = original.schema.safeParse(candidate);
      if (!withDiagnostics.success) {
        failProposal(
          `${owner}: invalid repair diagnostics`,
          requests[0].group.path,
        );
      }
      candidate = withDiagnostics.data;
    }
    const affected = affectedGroups(owner, groups, only, issues);
    const semanticIssues = await this.checkSemantics(
      owner,
      { ...original, raw: candidate },
      groups.filter(({ path }) => affected.has(path)),
      ctx,
      issues,
      signal,
      repairInput,
    );
    for (const { group } of semanticIssues) {
      this.dropGroup(candidate, group);
    }
    issues.push(...semanticIssues);
    original.raw = semanticIssues.length
      ? this.validateMergedRevision(
          owner,
          { ...validation, reply: { schema: original.schema, raw: candidate } },
          affected,
          issues,
        )
      : candidate;
    for (const entry of records) {
      const issue = issues.find(({ group }) => group.path === entry.path);
      if (issue) {
        entry.failure = groupDiagnostic(issue);
      }
    }
    return issues;
  }

  private applyTicketRevision(
    merged: unknown,
    { group, entry }: { group: ProposalGroup; entry: RepairRecord },
    corpus: FrozenCorpus,
    issues: GroupIssue[],
  ) {
    const previous = this.failed.get(group.path);
    const change = mergeApprovedTickets(
      previous?.retained,
      entry.revision,
      corpus,
    );
    const filtered = filterRepeatedTicketPrices(
      change,
      previous?.ticketPrices,
      previous?.retained,
      entry.original,
    );
    if (filtered === null) {
      this.dropGroup(merged, group);
      issues.push({
        group,
        kind: "repeat",
        rule: "The revision repeats an offer price that failed the seller's sale-period check and contains no other correction.",
      });
      return;
    }
    setPath(merged, group.rawPath, filtered ?? change ?? undefined);
  }

  private async mergeGeneralRevision(
    original: RoleProposal,
    revision: unknown,
    requests: ReturnRequest[],
    records: RepairRecord[],
    ctx: ProposalValidationContext,
    signal: AbortSignal,
    input: unknown,
  ) {
    const correction = normalizeRoleWire("general", revision);
    const raw = structuredClone(checkedGeneralTargets(original.raw));
    const groups = ownGroups(
      scopeGroups(ctx.input.effectiveScope ?? ctx.input.scope),
      "general",
    );
    const fields: ReturnRequest[] = [];
    const fieldRecords: RepairRecord[] = [];
    const issues: GroupIssue[] = [];
    for (const [index, request] of requests.entries()) {
      if (request.group.field === "selection") {
        const issue = this.stageGeneralSlot(
          raw,
          record(correction),
          request.group,
          records[index],
          groups,
          ctx,
        );
        if (issue) {
          issues.push(issue);
        }
      } else {
        fields.push(request);
        fieldRecords.push(records[index]);
      }
    }
    const staged = this.stageRevision(
      "general",
      correction,
      raw,
      fields,
      fieldRecords,
      ctx.corpus,
    );
    issues.push(...staged.issues);
    for (const { group, entry, finding, questions } of staged.patches) {
      this.mergeFinding(raw, group.path, finding);
      this.mergeQuestions(raw, group, entry.target.editionKey, questions);
    }
    const merged = { ...original, raw };
    const checked = await this.checkGeneral(merged, ctx, signal, undefined, {
      issues,
      repair: { requests, input },
    });
    if (checked.targets.status !== "continue") {
      throw new RepairFailure(checked.targets.diagnostics.errors[0]);
    }
    original.raw = merged.raw;
    for (const entry of records) {
      const issue = checked.issues.find(
        ({ group }) => group.path === entry.path,
      );
      if (issue) {
        entry.failure = groupDiagnostic(issue);
      }
    }
    return checked.issues;
  }

  private stageRevision(
    owner: GroupOwner,
    revision: unknown,
    merged: unknown,
    requests: ReturnRequest[],
    records: RepairRecord[],
    corpus: FrozenCorpus,
  ) {
    const issues: GroupIssue[] = [];
    const patches: {
      group: ProposalGroup;
      entry: RepairRecord;
      finding: CheckFinding | undefined;
      questions: string[];
    }[] = [];
    const raw = record(revision);
    for (const [index, { group }] of requests.entries()) {
      const entry = records[index];
      const proposal = atPath(revision, group.rawPath) ?? null;
      const { rawFindings, rawQuestions } = revisionDiagnostics(
        owner,
        raw,
        group,
        entry.target.editionKey,
      );
      entry.revision = proposal;
      const referenceErrors = invalidProposalReferences(
        owner,
        { proposal, checks: rawFindings },
        corpus,
      );
      const sourceError = referenceErrors.find(
        ({ field }) => field === "sourceIds",
      );
      if (sourceError && owner !== "general") {
        throw new RepairFailure(sourceError);
      }
      const [referenceError] = referenceErrors;
      const findings = checksSchema.safeParse(rawFindings).data;
      const questions = questionsSchema.safeParse(rawQuestions).data;
      if (
        referenceError ||
        !findings ||
        findings.length > 1 ||
        !questions ||
        (owner === "location" && proposal === null)
      ) {
        issues.push({
          group,
          rule:
            referenceError?.message ?? `Invalid revision for ${group.path}.`,
        });
        continue;
      }
      const [finding] = findings;
      if (proposal === null) {
        const reason = finding?.explanation ?? questions[0]?.message;
        if (!reason) {
          issues.push({
            group,
            rule: `An omitted revision needs a reason for its exact group path: ${group.path}`,
          });
          continue;
        }
        entry.omissionReason = reason;
      }
      const support = new Set([
        ...replyReferences(proposal, "evidenceIds"),
        ...(finding?.evidenceIds ?? []),
      ]);
      entry.evidence = corpus.evidence.filter(({ id }) => support.has(id));
      setPath(merged, group.rawPath, proposal ?? undefined);
      patches.push({
        group,
        entry,
        finding,
        questions: questions.map(({ message }) => message),
      });
    }
    issues.forEach(({ group }) => this.dropGroup(merged, group));
    return { patches, issues };
  }

  private validateMergedRevision(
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
      this.dropGroup(validation.reply.raw, issue.group);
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

  private dropGroup(raw: unknown, group: ProposalGroup) {
    const reason = "The returned group did not pass validation";
    setPath(
      raw,
      group.rawPath,
      group.owner === "location"
        ? {
            fields: Object.fromEntries(
              locationTextFields.map((field) => [
                field,
                { action: "keep", reason },
              ]),
            ),
            coordinates: { action: "keep", reason },
            evidenceIds: [],
            unresolved: [],
          }
        : undefined,
    );
  }

  private finding(raw: unknown, path: string) {
    const checks = record(raw)?.checks;
    return Array.isArray(checks)
      ? checks.map(record).find((c) => c?.check === path)
      : undefined;
  }

  private mergeFinding(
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

  private mergeQuestions(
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
}
