# Proposal

## Why

An unfiltered visit starts with a view that fits results across countries. A
visitor can need to move the map to see festivals near their country. The
`Follow map` list also includes locations under the discovery panels and map
controls.

## What Changes

- Start the map near festivals in the country that Cloudflare detects when the
  visitor opens discovery without filters or a saved camera.
- Use the map area between panels and controls for the `Follow map` list and
  counts.

## Requirements

- A new visit without filters starts with a view of the mapped festival
  locations in the detected country when those locations are available.
- Discovery uses its normal result view if the country is unknown or has no
  mapped festival locations. A shared filtered view and a saved camera take
  priority over the detected country.
- With `Follow map` on, the list, result count, and filter preview count use
  the rectangle between the panels and controls on a flat map with north at
  the top. On a globe or a rotated or tilted map, they use the full map bounds.

## Acceptance criteria

- A new visit with a supported country and no filters opens near that country's
  mapped festivals. Turning `Follow map` off shows all matching festivals.
- A missing or unknown country, or a country without mapped festivals, gives
  the normal initial view. A filtered URL opens on its matching results. A
  reload with a saved camera restores that camera.
- Moving a festival location across an edge of the rectangle removes it from
  the `Follow map` list and counts. Moving it back into the rectangle adds it
  again. This applies to the full strip next to each panel or control.
- Opening a festival card or expanding the mobile list on its own keeps the
  last reported area.

## Impact

This changes the first view and list results on the festival discovery page.
The deployment uses Cloudflare's country header as a hint for the first view.
