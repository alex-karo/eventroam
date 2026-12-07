# Proposal

## Why

The catalog MCP server can queue an add or refresh. The owner needs a direct way to correct a record, remove a link, or control publication. Studio requires the prior values for an edit and supports a smaller set of changes.

## What Changes

- Add MCP tools for field edits, link edits, and publication.
- Return a short result for each requested record. Record actual changes in catalog history.

## Requirements

- The owner can change Event and Edition fields with their new values. The owner can clear nullable fields and replace Edition prices and terms.
- The owner can add, update, and remove links by their catalog owner. The tool can apply several link actions for the same owner together.
- The owner can publish or withdraw Events and Editions with the existing publication rules.
- The tools validate the complete request before writing and report invalid input. A failure for one valid target leaves that target intact and permits other targets to succeed.
- The tools report target results in request order and identify saved link IDs after an add or update. The catalog records each change with an MCP actor.

## Acceptance criteria

- An authenticated MCP client can discover the three tools and edit a record with its ID and new values. The write preserves omitted fields and clears fields that accept explicit null.
- An invalid argument rejects the full call. A foreign link ID fails its target, and a valid target in the same call can commit.
- A link-only delete needs the owner and link ID. An absent link returns an unchanged result on a repeat. A URL correction returns the current link ID.
- Withdrawal hides public records according to the existing publication rules. A publish batch can publish an Edition before its Event regardless of request order.
- Unauthenticated requests and direct REST execution cannot perform these edits. A successful change produces catalog history. An unchanged or failed target produces no new history.

## Impact

The catalog MCP tool list changes. The existing token controls access to the new tools. Studio approval, ingestion, and the database schema keep their current contracts.
