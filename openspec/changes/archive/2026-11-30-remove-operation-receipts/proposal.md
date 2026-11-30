# Proposal

## Why

Studio checks its pending approval state before it starts a catalog edit. An ingestion restart builds a fresh plan with new operation keys. The owner accepts the loss of stored results for exact repeats.

## What Changes

- Remove the saved results that the catalog writer uses to replay operations.
- Keep operation keys in catalog history and keep `report.receipts` in ingestion reports.

## Requirements

- Studio uses the pending card to authorize an edit. The writer evaluates each accepted edit against the current catalog.
- Ingestion reports keep the result of each operation and the key that connects it to catalog history.

## Acceptance criteria

- An upgrade removes stored results for exact repeats and preserves existing catalog history and ingestion reports.
- A Studio approval reports the result for each target. A second approval of a completed card in the same chat cannot start a write.
- A saved ingestion report still contains operation results. Its operation keys match the history entries for committed changes.

## Impact

The database upgrade removes old stored results for exact repeats. Studio can still resume a card that is pending in a restored chat. If that chat is older than the catalog, the writer can apply its old values to the current catalog.
