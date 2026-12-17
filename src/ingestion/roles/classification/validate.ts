import { normalizeProposedAssignments } from "@/catalog/domain/classification";
import {
  requireSupport,
  type Evidence,
  type FrozenCorpus,
} from "../../evidence/contracts";
import { atPath, type ProposalGroup } from "../../groups";
import { editionSlotNames } from "../../research/contracts";
import { earlierEdition, proposedChronology } from "../../research/guards";
import type { ResearchContext } from "../../research/context";
import type { Targets } from "../general/contracts";
import type { SavedEdition, SavedEvent } from "../options";
import {
  checkGroups,
  validateProposalBoundary,
  type GroupValidationInput,
  failProposal,
  missingChangeEvidence,
} from "../proposal-validation";
import type { SemanticRule } from "../semantic-validation";
import type {
  ClassificationOutput,
  ClassificationReplyChange,
} from "./contracts";
import {
  applyClassificationEdits,
  classificationEditId,
  classificationTermEdits,
  resolveClassificationChange,
  type ClassificationEdit,
} from "./terms";

const descriptionRule: SemanticRule = {
  id: "programme-description",
  question:
    "Does this description action follow its assigned scope and the role prompt? Judge this text independently. A replacement must omit the Event name and describe the documented current programme format, setting or audience as applicable. Leave unconfirmed details and remarks about evidence gaps out of public copy. Check material claims and the features that define the format. Check that claims about experience levels, eligibility or access apply only to the audience, activity and period named in the evidence. A statement about past workshops or selected sessions cannot establish an event-wide or current claim. Accept equivalent wording, supported examples and shorter text that covers the format. A clear needs affirmative evidence that the saved text is misleading and no accurate replacement is supported.",
  correction:
    "Remove the Event name and audit remarks from the text. Check audience claims against the source. Limit any experience level, eligibility or access claim to the activity and period in the evidence. Remove any claim with no support. Keep the supported programme facts, even if the description becomes shorter. Withdraw a clear if the evidence does not justify it.",
};

const omittedDescriptionRule: SemanticRule = {
  id: "programme-description-omission",
  question:
    "Is it appropriate to keep this description unchanged or empty? Answer yes if the saved text still fits or the supplied literal passages do not describe a useful programme format or audience. Event identity, dates, admission or place alone do not require a description. Judge this field independently and use evidence for the assigned Event only.",
  correction:
    "If the official passages establish enough about the programme or audience, write a supported description. Otherwise explain why this text can stay unchanged or empty.",
};

const previousEditionEvidence =
  " For a past Edition, use passages that cover that Edition, even when a passage describes a recurring programme.";

function termRule(edit: ClassificationEdit, previous: boolean): SemanticRule {
  const { field, add, remove } = edit;
  const id = classificationEditId(edit);
  const timing = previous
    ? previousEditionEvidence
    : " Apply the role's continuity rules to earlier Edition evidence.";
  const context = `Judge this ${field} change on its own. Use the cited passages and the supplied vocabulary for the selected Edition.${timing}`;
  const formatEvidence = previous
    ? " Answer yes only if the cited passages establish the physical setting of this past Edition's main programme. A recap that only identifies the Edition, combined with a general stage description or a programme from another year, is insufficient unless the evidence also connects those settings to the selected Edition."
    : " Follow the term definition and give direct main programme setting evidence priority over an Event name.";
  const setting = field === "format" ? formatEvidence : "";
  const eventType =
    field === "eventType"
      ? " Accept an evidenced event type without a detailed programme."
      : "";
  if (add && remove) {
    return {
      id,
      question: `${context} Does the evidence support replacing the saved term "${remove.slug}" with "${add.slug}"?${setting}${eventType}`,
      correction: `Check the ${field} replacement from "${remove.slug}" to "${add.slug}". If the evidence does not justify it, keep the saved term or provide a supported replacement.`,
    };
  }
  if (add) {
    return {
      id,
      question: `${context} Does the evidence support adding "${add.slug}"?${setting}${eventType}`,
      correction: `Cite a passage that supports adding "${add.slug}" to ${field}, or omit that addition.`,
    };
  }
  return {
    id,
    question: `${context} Does the evidence refute keeping the saved term "${remove.slug}"? A missing mention or a lack of new details is insufficient.`,
    correction: `Cite a passage that refutes the saved ${field} term "${remove.slug}", or keep it.`,
  };
}

const omittedEventTypeRule: SemanticRule = {
  id: "edition-event-type-omission",
  question:
    "Check only the eventType value for this Edition. A term mentioned in reason is not a proposed value. Is it appropriate to keep the saved event type or leave it empty? Answer yes unless official passages clearly support a missing or changed event type in the supplied vocabulary. An official statement can describe the type of several distinct Events when it explicitly applies to each. A different Event's programme is insufficient.",
  correction:
    "Set eventType when an official passage clearly identifies the type of this Event and Edition. Cite the passage and keep the approved terms.",
};

const omittedFormatRule: SemanticRule = {
  id: "edition-format-omission",
  question:
    "Check only the format value for this Edition. A setting mentioned in reason is not a proposed value. Is it appropriate to keep the saved format or leave it empty? Answer yes unless official passages clearly support a missing or changed setting for the main programme under the supplied vocabulary. Give direct main programme evidence priority over an Event name. Apply the role's continuity rules to earlier Edition evidence. For a past Edition, a general stage description and a recap that only identifies the Edition are insufficient unless the evidence connects the settings to that Edition.",
  correction:
    "Set format when an official passage clearly establishes the main programme setting for this Edition. Cite the passage and keep the approved terms.",
};

const omittedCurrentTopicsRule: SemanticRule = {
  id: "edition-topic-omission",
  question:
    "Is it appropriate for this current or next Edition to have no topics? Answer no only when an official literal passage clearly identifies a substantial programme activity that matches a supplied topic. A current official recurring programme can establish a topic for an announced Edition of the same Event when the detailed programme is unavailable and there is no evidence of a change. Event type, name, dates, admission or place alone do not require a topic.",
  correction:
    "Set the matching topic for a substantial, supported activity in the current or recurring programme. Cite the applicable passage. Keep approved facets. Leave topics empty if the sources only identify the Event, dates, admission or place.",
};

const omissionRuleIds = new Set([
  omittedEventTypeRule.id,
  omittedFormatRule.id,
  omittedCurrentTopicsRule.id,
]);

function eventTypeOmissionRule(passages: Evidence[], previous: boolean) {
  const identity = passages
    .filter(({ topics }) => topics.includes("identity"))
    .map(({ id }) => id);
  return {
    ...omittedEventTypeRule,
    question:
      omittedEventTypeRule.question + (previous ? previousEditionEvidence : ""),
    correction: identity.length
      ? `Check eventType against the exact wording in ${identity.join(", ")}. An organizer can state a shared type for several named Events with separate dates or tickets. Cite that statement and keep the approved terms.`
      : omittedEventTypeRule.correction,
  };
}

function editionOmissionRules(
  edited: ReadonlySet<ClassificationEdit["field"]>,
  passages: Evidence[],
  previous: boolean,
  isConference: boolean,
  hasTopics: boolean,
) {
  const rules: SemanticRule[] = [];
  if (!edited.has("eventType")) {
    rules.push(eventTypeOmissionRule(passages, previous));
  }
  if (!isConference && !edited.has("format")) {
    rules.push(omittedFormatRule);
  }
  if (!isConference && !previous && !hasTopics) {
    rules.push(omittedCurrentTopicsRule);
  }
  return rules;
}

export function classificationSemanticRules(
  group: ProposalGroup,
  proposal: unknown,
  ctx: GroupValidationInput["ctx"],
): readonly SemanticRule[] {
  if (group.target === "event") {
    return [proposal == null ? omittedDescriptionRule : descriptionRule];
  }
  const saved = ctx.savedEditions?.[group.target];
  const change =
    atPath(proposal, "action") === "set"
      ? (proposal as ClassificationReplyChange)
      : undefined;
  const edits = change ? classificationTermEdits(change, saved, ctx.terms) : [];
  const previous = group.target === "previousEdition";
  const rules = edits.map((edit) => termRule(edit, previous));
  if (group.required === false || !ctx.targets?.[group.target]) {
    return rules;
  }
  const passages = ctx.corpus.evidence.filter(({ topics }) =>
    topics.includes("classification"),
  );
  if (!passages.length) {
    return rules;
  }
  const hasTopics =
    change?.value.topics?.length ??
    saved?.terms.some((term) => term.facet === "topic");
  return [
    ...rules,
    ...editionOmissionRules(
      new Set(edits.map(({ field }) => field)),
      passages,
      previous,
      (ctx.input.homeScope ?? ctx.savedEvent?.homeScope) === "it",
      Boolean(hasTopics),
    ),
  ];
}

export function retainedClassificationChange(
  group: ProposalGroup,
  proposal: unknown,
  failed: ReadonlySet<string>,
  ctx: GroupValidationInput["ctx"],
): ClassificationReplyChange | undefined {
  if (group.target === "event" || atPath(proposal, "action") !== "set") {
    return;
  }
  const change = proposal as ClassificationReplyChange;
  const saved = ctx.savedEditions?.[group.target];
  const editsByRule = new Map(
    classificationTermEdits(change, saved, ctx.terms).map((edit) => [
      classificationEditId(edit),
      edit,
    ]),
  );
  for (const id of failed) {
    if (!editsByRule.delete(id) && !omissionRuleIds.has(id)) {
      return;
    }
  }
  const accepted = [...editsByRule.values()];
  return accepted.length
    ? applyClassificationEdits(change, accepted, saved, ctx.terms)
    : undefined;
}

export function keepsClassificationChanges(
  group: ProposalGroup,
  retained: unknown,
  revision: unknown,
  ctx: GroupValidationInput["ctx"],
): boolean {
  if (!retained) {
    return true;
  }
  if (group.target === "event" || atPath(revision, "action") !== "set") {
    return false;
  }
  const saved = ctx.savedEditions?.[group.target];
  const edits = (change: unknown) =>
    classificationTermEdits(
      change as ClassificationReplyChange,
      saved,
      ctx.terms,
    ).map(classificationEditId);
  const proposed = new Set(edits(revision));
  return edits(retained).every((id) => proposed.has(id));
}

function changesTermSelection(
  value: readonly string[],
  saved: SavedEdition | undefined,
) {
  const retained = new Set(saved?.terms.map((term) => term.id) ?? []);
  return (
    value.some((id) => !retained.has(id)) ||
    [...retained].some((id) => !value.includes(id))
  );
}

export function checkedClassification(
  target: Pick<NonNullable<Targets["currentOrNextEdition"]>, "fields">,
  classification: Extract<
    NonNullable<ClassificationOutput["currentOrNextEdition"]>["classification"],
    { action: "set" }
  >,
  event: SavedEvent | undefined,
  saved: SavedEdition | undefined,
  terms: ResearchContext["terms"],
  corpus: FrozenCorpus,
  allowEmptyEvidence = false,
) {
  if (classification.reuseFrom) {
    const earlier = event?.editions.find(
      (edition) => edition.editionKey === classification.reuseFrom!.editionKey,
    );
    const chronology = proposedChronology(target, saved);
    if (!earlierEdition(earlier, chronology)) {
      throw new Error("Invalid classification reuse Edition");
    }
    requireSupport(classification.evidenceIds, corpus, allowEmptyEvidence);
  } else if (changesTermSelection(classification.value, saved)) {
    requireSupport(classification.evidenceIds, corpus, allowEmptyEvidence);
  }
  const { retained: termIds, removed } = normalizeProposedAssignments(
    classification.value,
    terms,
  );
  const normalization = removed.length
    ? ` Removed selected ancestor terms ${removed.join(", ")}; retained descendant terms ${termIds.join(", ")}.`
    : "";
  return {
    ...classification,
    reason: classification.reason + normalization,
    value: termIds,
  };
}
function classificationGroupRule(
  group: ProposalGroup,
  options: GroupValidationInput,
) {
  const { reply, ctx, returnedPaths } = options;
  const { target: slot } = group;
  if (slot === "event") {
    return missingChangeEvidence(group, options);
  }
  const target = ctx.targets?.[slot];
  const change = atPath(reply.raw, group.rawPath) as
    ClassificationReplyChange | undefined;
  if (!target || change?.action !== "set") {
    return;
  }
  const event = ctx.savedEvent;
  const saved = ctx.savedEditions?.[slot];
  const donorKey = change.reuseFrom?.editionKey;
  const errors: string[] = [];
  if (
    donorKey &&
    !event?.editions.some((edition) => edition.editionKey === donorKey)
  ) {
    errors.push(
      `Unknown classification reuse Edition ${JSON.stringify(donorKey)}. Use an applicable earlier saved Edition of this Event or omit reuse when the current evidence supports the classification.`,
    );
  }
  try {
    const resolved = resolveClassificationChange(change, saved, ctx.terms);
    if (!errors.length) {
      checkedClassification(
        target,
        resolved,
        event,
        saved,
        ctx.terms,
        ctx.corpus,
        returnedPaths?.has(group.path),
      );
      return;
    }
  } catch (error) {
    errors.push(
      error instanceof Error ? error.message : "Invalid classification group",
    );
  }
  return `${errors.join(" ")} If there is no supported classification, use keep with a reason.`;
}

export function validateClassificationReply(options: GroupValidationInput) {
  validateProposalBoundary("classification", options);
  if (
    editionSlotNames.some(
      (slot) =>
        !options.ctx.targets?.[slot] &&
        atPath(options.reply.raw, `${slot}.classification`) != null,
    )
  ) {
    failProposal("Classification proposal for an absent target");
  }
  return checkGroups("classification", options, (group) =>
    classificationGroupRule(group, options),
  );
}
