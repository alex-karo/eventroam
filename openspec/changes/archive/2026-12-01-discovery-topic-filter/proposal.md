# Proposal

## Why

People can find festivals by music genre. They also need to find festivals by topics such as wine and wellness. The results list can move when the map area label appears. Long venue names take space in the list.

## What Changes

- Add Topic to the main filter bar and to the filter dialog.
- Use a collapsible tree for Topic. Use the map to set the area for the list.
- Show topics in the selected festival card.
- Make the results header shorter and show only the city, region, and country in list rows.

## Requirements

- People can select topics and share the filtered view by URL. A selected parent topic includes its subtopics.
- People can open topic branches, see selected topics, and clear the topic selection. They select topics directly from the tree.
- The visible map area sets the location scope when Follow map is on. Turning it off shows matches from all areas.
- The selected festival card shows the topics of that edition.
- The results header keeps its height when the map area label appears or disappears.
- List rows show the available city, region, and country once each.

## Acceptance criteria

- A Food & drink filter includes an edition tagged Wine. A direct link and an applied filter show the same results. Topic and music genre filters can be used together.
- Topic opens on its tree. Expanding Food & drink shows Wine. Selecting Wine marks its parent as partly selected. Clear removes the topics in the draft.
- Topic, Music, and More are the filter groups. Moving the map updates the results in its area. An older link with `country` and `place` opens with its dates and list view. The browser and canonical URLs drop both former keys. Turning Follow map off includes matches outside the former location.
- An edition tagged Wine shows a Wine label in its selected card.
- Switching Follow map on or off keeps the start of the list at the same position on desktop and mobile.
- A list row with a long venue name shows its city, region, and country. The edition page shows the venue name.

## Impact

The discovery page and its JSON response use existing edition topics. Discovery URLs accept `topic` and drop the former `country` and `place` parameters.
