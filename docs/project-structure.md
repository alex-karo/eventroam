---
type: Reference
title: Eventroam project structure
description: Current application directories and dependency boundaries.
status: stable
tags: [architecture]
---

# Eventroam project structure

Eventroam is one package. The public Next.js application reads the SQLite catalog. Catalog updates use a separate writer. See the [README](../README.md#architecture) for the application overview and the [ingestion process](ingestion-process.md#workflow-steps) for the research and review stages.

## Current directories

```text
src/
├── app/                       # Next.js routes and page composition
│   ├── api/discovery/         # Public summary and Edition detail endpoints
│   ├── events/[slug]/         # Event and Edition pages
│   ├── robots.ts             # Request-time crawler rules for each host
│   └── sitemap.ts            # Request-time public canonical URLs
├── features/
│   ├── discovery/             # Discovery UI, filtering model, hooks, and map
│   │   ├── components/        # Filters, results, one selected card
│   │   ├── hooks/             # URL state and selected detail requests
│   │   ├── map/               # Mapbox adapter
│   │   └── model/             # Pure filtering and ordering
│   ├── event-details/         # Event history, Edition page, single-point map
│   └── project-presentation/  # Apex system introduction, example, and services
├── components/
│   ├── catalog/               # Facts, icons, ticket views, links, shared history
│   └── site/                  # Shared site header
├── catalog/
│   ├── domain/                # Pure business rules
│   ├── operations/            # Validated mutation contracts
│   ├── read/                  # Public queries and browser-safe DTO contracts
│   └── write/                 # Transactions, publication, audit
├── site/
│   ├── discovery-context.ts   # Tab-local visit snapshots and context tokens
│   └── server/                # Public request adapters and metadata builders
├── ingestion/                 # Research, specialist roles, sources, evals and runtime
│   ├── research/              # Saved context and shared checks
│   ├── evidence/              # Private sources and frozen evidence
│   ├── roles/                 # One directory per ingestion agent and shared role code
│   ├── proposals.ts           # Proposal assembly and validation results
│   ├── catalog-plan.ts        # Operation preparation
│   ├── tools/                 # Source reading, search and geocoding
│   ├── evals/                 # Fixed cases, evaluators and experiment runner
│   ├── jobs/                  # Durable queue operations
│   └── runtime/               # Model setup, workflow storage and observability
├── mastra/                    # Studio registration and production server
│   └── catalog-assistant/     # Discovery, catalog chat, job control, memory and SQL skill
├── db/                        # Schema, connections, and SQL migrations
├── backup/                    # Database checks and local retention
└── test/                      # Temporary databases and data builders

commands/                     # Studio launchers, evals, migrations, backup maintenance, development fixtures
scripts/                      # Build, checks, host backup, and database transfers
public/                       # Local website assets, catalog preview, and licensed fonts
openspec/changes/             # Change plans: proposal, design, tasks; dated archive
docs/                         # Project documentation
data/                         # Ignored local database and runtime data
```

Create additional folders when code needs them. Unit and integration tests live beside their implementation. Keep feature-specific components in their feature until they have a concrete shared role. Shared components receive props and do not load data.

## Boundaries

- **Routes and presentation:** `app → features → components`. Routes resolve request parameters and site context, load public data, and compose features. Shared components do not import features.
- **Public reads:** `app/site server → catalog/read → db`. Queries enforce publication rules and load composite responses in short read transactions. Public reads open the existing SQLite database in read-only mode. The feedback route writes only to `feedback`. It checks the public report target in the same transaction. Browser code imports public contracts and pure rules, never database queries or row types.
- **Catalog writes:** `commands → catalog/write → db`. The writer validates operations and applies versions, publication changes, and audit records in transactions. Collection uses grouped operations with rollback-based dry-run, versions, and atomic item commits.
- **Collection:** `Studio → ingestion → catalog/read (private context), catalog/write`. Source adapters and model calls stay outside Next.js. Ingestion prepares operations and sends them to the catalog writer. See the [ingestion process](ingestion-process.md) for the evidence and review rules.
- **Pure logic:** `catalog/domain`, `catalog/operations`, and `features/discovery/model` have no React, Next.js, or storage dependency.

ESLint enforces these import boundaries. The writer runs without Next.js. Avoid exports that mix browser-safe contracts with server query implementations.

## Styles

Keep custom component styles in a `.module.css` file next to the component. Use existing utilities for simple styles. Keep rules that place components relative to each other in the feature or page that arranges them. Use `app/(public)/globals.css` for public tokens, fonts, base rules, and the Tailwind and Mapbox imports. Statistics has a separate root layout and local styles.

## Ingestion ownership

Edition validation uses three inputs as data moves through the pipeline.

| Input | Owner and decision |
| --- | --- |
| Proposed term IDs | [Classification validation](../src/ingestion/roles/classification/validate.ts) checks evidence and reuse. [Classification rules](../src/catalog/domain/classification.ts) validate the selection and remove redundant ancestors before operation preparation. |
| Saved Edition with proposed changes | The [catalog planner](../src/ingestion/catalog-plan.ts) checks the [publication policy for the Event's home catalog](../src/catalog/domain/edition-publication.ts) before adding a publish operation. [Edition rules](../src/catalog/domain/edition-rules.ts) apply common record checks and the selected policy. |
| Stored Edition or proposed replacement terms | The [writer](../src/catalog/write/apply-operation.ts) checks the affected rules inside the transaction. A direct assignment with a redundant ancestor fails. |

Paths below are relative to `src/ingestion/` unless stated otherwise. Read code for internal algorithms and current limits.

| Area                                                           | Owner                                                 |
| -------------------------------------------------------------- | ----------------------------------------------------- |
| Workflow and terminal cleanup                                  | `workflow.ts`, `attempt.ts`                           |
| Stage results and write outcomes                               | `stage.ts`, `pipeline.ts`                            |
| Research collection and its metrics                            | `research/collect-stage.ts`                            |
| Catalog write metrics                                          | `catalog-write-stage.ts`                              |
| Saved context and shared diagnostics                           | `research/context.ts`, `research/contracts.ts`        |
| Agent calls, prompts, schemas and validators                   | One folder per role under `roles/`                    |
| Saved sources and frozen corpus                                | `evidence/`                                           |
| Scope and country checks                                       | `research/guards.ts`                                  |
| Source tools, shared budgets and network access                | `tools/`                                              |
| Proposal groups and field assignments                       | `groups.ts`, `roles/assignment.ts`                    |
| Decider questions and validation diagnostics                   | `roles/semantic-validation.ts`                       |
| Owner replies, return counts and repair history                | `repairs.ts`                                          |
| Specialist results and proposal preparation                    | `proposal-stages.ts`                                  |
| Proposal assembly and removal of failed groups          | `proposals.ts`                                        |
| Writer-operation preparation                                   | `catalog-plan.ts`                                     |
| Place fields, coordinate selection and earlier-point checks    | `roles/location/`, `tools/geocode/`                   |
| Background job submission, cancellation and execution          | `jobs/`; `src/mastra/jobs.ts` owns server execution   |
| Private reports and durable attempts                           | `report.ts`, `runs.ts`                                |
| Evals and experiment results                                   | `evals/`; see [Ingestion evals](ingestion-evals.md)   |
| Workflow storage, logging and tracing                          | `runtime/`; see [Ingestion tools](ingestion-tools.md) |
| Studio workflow registration                                   | `src/mastra/index.ts`                                 |
| Studio chat, SQL and job tools, memory and schema guidance | `src/mastra/catalog-assistant/`                       |

The role folders are `research`, `reader`, `general`, `tickets`, `classification`, `location` and `links`. Shared role invocation and group checks stay at the root of `roles/`. The role validators own the questions for their fields. Specialists can search saved pages for facts in their assignments. Reader and the search tool use the shared evidence binder.

Each preparation function returns `continue`, `skip`, or `reject`. Only `continue` carries input to the next stage. The workflow passes `AcceptedProposals` to catalog preparation, which adds writer operations to produce a `ReadyCatalogPlan`. Workflow state retains each stage result for inspection. The workflow uses those results to choose its next action and sets an explicit outcome. Reports include that outcome, stage diagnostics, and operation results. Error codes do not control the report outcome.

`CatalogAttempt` owns failure finalization, active-work settlement, terminal persistence, and resource cleanup. Cancellation and workflow-history errors use this same owner. Terminal persistence and cleanup each run once. Shared Studio resources remain with Studio.

Studio owns the catalog connection and storage providers for direct runs and manages its queue connection. See [Background execution](ingestion-tools.md#background-execution) for job state, attempt links, and restart behavior. See [Infrastructure](infrastructure.md) for storage operations.

## Discovery

On an unfiltered visit, the first response contains all current and future public summaries for the country Cloudflare detects. If that country is unknown or has no matches, the first response contains up to 40 worldwide results. A filtered URL starts with up to 40 worldwide matches. The browser then requests the full catalog. Search, filters, and full counts are available after this request succeeds. If the request fails, Retry loads the full catalog again. The list shows 40 rows at a time.

The first page and the browser apply the same filters to each Edition. Festivals uses topics, music genres and formats. IT uses topics and technologies. A parent topic or genre includes its children. The Tech panel can find a technology by alias and saves its canonical slug in the URL.

An IT topic and technology must match the same Edition. A saved URL can keep a known technology that gives zero matches. IT uses the Edition's venue programme dates in discovery. Attendance has no filter. An Edition without coordinates can appear in the full list and has no marker. See the [conference taxonomy](it-event-taxonomy.md) for term assignment.

The map uses the first response for its initial view. On a visit without filters, it opens on mainland Portugal when the visitor's country is Portugal. For other countries, it centers on the local event points or uses the world overview. The start view uses a closer zoom for browsing. A filtered URL fits its matching points. A saved camera has priority. The full catalog adds the remaining points to the map and keeps the current camera.

The discovery map uses Web Mercator. `Follow map` is on by default on desktop and limits the results list to the map area after user movement ends. On desktop, when north is at the top and the map has no tilt, the area is the rectangle between the panels and the zoom controls on the right. On phones, the area uses the full map width. Rotated or tilted views use the full map bounds. On phones, Map and List share the same filters. List mode hides the map and keeps its size and current area. List applies the current map area as a filter when it opens from the map. This area stays fixed in the list. Remove Map area to see all events that match the other filters. A later switch to List uses all results until the user moves or zooms the map in Map mode. On desktop, the list shows all filter results when `Follow map` is off or the map is unavailable.

Map movement makes no catalog requests. The visit saves the follow setting and camera. The restored map supplies a fresh area. Full details load on selection. See the [discovery rules](../src/features/discovery/model/discovery.ts), [area filter](../src/features/discovery/model/map-area.ts), and [catalog contracts](../src/catalog/read/contracts.ts).

## Routes and scope

- `app/` composes the apex presentation, festival and IT discovery, Event and Edition pages, and crawler routes.
- `site/server/` resolves request sites and public identity. `site.ts` owns configured origins and paths. Unknown hosts do not expose a default catalog.
- `site/discovery-context.ts` and the discovery feature preserve a visit across detail navigation.
- `components/catalog/` owns shared fact, ticket, link and history views.
- `site/server/metadata.ts` and `structured-data.ts` build metadata and optional Event JSON-LD. `app/robots.ts` and `app/sitemap.ts` serve current crawler output.

Each public site uses its own social card. Event and Edition links use the card for their home catalog.

Each catalog serves its own discovery, public pages, and sitemap. A visible Event or Edition has one canonical URL on its home origin. A known old path or a request for the same public path on another supported host redirects permanently to that URL. IT omits online-only Editions from discovery, preview, history, details, and sitemap. Their old paths also return 404. A series with no visible Editions is absent. An unknown attendance mode does not hide an otherwise public Edition.

Current behavior is implemented in the [site configuration](../src/site/site.ts), [detail pages](../src/features/event-details), [project presentation](../src/features/project-presentation), and [metadata code](../src/site/server/metadata.ts). Use [Testing](testing.md) for built-site HTTP checks.

## Database operations

`commands/migrate-catalog.ts` runs reviewed migrations. `src/test/seed-development.ts` loads fictional development fixtures. Release the application, writer, and schema as one compatible version. See [Infrastructure](infrastructure.md) for migration and transfer procedures.

Run `pnpm exec drizzle-kit generate --config tooling/drizzle.config.ts` from the project root to generate a migration from schema changes.

Keep value validation and extensible vocabularies in application code. SQLite enforces keys, uniqueness, NOT NULL, and immutable catalog-change history and public URL aliases. Do not add business CHECK constraints or validation triggers. Reuse operation validators in supported writes, fixtures, and normal test helpers. Validate related stored state in the write transaction. Catalog writes and their audit entries commit or roll back together.

Ingestion finalization must affect exactly one matching running attempt; it must not overwrite a finalized attempt.

## Future additions

Add common UI primitives or utilities only when code needs them. Do not publish placeholder routes. Read [remaining release decisions](proposals/release-open-decisions.md) for unresolved choices.
