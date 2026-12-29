---
type: Guide
title: Analytics
description: PostHog setup, browser events, GitHub campaign links, and owner opt-out.
status: stable
tags: [analytics, posthog]
---

# Analytics

Set `NEXT_PUBLIC_POSTHOG_KEY` to the project token and `NEXT_PUBLIC_POSTHOG_HOST` to the ingestion host. Leave the token empty to disable PostHog. Rebuild the web image after changing these browser settings. Basic statistics runs before a choice and after **Basic statistics**. It records page views, page exits, Web Vitals, and explicit discovery and promo actions without a persistent browser ID. **Allow cookies** enables a persistent random browser ID for return-visit analysis and enables browser error reports. A report contains an error category and a location in the production JavaScript bundle. **Disable analytics** blocks all new browser analytics events. Profiles, session recordings, automatic interaction events, and surveys are disabled. URL properties exclude query strings and fragments. Search events contain result counts.

For each target project, enable **Settings > Project > Web analytics > Enable cookieless tracking** in the matching PostHog project. Without this setting, ingestion drops cookieless events. See [PostHog cookieless tracking](https://posthog.com/tutorials/cookieless-tracking). The daily visitor hash limits repeat-visit analysis; weekly and monthly visitor counts can count the same person more than once.

The current Eventroam EU project uses stateless cookieless ingestion (`cookieless_server_hash_mode: 1`). This account setting is separate from the code and does not require deployment.

Each host serves `/privacy` with links to disable analytics or choose basic or extended analytics. The policy describes website storage separately from analytics. Review provider agreements, retention, and operator contact details before release; cookieless mode alone does not establish legal compliance.

For Compose, set `EVENTROAM_POSTHOG_KEY` and `EVENTROAM_POSTHOG_HOST`. The web build uses one token for browser and server events. The server uses the direct ingestion URL at runtime. Rebuild the web image after changes. Studio uses both settings for [ingestion stage events](ingestion-process.md#inspect-ingestion-metrics-in-posthog). Use [Mastra Studio](ingestion-tools.md#local-trace-inspection) to inspect local AI traces and the available token and cost metrics.

## Server counts for event pages

Outside Compose, set `POSTHOG_HOST` to the direct ingestion URL at runtime. Server events require this URL and the project token from the web build.

The server cannot read the analytics choice in browser storage. With these settings, PostHog receives page requests even after **Disable analytics**. This conflicts with the current privacy notice.

Use total event counts in PostHog. Group `event_page_requested` by `catalog` and `event_id`. For `edition_page_requested`, you can also group by `edition_id`. Both events use the shared ID `eventroam-server`. The server excludes visitor identifiers, IP addresses, URLs and request headers. It disables GeoIP and person profiles. Event times can still match entries in other logs.

These events count requests that reach the web server. The [Cloudflare cache](infrastructure.md#public-website-configuration) can serve a page without a server event. A request can also produce a browser `$pageview`. Keep the counts separate. The server skips known bots, browser requests marked as prefetch, redirects, missing pages and Markdown. Other automated requests can count. Cached navigation and delivery failures can reduce the count.

## First-party browser proxy

Caddy serves PostHog under `/eventroam-insights/` on the apex, festivals, and IT hosts. The route sends events and SDK asset requests to the EU region. It uses the existing Cloudflare DNS records.

1. Deploy the proxy in the self-hosted Caddy configuration. Check that `/eventroam-insights/static/web-vitals.js` returns JavaScript on each public host.
2. Rebuild the web image. The self-hosted Compose override sets the path for the web build. Keep the direct URL in `EVENTROAM_POSTHOG_HOST` for Studio and the web server. For a build outside Compose, set `NEXT_PUBLIC_POSTHOG_HOST=/eventroam-insights`.
3. Confirm that cookieless tracking is enabled in the EU project. In a fresh browser session, check that the SDK scripts and event requests use the proxy. Use PostHog's live events to confirm that the project receives a tagged page view, a page exit, and Web Vitals. Test error reports with Allow cookies and verify that Disable analytics stops new browser events.

To return browsers to direct ingestion, remove the web build argument from the self-hosted Compose override and rebuild the web image.

## Browser events

The project pages record `promo_link_clicked` for service contact links (`destination: "email"`, `placement: "hero" | "footer"`) and links to the festival and IT catalogs (`destination: "festivals" | "it"`, `placement: "example"`). Earlier contact clicks have `destination: "linkedin"`. The event counts link clicks.

Use these public links to separate GitHub traffic:

- Profile: https://eventroam.org/?utm_source=github&utm_medium=profile&utm_campaign=eventroam
- Repository README: https://eventroam.org/?utm_source=github&utm_medium=readme&utm_campaign=eventroam&utm_content=eventroam

PostHog captures UTM parameters on page views in both Basic statistics and Allow cookies. To verify a tagged visit, filter `$pageview` events by the event properties `utm_source = github` and `utm_medium = readme`. The Web Analytics dashboard shows the tags of the session's first page. For a dashboard test, start a new browser session and open the tagged link first. Advertising click IDs and search terms from referrers are removed.

To disable all new browser analytics, open the link once on each deployed host.

- https://eventroam.org/?analytics=off
- https://festivals.eventroam.org/?analytics=off
- https://it.eventroam.org/?analytics=off

Set the choice on each origin. Use `?analytics=on` to allow cookies or `?analytics=basic` to restore basic capture. Clearing site storage returns to basic mode and shows the banner. If storage is blocked, the banner choice applies to the current page only. Events collected before opt-out can finish delivery and remain in PostHog.

The banner covers the bottom of the viewport on every page. Scroll to reach links and controls above the banner. On the catalog home pages, the map and results keep their height when the banner opens.

The SDK loads after the first page paint. Visitors can use the banner while it loads. Analytics keeps the entry page and its campaign if the visitor navigates within the site before the SDK is ready.

Let the SDK handle consent transitions and page views. See the [analytics client](../src/site/analytics-client.ts) for consent behavior and SDK settings. Choices apply per origin and propagate to other open tabs. Rejection or full opt-out removes stored analytics identity. The SDK can store the time of the last opt-out to coordinate consent across tabs. Keep search text, private evidence, query strings, and URL fragments out of analytics events.

## Current storage settings

Checked on 28 October 2026. The Eventroam organization is on the Free plan. Its billing entitlement lists Product Analytics data retention as one year. PostHog describes this as an event query window, not a deletion guarantee. See [event data retention](https://posthog.com/docs/data/events-retention). The connector does not expose the separate `events_retention` endpoint; the period here comes from the live billing entitlement and current documentation. The 30-day recording setting does not apply to website events, and recording is off.

The production Docker daemon and the web, Studio, and Caddy containers use `json-file` with no log options. No size limit, rotation count, or automatic deletion period is set there. The deployed Caddy configuration does not enable request access logs. No explicit retention override is set in journald. These checks read configuration, not log contents, and did not change the server. Cloudflare account log retention was not checked. Set and verify a deletion policy before promising a fixed server-log period.

Production ingress uses Cloudflare and Caddy on Hetzner. The public provider table also lists PostHog and Mapbox. The EU PostHog project does not establish that all providers process data only in the EU; review provider agreements and transfer terms separately.

## Legal assessment

The owner operates Eventroam from Portugal. Cookieless capture remains enabled by the owner's choice. A daily identifier is not a guarantee of anonymous data. The notice describes the actual processing without a claim of full anonymity. The legal basis for cookieless capture, including Portuguese ePrivacy rules, remains under review. Full opt-out and a privacy notice do not establish an exemption from prior consent. Review the actual data flow and document any legitimate-interest assessment before relying on that basis.
