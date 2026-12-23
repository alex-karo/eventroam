# Proposal

## Why

The operator can read visitor messages in Codex but cannot mark them as processed. A busy catalog can also block public form requests for five seconds, and the browser rejects valid links with an uppercase URL scheme.

## What Changes

- Add a private MCP tool to mark a visitor message as processed.
- Shorten the wait for busy catalog writes from public forms.
- Accept valid uppercase HTTP and HTTPS schemes in the form.

## Requirements

- The operator can mark a visitor message as resolved by ID through the authenticated MCP endpoint.
- Visitors receive a quick retryable error if the catalog is busy.
- Visitors can submit valid HTTP or HTTPS links with an uppercase scheme.

## Acceptance criteria

- After an authenticated tool call, the selected message has status `resolved`. A repeat call succeeds and an unknown ID gives an error.
- A conflicting write causes a quick failure. The visitor can send the message after the lock is released.
- The suggestion form accepts `HTTPS://example.org` and saves the message.

## Impact

Catalog MCP, public feedback API and forms, and the operator guide. The existing feedback table stores the status.
