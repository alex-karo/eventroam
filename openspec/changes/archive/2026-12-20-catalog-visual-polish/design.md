# Design

## TL;DR

- Tune the existing Streets palette for the discovery map. Keep important
  geographic labels and make local detail less prominent.
- Use fewer decorative lines. Keep control borders and focus rings.
- Share the Violet action colors and a light Lavender selection color.
  Keep the list padding and use stronger contrast for the event name.

## Key decisions

- Apply the discovery palette when the default Streets style loads. Use
  warm off-white land and pale turquoise water to make coastlines clear.
  Use gray borders so that event markers stand out. Make regional borders
  lighter than country borders. Soften terrain, minor roads, and secondary
  labels with paint changes. Keep the provider's layer order,
  zoom rules, main place labels, and attribution. A custom configured style
  and the location map on edition pages keep their existing treatment.
- Use surface and shadow to mark the edge of floating panels. Use a faint
  decorative rule for list and panel sections that need a boundary. Use
  a neutral fill for passive preview tags. Keep the Control border for
  fields and filter buttons, and keep the checkbox as the indicator for
  each checkbox option.
- Use Violet for the four catalog actions. Share the hover color through
  a token. Keep Ink for primary actions elsewhere. Use a light mix of
  Lavender and Surface for selected rows and filter options. Keep the
  Violet rules, checked states, and focus indicators.
- Keep dates at 14 px. Use 17 px and weight 600 for result names, including
  the name on an expanded phone row. Use 14 px in Muted text for locations.
  Keep the existing line heights and allow names and locations to wrap.

## Risks and validation

- Compare the production baseline and the changed catalogs at the four
  requested sizes. Check both land and water, counts, attribution, and a
  long IT name. Open a filter and a preview. On phones, check both views.
- Check focus and action states with the keyboard. Use the existing browser
  suite to check discovery and detail interactions.
