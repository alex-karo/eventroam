---
type: Guide
title: Local issue tracker
description: Store specs, tickets, and decision maps in Markdown.
status: stable
tags: [development]
---

# Local issue tracker

Use one directory per feature under `.scratch/`. When a skill asks you to publish or fetch an issue, write or read the local file. Use the feature name and ticket number to find a ticket. Add comments under `## Comments` at the end of the file.

## Specs and implementation tickets

- Save the spec in `.scratch/<feature>/spec.md`.
- Save each ticket in `.scratch/<feature>/issues/NN-<slug>.md`. Start at `01`. Number prerequisites first.
- Put `Blocked by` and `Status` near the top of each ticket. List the ticket numbers that block it or write `None`.
- Use `ready-for-agent` for a new spec or ticket. This status does not give approval to start work. Record the owner's approval and its scope in the spec.
- After the [required code review](../change-workflow.md#plan-and-implement-a-change), set the status to `closed` for approved tickets that pass their acceptance criteria. Leave work outside the approved scope open.

## Wayfinding operations

Keep decision tickets separate from implementation tickets. Use `.scratch/<effort>/map.md` for the map and `.scratch/<effort>/issues/NN-<slug>.md` for each question.

1. Set `Type` to `research`, `prototype`, `grilling`, or `task`. Set `Status` to `open` and list the blockers as above.
2. Select the first open ticket in number order with all blockers resolved. Set `Status` to `claimed` before you start.
3. Add the answer under `## Answer` and set `Status` to `resolved`. Under `## Decisions so far` in the map, add a short summary and a link to the ticket.
