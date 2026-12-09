# Tasks

## 1. Single festival markers

- [x] 1.1 Pass the festival vocabulary and applied genres to the map. Define the visual rules in the design. Check zero, one, two, and five assigned genres, a new unstyled genre, and a parent filter that matches a child.
- [x] 1.2 Render names, icons, and the genre key. Verify that the existing edition preview shows every assigned genre. Inspect the three single markers from the proposal at regional and city zoom. Check label collisions and touch selection.

## 2. Group markers

- [x] 2.1 Extend festival clustering through maximum camera zoom. Check nearby and identical coordinates below and above the old zoom limit, at maximum zoom, and after a filter leaves one match.
- [x] 2.2 Draw the group rings from the source genre counters. Check an 11-edition group with ties, more than three families, several genres per edition, and a rare active genre. Repeat after changing the filter while the map updates.

## 3. Group selection

- [x] 3.1 Load all members of the selected group, including the eleventh edition. Open the member panel. Add local genre choices and edition selection. Check that the count matches the rows, each edition can open, and local choices leave the global results and URL filters intact.
- [x] 3.2 Adapt the panel to small screens and keyboard use. Check touch, focus, close, Escape, scrolling to the last row, and a map resize as the panel opens. Check selection and camera restoration through the existing edition preview.
- [x] 3.3 Update the map interaction checks for both sites. Verify that opening a festival group keeps its zoom and Follow map area. Verify that an IT group still zooms. Correct current guides if they describe the previous festival interaction.

## 4. Integration checks

- [x] 4.1 Exercise [the acceptance criteria](proposal.md#acceptance-criteria) in the built-in browser at desktop and phone sizes. Check the full catalog overview for delays and stale group contents after a data refresh.
- [x] 4.2 Run the focused discovery tests and document checks for edited guides. Run `pnpm run test:e2e` and the real-map checks with the local token. Report which map checks ran on each public site.

## 5. Marker and group refinements

- [x] 5.1 Check icon alignment and the contrast of side labels over land and water. Check that dense markers still have distinct touch targets.
- [x] 5.2 Check the circle or arc for an 11-edition group on desktop and phone. Open an edition from its marker or label. Check keyboard movement, label placement for markers with the same icon, and the list when the map cannot fit the markers. Repeat the applicable discovery and browser checks.
- [x] 5.3 Draw one translucent background that follows the lines of the festival label. Check the shape, contrast, collision behavior, and label selection on the real map over land and water.

## 6. Shared map behavior

- [x] 6.1 Draw two-topic markers on the map, in groups, and on selection. Check filters, the Music topic, and the common icon for three or more topics.
- [x] 6.2 Use the same labels, flags, and group interactions on IT. Check topic rings and group filters.
- [x] 6.3 Update the map guide and verify both maps in focused tests and a browser.
- [x] 6.4 Give music genres priority on Festivals. Check one, two, and three or more genres, including a festival with other topics and a match from a genre filter.
