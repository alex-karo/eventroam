# Show music genres on the festival map

## Why

The festival map shows small points and group counts. A visitor must open a point to identify the festival. A group click zooms in. Editions at the same coordinates can still cover each other.

## What Changes

- Use the genre map concept for Festivals. Show the festival name and a genre cue before selection.
- Show the genre mix in each group. Let visitors inspect the group at the current zoom.

## Requirements

- Visitors can distinguish single festivals by name, genre text, and visual cues.
- Festivals with several genres show that range. Visitors can see every assigned genre.
- A group shows its edition count and its most common genres. Active genre filters take priority.
- Visitors can inspect all group members and open an edition on desktop and phone. They can narrow the group by genre when it opens as a list.

## Acceptance criteria

- Compare a jazz festival, an electronic festival, and a folk festival on the same map. Use the marker names, icons, and Legend to identify them before opening a preview.
- Check festivals with zero, one, two, and five genres. Two names fit in the two-genre label. The five-genre label gives the count and the preview shows all five.
- Read a two-line label over land and water. The translucent background follows the width of each line and joins both lines without a seam.
- A group with 11 editions and more than three genres shows 11, up to three named genre colors, and an overflow cue. An edition with two genres contributes once to the total.
- Open a group with two members that share an icon. Read the name beside each marker and select the intended edition without zooming. In a dense group, check that labels stay inside the visible map and leave adjacent markers usable.
- Open a group with 13 members. Use the list to read the name, genres, and dates of each edition and filter the group by genre.
- Apply a global genre filter that matches only one edition in the group. See its single marker and the matching genre, including a match through a child genre.

## Impact

This change affects festival discovery. The IT catalog also uses the map component and needs a compatibility check.
