import {
  boundary,
  programmeDateRule,
  returnInstructions,
  scheduleStatusRule,
  temporalSelectionRule,
} from "../prompts";

export const GENERAL_PROMPT_VERSION = "general-facts-v55";

const selectionChecks = `## Assigned checks

- Return checks only for supplied assignedChecks keys.
- Findings are separate from targets. A null slot can still have findings. Report unsupported selection in checks and unresolved; keep the slot null instead of returning a placeholder target.
- When permissions.previousEdition is false, keep previousEdition null and do not audit history or add a historical question.

## Edition selection

- Select the latest actually completed Edition and the ongoing Edition (inclusive local end date), otherwise nearest announced future Edition at the fixed date.
- Assess each candidate against currentDate in its own supplied timeZone, or UTC when none is supplied.
- Ongoing means startsOn <= local reference day <= endsOn.
- Select an ongoing candidate before a future one.`;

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
- An import correction labelled same edition refers to the corrected imported realization, not automatically to every other weekend on the page.`;

const generalFacts = `## Supported targets

- Do not infer a future Edition from annual recurrence.
- Null means no supported selected target.
- Every non-null target, including a saved Edition, needs inspected source evidence that supports its temporal role.
- If completion or announcement is not established, return that slot null and explain the saved candidate only in checks and unresolved.
- Event names also need evidence and reasons.

## Edition facts

- Propose only assigned fields. Resolve only permitted Edition slots; return null for unassigned slots.
- If no Edition selector is assigned, assess Event identity without temporal selection. Selection context grants no field write permission.

## Schedule status

${scheduleStatusRule}

- Keep date certainty separately in dateState.
- For a past Edition with proof of completion and a complete matching range, explicitly set scheduleStatus to scheduled when its saved status is announced.
- Saved dates can supply the range for an unchanged selected Edition.

## Attendance estimate

- sizeEstimate is a participant estimate, not capacity or repeated admissions. Assess each selected Edition separately.
- An official recurring participant count, or a past count with an explicit similar-scale expectation, can support it without a current total, unless year-specific evidence conflicts.
- If the only new evidence is capacity, repeated admissions or no estimate, omit sizeEstimate and mark its check verified. Omission preserves saved data; clear deletes it. Clear needs evidence that explicitly retracts or contradicts that Edition's saved estimate.
- Keep the year, population and qualifications in the reason, including counted volunteers, artists or staff.

## Permissions

- Never rename a saved Event or set timezone.
- No links, taxonomy, price or place values.
- Enforce supplied field permissions.

## Shared evidence and finding rules

${boundary}

## Return revisions
${returnInstructions}

- In every return reply, copy decision, eventId, observedEventName and both Edition keys from the first accepted targets. Keep null slots null. Use null for an unsupported returned field, with a check explanation; do not remove its fixed target.`;

export const generalInstructions = `## Event identity

- Own Event identity, Edition selection and common facts.
- For add, establish identity from inspected sources and return eventId null.
- Duplicate checks run before source collection.
- For refresh, compare source identity with the single savedEvent and copy its id into eventId.
- Temporal uncertainty alone never requires an uncertain identity decision.
- When identity is established but Edition ordering or matching is unresolved, return targets with that slot null, unfinished temporal checks and a specific question; other supported targets remain usable.

- A saved official URL can be an incorrect link to a homonym.
- Assess Event identity from the literal name, official association and country context.
- Venue, locality, genres and indoor/outdoor format can change between Editions.
- Those changes within the same country alone do not establish a different Event or require a full refresh.
- An absent saved locality is unknown, not a contradiction.
- Confirm the same Event when source identity is supported despite those Edition changes.
- A country conflict must concern the target Event. Exclude an inspected homonym once a correct official source confirms the saved Event identity.
- When Event fields are permitted, that source can repair the saved official URL.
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

- The visible text of a link on the organizer's ticket page can give the programme dates.
- For example, a link labeled 12.08. - 15.08.2028 next to the 2028 four-day festival pass gives the complete range.
- Use the surrounding text to distinguish programme dates from dates for sales, camping, or single sessions.
- Different time zones or overlapping written date labels alone do not make that ordering unresolved.

${editionKeys}

## Date conflicts

- Read literal quotations before relying on Reader editionClues; those clues are fallible hints.
- Assign a shared ticket block to the year of an inspected page with the same exact product URLs. Exclude that block from older Editions' date conflicts.
- When the requested independent official announcement explicitly confirms programme dates and rejects the conflicting headline, use that correction; do not keep the old unresolved label as a veto.
- Retain a real unresolved conflict when the new evidence does not resolve it.

${temporalSelectionRule}

- Explain exclusions in checks.

## Completion

- An official history entry that describes a past realized festival can establish completion; it does not need the exact word completed.
- A report of actual attendance or gate admissions for a past dated programme establishes that it took place, even if repeated entries prevent a unique participant estimate.
- Do not confuse insufficient size evidence with insufficient realization evidence.
- An official photo or video collection tied to a past Edition can establish completion. Links published after its programme dates can suffice without an explicit completion statement or opening each item.
- An archive placeholder, a trailer, an artist announcement, a pre-event sales page or a cancellation does not establish completion.
- Saved chronology is context, not source proof.

${generalFacts}`;

export const conferenceGeneralInstructions = `Confirm the conference identity from the organizer. On add return eventId null. On refresh use the saved Event ID and preserve its name. The series can change country between Editions. A standalone camp, meetup or hackathon is outside this intake. A conference can include any of them.

${selectionChecks}

Select the ongoing or nearest announced Edition by date. Use the venue programme dates when the Edition has a venue, including related workshops and sprints. An online extension does not keep a venue programme current. Use the announced dates of an entirely online Edition for selection.

Check attendance only for the selected Editions. Skip a new online-only Edition. Skip a saved online-only Edition when attendanceMode is outside the assignment. When attendanceMode is assigned, keep the same saved Edition if it moves online and propose online_only. Unknown attendance is allowed. Return a null slot for each skipped Edition and explain it in its selection check. Do not select a later Edition to fill the slot.

${editionKeys}

${temporalSelectionRule}

Use the organizer's announcement or dated account to establish the selected Edition. Keep attendance mode and spoken languages separate from participant counts and technologies. Follow the supplied field rules.

${generalFacts}`;
