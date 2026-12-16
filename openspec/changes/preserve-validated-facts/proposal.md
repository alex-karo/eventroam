# Proposal

## Why

One disputed upgrade can remove all admission prices. A disputed genre can remove the event type and prevent publication. Repeated corrections can return the same facts.

## What Changes

- Keep independent facts that pass validation. Identify the disputed offer or term in the correction.
- Check for a clearly supported missing event type or main programme setting. Limit Editor to overall conflicts and evidence search.
- Measure completeness in Main and Regression.

## Requirements

- A reader can see supported offers and terms when another independent change fails.
- An operator can identify the disputed change and any required classification omission.
- The same validation work uses at most the existing number of Decider calls.
- A supported correction can replace a wrong saved fact. Editor can still block a wrong Event or Edition.
- Eval results expose missing expected facts even when a proposal contains no offers or terms.

## Acceptance criteria

- A valid pass survives a rejected upgrade. An unsupported base price cannot survive through a different pass.
- A disputed genre leaves a supported festival type and topic intact. A failed replacement preserves the saved term.
- A repeated failed proposal with the same evidence ends the correction loop. A new source restriction can invalidate an offer.
- The required checks share the existing requests. A missing answer stops ingestion before writes.
- Clear evidence for an omitted event type or main programme setting prompts a review. An unknown optional value alone causes no correction.
- Overall review distinguishes a corrected saved field from a different target and keeps ticket selection with Tickets.
- Eval results flag a missing expected pass and a missing festival type.

## Impact

This change affects ingestion review, repair reports and eval expectations. Compare results with the same eval definitions. Existing catalog data needs no migration.
