import type { CatalogResearchInput } from "../../contracts";
import { requireSupport, type FrozenCorpus } from "../../evidence/contracts";
import { editionSlotNames } from "../../research/contracts";
import type { SavedEvent } from "../options";
import type { ProposalValidationContext } from "../proposal-validation";
import {
  initialDiagnostics,
  rejectProposal,
  type PlanDiagnostics,
  type StageResult,
} from "../../stage";
import { assignmentPermissions } from "../assignment";
import { dateBlockSchema, type GeneralOutput, type Targets } from "./contracts";

export function absorbsSavedWeekend(
  key: string,
  dates: unknown,
  event: SavedEvent | undefined,
) {
  const { data: range } = dateBlockSchema.safeParse(dates);
  const saved = event?.editions.find(({ editionKey }) => editionKey === key);
  if (!event || !range || !saved?.endsOn || range.startsOn !== saved.startsOn) {
    return false;
  }
  const savedEnd = saved.endsOn;
  return event.editions.some(
    (other) =>
      other.editionKey !== key &&
      other.startsOn &&
      other.startsOn > savedEnd &&
      other.endsOn === range.endsOn,
  );
}

export function checkRefreshCountries(
  output: GeneralOutput,
  mode: CatalogResearchInput["mode"],
  event: SavedEvent | undefined,
  corpus: FrozenCorpus,
) {
  if (
    mode !== "refresh" ||
    event?.homeScope === "it" ||
    !("festivalCountries" in output) ||
    !output.festivalCountries?.length
  ) {
    return;
  }
  const diagnostics = initialDiagnostics();
  if (output.decision === "uncertain") {
    diagnostics.unresolved = output.unresolved;
  }
  for (const { countryCode, evidenceIds } of output.festivalCountries) {
    try {
      requireSupport(evidenceIds, corpus);
    } catch {
      return rejectProposal(
        diagnostics,
        "Festival country needs inspected source support",
      );
    }
    const saved = event?.editions.find(
      (edition) =>
        edition.countryCode &&
        edition.countryCode.toUpperCase() !== countryCode,
    );
    if (saved) {
      const evidence = corpus.evidence.find(
        (item) => item.id === evidenceIds[0],
      );
      const source = corpus.sources.find(
        (item) => item.id === evidence?.sourceId,
      );
      return rejectProposal(
        diagnostics,
        `Sources place the festival in ${countryCode}, but saved Edition ${saved.editionKey} has country ${saved.countryCode}. Confirm the saved country and correct it separately before retrying.`,
        "country_conflict",
        source?.finalUrl,
      );
    }
  }
}

type ReturnTemporalSlot = (
  slot: (typeof editionSlotNames)[number],
  rule: string,
) => void;

function selectionTimingIssue(
  slot: (typeof editionSlotNames)[number],
  endsOn: string | null | undefined,
  day: string,
) {
  const isPrevious = slot === "previousEdition";
  if (!endsOn || endsOn < day === isPrevious) {
    return;
  }
  return isPrevious
    ? "Previous Edition has not completed"
    : "Current or next Edition has ended";
}

function validateTemporalTargets(
  output: Targets,
  event: SavedEvent | undefined,
  currentDate: string,
  corpus: FrozenCorpus,
  returnSlot?: ReturnTemporalSlot,
) {
  const checked = { ...output };
  for (const slot of editionSlotNames) {
    const target = output[slot];
    if (!target) {
      continue;
    }
    requireSupport(target.evidenceIds, corpus);
    const saved = event?.editions.find(
      (edition) => edition.editionKey === target.editionKey,
    );
    const dates = target.fields.dates;
    const selectedDates = dates?.action === "set" ? dates.value : saved;
    const effectiveDates =
      dates?.action === "clear" ? undefined : selectedDates;
    const startsOn = effectiveDates?.startsOn;
    const endsOn = effectiveDates?.endsOn;
    const day = saved?.timeZone
      ? new Intl.DateTimeFormat("en-CA", {
          timeZone: saved.timeZone,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date(currentDate))
      : currentDate.slice(0, 10);
    if (startsOn && endsOn && startsOn > endsOn) {
      throw new Error("Invalid target dates");
    }
    const rule = selectionTimingIssue(slot, endsOn, day);
    if (rule) {
      if (!returnSlot) {
        throw new Error(rule);
      }
      returnSlot(slot, rule);
      checked[slot] = null;
    }
  }
  return checked;
}

function validateTargetAssignment(
  output: Targets,
  scope: CatalogResearchInput["scope"],
) {
  const permissions = assignmentPermissions(scope);
  if (
    (!permissions.previousEdition && output.previousEdition) ||
    (!permissions.currentOrNextEdition && output.currentOrNextEdition)
  ) {
    throw new Error("Edition is outside the assigned selectors");
  }
  if (
    output.previousEdition?.editionKey ===
      output.currentOrNextEdition?.editionKey &&
    output.previousEdition
  ) {
    throw new Error("One Edition cannot occupy both roles");
  }
}
export function validateGeneral(
  output: GeneralOutput,
  {
    currentDate,
    input,
    corpus,
    savedEvent,
  }: Pick<
    ProposalValidationContext,
    "currentDate" | "input" | "corpus" | "savedEvent"
  >,
  returnSlot?: ReturnTemporalSlot,
): StageResult<Targets & PlanDiagnostics> {
  const diagnostics = initialDiagnostics();
  const proposedEventId = "eventId" in output ? output.eventId : null;
  const event = input.mode === "refresh" ? savedEvent : undefined;
  if (proposedEventId && proposedEventId !== event?.id) {
    return rejectProposal(diagnostics, "Event is outside the assigned target");
  }
  const countryRejection = checkRefreshCountries(
    output,
    input.mode,
    event,
    corpus,
  );
  if (countryRejection) {
    return countryRejection;
  }
  if (output.decision === "uncertain") {
    return rejectProposal(
      { ...diagnostics, unresolved: output.unresolved },
      output.reason,
    );
  }
  diagnostics.matchedEventId = event?.id;
  if (event && output.observedEventName !== event.canonicalName) {
    diagnostics.eventNameMismatch = {
      eventId: event.id,
      storedName: event.canonicalName,
      observedName: output.observedEventName,
    };
  }
  try {
    requireSupport(output.evidenceIds, corpus);
  } catch {
    return rejectProposal(
      diagnostics,
      "Identity needs inspected source support",
    );
  }
  if (input.mode === "refresh" && !event) {
    return rejectProposal(diagnostics, "Refresh needs its saved Event");
  }
  try {
    validateTargetAssignment(output, input.effectiveScope ?? input.scope);
    output = validateTemporalTargets(
      output,
      event,
      currentDate,
      corpus,
      returnSlot,
    );
  } catch (error) {
    return rejectProposal(
      diagnostics,
      error instanceof Error ? error.message : "Invalid temporal target",
    );
  }
  return {
    status: "continue",
    value: { ...output, ...diagnostics, unresolved: output.unresolved },
  };
}
