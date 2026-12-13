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

Use its contrast between dark and light surfaces, clear type hierarchy, small corner radii, and limited gradient treatment. The Eventroam adaptation uses a dark header above a light catalog and map. List rows use a date block. The selected preview and the edition page show the date range as text.

Give the event name and dates the strongest emphasis. The discovery screen needs no large hero section. The project pages use a thin coral-to-lavender rule above the catalog preview and each service case.

## Color

Use these shared roles on every public page. Do not define a separate palette for discovery and details.

| Role            | Value     | Use                                              |
| --------------- | --------- | ------------------------------------------------ |
| Ink             | `#151522` | Main text, header, primary buttons               |
| Canvas          | `#FAFAFC` | Page background                                  |
| Surface         | `#FFFFFF` | List, fields, panels                             |
| Muted text      | `#60606F` | Supporting text on light surfaces                |
| Divider         | `#DEDEE7` | Decorative separators                            |
| Control border  | `#858593` | Field and control boundaries                     |
| Lavender        | `#DCD9FA` | Selected row and selected filter surface         |
| Violet          | `#5144B5` | Links, map markers, focus on light surfaces      |
| Coral           | `#E96851` | Decorative brand accent                          |
| Warning text    | `#865000` | Uncertain or provisional data                    |
| Warning surface | `#FFF3D6` | Warning background                               |
| Error text      | `#A3293A` | Error text and error border                      |
| Error surface   | `#FFF0F2` | Error background                                 |

Use white text on Ink and Violet. Use Ink on Lavender and light surfaces. Use Lavender for keyboard focus on the dark header. Coral is not the default text, button, or warning color. The brand gradient runs from Coral to Lavender and has no status meaning.

Always add a label or shape to a status or selection. Color alone must not carry meaning. Check actual color pairs: normal text needs 4.5:1 contrast; large text and required control indicators need 3:1.

## Typography

Use Space Grotesk for titles, body text, and controls. Use IBM Plex Mono for short date labels, counts, and compact data. Load the actual font files when implementing; a CSS family name alone does not load a font. Provide sans-serif and monospace fallbacks and check the fallback layout.

| Role                   | Target                                                         |
| ---------------------- | -------------------------------------------------------------- |
| Edition page title     | 35–64 px, weight 700, line height 0.99                         |
| Section or panel title | 20–24 px; weight 500; line height 1.25                         |
| List event name        | 17–19 px; weight 600; line height 1.3                          |
| Body and form input    | 16 px; weight 400; line height 1.5                             |
| Control label          | 14–16 px; weight 500; line height 1.3                          |
| Supporting text        | 13–14 px; line height 1.45                                     |
| Short mono label       | 12–13 px; line height 1.4                                      |

Use sentence case. Uppercase is limited to short month labels. Keep long names in the regular face and allow them to wrap. Use tabular numbers for counts. Display full dates, including the year, near the compact date block; the block alone is not a complete date range.

## Space and shape

Use a 4 px spacing unit: 4, 8, 12, 16, 24, 32, 48, and 64 px. Start with 16–24 px panel padding. Use the [result row guidance](#result-row-and-date-block) for discovery rows.

Use 4 px corners on buttons and date blocks, 8 px on search fields, and up to 12 px on floating panels. The mobile results sheet uses 16 px top corners. Use circles for map markers and compact icon controls. Keep borders at 1 px. Separate rows with lines instead of placing each row in a raised card.

Only floating panels need a soft shadow: start with `0 12px 32px rgb(21 21 34 / 12%)`. Use surface contrast for other layers.

## Page layout

Place the discovery controls above the list and map. Use the [discovery component](../src/features/discovery/discovery.tsx) for the controls and result views. On desktop, start with a 360 px results panel on the left. On tablets, start with 300 px.

Keep the header compact, approximately 64 px on desktop. Keep filter access visible and prevent panels from covering required map attribution. Allow the list and panels to scroll within their available space.

On small screens, start with the map below the header and filters. Put the count for the current map area at the top left. Offer List these to open a list limited to that area at the time of the switch. Stack Zoom in, Zoom out, and Map legend vertically below the count. In List mode, hide the map and put the result count above the list. Use Show all to clear an area limit. Use one raised List or Map button centered at the bottom to switch modes. The List button opens all results that match the filters. Keep the button clear of map attribution and the phone’s safe area. Keep map gestures and list scrolling available. Stack fields when they no longer fit. Allow the header to grow when text wraps. Use compact 32 px month buttons. Keep primary controls at least 44 px high for touch. Check 320, 390, 768, and 1440 px widths, plus 200% zoom. No page-level horizontal scroll is acceptable.

Event and edition pages use the same header, fonts, and controls. Put the edition name across the full width. Show plain classification tags below the key facts. Separate them with middle dots and wrap them as needed. Show dates, venue, and the full description on the left. Put the price and ticket links in a narrow right column up to 228 px wide. When an edition has no ticket link, show Website as the full-width main action if an official site exists. Keep secondary organizer links below the main actions in one compact white panel with a single outline. Show Website first as a text link if it is secondary, then icons for additional official pages and social accounts. Use the link labels as accessible names. Set the row limit by panel width and pointer type. When there are more links than slots, use the last slot for a More button that shows the remaining links by name. Keep the links accessible when there is no price or ticket link. Use 44 × 44 px touch targets on touchscreens. On phones, show the facts before booking actions.

Use Get tickets as the main action when a current edition offers a ticket link and is not sold out. Keep sold-out, past, announced, cancelled and postponed states clear. Omit Scheduled. Keep the tentative date label when it applies. If a current festival's published starting price matches only categories that are sold out or closed, show the name and amount of the sole available paid category in the same currency, if there is one. Keep the published starting price and qualification with the ticket categories.

Follow the description with up to three years in a Past editions row when there are earlier editions. Link directly to single editions and expand years that have more than one edition. When more years exist, link to the edition history with Show all. Show Location and its map below the opening section when both coordinates are known. If coordinates are missing, include the venue address in the opening facts when present. Put ticket categories directly below the opening section, before Location. For a current edition, feature the category used for the current festival price or the sole eligible category that matches the exact or starting full-programme price in the same currency. Show ticket categories in a horizontal row of cards. Put the featured category first. For upcoming editions, show sold-out and closed categories after the other categories. Show each category's name and terms above the price and known status. Keep the next card partly visible on phones when more cards fit beyond the edge. Show arrows when the row can scroll. Keep Privacy policy and About project in the footer on event and edition pages. Keep the content width near 1120 px and text lines near 65 characters.

## Components and states

### Header and search

Use Ink for the header with white text. Use Eventroam.Fest and Eventroam.IT as the catalog wordmarks. Put Privacy policy and About project in the catalog header menu. On desktop, place the menu on the left, the wordmark next to it, and a dark search field with square corners on the right. On phones, keep one compact row with the menu on the left, the wordmark in the center, and Open search on the right. Give the controls space between them. Open the dark search field in the same row and hide the wordmark while it is open. Keep the active query visible when the search field is closed. Search must have a visible label or an accessible name and a clear boundary. Preserve the name search behavior. Do not add unsupported accounts, saved events, or navigation destinations.

### Result row and date block

On desktop, keep the catalog heading and Follow map in the same row. Show “in map area” under the heading when Follow map limits the results. Use compact result rows with 10 px vertical padding on desktop and 7 px on phones. Use 16 px names. Place the date in a fixed-width left column and the name and facts in a flexible column. Show the available city, region, and country in the row. The main row button selects the event and shows its location on the map. A separate 44 × 44 px link in the top right corner opens its edition page in a new tab. Use the new-page icon. Keep this link outside the row button and label it for screen readers. Use a month label and day number in the compact date block. Keep full date ranges in the text. Show status text only when needed.

Use Lavender for the selected row, with a Violet side rule and a pressed state on its row button. Use a light neutral surface on hover. Keep hover, keyboard focus, and selection distinct. Show uncertainty labels and missing location information in plain text.

### Buttons, fields, and filters

Primary action: Ink with white text. Secondary action: Surface with a Control border. Selected option: Lavender with Ink text and a Violet border. Preserve visible focus on all states. Disabled controls must still be readable and must expose their disabled state.

Keep input labels above fields. Keep long values readable in the filter pickers. Use the [filter panel](../src/features/discovery/components/filter-panel.tsx) for pending and applied values, button summaries, and filter actions.

Festivals uses the same tree and selection controls for Topic and Music. On IT, the Topics panel shows a tree and the Tech panel shows a flat list. Each panel has its own search. On desktop, use the map area to set the location scope when Follow map is on.

### Map and preview

Use a light map with low visual noise. Keep place names readable. Use genre icons and labels for a festival that has the Music topic. Use topic icons and labels for other festivals and for IT conferences. Use matching values when the relevant filter applies. Keep marker size the same when a filter matches. Give each supported family an icon and color. A child uses its family icon. Show one genre or topic as one icon. Show both names for two genres or topics. Use one full circle when they share an icon. Use a split circle with a thin white divider when the icons differ. Show the common icon and a count for three or more. Use the common icon for a value without its own icon. Use the common music icon if a music festival has no genres. On desktop, put the Map legend icon button at the top left of the map. Give it the accessible name Map legend. Open a translucent dialog over the map with a visible Close button.

Use a 2 × 2 grid of catalog-specific marker symbols and their marker colors on the legend button. Keep the legend the same as visitors filter or move the map. Show topic and music genre symbols on Festivals and topic symbols on IT.

Put the name and a short start date close to the icon when there is space. Show the day and short month, then the genre or topic when known. Use one translucent background that follows the width of each line. Keep the icon and selection highlight for the selected edition. Hide its map label while the preview is open.

Use a ring around the edition count to show which music genres occur in a Festivals group or which topics occur in an IT group. Open group members around the ring and connect their markers to it. Show the event name once per member in the open group. Put it beside the marker where there is room. Add the short date and genre or topic on a second line when both lines fit. Show the edition name on hover or keyboard focus. Use the event name when the edition name is missing. Keep the current zoom. If the group does not fit, show it in batches and add a marker that opens the next batch. Check contrast against land and water. Preserve cluster counts, location precision, and accessible selection behavior.

Use a compact white preview with dates, place, and the estimated number of people when known. Show topics first, followed by music genres on Festivals or technologies on IT. Show known conference attendance. Use the locality and country. If the locality is absent, use the administrative area or venue. Show the short event description when available. Keep date qualifications, status labels other than Scheduled, past status, and missing map information visible. Align each fact icon with the first line of text. Use a primary Violet View festival or View conference link with the new-page icon. Show at most three external links as named icons in the footer, with one link per type and no duplicate URLs. The link order is official site, tickets, Facebook, Instagram, YouTube, TikTok, X. Both the title and the main preview link open the Edition in a new tab. Provide clear loading and error states.

Show the full card and the available base price at every screen size. Put the date next to the close control and give the title the full card width. Keep the actions visible as the content scrolls. On phones, show the map and preview when a visitor selects an event in either mode. Hide the results panel and mode button and move the zoom buttons up. Size the preview to its content, up to 350 px or 60% of the space below the filters, whichever is smaller. Closing the preview restores the previous mode and list scroll position. Keep catalog errors and Retry accessible while the card is open. Missing coordinates must not remove an otherwise eligible event from the list. Moving the map must not change result eligibility.

### Event details and images

Event overview pages show the event title and its edition list.

On a conference Edition page, show the known attendance mode, talk languages and organizer links. If only shorter or group passes are available, the preview omits the base price. The Edition page shows that the individual full-programme price is unknown and lists the saved venue offers and their terms.

Use photographs only when suitable event images and usage rights are available. Text-only cards must look complete. Do not use stock images or generated crowd images as evidence of a real event. A decorative gradient is optional and must not imply event facts.

### Empty, loading, and error states

Keep the content area stable during loading. Use short text that explains what is happening. Empty results explain that no editions match and retain the clear-filter action. Errors explain the problem and show the available recovery action. Keep warnings, errors, and selected states visually distinct.

## Motion and accessibility

Use 120–180 ms transitions for color and border changes. Avoid moving list rows, animated gradients, and decorative map pulses. Respect reduced motion. Keep keyboard focus visible and preserve keyboard access, dialog focus handling, and accessible names from the current UI.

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
