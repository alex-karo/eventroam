# Tasks

## 1. Catalog history

- [x] 1.1 Add the nullable run reference. Check that the migration preserves existing audit rows and their immutability and that SQLite enforces the new foreign key.
- [x] 1.2 Write the run ID and optional field URLs in the catalog transaction. Check that a replay with the same operation and different audit metadata returns the saved result and preserves the first audit record. Check that a failed write or dry run leaves no audit entry.

## 2. Ingestion

- [x] 2.1 Pass the attempt ID and approved page citations to the writer. Use a workflow test to check that all saved audit records point to the run, including rows for operations with no citations. Check distinct field sources in one record, page deduplication, and uncited fields. Check the existing report and saved apply result shapes. Verify that the saved prepare step contains no field-to-URL map.
- [x] 2.2 Check the grouped action mapping with focused cases. Verify that a proposed link equal to the saved value contributes no citations. Check the location text and coordinate citations, including a coordinate correction supported by a page without a selected source point.
- [x] 2.3 Document the join to `ingestion_runs` and the `sourceUrls` field in the [catalog SQL skill](../../../../src/mastra/catalog-assistant/skills/catalog-sql/SKILL.md). Run `pnpm run docs:check`.
