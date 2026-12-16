import type { FrozenCorpus } from "../evidence/contracts";
import { atPath, record, setPath } from "../groups";
import type { ProposalRepairs, Repair, RepairRound } from "../repairs";
import type { CheckFinding } from "./contracts";
import { checkSemantics, dropGroup, type FailedChange } from "./failed-changes";
import {
  affectedGroups,
  checkGeneral,
  checkedGeneralTargets,
  stageGeneralSlot,
} from "./general/repairs";
import {
  failProposal,
  invalidProposalReferences,
  mergeFinding,
  mergeQuestions,
  RepairFailure,
  replyReferences,
  revisionDiagnostics,
  type GroupIssue,
} from "./proposal-validation";
import { applyTicketRevision } from "./tickets/validate";
import { validateMergedRevision } from "./validation";
import { normalizeRoleWire } from "./wire";

type FieldPatch = Repair & {
  finding: CheckFinding | undefined;
  questions: string[];
};

export async function mergeRevision(
  state: ProposalRepairs,
  round: RepairRound,
  revision: unknown,
  input: unknown,
) {
  const { owner, reply, groups, repairs, ctx, signal } = round;
  const { raw, patches, issues, hasSelection } = stageRevision(
    state.failed,
    round,
    revision,
  );
  if (hasSelection) {
    mergeDiagnostics(raw, patches, issues);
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
  let candidate = validate(normalizeRoleWire(owner, raw), only);
  if (owner !== "location") {
    mergeDiagnostics(candidate, patches, issues);
    const parsed = reply.schema.safeParse(candidate);
    if (!parsed.success) {
      failProposal(
        `${owner}: invalid repair diagnostics`,
        repairs[0].entry.path,
      );
    }
    candidate = parsed.data;
  }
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
  const patches: FieldPatch[] = [];
  for (const field of fields) {
    const result = stageField(
      raw,
      correction,
      field,
      ctx.corpus,
      failed.get(field.group.path),
    );
    if ("rule" in result) {
      issues.push(result);
      dropGroup(raw, field.group);
    } else {
      patches.push(result);
    }
  }
  return { raw, patches, issues, hasSelection: slots.length > 0 };
}

function stageField(
  merged: unknown,
  revision: Record<string, unknown> | undefined,
  repair: Repair,
  corpus: FrozenCorpus,
  previous?: FailedChange,
): GroupIssue | FieldPatch {
  const { group, entry } = repair;
  const { owner } = group;
  const proposal = atPath(revision, group.rawPath) ?? null;
  const { rawChecks, checks, questions } = revisionDiagnostics(
    // Location keeps checks and open questions inside its slot value.
    owner === "location" ? undefined : revision,
    [group],
    entry.target.editionKey,
  );
  entry.revision = proposal;
  const referenceErrors = invalidProposalReferences(
    owner,
    { proposal, checks: rawChecks },
    corpus,
  );
  const sourceError = referenceErrors.find(
    ({ field }) => field === "sourceIds",
  );
  if (sourceError && owner !== "general") {
    throw new RepairFailure(sourceError);
  }
  const [referenceError] = referenceErrors;
  if (
    referenceError ||
    !checks ||
    !questions ||
    (owner === "location" && proposal === null)
  ) {
    return {
      group,
      rule: referenceError?.message ?? `Invalid revision for ${group.path}.`,
    };
  }
  const [finding] = checks;
  if (proposal === null) {
    const reason = finding?.explanation ?? questions[0]?.message;
    if (!reason) {
      return {
        group,
        rule: `An omitted revision needs a reason for its exact group path: ${group.path}`,
      };
    }
    entry.omissionReason = reason;
  }
  const support = new Set([
    ...replyReferences(proposal, "evidenceIds"),
    ...(finding?.evidenceIds ?? []),
  ]);
  entry.evidence = corpus.evidence.filter(({ id }) => support.has(id));
  if (owner === "tickets") {
    const issue = applyTicketRevision(merged, repair, corpus, previous);
    if (issue) {
      return issue;
    }
  } else {
    setPath(merged, group.rawPath, proposal ?? undefined);
  }
  return {
    ...repair,
    finding,
    questions: questions.map(({ message }) => message),
  };
}

function mergeDiagnostics(
  raw: unknown,
  patches: FieldPatch[],
  issues: GroupIssue[],
) {
  for (const { group, entry, finding, questions } of patches) {
    if (!issues.some((issue) => issue.group.path === group.path)) {
      mergeFinding(raw, group.path, finding);
      mergeQuestions(raw, group, entry.target.editionKey, questions);
    }
  }
}
