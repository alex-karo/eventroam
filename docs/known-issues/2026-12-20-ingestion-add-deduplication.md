---
type: Known issue
title: Add can skip the wrong Edition or create a duplicate
description: Early matching can skip a different Event, and add has no duplicate check at write time.
status: draft
tags: [catalog, ingestion]
---

# Add can skip the wrong Edition or create a duplicate

## Early skips

The December 20, 2026 production audit found 12 early skips based on a saved Event name or alias and a country. PLATFORMday NYC Q1 matched the saved Edition. The other 11 skips require review. Knowledge Graph Conference in New York matched ServiceNow Knowledge in Las Vegas. POLAR matched Hackfest from a mention in the note.

The check searches the full note. One matching name or alias and country can stop the run before source collection. The check has no match for the requested city, dates or Edition number. Inspect `inputDuplicate` in the run report to see the saved Event and the reason for the skip. [Early match](../../src/ingestion/research/input-duplicate.ts)

## Duplicate writes

The same audit found the Austin Edition of Software Quality Summit under four Event IDs. It found LLMday NYC Q1 under three Event IDs. Add checks for duplicates only before collection. Parallel jobs can both proceed before either writes. A later write can create another Event with a slug suffix. [Catalog plan](../../src/ingestion/catalog-plan.ts) · [Catalog write](../../src/ingestion/catalog-write-stage.ts)

A future fix needs to distinguish an existing series from an existing Edition. It also needs to check current catalog records during the write transaction, including records from earlier attempts and parallel jobs.
