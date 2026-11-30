# Proposal

## Why

Eventroam needs the current Mastra packages and the DuckDB fix for recovery after an interrupted checkpoint.

## What Changes

- Update the Mastra packages used by Eventroam.
- Keep the current workflow retention, model call limits, and logging rules with the new runtime.

## Requirements

- Studio and its backup command use a DuckDB engine that includes the checkpoint recovery fix.
- Studio can read data from the previous runtime and use it in the current backup and restore process.

## Acceptance criteria

- The Studio image reports DuckDB 1.5.6 and recovers committed records from a test database with an interrupted checkpoint.
- The backup command checks and checkpoints the test database. A local restore passes verification and retains records from the previous runtime.
- Tests confirm that workflow retention completes, model retries obey the call limit, and logs omit private provider error data.

## Impact

Studio, diagnostics databases, model calls, and backup maintenance use the updated runtime. Checks use local test data.
