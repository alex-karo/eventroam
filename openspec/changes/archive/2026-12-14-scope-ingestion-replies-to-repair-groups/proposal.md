# Proposal

## Why

A correction asks a specialist for a full reply even when one field needs a change. The correction can repeat unrelated fields and their checks.

## What Changes

- Ask each role for corrections to the assigned groups in the return.
- Keep the selected Event and Editions, the original conversation, and the per-group return limit.

## Requirements

- Ingestion applies a correction only to the requested groups.
- Operators can see the reason and evidence for a correction or omission in the report.

## Acceptance criteria

- A correction can fix one group while other fields and their checks stay intact.
- A correction outside the request cannot change the catalog.
- Existing date and status dependencies, supported omissions, and evidence checks apply during a correction.
- Each pass uses the existing Decider request and return limits.

## Impact

The change affects agent replies during a correction. The initial role replies and the saved report format stay compatible.
