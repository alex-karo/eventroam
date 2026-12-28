---
type: Reference
title: Infrastructure
description: Remote deployment and database transfer commands.
status: stable
tags: [operations, infrastructure, database]
---

# Infrastructure

This repository owns application images and base Compose settings. Server
access, ingress, deployment settings, and secrets belong in private
infrastructure configuration. Use the procedures below for application containers and database transfers.

## Public website configuration

Set `PUBLIC_APEX_ORIGIN`, `PUBLIC_FESTIVALS_ORIGIN`, and `PUBLIC_IT_ORIGIN` to the public HTTPS origins. The local defaults are `http://localhost:3000`, `http://festivals.localhost:3000`, and `http://it.localhost:3000`. Compose reads the same names with the `EVENTROAM_` prefix from the Komodo stack environment. These origins select the site and set its canonical URLs. Compose also passes them to Studio for MCP search and cards. The privacy page adds the IT analytics link when `PUBLIC_IT_ORIGIN` is set.

Before you enable IT traffic, migrate the catalog, load its vocabulary, and deploy the compatible writer and ingestion. Publish an upcoming conference with coordinates. Set `EVENTROAM_PUBLIC_IT_ORIGIN=https://it.eventroam.org` in Komodo. Add the HTTPS origin to the production Mapbox token, then point DNS and Caddy at the web service. Check the IT sitemap, open a live marker, and follow its Edition link before adding links from the project page and README. Use a [separate token for local maps](development.md).

On the Cloudflare zone for each catalog, turn on **Network → IP Geolocation** so Cloudflare sends `CF-IPCountry` to the origin. The catalog uses this header to choose the first events and the first map view. The page response uses `private, no-store` cache directives. [Cloudflare IP Geolocation](https://developers.cloudflare.com/network/ip-geolocation/)

Mapbox uses the site origin in the `Referer` header to check URL-restricted tokens. With the Cloudflare `same-origin` policy, the maps set `strict-origin` for requests to `https://api.mapbox.com/`. If map tiles return `403`, check that the token permits the catalog's HTTPS origin. [Mapbox referrer policies](https://docs.mapbox.com/mapbox-gl-js/guides/security-and-testing/#referrer-policies)

Each host serves `/robots.txt` and `/sitemap.xml`. Use [routes and scope](project-structure.md#routes-and-scope) to find metadata, indexing, sitemap, and Event JSON-LD code. Use [HTTP smoke checks](testing.md) to check the built application.

The three public hosts serve a site guide at `/llms.txt`. Event pages, Edition pages, the country index, and country tables declare a Markdown link with `rel="alternate"` and `type="text/markdown"`. Follow that URL directly or request the HTML URL with `curl -i -H 'Accept: text/markdown' "$page_url"`. After deployment, check both catalog guides. Follow a search result link and a country link on each catalog. Request HTML and Markdown at the same URL in both orders. Check the content type, `Vary: Accept`, and the Markdown link to the canonical HTML page.

On `festivals.eventroam.org` and `it.eventroam.org`, the Cloudflare cache stores successful public Event and Edition responses for 24 hours. Cloudflare rewrites requests with exactly `Accept: text/markdown` to the corresponding `/markdown/events/` path before cache lookup. A response header rule adds `Accept` to `Vary` on HTML responses and keeps the Next.js entries. Requests with a query string, cookies, authorization, or React Server Components headers bypass the cache. Browsers receive `Cache-Control: private, no-store`.

For an urgent correction or removal, update the catalog first. In Cloudflare, open **Caching → Configuration → Custom Purge → URL**. Enter the full HTML URL and the full `/markdown/events/` URL for each affected Event or Edition. Request both formats and check that Cloudflare fetches the new response. Without a purge, a cached copy can remain available for up to 24 hours.

Check the live `/robots.txt` on all three public hosts, because Cloudflare can add rules to the application response. Check that the search policy permits `OAI-SearchBot` and that the existing training opt-outs still apply. In Cloudflare, use [Security Analytics](https://developers.cloudflare.com/waf/analytics/security-analytics/) or request logs to check verified search crawler traffic to representative public pages for blocked or challenged requests. Record the host, crawler, and result. A test with a crawler user-agent string checks the response to the test request only. If logs or verified requests are unavailable, record crawler access as unverified.

After deployment, verify ownership of each public host in Google Search Console. Submit each host's sitemap. Inspect representative root, Event, Edition, and country URLs. Check canonicals, indexing state, and structured-data reports. These account actions and real-data updates are separate from application checks.

## Private statistics

The owner opens `https://stats.eventroam.org/` with the Studio username and password. Caddy requires Basic Auth on each path of this host and proxies the page to the existing web service. Studio can stay offline. The web service reads `eventroam.sqlite` only.

Select Catalog, Period and Mode, then select Refresh. The initial view covers both catalogs and the last seven Lisbon days, including today. Period and Mode affect Apply attempts only. Queue and catalog figures show current state. Freshness uses the latest successful or partial Add, full or current Apply check. Reports older than version 7, missing reports and unfinished attempts limit report coverage. Confirmed audit changes can still count with no report. Use Studio for detailed investigation and MCP for individual records.

For deployment, check that the statistics DNS name resolves to the same ingress as Studio. Add the record if needed. Use the existing `EVENTROAM_STUDIO_USER` and `EVENTROAM_STUDIO_PASSWORD_HASH` Komodo variables. Deploy the web image with `/stats`, validate the new Caddy site and reload Caddy. Check TLS, valid and invalid credentials, the `/` page and its assets. Check that unauthenticated requests to every path return 401, including `/api/mcp/catalog/mcp`. Public catalog hosts must return 404 for `/stats`. Keep the statistics host out of public sitemaps and analytics.

## Application containers

One Dockerfile has `web` and `studio` targets. See `Dockerfile` for the pinned Node base image. Dependencies come from `pnpm-lock.yaml` and are installed for the target Linux architecture. The website uses Next standalone output. Studio includes its UI, Mastra's production Node server, the migration command, and the taxonomy sync command. Run both catalog commands before startup.

Before running these commands:

- Stop all catalog users, including users outside this Compose project.
- Supply closed catalog and retained diagnostic files. Check file access for UID/GID 1000.
- Use images and schema from the same source version. Retain a compatible data copy if rollback is needed.
- Configure runtime inputs and external authentication before exposing Studio.

```sh
docker compose build &&
docker compose stop &&
docker compose run --rm --no-deps studio node commands/migrate.mjs &&
docker compose run --rm --no-deps studio node commands/sync-taxonomy.mjs --apply &&
docker compose up -d --wait
```

Missing diagnostic stores are created empty. The migration command applies the catalog migrations and adds indexes to the workflow history file. The first index build reads the saved workflow history while Studio is stopped. The command is repeatable and returns nonzero on failure.

Compose declares one named volume, `data`, mounted at `/data` in web and Studio. Keep the same Compose project name to retain it during recreation. Do not use `docker compose down --volumes` for retained data. The fixed container paths are:

- `/data/eventroam.sqlite`: catalog, private visitor feedback and validated Studio writes.
- `/data/mastra-workflows.sqlite`: Studio workflow history.
- `/data/mastra-observability.duckdb`: optional logs, traces, and metrics.
- `/data/mastra-chat.sqlite`: assistant conversation history.
- `/data/mastra-evals.sqlite`: saved eval datasets, experiments, and scores.

The feedback route uses the usual web ingress. It checks the request origin, form fields and a 16 KiB request body limit.

Web and Studio run as `node` (UID/GID 1000). The volume directory and supplied files must permit this user to read and write, including SQLite WAL/shared-memory files and DuckDB WAL files. Public reads use read-only connections. Only `POST /api/feedback` opens a write connection to store visitor messages. Apply migration `0013_feedback` before you enable the forms. Keep catalog copies private. The shared volume permits SQLite sidecar access. Only one process can own the DuckDB file. Stop Studio before any separate command opens that file.

Compose exposes web port 3000 and Studio port 4111 only on the Docker network. It publishes no host ports. Studio listens on `0.0.0.0:4111`. Protect the public Studio host with ingress authentication. If you enable the [optional catalog MCP endpoint](#enable-catalog-mcp), Studio checks its own Bearer token for that endpoint. Network attachment, ingress authentication, DNS, TLS, Komodo, webhooks, and deployment automation belong in the self-hosted repository. The services use `restart: unless-stopped`. Studio also processes queued ingestion jobs. Run one Studio server per catalog. To replace it, stop the old server before starting its replacement. Its 120-second Compose stop grace period permits workflow cancellation and cleanup. An interrupted job starts again after restart.

Compose starts the [Lightpanda pilot](source-reader.md#lightpanda-pilot) with Studio. Studio connects to Lightpanda on a dedicated Docker network.

When upgrading from a deployment with a separate worker, stop and remove that worker before starting the new Studio server. Use `docker compose up -d --wait --remove-orphans` after stopping the old services. Remove the old worker from external deployment definitions. Existing jobs stay in the catalog. Old worker diagnostic files remain separate historical data; the new server does not merge them.

The ingestion host must persist `data/ingestion-sources/` (or `CATALOG_SOURCE_DIRECTORY`) beside the private catalog and workflow stores. Source Markdown and evidence are required artifacts. Deleting run history does not remove them; cleanup is explicit. Keep this mount private and writable by the application user.

### Container inputs

Set `EVENTROAM_` inputs in the deployment environment or a private Compose env file. See [compose.yaml](../compose.yaml) for the names, mappings, and defaults.

- **Web build.** Set `EVENTROAM_MAPBOX_TOKEN` and `EVENTROAM_MAPBOX_STYLE` for maps. An empty token keeps discovery in list mode. Use the [analytics guide](analytics.md) for PostHog settings. Rebuild the web image after changes to these browser settings.
- **Web runtime.** Set the [public origins](#public-website-configuration) for deployment.
- **Studio runtime.** Supply provider credentials and model settings at runtime. Inspection needs no model key. Execution needs a migrated catalog and the provider settings for the selected run. Compose enables tracing and logging by default. Use its flags to disable either output.

Compose fixes the database paths under `/data`. For direct image use, use the application variable names under `environment` in [compose.yaml](../compose.yaml). Builds exclude owner databases, `.env` files, old output, and host dependencies.

For a production Studio build outside Docker, use temporary build storage, then select runtime storage explicitly:

```sh
DATABASE_PATH=/tmp/eventroam-build/catalog.sqlite CATALOG_OBSERVABILITY_DATABASE_PATH=/tmp/eventroam-build/history.duckdb CATALOG_WORKFLOW_DATABASE_PATH=/tmp/eventroam-build/workflows.sqlite CATALOG_CHAT_DATABASE_PATH=/tmp/eventroam-build/chat.sqlite pnpm run studio:build
DATABASE_PATH=./data/eventroam.sqlite CATALOG_OBSERVABILITY_DATABASE_PATH=./data/mastra-observability.duckdb CATALOG_WORKFLOW_DATABASE_PATH=./data/mastra-workflows.sqlite CATALOG_CHAT_DATABASE_PATH=./data/mastra-chat.sqlite pnpm run studio:start
```

`studio:start` serves the built UI and API on all interfaces. It reads shell inputs and requires ingress authentication for public use. Keep `pnpm run catalog:studio` for loopback development.

Both servers support preview and apply for direct workflow runs. Studio chat and Codex queue apply jobs. Hosted inspection alone makes no model call.

### Enable catalog MCP

Studio reads `CATALOG_MCP_TOKEN` at startup. Compose maps it from the optional `EVENTROAM_CATALOG_MCP_TOKEN` deployment input. An empty value disables the MCP server.

1. Generate a long random token, for example with `openssl rand -hex 32`. Save it as the private Komodo variable `EVENTROAM_CATALOG_MCP_TOKEN`. In the Eventroam stack's `environment` block in `self-hosted/remote-server/komodo/resources.toml`, add `EVENTROAM_CATALOG_MCP_TOKEN = [[EVENTROAM_CATALOG_MCP_TOKEN]]`.
2. In the `studio.eventroam.org` site block in `self-hosted/remote-server/caddy/Caddyfile`, use the matcher below and set `basic_auth @studioAuth`. Keep the existing credential block and the `reverse_proxy`. The original URI check excludes only the exact MCP path from Basic Auth.

   ```caddy
   @studioAuth expression `{http.request.orig_uri}.split('?')[0] != '/api/mcp/catalog/mcp'`
   ```

3. Before you deploy a Studio build that exposes removal, configure `approval_policy = "on-request"` and `approvals_reviewer = "user"` with the [removal tool approval setting](ingestion-tools.md#remove-a-duplicate-record). The Bearer token permits permanent removal with a valid preview. Manual approval is enforced in Codex.
4. Run `caddy validate` with the deployment configuration and reload Caddy. Then deploy Studio with the token.
5. Use the [Codex setup](ingestion-tools.md#use-the-catalog-from-codex) to list the tools, read an Event, and read a saved ingestion report. Check that the MCP endpoint rejects requests with no token or a wrong token. Check that the Studio UI, another API route, and a path with different letter case from the MCP path still require Basic Auth. Use the Studio credential to check operator access.
6. After deployment, complete the [desktop approval check](ingestion-tools.md#remove-a-duplicate-record) against an isolated fixture before the first live removal.

To rotate the token, update the Komodo variable and recreate Studio. Update the Codex environment and restart Codex. To disable MCP, remove the token mapping and redeploy Studio. To close the public route, remove `@studioAuth` from the `basic_auth` directive, remove the matcher, and reload Caddy. Accepted jobs follow the existing queue lifecycle.

### Health and image verification

Both images include Node health probes. Website `GET /health` returns `200 {"status":"ok"}` for a readable public schema or generic `503 {"status":"unavailable"}`. It does not create or migrate a missing catalog. Studio uses its existing `GET /health`. Its `GET /ingestion-queue` returns 200 while the queue runs. It returns 503 if catalog storage is unavailable or the [queue limit](ingestion-tools.md#background-execution) is invalid. These internal checks need no model or login inputs.

Run `pnpm run docker:smoke` to build both targets, prepare an empty test catalog with one explicit migration, and wait for both container health checks to pass and check Studio queue startup with an empty queue and no provider keys. The script uses the application Compose file without host ports, a random project, and a temporary named volume. It supplies no owner data or provider credentials, makes no paid calls, and removes only its test project's containers and volume after success or failure. CI runs the same command instead of a separate host website build. Website health tests and full offline workflow execution remain outside the images.

### Replace supplied data

Use [Catalog pull and push](#catalog-pull-and-push) to replace the catalog. Follow the transfer prerequisites and plan for downtime.

This repository owns the backup script, its tests, and the temporary Compose tasks. The private infrastructure repository supplies the Komodo schedule at 09:00 UTC, S3 inputs, and the command that runs the application script. See [Backups and retention](backups.md) for activation, local cleanup, and recovery. The job needs S3 inputs and an initial repository setup. Local age cleanup runs after a complete current backup. Restore checks are manual. Retained images permit code rollback only while catalog schema and DuckDB formats stay compatible. Image rollback does not reverse data changes; an incompatible migration needs a compatible saved data copy.

## Catalog pull and push

Transfers include private feedback. A push replaces all remote messages with
the local snapshot. Before a push, preserve any messages that arrived since
the last pull.

Stop local Next.js, Studio, and catalog commands first. Run one transfer at a
time. Transfers and the production backup use the same host maintenance lock.
Keep other database users and deployment jobs stopped. The remote host
must have one web container and one Studio container in the `eventroam` Compose
project. Studio must use a named volume at `/data`.

If a push needs a migration before startup, stop web and Studio on the remote
host before the push and leave their containers in place. After the push,
apply the migration, start the matching release, and check service health.

```sh
pnpm run db:pull --local-stopped  # Remote catalog to local
pnpm run db:push --local-stopped  # Local catalog to remote
```

Both commands load `.env`. `DATABASE_PATH` selects the local file (default
`./data/eventroam.sqlite`). Set `DB_SSH_HOST` in `.env`; there is no default host.
By default, only the catalog is transferred. Add `--with-mastra` to either command
to include workflow history, chats, and all stored logs, traces, and metrics:

```sh
pnpm run db:pull --local-stopped --with-mastra
pnpm run db:push --local-stopped --with-mastra
```

Mastra local paths use `CATALOG_WORKFLOW_DATABASE_PATH`,
`CATALOG_CHAT_DATABASE_PATH`, and `CATALOG_OBSERVABILITY_DATABASE_PATH`. Defaults
are `./data/mastra-workflows.sqlite`, `./data/mastra-chat.sqlite`, and
`./data/mastra-observability.duckdb`. Remote files use these names under `/data`.
Transfer saved evals and [private source evidence](ingestion-tools.md#saved-source-evidence) separately when needed. Saved runs refer to source files for inspection.
All selected source files must exist. Use `tar` on the local machine and in the
Studio image.

The commands find the named volume mounted at `/data` in Studio and stop remote
web and Studio services. They use the existing Studio image to prepare checked snapshots,
including committed SQLite and DuckDB WAL data. All target backups must succeed
before replacement starts. Each backup path is printed: local `backups/` beside
the database, or remote `/data/backups/`. Backups are kept; missing targets need
no backup. File replacements are separate operations. If replacement fails part
way through, use the backups to restore all selected targets before restart.

After success, the script restarts the remote services that were running when
the transfer began. A failed pull also restores remote service state. After a
failed push, inspect the target and its backups before you restart. Local
processes stay stopped. The transfer replaces files with snapshots. Run any
needed migrations separately and check health after startup.

## Local database maintenance

`pnpm run db:migrate` applies reviewed migrations to `DATABASE_PATH`, including the [starter taxonomy](proposals/festival-taxonomy-vocabulary.md). Existing terms and Edition assignments are preserved; new terms do not classify or publish records. `pnpm run db:fixtures` migrates the database, syncs the current taxonomy, and loads fictional Festivals and IT data. Fixtures omit audit history. Normal catalog mutations must use the validated writer; seed loaders must use shared catalog validators.

After migration, edit the [taxonomy vocabulary](../src/catalog/taxonomy.json) in Git. Use `pnpm run taxonomy:sync` to preview the changes for the same `DATABASE_PATH`. Run `pnpm run taxonomy:sync --apply` to save new terms, names, and optional descriptions. Review any reported parent differences. The command preserves stored parents, term IDs, unmanaged terms, and Edition assignments.

Run this sync after the schema migration to load the IT terms before you assign them to Editions. The application reads catalog membership and aliases from the vocabulary file.

Migration files live in `src/db/migrations/`. A database from the earlier nine-migration history must be recreated; `db:migrate` does not upgrade it.

Before replacing a database:

1. Stop all processes that use it.
2. Preserve valuable research data with a consistent SQLite backup. Keep that backup separate for manual recovery. SQLite's backup API includes committed WAL data; copying only a live main file is insufficient.
3. Verify the backup with `PRAGMA integrity_check`.
4. For a disposable database, recreate fictional data with `pnpm run db:fixtures`. Use `pnpm run db:migrate` for an empty catalog with starter vocabulary.

Historical reports remain opaque storage. See the [report contracts](../src/ingestion/report.ts) for supported report versions.

For transfers between the local machine and the remote Compose volume, see
[Catalog pull and push](#catalog-pull-and-push).
