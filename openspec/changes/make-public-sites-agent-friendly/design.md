# Design

## TL;DR

- Add a detail link next to the selection button in each Festivals and IT result. The link opens the Edition. The button controls the map or preview.
- Each public host serves its own `/llms.txt`. The catalog guides link to discovery pages and explain how to read Event and Edition records.
- Next.js sends an explicit Markdown request to the same handler that serves the direct Markdown URL. HTML and Markdown use the same public detail lookup. Each HTML detail page declares its alternate URL.
- Local HTTP checks cover the application. Cloudflare checks cover the crawler policy and response formats in production.

## Contracts

Proposed public routes extend the [current URL paths](../../../src/site/site.ts).

```http
GET /llms.txt
GET /markdown/events/{slug}
GET /markdown/events/{slug}/{key}

GET /events/{slug}/{key}
Accept: text/markdown
```

The same request header works on the Event URL without `/{key}`. Clients can use the direct Markdown URL with default request headers. An HTML detail page uses `rel="alternate"` with `type="text/markdown"` to identify that URL. Keep the existing HTML canonical URL. Include a link to it in the Markdown response.

## Key decisions

### Links in discovery results

Use the Edition path from the result's event slug and Edition key. Render an anchor in the initial HTML of [the shared results list](../../../src/features/discovery/components/results-list.tsx). Put the link outside the selection button and give it an accessible name that includes the Edition. The button keeps the map and preview interactions available. The link gives clients without JavaScript a direct way to open details. A link inside the selected preview alone is absent until the user selects a result.

### Markdown routes

Use narrow Next.js rewrites for the two detail paths. Match the explicit `Accept: text/markdown` request shown above before the HTML route. Leave general `Accept` lists and wildcard matching outside this contract. The [Next.js guide](https://nextjs.org/docs/app/guides/backend-for-frontend#content-negotiation) describes the rewrite and Route Handler pattern. Use separate routes because an HTML page and a Route Handler cannot own the same route.

A direct URL supports clients that follow links with default request headers. Negotiation supports clients that already have a canonical URL. Both requests reach the same Markdown handler. [Detail metadata](../../../src/site/server/metadata.ts) can use `alternates.types` to publish the link. Keep Markdown URLs out of the XML sitemaps, which list canonical HTML pages.

Extend the [public detail request code](../../../src/site/server/public-request.ts) to use the same lookup, visibility checks, and canonical target for both formats. Use the existing permanent redirect for aliases and wrong-host requests. End a Markdown redirect at the direct Markdown URL on the owning host so the format survives even if a client drops the request header. Use the existing 404 behavior for a path that does not resolve to a public record. The handler reads [PublicEvent and PublicEdition](../../../src/catalog/read/contracts.ts). It has no separate catalog query.

Render a short response with `Content-Type: text/markdown; charset=utf-8`. Include the name and public description where available. Event Markdown links to the published Editions. Edition Markdown shows dates in ISO format, status, known location, and organizer links. It links back to the Event. Use the existing status labels and past-date rule. Preserve the difference between confirmed, tentative, and previous dates. Omit unknown optional facts. Escape catalog text as Markdown text and use only public web URLs for outgoing links. This public read model already supplies the facts. HTML conversion would also copy navigation and map controls into the response.

Keep negotiated detail responses out of shared caches. Send `Vary: Accept` on both formats at the negotiated URL and keep the existing Next.js variation headers on HTML. Check the headers and formats on the built app and through Cloudflare.

### Site guides and crawler checks

Use the existing host lookup for one `/llms.txt` Route Handler. Serve short English text as `text/plain; charset=utf-8`. Use a title, a short summary, and sections with links as described by the [llms.txt convention](https://llmstxt.org/). The apex guide links to the two catalogs and project services. Use one template for both catalog guides. Supply the catalog name and stable links from the configured origins. The template explains the relation between an Event and its Editions, how to check date certainty and status, and how to request Markdown. It links to the catalog discovery page, sitemap, and the project site.

Cloudflare adds crawler rules to the live `robots.txt` on each public host. Keep the current policy for search and training crawlers. Check the effective file on each host, then check Cloudflare data for allowed, blocked, or challenged requests from verified search crawlers. Include `OAI-SearchBot` in the checks. A request with a custom user-agent string can check the public response, but cannot prove verified crawler access. Record which crawlers have evidence. If access to Cloudflare records or actual crawler traffic is missing, keep that part of production verification open.

## Risks and validation

- Add checks to the [site smoke test](../../../src/test/site-smoke.ts). Check anchors in the initial result HTML, host-specific guides, and the HTML alternate links. Follow an alternate and compare it with a negotiated response for the same detail. Use the existing alias and hidden Edition fixtures for representative redirect and visibility checks. Both Markdown entry points share a handler, so the existing HTML host and path matrix does not need a Markdown copy.
- Check tentative and postponed dates to detect misleading labels. Check that the response includes known location and organizer links for a representative Edition.
- Check the new link on desktop and mobile. Test that the link opens the Edition and that the separate selection action still opens its map or list preview. Follow the [browser testing guide](../../../docs/testing.md#browser-checks).
