# Design

## TL;DR

Use the filtered editions that discovery already has. A single marker shows the name and a genre or topic cue. A group shows the edition count inside a ring. Sectors identify music genres on Festivals and topics on IT. A click opens the group as markers around the ring at the current zoom. Groups that do not fit open as a list. Selecting a marker or a row opens the existing edition preview.

## Contracts

The following input is proposed for the festival mode of [DiscoveryMap](../../../src/features/discovery/map/discovery-map.tsx).

```ts
festivalGenres?: {
  terms: DiscoveryTerm[]
  selected: string[]
}
```

[Discovery](../../../src/features/discovery/discovery.tsx) supplies the vocabulary and applied genre filters through DiscoveryResults for the festival site. Map membership comes from its filtered results before list pagination or the Follow map area limit. The [public summary](../../../src/catalog/read/contracts.ts) already has the required data.

## Key decisions

### Single markers

- For a festival with the Music topic, use the assigned genre slugs and the catalog's display names. For one genre, show its family icon and color next to the festival name. For two, show both names. Use one full circle if the icons match, or split the circle with a 1 px white divider if the icons differ. For three or more, show a music note and a genre count. For zero, show the festival name and the music icon. The existing edition preview lists all assigned names.
- Use a small set of stable styles for common families, with amber and a saxophone for jazz, indigo and a waveform for electronic, and teal and a guitar for folk. Use the vocabulary tree to give a child its family's style. Use a neutral style and the catalog name for a family without a style. Put the Map legend button next to the map counts in the footer. Show the visible styles in a translucent dialog over the map. Keep the Close button visible while the symbols scroll. Use a white edge around the icon. Give the name and genre a single translucent background that follows the width of each line. Draw it with the text in one image. Use it as a map label to keep the current label placement, collision behavior, and touch target.
- For an active genre filter, use the matched genres to draw the marker and its label. Show the genre text even if its family uses the neutral style. Reuse the parent and child matching rule in [discovery filters](../../../src/features/discovery/model/discovery.ts).

### Group markers

- Keep one source point per edition and the existing cluster radius. Extend the source tile zoom range and the last cluster zoom through the maximum camera zoom on both sites. Nearby points separate as the visitor zooms. Points at identical coordinates stay in one selectable cluster. Verify this at maximum zoom in the real renderer.
- Use the source's built-in point count. Add cluster properties for each styled family's edition count and for the presence of other families. These values draw the ring before a click. Fetch member IDs only for the open group with `getClusterLeaves`. Request the full point count, including groups above the default return limit of ten. Ignore a late reply if the group closed, the selection changed, or discovery replaced the source data. See the [Mapbox example for cluster properties](https://docs.mapbox.com/mapbox-gl-js/example/cluster-html/) and the [source API](https://docs.mapbox.com/mapbox-gl-js/api/sources/#geojsonsource).
- Count each edition once per root genre family. Rank families by the number of matching editions, then by slug for a tie. Give families of matching active filters priority. Draw up to three styled families with equal sectors and one gray sector for additional or unstyled families. Use a neutral ring if no member has a known genre. The number in the center counts editions, including those without a genre. Name any matching unstyled active genre beside the group count so a rare genre remains visible. The key explains that sectors indicate presence.
- Use one focusable button for each visible group so click, tap, and keyboard open the same panel. Keep map layers for the single markers and their labels. Drawing only a number would require less work, but visitors could not see the group's music mix before opening it.

### Group inspection

- Draw the same genre markers around the group ring. Draw lines from the ring to its members. Keep markers and touch targets inside the visible map. Use an arc or move the circle inward when there is less space near the edge. Keep line origins at the group. Put the event name on a light label beside each marker where it fits. Check the visible map bounds, controls, group ring, member targets, and other labels before placing each name. Show the name, genres, and dates on hover and keyboard focus.
- On phones, give the map more height while the group is open. Keep the results heading visible. Restore the results list when the group closes.
- Open a list if the group has more than 12 members or the markers do not fit. Keep the existing discovery row order (start date, name, ID). Use an anchored panel on wide screens and a bottom panel on phones. Show event names, full genres, dates, and provisional date status. Include the locality when places differ. Keep large groups scrollable. Use a location in the heading only when the data supports it.
- Include local genre choices with counts and a way to show all members again. Count each edition once per choice. Include assigned genres and the families shown in the ring. Use the catalog's descendant matching for a parent choice. This control only narrows the open panel. Global filters keep their current URL and list behavior.
- Opening a group keeps the camera position. Marker and row activation use the existing map selection path. Support close, Escape, and keyboard selection. Return focus to the group button on dismissal when it is still visible. Close the group on a user pan, a zoom change, or a source data change. Keep it open when its layout resizes the map. The list must keep its close control and all rows reachable on small screens.
- Both sites share label placement, selection flags, group lookup, and group layout. On IT, count topic families for the ring and use topics in the group list filter.
- On IT and for festivals without the Music topic, use applied topic matches when present. Use the same rule for two topic icons as for two genre icons. Use the common topic icon for three or more topics and show the topic count. The edition preview shows every assigned topic.

## Risks and validation

Check the chosen design on the regional view and in a dense city. Inspect contrast over land and sea, label collisions, selection, and touch targets. Use 11 editions with mixed genres, shared coordinates, and a rare filtered genre. Compare displayed counts with the edition rows after zoom and filter changes. Check a wide overview with the full catalog for delays during pan and zoom. Verify the shared component on both public sites.
