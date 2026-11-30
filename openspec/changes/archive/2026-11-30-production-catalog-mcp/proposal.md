# Proposal

## Why

The owner uses Studio chat to read the production catalog and start ingestion. The owner wants to do this work in their own Codex chat with the same catalog and job queue.

## What Changes

- Give Codex access to the production tools `query_catalog`, `add_events`, and `refresh_events` through MCP.
- Give Codex a dedicated production credential for this endpoint.

## Requirements

- The owner can read the production catalog, job progress, and saved ingestion reports from Codex.
- The owner can submit an add or refresh batch to the production queue from Codex and receive its batch ID and accepted count.
- Add and refresh requests from Codex use apply mode only.
- The production MCP endpoint requires authentication. Its client credential grants access only to that endpoint.

## Acceptance criteria

- An authenticated Codex client lists the three catalog tools, reads an Event ID, and looks up job progress and saved reports.
- Add accepts complete Event descriptions. Refresh accepts distinct existing Event IDs. Each valid call saves one batch of 1 to 200 items. An invalid selection saves zero jobs.
- Both MCP write tools omit the `dryRun` input. Each accepted batch uses apply mode in the existing queue.
- The production MCP endpoint rejects requests with missing or invalid credentials. The Studio UI and other public API routes require the Studio credential.

## Impact

The owner can use Codex for catalog reads and ingestion requests. Eventroam serves the MCP endpoint and executes queued work in Studio. The production access configuration belongs in `self-hosted`.
