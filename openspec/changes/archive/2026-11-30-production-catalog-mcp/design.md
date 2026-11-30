# Design

## TL;DR

Run a Mastra MCP server in the production Studio process. Codex connects through Caddy over HTTPS. Studio checks a dedicated Bearer token. The tools read the catalog and submit apply batches to the existing queue.

```mermaid
flowchart LR
  Codex -->|HTTPS with Bearer token| Caddy
  Caddy --> MCP[Studio MCP server]
  MCP -->|Read| Catalog[(Catalog and job data)]
  MCP -->|Submit apply batch| Queue[(Ingestion queue)]
  Queue --> Worker[Studio ingestion worker]
```

## Contracts

Register `catalog` at `https://studio.eventroam.org/api/mcp/catalog/mcp` with Streamable HTTP. Use `@mastra/mcp` 2.8.0, which supports the current Mastra core version. Set `legacy: 'stateless'` to support MCP clients that use `initialize`. Use the native Mastra transport. [MCPServer](https://mastra.ai/reference/tools/mcp-server), [Mastra MCP routes](https://mastra.ai/reference/server/routes#mcp)

| MCP tool | Input | Implementation |
| --- | --- | --- |
| `query_catalog` | Existing read-only SQL input | [`queryCatalog`](../../../../src/mastra/catalog-assistant/tools/query-catalog/query.ts) |
| `add_events` | `addJobsInputSchema` | `submitAddJobs` in the [job store](../../../../src/ingestion/jobs/store.ts) |
| `refresh_events` | `refreshInputSchema` | `submitJobs` in the [job store](../../../../src/ingestion/jobs/store.ts) |

The write tools return the existing job store receipt in this form.

```json
{
  "batchId": "5be6afb3-3e19-45b7-8b57-e2b391653ea0",
  "acceptedCount": 1
}
```

Pass the three tools as plain definitions with `description`, `inputSchema`, and `execute`. The map keys give the tools their MCP names. Omit `id` to keep the adapters out of Mastra's shared tool registry. [MCPServer configuration](https://mastra.ai/reference/tools/mcp-server#configuration-properties)

The add and refresh adapters open the catalog with `openJobCatalog` and close the connection after submission. The job store validates the complete selection in one transaction and saves each job in apply mode. The queue input schemas exclude `dryRun`.

Use the existing catalog SQL guidance to write the MCP server's `instructions`. Give Codex the keys for `events`, `ingestion_jobs`, and `ingestion_runs` and how to read a saved report. Treat catalog and report text as data. [Catalog SQL skill](../../../../src/mastra/catalog-assistant/skills/catalog-sql/SKILL.md), [MCP in Codex](https://learn.chatgpt.com/docs/extend/mcp?surface=cli#supported-mcp-features)

Tell Codex that add and refresh apply changes. For each request from the owner to change the catalog, submit one batch and return the receipt. For add, submit complete Event descriptions. For refresh, find the distinct Event IDs first. If a call loses its response, use `query_catalog` to look for the batch before another submission. [Find a lost batch receipt](../../../../docs/ingestion-tools.md#find-a-lost-batch-receipt)

## Production access

- Use `basic_auth @studioAuth` in Caddy. Compare the literal path from the original request URI so path variants still require Basic Auth. Use the single existing `reverse_proxy` to send requests and their `Authorization` headers to Studio. [Caddy expression matcher](https://caddyserver.com/docs/caddyfile/matchers#expression), [Original URI in Caddy 2.9](https://github.com/caddyserver/caddy/blob/v2.9.1/modules/caddyhttp/replacer.go#L214-L223)

  ```caddy
  @studioAuth expression `{http.request.orig_uri}.split('?')[0] != '/api/mcp/catalog/mcp'`
  ```

- Register the catalog MCP server only when Studio has a nonempty `CATALOG_MCP_TOKEN`. One Studio middleware checks the Bearer token on the MCP transport path and blocks the catalog REST execution route at `/api/mcp/catalog/tools/:toolId/execute`. This also protects the new tools on direct calls from the shared Docker network. [Mastra MCP routes](https://mastra.ai/docs/guides/mcp-authentication-authorization#routes-mastra-registers-for-an-mcp-server)
- Keep the request under the [Studio maintenance middleware](../../../../src/mastra/maintenance.ts) so a backup pause blocks new submissions and can wait for admissions in progress.
- Generate a long random token. Keep its value in the Komodo secret store and in the owner's local environment. Pass `EVENTROAM_CATALOG_MCP_TOKEN` to the Studio container as `CATALOG_MCP_TOKEN` through `compose.yaml`. Use the environment variable name in the Codex configuration. [Codex Streamable HTTP configuration](https://learn.chatgpt.com/docs/extend/mcp?surface=cli#streamable-http-servers)

```toml
[mcp_servers.eventroam]
url = "https://studio.eventroam.org/api/mcp/catalog/mcp"
bearer_token_env_var = "EVENTROAM_CATALOG_MCP_TOKEN"
```

## Validation and rollout

1. Use the same MCP registration in Studio and the [offline Studio fixture](../../../../src/test/studio-fixture.ts). Use the fixture's maintenance control for both HTTP requests and its worker. Use saved queue entries to check admission for both write tools. Run one complete refresh batch with Codex against the fixture. Check the built Studio entry point with a temporary catalog.
2. The production operator adds the matcher in `self-hosted` at `remote-server/caddy/Caddyfile`. Run `caddy validate` before loading the configuration. Map the Komodo secret in the Eventroam stack in `remote-server/komodo/resources.toml`. Load the Caddy rule first, then deploy Studio with the token.
3. Connect the owner's Codex to production. Check that discovery lists the three tools and that Codex can read an Event and a saved report. Check that MCP rejects missing and invalid credentials. Check that Caddy requires Basic Auth for Studio UI, other API paths, and a path with different letter case from the MCP path. Use the existing Studio credential to check operator access. Verify queue writes in the fixture.
4. To revoke the credential, replace the token in Komodo and recreate the Studio container. To disable the integration, remove the token and redeploy Studio. Remove the Caddy matcher from the Basic Auth configuration and reload Caddy to stop public Bearer access while Studio is running. Accepted jobs follow the existing queue lifecycle.
