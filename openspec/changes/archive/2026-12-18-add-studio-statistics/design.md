# Design

## TL;DR

- Caddy protects `stats.eventroam.org` with the Studio credentials. The existing Next.js web service serves the page independently of Studio.
- Render all three sections together with a separate layout and styles. The owner selects a catalog, a period and a mode. Activity covers Apply runs only.
- Read only the catalog database. Separate current catalog and queue state from historical attempts and confirmed changes.
- Report coverage for each calculation. Missing reports affect only the figures that need them.

## Contracts

Proposed request for the [owner page](proposal.md#acceptance-criteria). The example shows the default filters.

```http
GET /?catalog=all&period=7d&mode=all HTTP/1.1
Host: stats.eventroam.org
```

| Filter | Values |
| --- | --- |
| Catalog | All, Festivals, IT |
| Period | Today, 7D, 30D, 90D, All |
| Mode | All, Add, Refresh |

Submit a GET form to `/`. Validate the three choices on the server. Reject invalid selections with a short error. Label the activity as Apply only. Keep Refresh as the only submit action.

## Architecture

### Host and access

The [deployment repository](../../../../docs/infrastructure.md) owns DNS, TLS and Caddy. In `self-hosted/remote-server/caddy/Caddyfile`, require Basic Auth on every path of the new host. Reuse `EVENTROAM_STUDIO_USER` and `EVENTROAM_STUDIO_PASSWORD_HASH`. The MCP exception applies only to Studio. Keep credentials in Caddy and remove the Authorization header before proxying to `eventroam-web:3000`.

Caddy maps the host root to the internal Next.js route `/stats`. Preserve the query, the host and the paths of Next.js assets. The web service has no public port. Before reading statistics, check the exact host on the server. Return 404 for `/stats` on public and unknown hosts. Keep the private host outside the [public site list](../../../../src/site/site.ts). Send `Cache-Control: private, no-store` for the page and its data. Exclude Statistics from indexing and public sitemaps.

### Page and styles

Use a Server Component in `src/app/stats/page.tsx` and React components in `src/features/statistics/`. Return all three sections on entry and on Refresh. Pass only aggregates to the view. Keep source text, identifiers, private links, prompts, reports and raw errors on the server.

Place the public pages under a route group with their own [root layout](../../../../src/app/(public)/layout.tsx). Keep their URLs. Load [globals.css](../../../../src/app/(public)/globals.css) and the analytics banner only in that layout. Exclude the private host from [client instrumentation](../../../../src/instrumentation-client.ts) and [error reporting](../../../../src/app/global-error.tsx).

Give Statistics its own layout and local CSS modules. Define its base rules, colors, typography, spacing, controls and charts there. Use system fonts. Exclude public and Studio styles, shared theme variables, Tailwind utilities and map styles.

### Read model

Use a server-only module in `src/statistics/` for filters, queries and calculations. Open the configured catalog database (`eventroam.sqlite`) with the [read-only connection](../../../../src/db/connection.ts). Read catalog records, `ingestion_jobs`, `ingestion_runs` and `catalog_changes` from the [existing schema](../../../../src/db/schema.ts). Store no statistics.

Keep the [web import boundaries](../../../../docs/project-structure.md#boundaries). Share only pure input readers with ingestion. Keep job execution, writers and the Studio runtime out of the web service.

Select attempts before reading report fields. For large periods, process reports in bounded batches and yield between batches so the web service can answer public requests.

## Key decisions

### Scope and presentation

Use one request time for the Updated label and all cutoffs. Group attempts by start date in `Europe/Lisbon`. Use local midnight through the next local midnight, with an exclusive end. Day presets include today. All covers the full retained history. Keep daily charts within that period.

Use a dark English layout with fixed filters and section links. Use two columns for charts and one on narrow screens. Give each chart text labels and values. Make metric explanations available by keyboard and touch.

- **Overview** has eight cards. Show total Events, upcoming Editions, runs, completion, Events added, distinct Events updated, pages read and pending/running jobs. Place warnings below the cards.
- **Ingestion** combines activity, outcomes, saved changes and research metrics. Include research in the initial response and each refresh.
- **Catalog health** shows current status, freshness, completeness and geography. Only Catalog affects this section and the queue.

Show only nonzero warnings in Overview. Apply the activity filters to failed attempts and missing reports. Use the current queue delay, stale Events, unknown freshness and Events without upcoming Editions for the selected catalog. Mark errors in red, warnings in amber and information in neutral text. Keep partial results in Ingestion.

Use `0` for a known zero and `—` for missing values or an empty denominator. Show measured and eligible counts with coverage for partial samples. For ratios, use the same eligible records on both sides. Show gaps in charts for missing data. Explain the unit, sample and exclusions in the tooltip.

### Jobs and attempts

Count pending and running jobs with `dry_run = 0` once each. Share the target parsing rules from [jobWorkflowInput](../../../../src/ingestion/jobs/store.ts) without importing the queue store. For Add, use the requested catalog. For Refresh, use the Event catalog. Follow the [ingestion default](../../../../src/ingestion/runs.ts) of Festivals when the catalog is unset. Flag pending jobs older than 30 minutes from creation.

Select [attempts](../../../../src/ingestion/runs.ts) with saved `dryRun = false` before calculating any activity metric. Count direct runs and retries separately. Use saved mode and homeScope. Follow the [report compatibility rules](../../../../src/mastra/catalog-assistant/skills/catalog-sql/SKILL.md). Legacy attempts without a catalog belong to Festivals. Interpret reports only for versions 7–9. Keep row totals for unsupported or unreadable reports and reduce coverage for dependent measures.

Mark a missing final report if the attempt has ended, a later attempt took its place, or its saved duration limit has passed without a report. A limit breach indicates a late report. It does not prove a failed write. Keep attempts still within the limit separate.

Show daily runs, Add and Refresh totals, mean recorded duration and the result distribution. Use one function to classify attempts for both completion and freshness. Apply the period and mode filters only to activity.

1. A failed attempt, failed outcome or failed research takes precedence. A write can fail after successful research.
2. Show one Skipped total. Exclude these attempts from completion.
3. For the rest, use successful or partial research. Divide their combined count by successful, partial and failed attempts. Exclude unknown and unfinished attempts.

### Saved results

Count actual changes only for Apply. Each [audit row](../../../../src/db/schema.ts) counts once. Use its run ID first, even if the report is missing. A later host failure does not undo a commit.

For rows without a run ID, pair [operations](../../../../src/catalog/operations/operation.ts) with changed receipts by position. Match the operation key, subject type, ID and version. The key alone can match different subjects. Exclude ambiguous matches. Resolve each Edition's parent through its Event ID. The [writer](../../../../src/catalog/write/apply-operation.ts) records creation at version 1.

- Show Added and Updated counts for Events and Editions. Count each subject once per category across the period.
- A creation counts as Added even if the same run publishes the subject. Only a later run can count it as Updated. A change to an Edition also counts for its existing parent Event.
- Show Unchanged runs separately. Divide runs with confirmed changes by runs with a known write result.

### Research

Use the [saved report](../../../../src/ingestion/contracts.ts) in `ingestion_runs.report_json`. Sum `budget.searches` for search attempts and count entries in `unresolved` for open questions. Count distinct successful final URLs in `sources` per attempt. Count failed fetches separately from unsupported reads. Show daily pages read and the mean per attempt with a known page count.

### Catalog health

Count Events and Editions by draft, published and withdrawn state. Include unassigned records only in All. Use published Events for freshness and geography. Count distinct countries and country/locality pairs across their published Editions. Count each Event once per country, even across many Editions. An Event can occur in more than one country.

Use [public discovery](../../../../src/catalog/read/discovery.ts) and the [local date rule](../../../../src/site/server/initial-discovery.ts) before pagination, location selection or user filters. Upcoming includes ongoing Editions. Count published Events with and without a qualifying Edition. Use these Editions for completeness percentages.

- Check both coordinates, known price including free admission, and at least one classification term.
- Check the parent Event for an official site, a social link and a description. Count each Edition once per measure.

For each published Event, use all retained Apply runs that count toward the [completion numerator](#jobs-and-attempts). Use [scopeLabel](../../../../src/ingestion/scope.ts) on the saved input. Only Add, full refresh and current refresh qualify. Include successful and partial runs, even without changes. A failed or skipped run cannot reset the date. Use the latest qualifying finish date in Lisbon. Group counts and shares by age in calendar days.

- 0–7, 8–30, 31–60, 61–89 and 90+ days. Only the last group is stale.
- Unknown means no qualifying check in supported history. Show it as information.

## Risks and validation

- A retry can leave an old attempt open. Check queue and report alerts together after a retry completes.
- Compare aggregate results against independent counts for a fixed period. Include a failed write after successful research, old reports, duplicate skips and an Edition-only change.
- Check the full history with only a catalog copy and Studio offline. Measure memory use and public page response times during the read.
- Check the built page through Caddy. Verify that public hosts cannot return private HTML or component data, even after an authenticated request. Check that the private page loads only its own styles. Check for analytics requests on entry, on Refresh and after a client error.
- Check narrow screens, keyboard access and a Lisbon daylight saving boundary. Run the public site checks because the layout boundary changes.
