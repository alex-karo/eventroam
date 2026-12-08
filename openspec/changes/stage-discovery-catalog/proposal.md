# Proposal

## Why

Both catalog home pages send the full catalog and render the full list in the first response. A visitor can start with a smaller set of events while the browser loads the full catalog.

## What Changes

- Load an initial selection for Festivals and IT. Load the full catalog in the browser.
- Limit the number of rendered list rows and show the catalog load status next to the list.

## Requirements

- On an unfiltered visit, show all current and future events in the visitor's country first. If that selection is empty or the country is unknown, show up to 40 current and future events worldwide.
- On a filtered visit, show up to 40 worldwide matches first. Retain the current rules for dates and other filters.
- Expand the initial selection on the map when the full catalog arrives. Keep the current camera.
- Show a loading message and a retry action for a failed load. Keep the initial selection available during a retry.
- Show list results in groups of 40. Restore the list position, expanded rows, and selected event when the visitor returns.

## Acceptance criteria

- The initial document contains every eligible local event, including events after row 40. A worldwide selection or a filtered selection contains at most 40 events.
- Initial map points and the loading message appear before a delayed catalog response. A successful response adds points and enables full-catalog filters and counts.
- A failed response leaves the first selection available. The Retry button starts a new request on the same page.
- Compare the document size, time to first byte, and time to first map points with the same data before and after the change.

## Impact

The change applies to the two catalog home pages. The public catalog API and the database schema keep their current contracts.
