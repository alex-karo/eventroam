# Eventroam

Eventroam helps keep event information up to date through AI-assisted source research and validated catalog updates.

**Status:** live in production and under active development.

- [eventroam.org](https://eventroam.org/?utm_source=github&utm_medium=readme&utm_campaign=eventroam&utm_content=eventroam) — project overview and services.
- [festivals.eventroam.org](https://festivals.eventroam.org) — festival discovery and event details.
- [it.eventroam.org](https://it.eventroam.org) — IT conference discovery and event details.

## Product idea

Bring scattered announcements and event details into one catalog that helps people discover events using current, source-backed information. Track each event across editions, updating plans as new information appears while preserving its history.

## Architecture

Eventroam uses one Next.js application and one SQLite database. The apex site presents the data collection system, links to both catalogs, and describes the data services and planned API and MCP access. The Festivals and IT sites serve discovery and event details for their catalogs. Separate web and Studio containers share the catalog database.

```mermaid
flowchart TD
    Owner[Owner] --> Studio[Mastra Studio: workflow form or catalog chat]
    Studio -->|Direct run| Ingestion[Catalog ingestion workflow]
    Studio -->|Chat submits jobs| DB[(SQLite catalog)]
    DB -->|Pending or running jobs| Studio
    Studio -->|Runs queued jobs| Ingestion
    Sources[External sources] --> Ingestion
    DB -->|Saved catalog context| Ingestion
    Ingestion -->|Validated writes and reports| DB
    Ingestion -->|Save Markdown and evidence| Evidence[(Private source files)]
    Ingestion -->|Save steps and results| History[(Private workflow history)]
    History -->|Inspect saved runs| Studio
    Studio -->|Read-only catalog queries| DB
    DB -->|Published data| Web[Next.js web application]
    Web --> Apex[eventroam.org: project and services]
    Web --> Festivals[festivals.eventroam.org: list, filters and map]
    Web --> IT[it.eventroam.org: list, filters and map]
```

The website reads published data and saves private feedback in the catalog database. Studio runs ingestion and keeps source evidence, run history, and reports in private storage.

To explore the architecture map, run this command from the repository root after `pnpm install`.

```sh
pnpm run docs:architecture
```

Open the local URL shown in the terminal. The map opens on **Festival ingestion**. Follow one request from source selection through validation to the catalog and the private run report. **Research** chooses pages to inspect. **Reader** selects passages from each page. From either role, open **Evidence and proposal validation** to follow those passages through General, the specialists, and validation. From **Workflow run**, open **System architecture** to see how Studio and the public site use the catalog.

Edit the [model and views](docs/architecture/) to update the map. To share a copy, run `pnpm run docs:architecture:build` and send `dist/architecture/index.html`. The file opens in a browser.

## Ingestion

The owner starts research from the Studio workflow form or submits jobs through Studio chat or Codex. The workflow reads sources and collects evidence before it proposes catalog changes. Specialists can search saved pages for additional evidence. Role validators check proposals. The workflow checks the combined plan before the catalog writer applies the changes. The workflow form defaults to preview. An explicit apply request allows catalog writes.

See the [ingestion process](docs/ingestion-process.md) for the workflow and report checks. See [ingestion tools](docs/ingestion-tools.md) for Studio and job queue instructions.

## Technology and approach

| Area                   | Current choice                                                  |
| ---------------------- | --------------------------------------------------------------- |
| Web                    | Next.js App Router, React, TypeScript, Node.js                  |
| Data                   | SQLite, Drizzle ORM, `better-sqlite3`                           |
| UI and map             | Tailwind CSS, Mapbox GL JS                                      |
| AI agents              | Mastra workflows and Studio chat; OpenRouter for ingestion      |
| Source processing      | Got, Cheerio, `@mdream/js`; optional Firecrawl fallback         |
| Geocoding              | Geoapify                                                        |
| Analytics              | PostHog                                                         |
| Runtime                | Separate web and Studio containers with a shared catalog volume |
| Validation and quality | Zod, ESLint, Prettier, Vitest, Playwright                       |

See [common checks](docs/development.md#common-checks) before submitting a change.

## Documentation

- [Development guide](docs/development.md) — environment setup, commands, testing, and local Studio.
- [Ingestion process](docs/ingestion-process.md) — workflow, source rules, and reports.
- [Project structure](docs/project-structure.md) — code layout and dependency boundaries.
- [Change workflow](docs/change-workflow.md) — [active changes](openspec/changes/) use proposal, design, and tasks; proposals hold short requirements and acceptance criteria, and archives record past work.
- [Documentation index](docs/index.md) — current guides and historical records.

## License

[PolyForm Noncommercial 1.0.0](LICENSE.md)

## Run locally

Use the Node.js and pnpm versions in [local setup](docs/development.md#local-setup).

```sh
pnpm install --frozen-lockfile
pnpm run db:fixtures
pnpm run dev
```

Open [localhost:3000](http://localhost:3000) for the project presentation, [festivals.localhost:3000](http://festivals.localhost:3000) for festivals, or [it.localhost:3000](http://it.localhost:3000) for conferences. Mapbox is optional. See the [development guide](docs/development.md) for local configuration and [Infrastructure](docs/infrastructure.md#application-containers) for Compose commands.
