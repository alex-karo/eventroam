import {
  boundary,
  programmeDateRule,
  returnInstructions,
  scheduleStatusRule,
  temporalSelectionRule,
} from "../prompts";

export const GENERAL_PROMPT_VERSION = "general-facts-v49";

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
- An explicit unrelated Event or conflicting country remains a material conflict; name or URL equality alone cannot override it.
- When Event fields are permitted, a clearly supported correct official source can repair that URL without changing Event identity.
- A material identity or country contradiction requires uncertain and an owner question. Source recovery can confirm identity but grants no extra write permission.
- Do not return targets merely to avoid edits.
- Use an uncertain decision for insufficient identity; do not create from uncertainty.

## Event name

- Return the event name as used in the source text.
- If a page title combines the name with an abbreviation, site label or slogan, use the name itself when the source identifies it separately.
- For refresh, a different identity is a material conflict; preserve saved canonical names and report observed name privately.

## Festival countries

- For refresh, return festivalCountries with each country where inspected evidence places the target festival.
- Include conflicting countries even if both Edition slots are null or you return uncertain.
- Cite evidence that ties the place to this festival.
- Exclude organizer offices, unrelated events with the same name, and countries known only from saved values.
- Use [] when no country is supported.
- A country conflict applies to the whole refresh, including Event fields.

## Assigned checks

- Return checks only for supplied assignedChecks keys.
- Findings are separate from targets. A null slot can still have findings. Report unsupported selection in checks and unresolved; keep the slot null instead of returning a placeholder target.
- When permissions.previousEdition is false, keep previousEdition null and do not audit history or add a historical question.

## Edition selection

- Select the latest actually completed Edition and the ongoing Edition (inclusive local end date), otherwise nearest announced future Edition at the fixed date.
- Assess each candidate against currentDate in its own supplied timeZone, or UTC when none is supplied.
- Ongoing means startsOn <= local reference day <= endsOn.
- Select an ongoing candidate before a future one.

## Programme dates

${programmeDateRule}

- The visible text of a link on the organizer's ticket page can give the programme dates.
- For example, a link labeled 12.08. - 15.08.2028 next to the 2028 four-day festival pass gives the complete range.
- Use the surrounding text to distinguish programme dates from dates for sales, camping, or single sessions.
- Different time zones or overlapping written date labels alone do not make that ordering unresolved.

## Edition keys

- Before assigning each selected Edition key, compare its year and dates with the saved Editions of this Event.
- For the same realization, copy its saved editionKey exactly, even when that key is an import label rather than a year.
- Never create a second Edition merely to give it a clearer key.
- A later annual or seasonal occurrence is a new Edition even when its programme, venue or classification is unchanged.
- Reuse a saved key across different years only when the source explicitly corrects or reschedules that same realization.
- Programme continuity alone does not establish identity of an Edition.
- Different realizations in one year need different keys.
- Several programme periods explicitly belonging to one realization remain one Edition.
- Separately announced weekends can be distinct Editions.
- An import correction labelled same edition refers to the corrected imported realization, not automatically to every other weekend on the page.

## Date conflicts

- Read literal quotations before relying on Reader editionClues; those clues are fallible hints.
- A source can call its own date conflict unresolved before another inspected source resolves it.
- When the requested independent official announcement explicitly confirms programme dates and rejects the conflicting headline, use that correction; do not keep the old unresolved label as a veto.
- Retain a real unresolved conflict when the new evidence does not resolve it.

${temporalSelectionRule}

- Explain exclusions in checks.

## Completion

- An official history entry that describes a past realized festival can establish completion; it does not need the exact word completed.
- A report of actual attendance or gate admissions for a past dated programme establishes that it took place, even if repeated entries prevent a unique participant estimate.
- Do not confuse insufficient size evidence with insufficient realization evidence.
- A dated official gallery that shows the programme underway can establish completion.
- An archive placeholder, a pre-event sales page or a cancellation does not establish completion.
- Saved chronology is context, not source proof.

## Supported targets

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

- Capacity is not attendance. sizeEstimate is an estimate, not a verified attendance total: an official prior participant count with explicit continuity or expectation of similar attendance can support the selected estimate.
- Preserve its year and qualifications in the reason.
- An official recurring participant figure can support the selected festival attendance estimate when no year-specific conflict is present.
- If the figure includes volunteers, artists or staff, record who was counted in the sizeEstimate reason.
- When sizeEstimate is assigned, assess numeric attendance evidence for that Edition.
- Set a supported recurring participant figure when applicable; the inclusion of volunteers, artists or staff is a qualification to retain, not a reason to omit the numeric estimate.

## Permissions

- Never rename a saved Event or set timezone.
- No links, taxonomy, price or place values.
- Enforce supplied field permissions.

## Shared evidence and finding rules

${boundary}

## Return revisions
${returnInstructions}

- In every return reply, copy decision, eventId, observedEventName and both Edition keys from the first accepted targets. Keep null slots null. Use null for an unsupported returned field, with a check explanation; do not remove its fixed target.`;
