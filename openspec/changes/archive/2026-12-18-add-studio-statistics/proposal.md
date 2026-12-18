# Proposal

## Why

The owner needs one view of ingestion results and catalog health. Separate reports make it hard to see how much research leads to changes and which Events need another check.

## What Changes

- Add a private, read-only Statistics page at `https://stats.eventroam.org/`.
- Use only existing data in the catalog database. Keep detailed investigation in Studio and record access in MCP.
- Exclude automatic refresh, new data collection, calendar views and comparisons with previous periods.

## Requirements

- Let the owner use the Studio username and password to open Statistics, even when Studio is offline.
- Give Statistics its own dark visual design, independent of the public sites and Studio.
- Use a compact English layout with fixed filters, section links and a manual Refresh control.
- Show both catalogs together or separately. Show only Apply activity. Filter it by preset period and mode. Use Lisbon time.
- Summarize catalog size, upcoming Editions, queue state, ingestion activity and confirmed changes.
- Flag failed runs, missing reports, queue delays and published Events that need attention.
- Show searches, page reads, failed reads and unresolved questions. Show runs and page reads over time.
- Show publication, freshness, completeness and geographic coverage for the current catalog.
- Distinguish zero, missing data and partial coverage. Explain the calculation and sample size for each metric.

## Acceptance criteria

- The owner can open the page on desktop and mobile with valid Studio credentials. Missing or incorrect credentials deny access.
- Public hosts return 404 for `/stats`. The private page shows only aggregates, offers no write actions and sends no analytics events.
- Statistics retains its layout, typography, colors and controls without the public site or Studio styles.
- Overview, Ingestion and Catalog health load together on entry and on manual refresh. Overview includes warnings. Ingestion includes research metrics.
- The initial view shows both catalogs, seven Lisbon days and both modes. Refresh keeps the filters and updates the time. The page does not poll.
- Catalog, Period and Mode are the only filters. Period and Mode leave current catalog and queue figures unchanged. Catalog applies to all sections.
- Completion counts successful and partial runs among successful, partial and failed runs. A failed write counts as a failure even after successful research. Skips and missing results do not affect the rate. Partial research alone triggers no alert.
- Preview contributes no activity or queue counts. Repeated changes to one existing Event or its Editions count as one updated Event in the selected period.
- A page read twice in one run counts once for that run. Missing reports reduce coverage for research metrics. They do not erase confirmed changes.
- Successful and partial runs both reset the age of an eligible check, even without changes. A failed run keeps the previous check date.
- A published Event with no known check has a separate count. At 90 days the Event enters the oldest group.
- The page distinguishes published Events without current or upcoming public Editions from unpublished Events. It shows data gaps without exposing individual records.

## Impact

The owner gains a separate host. The operator manages access with the existing Studio credentials. Public catalog visitors have no access to Statistics.
