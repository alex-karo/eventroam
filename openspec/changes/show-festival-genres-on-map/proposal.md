# Show music genres on the festival map

## Why

The festival map shows small points and group counts. A visitor must open a point to identify the festival. A group click zooms in. Editions at the same coordinates can still cover each other.

## What Changes

- Use the genre map concept for Festivals. Show the festival name and a genre cue before selection.
- Show the genre mix in each group. Let visitors inspect the group at the current zoom.
- Use the same single-marker and group interactions on IT. Use topics for IT markers, group rings, and group filters.

## Requirements

- Visitors can distinguish single festivals by name, genre text, and visual cues.
- Festivals with several genres show that range. Visitors can see every assigned genre.
- A group shows its edition count and its most common genres. Active genre filters take priority.
- Visitors can inspect all group members and open an edition on desktop and phone. They can narrow the group by genre when it opens as a list.
- A festival with the Music topic shows its genres on the map. Other festivals and IT conferences show topics. A marker with two genres or topics shows both names. It uses a full circle when they share an icon or a split circle when the icons differ. Three or more use the common music or topic icon. The edition preview shows all assigned topics and genres.
- IT visitors can see labels, select an edition, and inspect a group at the current zoom.

## Acceptance criteria

- Compare a jazz festival, an electronic festival, and a folk festival on the same map. Use the marker names, icons, and Map legend to identify them before opening a preview.
- Check festivals with zero, one, two, and five genres. Compare two genres that share an icon with two genres that use different icons. Both names appear in each label, including when Music appears with other topics. The five-genre label gives the count and the preview shows all five.
- Read a two-line label over land and water. The translucent background follows the width of each line and joins both lines without a seam.
- A group with 11 editions and more than three genres shows 11, up to three named genre colors, and an overflow cue. An edition with two genres contributes once to the total.
- Open a group with two members that share an icon. Read the name beside each marker and select the intended edition without zooming. In a dense group, check that labels stay inside the visible map and leave adjacent markers usable.
- Open a group with 13 members. Use the list to read the name, genres, and dates of each edition and filter the group by genre.
- Apply a global genre filter that matches only one edition in the group. See its single marker and the matching genre, including a match through a child genre.
- Compare markers with one, two, and three topics. For two topics with different icons, see both icons and the divider on the map, in the open group, and after selection.
- Open a small IT group and select a conference from its labeled marker. Open an IT group that does not fit and filter its list by topic.

## Impact

This change affects discovery on Festivals and IT.
