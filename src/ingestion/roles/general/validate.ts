import { hasRequiredScheduleDates } from "@/catalog/domain/edition-rules";
import { assignedGroups, atPath, record, setPath } from "../../groups";
import { editionSlotNames } from "../../research/contracts";
import { editionEligibility } from "../../research/guards";
import {
  checkGroups,
  validateProposalBoundary,
  type GroupValidationInput,
  type GroupIssue,
  failProposal,
  RepairFailure,
  type ProposalValidationContext,
  type Reply,
} from "../proposal-validation";
import {
  festivalCountriesSchema,
  dateBlockSchema,
  type GeneralOutput,
  type Targets,
} from "./contracts";
import { checkRefreshCountries, validateGeneral } from "./validate-targets";

const schedulePairRule =
  "Dates and scheduleStatus must form a valid schedule. Correct both assigned groups together.";
function schedulePairIssues(options: GroupValidationInput): GroupIssue[] {
  return editionSlotNames.flatMap((slot) => {
    const datesGroup = options.groups.find(
      (g) => g.target === slot && g.field === "dates",
    );
    const statusGroup = options.groups.find(
      (g) => g.target === slot && g.field === "scheduleStatus",
    );
    const key = atPath(options.reply.raw, `${slot}.editionKey`);
    if (!datesGroup || !statusGroup || !key) {
      return [];
    }
    const saved = options.ctx.savedEvent?.editions.find(
      (e) => e.editionKey === key,
    );
    const dates = record(atPath(options.reply.raw, datesGroup.rawPath));
    const range = dates?.action === "set" ? record(dates.value) : saved;
    const status = record(atPath(options.reply.raw, statusGroup.rawPath));
    if (
      hasRequiredScheduleDates(
        status?.action === "set"
          ? (status.value as NonNullable<typeof saved>["scheduleStatus"])
          : saved?.scheduleStatus,
        dates?.action === "clear" ? null : range?.startsOn,
        dates?.action === "clear" ? null : range?.endsOn,
      )
    ) {
      return [];
    }
    return [datesGroup, statusGroup].map((group) => ({
      group,
      rule: schedulePairRule,
      kind: "schedule_pair" as const,
    }));
  });
}

export function validateGeneralGroups(options: GroupValidationInput) {
  validateProposalBoundary("general", options);
  const result = checkGroups("general", options);
  const invalidPaths = new Set(result.issues.map(({ group }) => group.path));
  result.issues.push(
    ...schedulePairIssues(options).filter(
      ({ group }) => !invalidPaths.has(group.path),
    ),
  );
  return result;
}

export function validateGeneralReply(
  reply: Reply,
  ctx: ProposalValidationContext,
) {
  const { raw } = reply;
  const { input, corpus, savedEvent } = ctx;
  if (
    festivalCountriesSchema.safeParse(record(raw)?.festivalCountries).success
  ) {
    const countryRejection = checkRefreshCountries(
      raw as GeneralOutput,
      input.mode,
      savedEvent,
      corpus,
    );
    if (countryRejection) {
      return { targets: countryRejection, groups: [], issues: [] };
    }
  }
  const groups = assignedGroups(
    input.effectiveScope ?? input.scope,
    raw as Targets,
  ).filter(({ owner }) => owner === "general");
  const { parsed, issues } = validateGeneralGroups({
    reply,
    groups,
    ctx,
  });
  let candidate = parsed;
  if (issues.length) {
    const provisional = structuredClone(raw);
    for (const { group, rule, kind } of issues) {
      if (group.temporal && kind !== "schedule_pair") {
        failProposal(`General temporal target: ${rule}`, group.path);
      }
      setPath(provisional, group.rawPath, undefined);
    }
    candidate = reply.schema.safeParse(provisional);
  }
  if (!candidate.success) {
    failProposal("Invalid General target");
  }
  const output = candidate.data as GeneralOutput;
  const targets = validateGeneral(output, ctx);
  if (targets.status === "continue" && issues.length) {
    if (
      editionEligibility(targets.value, savedEvent?.editions, input.mode) !==
      "continue"
    ) {
      return { targets, groups, issues: [] };
    }
  }
  return { targets, groups, issues, output };
}

export function requireFixedGeneralTargets(
  raw: unknown,
  ctx: ProposalValidationContext,
  issues: readonly GroupIssue[] = [],
) {
  const targets = ctx.targets!;
  if (
    atPath(raw, "decision") !== "targets" ||
    atPath(raw, "eventId") !== targets.eventId ||
    atPath(raw, "observedEventName") !== targets.observedEventName ||
    editionSlotNames.some(
      (slot) => atPath(raw, `${slot}.editionKey`) !== targets[slot]?.editionKey,
    )
  ) {
    failProposal("General changed the fixed identity or target");
  }
  const checked = structuredClone(raw);
  for (const { group } of issues) {
    if (group.owner !== "general" || !group.rawPath.endsWith(".dates")) {
      continue;
    }
    // Keep a valid end date for the temporal slot check.
    // The local date error must still be repaired or rejected.
    const end = dateBlockSchema.shape.endsOn.safeParse(
      atPath(raw, `${group.rawPath}.value.endsOn`),
    );
    setPath(checked, group.rawPath, {
      action: "set",
      value: { endsOn: end.success ? end.data : undefined },
    });
  }
  const result = validateGeneral(checked as Targets, ctx);
  if (result.status !== "continue") {
    throw new RepairFailure(
      result.diagnostics.errors[0] ?? {
        code: "invalid_plan",
        stage: "validation",
        message: "General could not confirm the fixed targets",
      },
    );
  }
}
