# Protect Edition and ticket facts in ingestion

## Why

Eval traces show wrong Edition dates, lost prices, and a past Edition error that stopped independent work on the current Edition.

## What Changes

- Check Edition selection against saved date ranges and the organizer's schedule.
- Keep supported facts when an independent Edition, field, or offer fails.
- Report actual collection gaps and final ticket facts.
- Improve specialist search results and check the affected cases in evals.

## Requirements

- Ingestion preserves an independent, supported current Edition when an optional past Edition change fails.
- Ingestion preserves distinct saved Edition ranges and excludes a postponed Edition without replacement dates from current selection.
- Ticket repairs preserve supported offers and identify the applicable sale period.
- Reports distinguish an unpublished optional value from unfinished collection.
- Specialist search favors source text that can support a proposal. Semantic checks use the existing role requests.

## Acceptance criteria

- Rise can keep current facts after a past schedule error. The two October weekends keep separate ranges.
- The postponed fixture produces no Edition changes. EuroPython uses the price applicable on the run date.
- Bandol eval checks structured prices. Unknown seller currency does not produce an invented currency.
- A supported Festival country survives an unrelated Location error. A missing optional Edition name does not make collection partial.
- Search can return supported body text ahead of navigation. The same role request carries the added semantic checks.
