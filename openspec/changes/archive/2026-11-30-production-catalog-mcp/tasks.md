# Tasks

## 1. Studio MCP server

- [x] 1.1 Pin `@mastra/mcp` to 2.8.0. Verify that installation succeeds with the current Mastra dependencies.
- [x] 1.2 Register the `catalog` server with the Bearer and maintenance middleware. Use the same registration and middleware in the Studio fixture. Check that an empty token setting disables the endpoint, missing and invalid credentials fail, and a valid client can connect.
- [x] 1.3 Connect the three adapters to the existing catalog query and job store. In the Studio fixture, check MCP discovery, one catalog read, and apply queue entries and receipts for both write tools. Check that the write schemas omit `dryRun` and the adapters stay out of the shared tool registry. Check that the catalog REST execution route rejects a valid write request with the MCP credential. Verify zero jobs from writes through either REST execution route, an invalid selection, and a submission during a maintenance pause.
- [x] 1.4 Add the MCP server instructions. With Codex connected to the fixture, ask it to find an Event by name, apply a refresh, and explain the saved report. Check the Event ID, batch receipt, and report against the fixture data.
- [x] 1.5 Build and start Studio through the production entry point with a temporary catalog. Check tool discovery with a valid token and rejection without a token.

## 2. Production handoff

- [x] 2.1 Add Codex setup and apply mode to the ingestion tool guide. Link to the existing procedure for a lost batch receipt. Check the steps against the Codex fixture run and run `pnpm run docs:check`.
- [x] 2.2 Map the optional Studio token in `compose.yaml`. Verify startup with an empty token setting. Update [Infrastructure](../../../../docs/infrastructure.md) with the setting and the Caddy matcher and Komodo steps for the operator. Check the procedure against the rollout and rollback in the [design](design.md#validation-and-rollout).
