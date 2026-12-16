import type { Evidence } from "./evidence/contracts";
import {
  MAX_GROUP_RETURNS,
  atPath,
  record,
  type GroupOwner,
  type ProposalGroup,
  type ReturnRequest,
} from "./groups";
import type { ResearchError } from "./research/contracts";
import { repairInput } from "./roles/assignment";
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

  constructor(readonly semantics: SemanticRuntime) {}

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

  private settleFailure(
    raw: unknown,
    request: ReturnRequest,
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
      return;
    }
    discardGroup(raw, group, rule);
    entry.decision = { path: group.path, decision: "reject", note: rule };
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
    let pending: ReturnRequest[] = requests;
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
        pending.push({ group, note: notes });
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
