import type { FrozenCorpus } from "../evidence/contracts";
import { atPath, record, setPath } from "../groups";
import type { ProposalRepairs, Repair, RepairRound } from "../repairs";
import { checkSemantics, dropGroup, type FailedChange } from "./failed-changes";
import {
  affectedGroups,
  checkGeneral,
  checkedGeneralTargets,
  stageGeneralSlot,
} from "./general/repairs";
import {
  groupReferenceIssue,
  RepairFailure,
  replyReferences,
  type GroupIssue,
} from "./proposal-validation";
import { applyTicketRevision } from "./tickets/validate";
import { validateMergedRevision } from "./validation";
import { normalizeRoleWire } from "./wire";

export async function mergeRevision(
  state: ProposalRepairs,
  round: RepairRound,
  revision: unknown,
  input: unknown,
) {
  const { owner, reply, groups, repairs, ctx, signal } = round;
  const { raw, issues, hasSelection } = stageRevision(
    state.failed,
    round,
    revision,
  );
  if (hasSelection) {
    const merged = { ...reply, raw };
    const checked = await checkGeneral(state, merged, ctx, signal, {
      issues,
      repairs,
      input,
    });
    if (checked.targets.status !== "continue") {
      throw new RepairFailure(checked.targets.diagnostics.errors[0]);
    }
    reply.raw = merged.raw;
    return checked.issues;
  }
  const validation = { groups, ctx, returnedPaths: state.returnedPaths };
  const only = new Set(repairs.map(({ entry }) => entry.path));
  const validate = (raw: unknown, paths: ReadonlySet<string>) =>
    validateMergedRevision(
      owner,
      { ...validation, reply: { schema: reply.schema, raw } },
      paths,
      issues,
    );
  const candidate = validate(raw, only);
  const affected =
    owner === "general"
      ? affectedGroups(groups, only, issues)
      : only.difference(new Set(issues.map(({ group }) => group.path)));
  const semanticIssues = await checkSemantics(
    owner,
    {
      reply: { ...reply, raw: candidate },
      groups: groups.filter(({ path }) => affected.has(path)),
      ctx,
      localIssues: issues,
    },
    state.failed,
    state.semantics,
    signal,
    input,
  );
  for (const { group } of semanticIssues) {
    dropGroup(candidate, group);
  }
  issues.push(...semanticIssues);
  reply.raw = semanticIssues.length ? validate(candidate, affected) : candidate;
  return issues;
}

function stageRevision(
  failed: Map<string, FailedChange>,
  { owner, reply, repairs, ctx }: RepairRound,
  revision: unknown,
) {
  const correction = record(normalizeRoleWire(owner, revision));
  const raw = structuredClone(reply.raw);
  const { slots = [], fields = [] } = Object.groupBy(repairs, ({ group }) =>
    group.field === "selection" ? "slots" : "fields",
  );
  const issues: GroupIssue[] = [];
  if (slots.length) {
    const targets = checkedGeneralTargets(raw);
    for (const slot of slots) {
      const issue = stageGeneralSlot(targets, correction, slot, ctx, failed);
      if (issue) {
        issues.push(issue);
      }
    }
  }
  for (const field of fields) {
    const result = stageField(
      raw,
      correction,
      field,
      ctx.corpus,
      failed.get(field.group.path),
      slots.length > 0,
    );
    if (result) {
      issues.push(result);
      dropGroup(raw, field.group);
    }
  }
  return { raw, issues, hasSelection: slots.length > 0 };
}

function stageField(
  merged: unknown,
  revision: Record<string, unknown> | undefined,
  repair: Repair,
  corpus: FrozenCorpus,
  previous: FailedChange | undefined,
  withSelection: boolean,
): GroupIssue | undefined {
  const { group, entry } = repair;
  const proposal = atPath(revision, group.rawPath) ?? null;
  entry.revision = proposal;
  if (proposal === null) {
    return {
      group,
      rule:
        group.owner === "location"
          ? `Invalid revision for ${group.path}.`
          : `Return the requested group ${group.path}. Use action "keep" with a reason to withdraw the change.`,
    };
  }
  // Ticket patches can transform the proposal before the merged reply is checked.
  if (group.owner === "tickets" || withSelection) {
    const issue = groupReferenceIssue(group, proposal, corpus);
    if (issue) {
      return issue;
    }
  }
  const patch = record(proposal);
  if (
    group.owner !== "location" &&
    patch?.action === "keep" &&
    typeof patch.reason === "string"
  ) {
    entry.omissionReason = patch.reason;
  }
  const support = new Set(replyReferences(proposal, "evidenceIds"));
  entry.evidence = corpus.evidence.filter(({ id }) => support.has(id));
  if (group.owner === "tickets") {
    return applyTicketRevision(merged, repair, corpus, previous);
  }
  setPath(merged, group.rawPath, proposal);
}
