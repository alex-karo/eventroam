import type { Evidence } from "./evidence/contracts";
import {
  MAX_GROUP_RETURNS,
  atPath,
  record,
  type GroupOwner,
  type ProposalGroup,
} from "./groups";
import type { ResearchError } from "./research/contracts";
import { repairInput } from "./roles/assignment";
import type { Targets } from "./roles/general/contracts";
import {
  restoreRetainedChange,
  type FailedChange,
} from "./roles/failed-changes";
import type { RoleProposal, RoleValidation } from "./roles/invoke";
import {
  groupDiagnostic,
  RepairFailure,
  validationRequests,
  type GroupIssue,
  type ProposalValidationContext,
} from "./roles/proposal-validation";
import { mergeRevision } from "./roles/revision";
import type { SemanticRuntime } from "./roles/semantic-validation";
import { discardGroup, revisionGroups } from "./roles/validation";

export type RepairRecord = {
  path: string;
  owner: GroupOwner;
  target: { eventId: string | null; editionKey?: string };
  trigger: "validation";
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
    decision: "reject";
    note: string;
  };
  failure?: ResearchError;
};

type ValidationRequest = ReturnType<typeof validationRequests>[number];

export type Repair = { group: ProposalGroup; entry: RepairRecord };
export type RepairRound = {
  owner: GroupOwner;
  reply: RoleProposal;
  groups: ProposalGroup[];
  repairs: Repair[];
  ctx: ProposalValidationContext;
  signal: AbortSignal;
};

export class ProposalRepairs {
  readonly failed = new Map<string, FailedChange>();
  readonly records: RepairRecord[] = [];
  private readonly activeRejections = new Map<string, RepairRecord["target"]>();

  constructor(readonly semantics: SemanticRuntime) {}

  get returnedPaths() {
    return new Set(
      this.records
        .filter(({ returned }) => returned !== false)
        .map(({ path }) => path),
    );
  }

  rejectedPaths(groups: readonly ProposalGroup[], targets: Targets) {
    return new Set(
      groups
        .filter(({ path, target }) => {
          const rejected = this.activeRejections.get(path);
          const editionKey =
            target === "event" ? undefined : targets[target]?.editionKey;
          return rejected && rejected.editionKey === editionKey;
        })
        .map(({ path }) => path),
    );
  }

  clearAcceptedRejections(
    groups: readonly ProposalGroup[],
    issues: GroupIssue[],
  ) {
    const disputed = new Set(issues.map(({ group }) => group.path));
    for (const { path } of groups) {
      if (!disputed.has(path)) {
        this.activeRejections.delete(path);
      }
    }
  }

  private settleFailure(
    raw: unknown,
    request: ValidationRequest,
    ctx: ProposalValidationContext,
    entry?: RepairRecord,
  ) {
    const { group, note: rule } = request;
    if (!entry) {
      entry = this.repairRecord(request, ctx, raw);
      entry.returned = false;
      this.records.push(entry);
    }
    entry.failure = groupDiagnostic({ group, rule });
    const retained = this.failed.get(group.path)?.retained;
    if (restoreRetainedChange(raw, group, retained)) {
      entry.retained = true;
      this.activeRejections.delete(group.path);
      return;
    }
    discardGroup(raw, group, rule);
    entry.decision = { path: group.path, decision: "reject", note: rule };
    this.activeRejections.set(group.path, entry.target);
  }

  rejectWithoutReturn(
    reply: RoleProposal,
    issues: GroupIssue[],
    ctx: ProposalValidationContext,
  ) {
    for (const request of validationRequests(issues)) {
      this.settleFailure(reply.raw, request, ctx);
    }
  }

  private repairRecord(
    { group, note }: ValidationRequest,
    ctx: ProposalValidationContext,
    raw: unknown,
  ): RepairRecord {
    const { owner, path, target: slot } = group;
    const previous = this.records.findLast((entry) => entry.path === path);
    const rawKey = owner === "general" && atPath(raw, `${slot}.editionKey`);
    return {
      owner,
      path,
      target: {
        eventId: ctx.savedEvent?.id ?? null,
        ...(slot !== "event" && {
          editionKey:
            typeof rawKey === "string"
              ? rawKey
              : ctx.targets?.[slot]?.editionKey,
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

  async *rounds(
    owner: GroupOwner,
    reply: RoleProposal,
    initialIssues: GroupIssue[],
    groups: ProposalGroup[],
    ctx: ProposalValidationContext,
    signal: AbortSignal,
    { fixed, roundsUsed = 0 }: Parameters<RoleValidation["validate"]>[2] = {},
  ): AsyncGenerator<unknown, void, unknown> {
    if (fixed) {
      this.rejectWithoutReturn(reply, initialIssues, ctx);
      return;
    }
    let round = roundsUsed;
    const requests = validationRequests(initialIssues);
    const initialNotes = new Map(
      requests.map(({ group, note }) => [group.path, note]),
    );
    let pending = requests;
    while (pending.length) {
      round += 1;
      const repairs = pending.map((request) => ({
        group: request.group,
        entry: this.repairRecord(request, ctx, reply.raw),
      }));
      const issues = yield* this.reviseGroups({
        owner,
        reply,
        groups,
        repairs,
        ctx,
        signal,
      });
      pending = [];
      for (const request of validationRequests(issues)) {
        const { group, note, repeat } = request;
        if (round >= MAX_GROUP_RETURNS || repeat) {
          const repair = repairs.find(({ entry }) => entry.path === group.path);
          this.settleFailure(reply.raw, request, ctx, repair?.entry);
          continue;
        }
        const firstNote = initialNotes.get(group.path);
        const notes = firstNote
          ? [...new Set((firstNote + "\n" + note).split("\n"))].join("\n")
          : note;
        pending.push({ ...request, note: notes });
      }
      if (pending.length) {
        groups = revisionGroups(owner, reply.raw, ctx, groups);
      }
    }
  }

  private async *reviseGroups(
    round: RepairRound,
  ): AsyncGenerator<unknown, GroupIssue[], unknown> {
    const { repairs, signal } = round;
    this.records.push(...repairs.map(({ entry }) => entry));
    try {
      signal.throwIfAborted();
      const input = repairInput(round, this.failed);
      const revision = yield input;
      signal.throwIfAborted();
      const issues = record(revision)
        ? await mergeRevision(this, round, revision, input)
        : repairs.map(({ group }) => ({
            group,
            rule: "Return a JSON object in the role response format.",
          }));
      for (const { entry } of repairs) {
        const issue = issues.find(({ group }) => group.path === entry.path);
        if (issue) {
          entry.failure = groupDiagnostic(issue);
        } else {
          this.activeRejections.delete(entry.path);
        }
      }
      return issues;
    } catch (error) {
      if (error instanceof RepairFailure || signal.aborted) {
        for (const { entry } of repairs) {
          entry.failure =
            error instanceof RepairFailure
              ? error.diagnostic
              : {
                  code: "workflow_failed",
                  stage: "workflow",
                  message: "Repair cancelled",
                };
        }
      }
      throw error;
    }
  }
}
