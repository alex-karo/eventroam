# Design

## TL;DR

- The festival page reads the country code from the Cloudflare request header.
  The map can use it once to fit mapped festivals in that country.
- The map reports the geographic bounds of the rectangle between the panels
  and controls. Discovery uses its existing area filter for the `Follow map`
  list and counts.

See the [proposal](proposal.md) for the behavior and acceptance criteria.

## Contracts

Proposed prop from the [festival page](../../../../src/app/page.tsx) to
[Discovery](../../../../src/features/discovery/discovery.tsx).

```ts
initialCountry: string | null;
```

## Key decisions

### First view

Cloudflare's Network → IP Geolocation setting supplies `CF-IPCountry`.
The public festival host is proxied through Cloudflare. Caddy forwards the
request headers to the web application. Verify the Cloudflare setting as part
of rollout. [Cloudflare setup](https://developers.cloudflare.com/network/ip-geolocation/) ·
[Caddy header forwarding](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy#headers)

Read the header on the festival page, which already uses request-time
rendering. Use the existing ISO country code check, which also rejects `XX`
and `T1`. The country code is a request hint for the camera. Visit storage
continues to save the resulting camera.

Restore the saved camera first. If the visit has no applied filters or filter
error, use the country hint to select results by `countryCode` for the first
fit. Use the existing filter serializer to check for applied filters. Use the
usual result bounds if the country has no mapped points. Both fits use the
same bounds calculation and padding.

### Map area

Reuse the [rectangle for selection placement](../../../../src/features/discovery/map/discovery-map.tsx).
On wide screens, its edges follow the results panel, filter toolbar, and month
strip. On narrow screens, those panels are outside the map. End the area at the
left edge of the zoom controls on both layouts. The cuts exclude full strips,
including open space beside the panels and controls.

On a flat map with north at the top, use `Map.unproject` on the top-left and
bottom-right corners in canvas pixels. Pass the longitudes directly to the
existing `MapArea` filter so it can handle the date line and world copies.
[Mapbox point conversion](https://docs.mapbox.com/mapbox-gl-js/api/map/#point-conversion)

With the current map settings, `Map.getRenderWorldCopies` identifies the
rectangular projection even after the globe style changes to a flat map. Use
`Map.getBounds` when that check is false, the camera is rotated or tilted, or
the rectangle has no area.

Keep the existing events that trigger an area report. After a camera update,
read the area once Mapbox renders the new view. Mapbox changes between globe
and flat projections during rendering. Selection pans and layout changes
keep the last reported bounds. The list and both counts use the
[existing area filter](../../../../src/features/discovery/model/map-area.ts).
