# Eventroam documentation

This is a hand-maintained guide to the documents under `docs/`. Draft proposals hold unresolved choices. Code, tests, and current guides show what currently runs. `stable` describes an accepted decision, verified current behavior, or reliable historical record; `draft` marks material still being selected or reviewed. Dated research is background evidence.

For a short introduction to the product, architecture, technology, and local setup, start with the [project README](../README.md).

## Maintaining the docs

See [Update documentation](change-workflow.md#update-documentation) for when to update a document and where to put new information.

Every substantive file under `docs/` has OKF-style `type`, `title`, `description`, and `status` frontmatter; `tags` are optional. Index files and `AGENTS.md` are navigation and instructions, not concepts. Keep unapproved choices in draft proposals. Do not add `generated`, `verified`, or `stale_after` without evidence. Update this index when adding or removing a document. Run `pnpm run docs:check` after editing docs.

## Website design

- [Signal design](design.md) — selected visual direction for the public website; shared visual rules for the catalog and project presentation.
- [Promo copy template](promo-copy-template.md) — English copy for the homepage and case pages.

## Catalog reference

- [Eventroam glossary](../GLOSSARY.md) — terms for the catalog, discovery, and ingestion.
- [IT event taxonomy](it-event-taxonomy.md) — conference fields, publication rules, topics, technologies, and vocabulary updates.

## Draft proposals

- [Remaining release decisions](proposals/release-open-decisions.md) — unresolved launch-data, ingestion, and storage choices.
- [Website routing and indexing defaults](proposals/website-routing-and-indexing.md) — remaining future-page and cross-scope proposals; current SEO is implemented in [metadata code](../src/site/server/metadata.ts).
- [Festival taxonomy vocabulary proposal](proposals/festival-taxonomy-vocabulary.md) — starter terms loaded by catalog migrations and assignment guidance.

## Development and operations

- [Analytics](analytics.md) — PostHog setup, tracked events, GitHub campaign links, and owner opt-out.
- [Development guide](development.md) — local setup, common commands, and task routes.
- [Testing](testing.md) — application checks, browser tests, and temporary test data.
- [Change workflow](change-workflow.md) — planning, implementation, and review.
- [Local issue tracker](agents/issue-tracker.md) — specs, implementation tickets, and decision maps.
- [Domain documentation](agents/domain.md) — shared terms and architecture decisions.
- [Ingestion tools](ingestion-tools.md) — Studio, Codex, saved runs, and diagnostics.
- [Source reader](source-reader.md) — page extraction, map evidence, fallback, and checks for `readPage`.
- [Infrastructure](infrastructure.md) — application containers, deployment inputs, and database maintenance and transfers.
- [Backups and retention](backups.md) — daily S3 snapshots at 09:00 UTC, local cleanup, activation, and recovery.
- [Ingestion process](ingestion-process.md) — research and catalog updates for festivals and IT conferences, including [location rules](ingestion-process.md#resolve-location).
- [Ingestion evals](ingestion-evals.md) — commands, Studio experiments, case design, scoring, fixtures, and model comparison.
- [Project structure](project-structure.md) — directories and dependency boundaries.

## Historical decisions

These records explain past technology choices. Use the code, tests, and current guides for today's setup and behavior.

- [ADR 001: SQLite and Drizzle](decisions/001-sqlite-and-drizzle.md) — original database choice.
- [ADR 002: Runtime and tooling](decisions/002-runtime-and-tooling.md) — original runtime and container baseline.
- [Ingestion workflow refactoring plan](proposals/ingestion-workflow-refactor.md) — earlier repair proposals, superseded by role validation and Editor removal.

## Known issues

- [Add can skip the wrong Edition or create a duplicate](known-issues/2026-12-20-ingestion-add-deduplication.md) — early matching can skip another Event, and the writer can create multiple records for one Edition.
- [Add can publish a different festival from the same promoter](known-issues/2026-11-21-ingestion-add-event-identity.md) — a request for DnB Allstars Mallorca published a London Edition.
- [Missing dates in scheduled Editions stop ingestion](known-issues/2026-11-21-ingestion-scheduled-without-dates.md) — the final date check rejected two plans.
- [Reader output limit stops an add run](known-issues/2026-11-21-ingestion-reader-output-limit.md) — Reader reached its output limit and collection continued after the error.
- [Ingestion job logs can hide catalog failures](known-issues/2026-11-21-ingestion-job-log-status.md) — the queue logged `failed=false` for four failed attempts.
- [Source and tool errors during ingestion](known-issues/2026-11-21-ingestion-source-and-tool-errors.md) — failed reads, rejected tool calls, and a Location repair from the production run.
- [Studio and CLI evals share a DuckDB writer lock](known-issues/2026-10-27-studio-cli-duckdb-conflict.md) — affects standalone evals with logging or tracing enabled.
- [Invalid Edition key rejects Wacken research](known-issues/2026-10-27-wacken-invalid-edition-key.md) — malformed model output rejects a full research result.
- [Studio can stall while it reads workflow history](known-issues/2026-11-26-studio-workflow-history-indexes.md) — measured effect of two SQLite indexes and checks for production.

## Archived issues

- [Add failed when Event slugs matched](archive/known-issues/2026-11-21-ingestion-add-slug-collision.md) — the writer now adds a suffix on a collision.
- [Roskilde ticket link preference](archive/known-issues/2026-10-27-roskilde-edition-ticket-link.md) — Links now prefers the overview; both repeated checks selected it.
- [Mastra eval storage snapshot failure](archive/known-issues/2026-10-27-mastra-sqlite-busy-snapshot.md) — archived after a dependency update and 100 scored attempts without storage failures; no separate concurrency check was run.

## Research

- [IT conference taxonomy coverage](research/2026-12-01-it-taxonomy-coverage.md) — topic and technology matches in two samples of conference programmes.
- [IT conference directories for cross-border travel](research/2026-12-01-it-conference-directories.md) — seven directories, travel filters, and checks against organizer ticket pages.
- [Competitors for agent-built data catalogs](research/2026-12-01-data-collection-platforms.md) — thirteen platforms and frameworks, source evidence from a public catalog, and a test for repeat updates.
- [Luna and Haiku ingestion evals](research/2026-11-30-ingestion-model-output-schemas.md) — five main cases compare output schemas, models, and Haiku as Editor.
- [Event data and managed collection competitors](research/2026-11-26-event-data-competitors.md) — six offers, customer evidence, and limits relevant to Eventroam.
- [Geocoding service research](research/2026-10-24-geocoding-services.md) — dated provider and community findings; selection and location tests remain open.
- [Facebook and Instagram text access](research/2026-10-05-facebook-instagram-text-access.md) — dated retrieval checks and per-item costs for public posts.
- [Competitor scan](research/2026-09-14-competitor-scan.md) — dated rival observations; later product decisions supersede recommendations.
- [Source-model review](research/2026-09-17-source-model-review.md) — dated source observations; inheritance recommendation superseded.
- [Filters and classification research](research/2026-09-19-filters-and-classification.md) — dated rival findings; filter and inheritance proposals superseded.
- [Conference market research](research/2026-10-01-conference-market.md) — background for a possible future scope.
