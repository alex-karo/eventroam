---
type: Reference
title: Eventroam — Signal
description: Selected visual direction and implementation guidance for the public website.
status: stable
tags: [design, website]
---

# Eventroam — Signal

Signal is the selected design direction for Eventroam. It combines a precise technical layout with the character of music and travel. Visitors use the catalog to compare events by date and place, then read event details.

The catalog and project presentation use these shared rules. Check sizes and color pairs in the browser when you apply the design. Use code, tests, and current guides for behavior and the [change workflow](change-workflow.md#choose-a-workflow) to choose how to make a change.

## Reference and adaptation

Reference: [Together AI analysis](https://getdesign.md/together.ai/design-md) and its [design preview](https://getdesign.md/design-md/together.ai/preview). This is an independent interpretation on getdesign.md, not an official Together AI design system.

Use its contrast between dark and light surfaces, clear type hierarchy, small corner radii, and limited gradient treatment. The Eventroam adaptation uses a dark header above a light catalog and map. List rows show the date range above the event name.

Give the event name and dates the strongest emphasis. The discovery screen needs no large hero section. The project pages use a thin coral-to-lavender rule above the catalog preview and each service case.

## Color

Use these shared roles on every public page. Do not define a separate palette for discovery and details.

| Role            | Value     | Use                                         |
| --------------- | --------- | ------------------------------------------- |
| Ink             | `#151522` | Main text, header, primary buttons          |
| Canvas          | `#FAFAFC` | Page background                             |
| Surface         | `#FFFFFF` | List, fields, panels                        |
| Muted text      | `#60606F` | Supporting text on light surfaces           |
| Divider         | `#DEDEE7` | Decorative separators                       |
| Control border  | `#858593` | Field and control boundaries                |
| Lavender        | `#DCD9FA` | Selected row and selected filter surface    |
| Violet          | `#5144B5` | Catalog actions, links, markers, focus      |
| Coral           | `#E96851` | Decorative brand accent                     |
| Warning text    | `#865000` | Uncertain or provisional data               |
| Warning surface | `#FFF3D6` | Warning background                          |
| Error text      | `#A3293A` | Error text and error border                 |
| Error surface   | `#FFF0F2` | Error background                            |

Use white text on Ink and Violet. Use Ink on Lavender and light surfaces. Use Lavender for keyboard focus on the dark header. Coral is not the default text, button, or warning color. The brand gradient runs from Coral to Lavender and has no status meaning.

Always add a label or shape to a status or selection. Color alone must not carry meaning. Check actual color pairs: normal text needs 4.5:1 contrast; large text and required control indicators need 3:1.

## Typography

Use Space Grotesk for titles, body text, and controls. Use IBM Plex Mono for short date labels, counts, and compact data. Load the actual font files when implementing; a CSS family name alone does not load a font. Provide sans-serif and monospace fallbacks and check the fallback layout.

| Role                   | Target                                 |
| ---------------------- | -------------------------------------- |
| Edition page title     | 35–64 px, weight 700, line height 0.99 |
| Section or panel title | 20–24 px; weight 500; line height 1.25 |
| List event name        | 17 px, weight 600, line height 20 px   |
| Body and form input    | 16 px; weight 400; line height 1.5     |
| Control label          | 14–16 px; weight 500; line height 1.3  |
| Supporting text        | 13–14 px; line height 1.45             |
| Short mono label       | 12–13 px; line height 1.4              |

Use sentence case. Uppercase is limited to short month labels. Keep long names in the regular face and allow them to wrap. Use tabular numbers for counts. Include the year in full date ranges.

## Space and shape

Use a 4 px spacing unit: 4, 8, 12, 16, 24, 32, 48, and 64 px. Start with 16–24 px panel padding. Use the [result row guidance](#result-row) for discovery rows.

Use 4 px corners on buttons and up to 12 px on floating panels. Use circles for map markers and compact icon controls. Use faint 1 px dividers for result rows and panel sections. Use the surface and shadow to mark the edge of floating discovery panels.

Only floating panels need a soft shadow: start with `0 12px 32px rgb(21 21 34 / 12%)`. Use surface contrast for other layers.

## Page layout

Use the [discovery component](../src/features/discovery/discovery.tsx) for the controls and result views. On desktop, dock the results to the left edge below the header. Use a width of 360 px on wide screens and 300 px on smaller desktop screens. Place the filter toolbar at the top right and the horizontal month strip near the bottom of the map.

Keep the header compact, approximately 64 px on desktop. Keep filter access visible and prevent panels from covering required map attribution. Allow the list and panels to scroll within their available space.

On small screens, start with the map below the header and filters. Show the map count in small text on a translucent background at the top right. Stack Zoom in, Zoom out, and Map legend at the top left. In List mode, hide the map and put the result count above the list. Center the List or Map button against the bottom edge and round its top corners. Keep the label above the phone’s safe area and keep the map attribution accessible. List opens results in the current map area. Show a removable Map area filter beside the list count. Use Show all if the area has no results. Keep map gestures and list scrolling available. Stack fields when they no longer fit. Allow the header to grow when text wraps. Use compact 32 px month buttons. Keep primary controls at least 44 px high for touch. Check 320, 390, 768, and 1440 px widths, plus 200% zoom. No page-level horizontal scroll is acceptable.

Event and edition pages use the same header, fonts, and controls. Put the edition name across the full width. Show plain classification tags below the key facts. Separate them with middle dots and wrap them as needed. Show dates, venue, and the full description on the left. Put the price and ticket links in a narrow right column up to 228 px wide. When an edition has no ticket link, show Website as the full-width main action if an official site exists. Keep secondary organizer links below the main actions in one compact white panel with a single outline. Show Website first as a text link if it is secondary, then icons for additional official pages and social accounts. Use the link labels as accessible names. Set the row limit by panel width and pointer type. When there are more links than slots, use the last slot for a More button that shows the remaining links by name. Keep the links accessible when there is no price or ticket link. Use 44 × 44 px touch targets on touchscreens. On phones, show the facts before booking actions.

Use Get tickets as the main action when a current edition offers a ticket link and is not sold out. Keep sold-out, past, announced, cancelled and postponed states clear. Pair Cancelled and Postponed with icons on the edition page and in the catalog preview. Omit Scheduled. Keep the tentative date label when it applies. If a current festival's published starting price matches only categories that are sold out or closed, show the name and amount of the sole available paid category in the same currency, if there is one. Keep the published starting price and qualification with the ticket categories.

Follow the description with up to three years in a Past editions row when there are earlier editions. Link directly to single editions. Put a chevron on years that expand to show several editions. When more years exist, link to the edition history with Show all. Show Location and its map below the opening section when both coordinates are known. If coordinates are missing, include the venue address in the opening facts when present. Put ticket categories directly below the opening section, before Location. For a current edition, feature the category used for the current festival price or the sole eligible category that matches the exact or starting full-programme price in the same currency. Show ticket categories in a horizontal row of cards. Put the featured category first. For upcoming editions, show sold-out and closed categories after the other categories. Show each category's name and terms above the price and known status. Keep the next card partly visible on phones when more cards fit beyond the edge. Show arrows when the row can scroll. Keep Privacy policy and About project in the footer on event and edition pages. Keep the content width near 1120 px and text lines near 65 characters.

## Components and states

Use Lucide for standard interface icons through the shared [Icon component](../src/components/catalog/icons.tsx). Use the catalog's own symbols for classification, tentative dates, approximate locations, hybrid attendance, and platform logos.

### Header and search

Use Ink for the header with white text. Use Eventroam.Fest and Eventroam.IT as the catalog wordmarks. Put Privacy policy and About project in the catalog header menu. On desktop, place the menu on the left, the wordmark next to it, and a compact dark search field on the right. Use a thin underline to mark the edge of the field. On phones, keep one compact row with the menu on the left, the wordmark in the center, and Open search on the right. Give the controls space between them. Open the dark search field in the same row and hide the wordmark while it is open. Keep the active query visible when the search field is closed. Search must have a visible label or an accessible name and a clear boundary. Preserve the name search behavior. Do not add unsupported accounts, saved events, or navigation destinations.

Use the same header on the catalog home, event, edition, and privacy pages. When a visitor searches from another page, open the matching results on that catalog’s home page.

### Result row

On desktop, show the result count beside Follow map. Show “in map area” under the count when Follow map limits the results. Use 10 px vertical padding on desktop and 7 px on phones. Show the date range in 14 px semibold Violet text with tabular numbers above the name. Omit the year when the full event falls between today and 365 days from today. Show the estimated number of people in the preview when known. Place up to four round category symbols at the top right. If more than four symbols are needed, reserve the fourth slot for the count. Use the category color for the symbol and a thin outline on a clear background. On phones, align the chevron with the category symbols at the top right. Leave a gap before the chevron. Use topic and music genre symbols for festivals and topic symbols for conferences. Show the Music topic symbol only when the festival has no genres. Group categories with the same symbol. Show the number of categories in hidden groups as +N.

Let the 17 px semibold event name wrap within the row. Below it, show the available city, region, and country in 14 px Muted text. On desktop, selecting the row opens the preview and shows the event on the map when it has coordinates. When a visitor selects a map marker, select its row and bring it into view if it matches the list filters. On phones, keep the map selection when the visitor opens the list. Use the preview to open the edition page in a new tab.

Use a light mix of Lavender and Surface for the selected row, with a Violet side rule. Give its row button a pressed state on desktop and an expanded state on phones. Use a light neutral surface on hover. Keep hover, keyboard focus, and selection distinct. Show uncertainty labels and missing location information in plain text.

### Buttons, fields, and filters

Use Violet with white text for Details, the main booking link, Show N events, and List / Map. Use a shared darker Violet on hover. Other primary actions use Ink with white text. Use Surface with a Control border for secondary outlined buttons. Use a light Lavender surface with Ink text for selected options. Keep the Violet border or checked state visible. Preserve visible focus and keep disabled controls readable.

Use the same filter, month, zoom, and legend button styles on desktop and phones. On phones, draw filter buttons at 36 px high and keep 44 px tap targets. Use 44 × 44 px buttons for zoom and legend. Hide filter icons when space is limited. Keep input labels above fields. Keep long values readable in the filter pickers. Use the [filter panel](../src/features/discovery/components/filter-panel.tsx) for pending and applied values, button summaries, and filter actions.

Festivals uses the same tree and selection controls for Topic and Music. On IT, the Topics panel shows a tree and the Tech panel shows a flat list. Each panel has its own search. On desktop, use the map area to set the location scope when Follow map is on.

### Map and preview

Use warm off-white land (`#FAF6EC`) and pale turquoise water (`#C7DFE3`) on the default discovery map. Use gray borders for countries and a lighter gray for regions. Make terrain, minor roads, and secondary labels less prominent. Keep main place names and map attribution readable.

Use genre icons and labels for a festival that has the Music topic. Use topic icons and labels for other festivals and for IT conferences. Use matching values when the relevant filter applies. Keep marker size the same when a filter matches. Give each supported family an icon and color. A child uses its family icon. Use one full circle for one family, including when several values belong to that family. Use a split circle with a thin white divider for two families with different icons. Use the common icon for three or more families. Show names for up to two values and a count for three or more. Use the common icon for a value without its own icon. Use the common music icon if a music festival has no genres. On desktop, put the Map legend button above Zoom in and Zoom out on the right. Give it the accessible name Map legend. Open a translucent dialog over the map with a visible Close button.

Use a 2 × 2 grid of one-color symbols on the legend button. Show Electronic, Rock, Pop, and Folk on Festivals. Show topic symbols on IT. Keep the marker colors in the dialog. Keep the legend the same as visitors filter or move the map.

Put the name and a short start date close to the icon when there is space. Show the day and short month, then the genre or topic when known. Use one translucent background that follows the width of each line. Keep the icon and selection highlight for the selected edition. Hide its map label while the preview is open.

If the selected marker falls outside the visible map area, pan it into view with a short animation at the current zoom. Move it into view immediately when reduced motion is enabled.

Use a ring around the edition count to show which music genres occur in a Festivals group or which topics occur in an IT group. Open group members around the ring and connect their markers to it. Show the event name once per member in the open group. Put it beside the marker where there is room. Add the short date and genre or topic on a second line when both lines fit. Show the edition name on hover or keyboard focus. Use the event name when the edition name is missing. Keep the current zoom. If the group does not fit, show it in batches and add a marker that opens the next batch. Check contrast against land and water. Preserve cluster counts, location precision, and accessible selection behavior.

Start each preview with the event title and put classifications directly below. Show all labels when there are eight or fewer. For nine or more, show seven labels and use +N for the rest. On Festivals, show topics, music genres, then the festival setting. On IT, show topics, then technologies. Follow with the date range and duration. Show the venue, locality, and country in one row. Use the administrative area when the locality is missing. Show the base price, attendance mode, talk languages for conferences, estimated number of people, and short description when known. Align each fact icon with the first line of text.

Place the title beside Close in the floating preview. Let long titles wrap. Use an amber calendar with a question mark for tentative dates and an amber dashed pin for approximate locations. Put these icons before the date or location so they stay visible when the text is cut short. Show an explanation on hover, focus, or tap. Show cancellations, postponements, past editions, and missing map information. Keep the actions visible as the content scrolls. Use a primary Violet Details link with the new-page icon. Show at most three external links as named icons in the footer, with one link per type and no duplicate URLs. The link order is official site, tickets, Facebook, Instagram, YouTube, TikTok, X. Details opens the Edition in a new tab.

On phones, keep the header, filters, and mode button visible. In List mode, keep the event name on the button that expands and collapses the row. Show the full facts below it when open. Provide clear loading and error states. Keep catalog errors and Retry accessible while the preview is open. Missing coordinates must not remove an otherwise eligible event from the list.

### Event details and images

Event overview pages show the event title and its edition list.

On a conference Edition page, show the known attendance mode, talk languages and organizer links. If only shorter or group passes are available, the preview omits the base price. The Edition page shows that the individual full-programme price is unknown and lists the saved venue offers and their terms.

Use photographs only when suitable event images and usage rights are available. Text-only cards must look complete. Do not use stock images or generated crowd images as evidence of a real event. A decorative gradient is optional and must not imply event facts.

### Empty, loading, and error states

Keep the content area stable during loading. Use short text that explains what is happening. Empty results explain that no editions match and retain the clear-filter action. Errors explain the problem and show the available recovery action. Keep warnings, errors, and selected states visually distinct.

## Motion and accessibility

Use short transitions of 120–180 ms for color changes and disclosure arrows. Fade in previews, filters, the map legend, the site menu, and mobile search when they open. Keep map controls in place during transitions. Avoid animated gradients.

When visitors select another event, keep the map preview at its current height until the new details arrive. Fade in the new content and adjust the height over 200 ms. In the mobile list, fade in the details below the selected row over 180 ms. Do not animate the row height. Use one background for the row and its details.

Expand group markers and lines together from the map ring in 180 ms. Start to fade in their labels after 120 ms. On close, move the markers back to the ring in 140 ms. Close the group immediately when the user moves or zooms the map. Fade in each new batch of markers and labels in place.

On phones, fade the current view to white for 110 ms. Then fade in the map or list for 110 ms. Keep the button, header, and filters in place. If the browser does not support view transitions, switch views immediately.

Bring in the white outline and shadow over 180 ms when a visitor selects a map marker. Keep them steady while the marker stays selected. Use a soft pulse around the selected map marker only. On both catalogs, match the marker color. Use Violet for split markers. When visitors prefer reduced motion, keep the outline and disable all motion effects. Keep keyboard focus visible and preserve keyboard access, dialog focus handling, and accessible names.

Use simple English in interface text. Keep the same action name across controls and feedback. Do not expose internal record identifiers, ingestion terms, or implementation details in the public UI.

## Implementation review

Before accepting a UI change, check the following in the built-in Browser:

- Discovery, filter panel, selected preview, event page, and edition page share the same tokens.
- Long names, filter summaries, missing facts, provisional dates, and empty results remain clear.
- Selection agrees between the row and map marker. Open page navigates separately.
- Keyboard focus, touch targets, contrast, zoom, and reduced motion work.
- Mobile panels fit the available height and leave a visible close or recovery action.
- Map attribution and existing discovery behavior remain intact.
- The interface works without photographs and with fallback fonts.

Use shared CSS tokens for colors, space, type, radii, and states when implementing. Keep feature behavior in its existing modules. This design file does not require a new component library, a dark mode, or a change to catalog data.
