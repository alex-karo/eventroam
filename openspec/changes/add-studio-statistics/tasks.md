# Tasks

## 1. Activity and saved results

- [x] 1.1 Build the server-only [read model](design.md#read-model) for Apply attempts. Check filter defaults, preset periods, legacy catalog scope and a Lisbon day with a clock change. Verify shared input parsing with saved jobs and runs. Check that the web build excludes the queue store and Studio runtime.
- [x] 1.2 Calculate [queue and run results](design.md#jobs-and-attempts). Verify retries, the 30-minute boundary, failed writes after successful research, skips and missing or unsupported reports. Exclude Preview jobs and attempts.
- [x] 1.3 Calculate [saved changes](design.md#saved-results). Check that repeated and Edition-only updates count each Event once. Check creation with publication, unchanged results and commits before a host failure. Verify that old rows with a shared operation key do not inflate totals.
- [x] 1.4 Calculate page, search and question totals from saved catalog reports. Verify repeated URLs, failed reads and missing reports against the [research rules](design.md#research).

## 2. Catalog health

- [x] 2.1 Compute [current catalog counts](design.md#catalog-health). Check unassigned drafts, ongoing Editions, excluded schedules, online IT Editions and an Event in two countries. Check completeness with free admission and multiple links.
- [x] 2.2 Compute the age of the last qualifying check across all periods. Check each interval boundary and unknown history. Verify that a partial Apply current refresh without changes resets the date. A later successful refresh of selected fields or a failed run with partial or successful research must keep that date.

## 3. Owner page

- [x] 3.1 Separate the [layouts and styles](design.md#page-and-styles). Verify that public pages retain their URLs, styles and analytics. Check that Statistics loads its own CSS without public fonts, theme rules, map styles or a consent banner. Verify that even a client error with analytics consent sends no events.
- [x] 3.2 Serve the private Next.js page with the [host check](design.md#host-and-access) before data access. Check 404 responses on public and unknown hosts. Verify private cache headers, indexing rules and safe errors for invalid filters. Inspect HTML and component data for private fields.
- [x] 3.3 Render all three sections with the [agreed behavior](proposal.md#acceptance-criteria). Check desktop and mobile layouts, keyboard access, tooltips, filter scope and section links. Check warnings and research totals on entry and Refresh. Verify that missing reports preserve catalog totals and the page offers no write controls.
- [x] 3.4 Document the private URL, filters, metric limits and access setup in the relevant guides. Update links affected by the layout move. Run `pnpm run docs:check`.

## 4. Private host

- [x] 4.1 Coordinate DNS, TLS and [Caddy configuration](design.md#host-and-access) in the deployment repository. Validate the configuration with the existing Studio credential variables. Check that the root request preserves filters and that page assets load.

## 5. Integration

- [x] 5.1 Check access through Caddy with valid, missing and incorrect credentials. Require 401 for unauthenticated requests, including the Studio MCP path on the statistics host. Verify public host isolation after a successful private request. Run `pnpm run test:e2e` for both public catalogs.
- [x] 5.2 Load Statistics with Studio offline and only a catalog database copy. Compare one preset period with independent totals. Check the full history during public requests as described in [Risks and validation](design.md#risks-and-validation). Confirm that viewing statistics creates no records or model calls.
