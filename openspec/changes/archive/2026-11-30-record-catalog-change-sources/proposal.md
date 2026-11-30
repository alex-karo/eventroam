# Proposal

## Why

Catalog history shows what ingestion changed. A history record does not identify the ingestion run or the page that supported a change.

## What Changes

- Record the ingestion run and source URLs in private catalog history.

## Requirements

- An operator can find all cited pages for a field that ingestion changed.
- An operator can find the ingestion run directly from each new history record that it creates.

## Acceptance criteria

- A saved history record identifies the pages that supported each cited change. Two fields in the same record can refer to different pages.
- A change with two citations from one page and one citation from a second page lists both pages once.
- A change with no page citation has no page reference. History created before this change remains readable.
- Each new audit record from ingestion points to its run, including records with no page citations. Earlier records and writes outside ingestion have an empty run reference.

## Impact

The scope is the stored audit record for ingestion writes.
