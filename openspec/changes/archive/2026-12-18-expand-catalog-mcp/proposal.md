# Proposal

## Why

Codex uses SQL for common catalog and queue reads. The owner opens Studio to inspect traces, read logs, and cancel pending jobs. Codex cannot create an Edition from known facts or remove a duplicate record. The owner needs these operations in the catalog workflow.

## What Changes

- Add catalog search and record cards. Add version checks to direct edits.
- Add batch discovery, status, cancellation, and ingestion diagnostics.
- Add draft Edition creation and permanent removal of an Event or Edition with a preview and Codex approval.
- Defer record merge.

## Requirements

- Find Events by name, alias, slug, or URL, and identify the correct Edition from the results.
- Open an Event or Edition card with saved facts, version, publication state, and link ownership.
- Apply a direct edit only to the version the caller specifies, if given.
- Find recent ingestion batches, read their progress and attempt results, and cancel pending jobs.
- Inspect steps, failures, and related log entries for an ingestion attempt or job.
- Create a draft Edition under an existing Event from known facts.
- Show the full effect of a removal before the owner confirms the write in Codex configured for manual approval.
- Permanently remove the selected records while keeping the audit history, ingestion reports, and public URL reservations.

## Acceptance criteria

- Search returns distinct candidates for an ambiguous name or alias, including names with non-ASCII characters. A saved official link returns all matching owners. A current or former public URL on a configured public origin identifies its live owner, including a URL with a trailing slash or a redirect to another host. Each Edition match returns its details once. Bounded results show how to read the next page. A response above the output limit asks the caller to reduce the page size.
- An Event card lists its Editions. An Edition card identifies its parent and the owner of its displayed links. Cards return full saved text within the output limit. A routable record has its canonical public path and, if its public origin is configured, its URL. This includes cancelled and postponed Editions with public pages.
- A direct edit with a stale version fails for that target. Existing calls without a version still work.
- Recent batches can be found after a lost receipt. Status counts each job once and lists all its attempts separately, with the saved outcome or a clear indication of missing or unreadable report data. An invalid saved job request is marked as unreadable. Its ID, status, and the other jobs remain available.
- Cancellation affects pending jobs only. A second cancellation reports zero additional cancellations.
- Diagnostics take exactly one attempt or job ID and return a step timeline and related application logs with the matching session ID when available. They indicate missing or incomplete trace or log data and still return available report evidence. New attempt and job logs are available with logging enabled and tracing disabled, including a job with an invalid saved request that fails before an attempt starts. Log paging can continue past a page that has no visible entries. Use Studio to inspect older logs without the session ID.
- A new Edition is a draft and has a saved ID. A duplicate key or a key that would use another identity's reserved public URL fails without a write.
- The removal preview lists the exact record, any Editions to delete, and the affected public pages. The preview leaves the catalog unchanged.
- The configured Codex client shows the matching preview before it asks the owner to approve the removal tool call. Decline sends no removal call to MCP. A write with a stale preview fails. A retry of a committed removal returns the same receipt.
- Removing an Edition leaves its Event and sibling Editions in the catalog. Removing an Event deletes its Editions. A pending or running refresh job for the affected Event blocks removal.
- Deleted records leave catalog search and public views. Their former public URLs return 404 and stay reserved. The deletion receipt and earlier audit and ingestion records remain readable.

## Impact

The catalog MCP server gains typed tools for daily operations. Codex supplies the manual approval for removal through its tool approval settings. A catalog migration preserves history and URL reservations after deletion.
