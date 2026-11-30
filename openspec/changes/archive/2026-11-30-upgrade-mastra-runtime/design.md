# Design

## TL;DR

Update the Mastra packages together. Keep the DuckDB Node API and native bindings at 1.5.6-r.2. Adapt backup retention, model step limits, and logging to the new versions.

## Key decisions

- Use the Hono version that Mastra uses. Both packages must use the same middleware types.
- Use LibSQL to initialize its workflow tables and clean up both workflow storage formats. Keep the existing 90-day policy. Require a successful result for each format.
- Use the native model step limit. Mastra counts completed steps and excludes retries. Keep the existing final step without tools and the retry policy for explicit provider capacity failures.
- Remove raw provider API and retry errors from stderr and stored logs. Mastra sends the same error to both destinations. Keep storage failure messages and the application diagnostics.

## Risks and validation

- Start Studio on LibSQL files from the previous Mastra runtime. Verify old records after backup and restore.
- Open a copy of the old DuckDB database in the Studio image after an interrupted checkpoint. Check committed records and run the backup commands with a local restic repository.
- Run the provider retry and observability tests. Confirm that a failed provider call keeps its safe diagnostic fields and that private error data is absent from stderr and stored logs.
