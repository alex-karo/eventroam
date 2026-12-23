# Proposal

## Why

Visitors need a quick way to share feedback, suggest events and report errors while they browse.

## What Changes

Add forms to the project site and both catalogs. The owner reviews messages in Codex. Email delivery and automatic updates stay outside this change.

## Requirements

- Visitors can send feedback on all three sites without an email address.
- Catalog visitors can suggest a festival or conference and report errors on an Event or Edition.
- Visitors get confirmation after storage and can retry a failed submission without losing text.
- The owner can read private messages with the correct site and catalog context.

## Acceptance criteria

- The menu and an empty filter result offer a suggestion form with a required name and source.
- A report identifies the displayed Event and any selected Edition.
- Keyboard and mobile users can close the form and return to the page.
- A failed save keeps the draft. A retry of the same submission creates one row.
- Invalid, cross-site and oversized requests or requests with a filled bot field cannot add messages. A report cannot change published facts.

## Impact

Public sites can write private feedback. Catalog copies and authorized readers can access messages and contact details.
