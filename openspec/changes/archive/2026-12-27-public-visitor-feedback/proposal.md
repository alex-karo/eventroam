# Proposal

## Why

Visitors need a way to send feedback from the sites. The owner wants to review and process those messages in Codex.

## What Changes

- Add public forms and private storage in the existing catalog database.
- Let the owner read messages and mark them as resolved in Codex.

## Requirements

- Visitors can send general feedback from all three sites. An email address is optional.
- Catalog visitors can suggest an event with its name and source. They can report an error on an Event or Edition.
- Visitors receive confirmation after the save. A failed save keeps the draft for a retry.
- The owner can read private messages with their site and catalog context, identify new messages, and mark them as resolved.

## Acceptance criteria

- Catalog menus and empty filter results offer the suggestion form. The form accepts a valid source such as `HTTPS://example.org`.
- A correction records the displayed Event and any selected Edition. It leaves published facts unchanged.
- Keyboard and mobile users can close the form and return to the page.
- A busy catalog returns a quick retryable error. A retry of the same draft saves at most one message.
- Invalid, cross-site, oversized and bot submissions leave the feedback table unchanged.
- An authorized query finds a general message without an email address, a suggestion with its name and source, and new corrections for a given Edition.
- An authorized status update resolves one message. A repeat call succeeds and an unknown ID gives an error.
- Existing catalog records remain available after the upgrade.

## Impact

Catalog copies and backups can contain private messages and optional email addresses.
