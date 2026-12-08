# Design

## TL;DR

The catalog home page sends a country selection or a short worldwide selection. The browser uses that data to draw the first map points and list rows. It then requests the full catalog and replaces the data in place.

## Key decisions

- The home page reads the existing country header. It uses the catalog publication rules and the same date, filter, and sort rules as the browser. The country narrows the database read on an unfiltered visit.
- The initial document contains the filter vocabulary. The browser enables filter controls and shows full counts after the catalog request succeeds. The existing API serves the complete catalog for the current host.
- The map uses the server selection for its first view and keeps the map instance when more data arrives. A saved camera has priority. The worldwide draw without filters uses the map's default overview.
- The list uses a 40-row step. The visit record stores the row limit with the scroll position. Older records use the first group. A return waits for full data before it restores a selection or a position beyond the initial data.

## Risks and validation

- A large country can have more than 40 eligible events. Check all of its initial map data and the bounded list.
- A partial result can appear to be complete. Check the loading status, retry, and counts with a delayed response.
- A data update can move the camera or discard visit state. Check camera calls and browser navigation.
