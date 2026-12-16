import { atPath, type ProposalGroup } from "../groups";
import {
  keepsClassificationChanges,
  retainedClassificationChange,
} from "./classification/validate";
import {
  keepsLocationChanges,
  retainedLocationChange,
} from "./location/group-validation";
import type {
  GroupIssue,
  ProposalValidationContext,
} from "./proposal-validation";
import { retainedTicketChange } from "./tickets/validate";

// The role input and Edition stay the same during a repair.
export function proposedFacts(
  group: ProposalGroup,
  raw: unknown,
  finding?: Record<string, unknown>,
) {
  const proposal = atPath(raw, group.rawPath);
  const schedule = group.field === "dates" || group.field === "scheduleStatus";
  return JSON.stringify(
    {
      proposal,
      evidenceIds: finding?.evidenceIds ?? [],
      sourceIds: finding?.sourceIds ?? [],
      ...(group.field === "selection" && {
        outcome:
          group.target === "currentOrNextEdition"
            ? atPath(raw, "currentAnnouncementOutcome")
            : undefined,
        explanation: proposal == null ? finding?.explanation : undefined,
      }),
      ...(schedule && {
        dates: atPath(raw, `${group.target}.fields.dates`),
        status: atPath(raw, `${group.target}.fields.scheduleStatus`),
      }),
    },
    (key, value) => {
      if (key === "reason" || key === "unresolved") {
        return undefined;
      }
      const unordered =
        key === "evidenceIds" ||
        key === "sourceIds" ||
        (!group.instruction &&
          (group.field === "classification" || key === "variants"));
      return unordered && Array.isArray(value)
        ? value.toSorted((left, right) =>
            JSON.stringify(left).localeCompare(JSON.stringify(right)),
          )
        : value;
    },
  );
}

export function retainedChange(
  group: ProposalGroup,
  raw: unknown,
  issues: GroupIssue[],
  ctx: ProposalValidationContext,
  approved?: unknown,
) {
  if (group.instruction) {
    return;
  }
  const failed = new Set(
    issues.flatMap(({ ruleId }) => (ruleId ? [ruleId] : [])),
  );
  const proposal = atPath(raw, group.rawPath);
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

export function keepsChanges(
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
