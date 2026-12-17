import {
  atPath,
  setPath,
  type GroupOwner,
  type ProposalGroup,
} from "../groups";
import {
  keepsClassificationChanges,
  retainedClassificationChange,
} from "./classification/validate";
import type { RoleProposal } from "./invoke";
import {
  keepsLocationChanges,
  rejectedLocationSlot,
  retainedLocationChange,
} from "./location/group-validation";
import {
  finding,
  type GroupIssue,
  type ProposalValidationContext,
} from "./proposal-validation";
import {
  validateRoleSemantics,
  type SemanticRuntime,
} from "./semantic-validation";
import {
  failedTicketPrices,
  markUnfinishedTickets,
  retainedTicketChange,
} from "./tickets/validate";

export type FailedChange = {
  history: Map<string, string>;
  retained: unknown;
  ticketPrices?: Set<string>;
};

function comparisonFacts(group: ProposalGroup, raw: unknown) {
  const proposal = atPath(raw, group.rawPath);
  if (group.field === "selection") {
    const check = finding(raw, group.check ?? group.path);
    return {
      proposal,
      evidenceIds: check?.evidenceIds ?? [],
      sourceIds: check?.sourceIds ?? [],
      outcome:
        group.target === "currentOrNextEdition"
          ? atPath(raw, "currentAnnouncementOutcome")
          : undefined,
      explanation: proposal == null ? check?.explanation : undefined,
    };
  }
  if (group.field === "dates" || group.field === "scheduleStatus") {
    return {
      dates: atPath(raw, `${group.target}.fields.dates`),
      status: atPath(raw, `${group.target}.fields.scheduleStatus`),
    };
  }
  return { proposal };
}

// Compare the facts within the same assignment and Edition, ignoring rewording.
function proposedFacts(group: ProposalGroup, raw: unknown) {
  const ignored = ["reason", "unresolved"];
  if (group.owner !== "location") {
    ignored.push("finding");
  }
  return JSON.stringify(comparisonFacts(group, raw), (key, value) => {
    if (ignored.includes(key)) {
      return undefined;
    }
    if (!Array.isArray(value)) {
      return value;
    }
    if (key === "sourceIds" && !value.length) {
      return undefined;
    }
    const references = key === "evidenceIds" || key === "sourceIds";
    const unorderedFacts =
      !group.instruction &&
      (group.field === "classification" || key === "variants");
    return references || unorderedFacts
      ? value.toSorted((left, right) =>
          JSON.stringify(left).localeCompare(JSON.stringify(right)),
        )
      : value;
  });
}

function retainedChange(
  group: ProposalGroup,
  proposal: unknown,
  failed: ReadonlySet<string>,
  ctx: ProposalValidationContext,
  approved?: unknown,
) {
  if (group.instruction) {
    return;
  }
  if (group.owner === "tickets") {
    return (
      retainedTicketChange(group, proposal, failed, ctx, approved) ?? approved
    );
  }
  if (group.owner === "location") {
    const retained = retainedLocationChange(group, proposal, failed, ctx);
    return approved && (!retained || !keepsLocationChanges(approved, retained))
      ? approved
      : retained;
  }
  if (group.field === "classification") {
    const retained = retainedClassificationChange(group, proposal, failed, ctx);
    return retained &&
      keepsClassificationChanges(group, approved, retained, ctx)
      ? retained
      : approved;
  }
}

function keepsChanges(
  group: ProposalGroup,
  retained: unknown,
  raw: unknown,
  ctx: ProposalValidationContext,
) {
  const revision = atPath(raw, group.rawPath);
  if (revision == null) {
    return false;
  }
  if (group.owner === "location") {
    return keepsLocationChanges(retained, revision);
  }
  return keepsClassificationChanges(group, retained, revision, ctx);
}

function saveRejection(
  failed: Map<string, FailedChange>,
  group: ProposalGroup,
  raw: unknown,
  ctx: ProposalValidationContext,
  failures: GroupIssue[],
) {
  const previous = failed.get(group.path);
  const history = previous?.history ?? new Map<string, string>();
  let ticketPrices = previous?.ticketPrices;
  const proposal = atPath(raw, group.rawPath);
  const ruleIds = new Set(
    failures.flatMap(({ ruleId }) => (ruleId ? [ruleId] : [])),
  );
  history.set(
    proposedFacts(group, raw),
    failures.map(({ rule }) => rule).join("\n"),
  );
  if (group.field === "tickets") {
    for (const price of failedTicketPrices(proposal, ruleIds)) {
      ticketPrices ??= new Set();
      ticketPrices.add(price);
    }
  }
  failed.set(group.path, {
    history,
    retained: retainedChange(group, proposal, ruleIds, ctx, previous?.retained),
    ticketPrices,
  });
}

export async function checkSemantics(
  owner: GroupOwner,
  {
    reply,
    groups,
    ctx,
    localIssues,
  }: {
    reply: RoleProposal;
    groups: ProposalGroup[];
    ctx: ProposalValidationContext;
    localIssues: GroupIssue[];
  },
  failed: Map<string, FailedChange>,
  semantics: SemanticRuntime,
  signal: AbortSignal,
  repairInput?: unknown,
) {
  const repeated: GroupIssue[] = [];
  const selected: ProposalGroup[] = [];
  const locallyRejected = new Set(localIssues.map(({ group }) => group.path));
  for (const group of groups) {
    if (locallyRejected.has(group.path)) {
      continue;
    }
    const previous = failed.get(group.path);
    if (!previous) {
      selected.push(group);
      continue;
    }
    const reason = previous.history.get(proposedFacts(group, reply.raw));
    if (reason) {
      repeated.push({
        group,
        kind: "repeat",
        rule: "Repeated facts. Earlier validation feedback: " + reason,
      });
      continue;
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
      continue;
    }
    selected.push(group);
  }
  const ticketGroup = selected.find(({ field }) => field === "tickets");
  const approvedTickets = ticketGroup && failed.get(ticketGroup.path)?.retained;
  const issues = await validateRoleSemantics(
    owner,
    { reply, groups: selected, ctx, approvedTickets },
    semantics,
    signal,
    repairInput,
  );
  const byPath = Map.groupBy(issues, ({ group }) => group.path);
  for (const group of selected) {
    const failures = byPath.get(group.path);
    if (failures) {
      saveRejection(failed, group, reply.raw, ctx, failures);
    } else {
      failed.delete(group.path);
    }
  }
  return [...issues, ...repeated];
}

export function restoreRetainedChange(
  raw: unknown,
  group: ProposalGroup,
  retained: unknown,
) {
  if (group.field === "tickets") {
    retained = markUnfinishedTickets(retained);
  }
  if (!retained) {
    return false;
  }
  setPath(raw, group.rawPath, retained);
  return true;
}

export function dropGroup(raw: unknown, group: ProposalGroup) {
  setPath(
    raw,
    group.rawPath,
    group.owner === "location" ? rejectedLocationSlot() : undefined,
  );
}
