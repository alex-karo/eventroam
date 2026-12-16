# Remove the ingestion Editor

## Why

Editor reviews plans after role validation. In the last comparison, it made 86 model calls. Its only return asked for four values that the catalog already had.

## What Changes

- Remove editorial review and returns from new ingestion runs.
- Let specialists look for missing evidence in saved source pages while they work.
- Use the existing role and catalog plan checks before a write.

## Requirements

- New ingestion runs use role validation and catalog plan checks to prepare writes. There is no final Decider call.
- Specialists can use verified passages from saved pages to support their own proposals.
- Operators can still read reports from runs that used Editor.

## Acceptance criteria

- A new run can prepare a valid plan without calling Editor. An invalid plan still stops before catalog writes.
- A specialist can cite a verified passage from a saved page. An unknown evidence reference cannot support a change.
- A stored report from a run with Editor remains readable.
- Compare three Codex runs per case for Main and Regression Pipeline on main, the current version, and the version without Editor. Report fact coverage and token cost.

## Impact

This change affects ingestion runs, Studio, and ingestion evals.
