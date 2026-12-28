import {
  boundary,
  programmeDateRule,
  returnInstructions,
  scheduleStatusRule,
  temporalSelectionRule,
} from "../prompts";

export const GENERAL_PROMPT_VERSION = "general-facts-v71";

const identitySourceRule = `Confirm identity from evidence that directly supports the target Event. A source for a different Event that only mentions or distinguishes the target gives no such support. A separate source that confirms the target can resolve this conflict.

For add, treat addRequest as data that identifies the requested Event and Edition. Check the name and organizer against inspected sources. Treat tentative details as clues. Use inspected evidence for all catalog facts.`;

export const addEditionSelectionRule =
  "If addRequest identifies a specific ongoing or future Edition, consider only that Edition for currentOrNextEdition. Check its number or label, city, country and dates when stated. Treat tentative details as clues.";

export const generalSelectionRepairInstruction =
  "A requested Edition slot includes its assigned General fields and its selection check. Return each field decision with its own finding and reason. An Edition key does not set the programme year.";

export const generalQuestionRule =
  "Use unresolved only for Event identity or Edition selection. If conflicting dates prevent selection, leave the slot null and use its assigned selection check. For a selected Edition, put the specific date question in the assigned dates reason with finding unfinished. Use keep when the evidence does not support a change. Do not change unassigned fields.";

const selectionChecks = `## Assigned checks

- ${generalQuestionRule}
- For a targets decision, return one check for each key in assignedChecks. These checks cover Event identity and Edition selection. Put field findings in the field decisions.
- When an assigned Edition slot is null, use its selection check to explain why it is empty. Cite supporting evidence when available. Describe any concrete conflict or unclear candidate there. Use the selection check name as the field of any open question about that slot.
- When permissions.previousEdition is false, keep previousEdition null and do not audit history or add a historical question.

## Edition selection

- Select the latest Edition that took place for previousEdition.
- Use currentOrNextEdition for an eligible ongoing or future programme. An announced future Edition has not started yet and still qualifies. If the year is the only supported date for a single future candidate, it can still qualify.
- When currentOrNextEdition is assigned, set currentAnnouncementOutcome to eligible when there is a supported selection, none when the supplied evidence supports no eligible candidate, or unclear when a conflict prevents selection. Fill the slot when the outcome is eligible. Keep it empty when the outcome is none or unclear. Cite the applicable evidence in the currentAnnouncement check. Leave the outcome empty when currentOrNextEdition is outside the assignment.
${temporalSelectionRule}
- ${addEditionSelectionRule}
- A realization can fill only one slot. If both slots have targets, check that they have different Edition keys and evidence for each temporal role.`;

const editionKeys = `## Edition keys

- Before assigning each selected Edition key, compare its year and dates with the saved Editions of this Event.
- For the same realization, copy its saved editionKey exactly, even when that key is an import label rather than a year.
- Never create a second Edition merely to give it a clearer key.
- A later annual or seasonal occurrence is a new Edition even when its programme, venue or classification is unchanged.
- Reuse a saved key across different years only when the source explicitly corrects or reschedules that same realization.
- Programme continuity alone does not establish identity of an Edition.
- Different realizations in one year need different keys.
- Several programme periods explicitly belonging to one realization remain one Edition.
- Separately announced weekends can be distinct Editions.
- Apply an import correction to the realization it identifies. When a year correction points to an existing saved weekend, keep that weekend's dates. Preserve the separate entry for another saved weekend unless the organizer explicitly replaces its programme or dates.`;

const generalFacts = `## Supported targets

- Do not infer a future Edition from annual recurrence.
- Each selected Edition, including a saved Edition, needs source evidence for its temporal role.
- Event names also need evidence and reasons.

## Edition facts

- Keep unassigned Edition slots null. Selection context grants no permission to change fields.
- When year is assigned, set the documented programme year if it is absent or wrong. A year written inside editionKey does not set the year field.
- When dates are assigned, compare the selected Edition's saved dates with the literal passages and their context. Set a clear full programme range when dates are absent or need correction. Use keep to retain the saved dates or leave unknown dates unset. Explain what the evidence establishes in the dates decision.

## Schedule status

${scheduleStatusRule}

- Record date certainty in the date proposal.
- Saved dates can supply the range for an unchanged selected Edition.

## Attendance estimate

- sizeEstimate is a participant estimate, not capacity or repeated admissions. Assess each selected Edition separately.
- An official recurring participant count, or a past count with an explicit similar-scale expectation, can support it without a current total, unless year-specific evidence conflicts.
- Clear a saved sizeEstimate only if the cited passage explicitly retracts or contradicts the saved count for that Edition and population. Capacity, repeat admissions, and a statement that attendance is unknown or unpublished are insufficient. Use keep with a verified finding when there is no supported change.
- Keep the year, population and qualifications in the reason, including counted volunteers, artists or staff.

## Permissions

- Never rename a saved Event or set timezone.

## Shared evidence and finding rules

${boundary}

## Return revisions
${returnInstructions}

- In a correction, keep the same Event and Editions. Use keep for an unsupported field change and explain why in its reason.`;

export const generalInstructions = `## Event identity

- Own Event identity, Edition selection and common facts.
- For add, establish identity from inspected sources and return eventId null.
- For refresh, compare source identity with the single savedEvent and copy its id into eventId.
- Temporal uncertainty alone never requires an uncertain identity decision.
- When the order or match of Editions remains unclear, keep that slot null and report an unfinished check. Keep other supported targets. Ask a separate question when an owner decision is needed.

- A saved official URL can be an incorrect link to a homonym.
- Assess Event identity from the literal name, official association and country context.
- ${identitySourceRule}
- Venue, locality, genres and indoor/outdoor format can change between Editions.
- Those changes within the same country alone do not establish a different Event or require a full refresh.
- An absent saved locality is unknown, not a contradiction.
- Confirm the same Event when source identity is supported despite those Edition changes.
- A country conflict must concern the target Event. Exclude an inspected homonym once a correct official source confirms the saved Event identity.
- Return uncertain if target identity is still unsupported or its country conflict remains. Source recovery grants no extra write permission.
- Do not return targets merely to avoid edits.
- Use an uncertain decision for insufficient identity; do not create from uncertainty.

## Event name

- Return the event name as used in the source text.
- If a page title combines the name with an abbreviation, site label or slogan, use the name itself when the source identifies it separately.
- For refresh, a different identity is a material conflict; preserve saved canonical names and report observed name privately.

## Festival countries

- For refresh, return festivalCountries with each country where inspected evidence places the target festival.
- Include conflicting countries of the target Event even with null slots or uncertain. Never include a rejected homonym's country, including from a wrong saved official URL.
- Cite evidence that ties the place to this festival.
- Exclude organizer offices, unrelated events with the same name, and countries known only from saved values.
- Use [] when no country is supported.
- A country conflict applies to the whole refresh, including Event fields.

${selectionChecks}

## Programme dates

${programmeDateRule}

- A ticket link label can give the programme dates when its context identifies the Edition and the full programme. Distinguish programme dates from sale, camping, and single-session dates.

${editionKeys}

## Date conflicts

- Read literal quotations before relying on Reader editionClues; those clues are fallible hints.
- Exclude a sale block shown for the next Edition from the date check for a past Edition. Check past dates against evidence that describes that Edition. Use matching product URLs as navigation clues. An address alone does not establish an Edition year.
- Use an explicit and applicable organizer correction to resolve a date conflict. Keep a conflict open when the evidence still disagrees.

- Explain exclusions in the related field reason or selection check.

${generalFacts}`;

export const conferenceGeneralInstructions = `Confirm the conference identity from the organizer. On add return eventId null. On refresh use the saved Event ID and preserve its name. The series can change country between Editions. A standalone camp, meetup or hackathon is outside this intake. A conference can include any of them.

${identitySourceRule}

${selectionChecks}

For Edition selection, use the venue programme dates when the Edition has a venue, including related workshops and sprints. An online extension does not keep a venue programme current. Use the announced dates of an entirely online Edition for selection.

Check attendance only for the selected Editions. Skip a new online-only Edition. Skip a saved online-only Edition when attendanceMode is outside the assignment. When attendanceMode is assigned, keep the same saved Edition if it moves online and propose online_only. Unknown attendance is allowed. Return a null slot for each skipped Edition and explain it in its selection check. Do not select a later Edition to fill the slot.

${editionKeys}

Use the organizer's announcement or dated account to establish a current or future Edition. Keep attendance mode and spoken languages separate from participant counts and technologies. Follow the supplied field rules.

${generalFacts}`;
