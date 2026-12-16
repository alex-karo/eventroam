# Replace the ingestion Editor with role validation

## Why

The Editor checked specialist decisions after the workflow assembled the plan. It could ask owners to correct facts they had already supplied. A local error could also block unrelated facts, such as a valid pass beside a disputed upgrade.

## What Changes

- Remove the Editor from new ingestion runs. Give specialists access to verified passages from saved pages.
- Check proposals and corrections with code and PPLX Decider while the owner can still correct them.
- Keep approved facts when an independent proposal fails. Report the reason for each return and final omission.

## Requirements

- Festival and IT ingestion use role validation and catalog plan checks before a write. No final model review is required.
- Specialists can cite verified source passages. Each owner can correct only the requested fields. Approved independent data stays in the plan.
- If Decider cannot complete a required check, ingestion stops before catalog writes and reports the failure.
- Reports distinguish an unpublished optional value, an unfinished collection check and a rejected proposal. Reports from runs with Editor remain readable.

## Acceptance criteria

- A supported plan can write without Editor. An invalid identity, country or plan stops the write. A missing or invalid Decider answer also stops the write, during either the first check or a correction.
- The first validation checks assigned decisions, including omissions. A correction can fix one field or explain why it should stay unchanged. Unrequested changes cannot alter the plan. An unknown evidence ID in an optional group can be fixed or omitted within the repair limit.
- A supported current Edition survives an independent past Edition error. Separate saved dates keep their keys and ranges. A postponed Edition without replacement dates is excluded from current selection.
- A valid admission offer survives a disputed upgrade. A price uses the applicable sale period. An unknown currency stays unknown. A failed term replacement keeps the saved choice, and an independently supported description or term remains eligible.
- An office address alone does not establish a venue. Approved locality data can survive venue rejection. Point IDs, country and precision must pass code checks.
- A specialist can cite an exact passage from a saved page. An unknown reference cannot support a change. A stored Editor report remains readable.

## Impact

Add and refresh need OpenRouter access when Decider runs, even if the owners use another provider. This change affects ingestion, Studio run reports and evals. Existing catalog data needs no migration.
