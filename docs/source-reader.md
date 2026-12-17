---
type: Guide
title: Source reader
description: Page extraction, map evidence, fallback, and checks for readPage.
status: stable
tags: [catalog, ingestion, sources]
---

# Source reader

`readPage` loads a public page, extracts Markdown, reads supported maps, and returns canonical Markdown to the collection layer. Reader extracts literal evidence. Specialists interpret it. Location decides coordinates.

## Page content

HTML and XHTML retain headings, tables, inline links, and image alternative text. Identified regions use paired HTML comments for Navigation, Main content, Page header, Page footer, and Aside.

The HTML converter is `@mdream/js` with its standard `frontmatterPlugin()`. Markdown starts with YAML when the page head has a title or supported metadata. The page title uses YAML `title`; the reader does not add a page-title heading. Body headings stay in source order. Titles in body content or embedded documents do not supply the YAML title.

The plugin's default metadata fields are `description`, `keywords`, `author`, `date`, `og:title`, `og:description`, `twitter:title`, and `twitter:description`, under YAML `meta`. Repeated fields keep the last value with nonempty `content`. These are source claims. A metadata date is not a verified Edition date, and body text stays when it differs. Earlier repeated values are not collected separately.

Links use retained text, image alternative text, `aria-label`, or `title`, in that order. If all labels are empty, the resolved destination becomes the label. Allowed destinations use HTTP(S) without credentials; queries and fragments stay. The reader does not infer labels from image filenames. Existing cleanup still removes scripts, SVG, and nodes marked `hidden` or `aria-hidden="true"`; this fallback does not recover their content or links.

JSON-LD adds selected structured fields. Valid coordinates from `Event.location.geo` and `Place.geo` stay with their owner's name and path. Malformed JSON-LD does not invalidate visible content. JSON responses use the same field extraction; invalid JSON stays as text. Plain text keeps normalized line endings. Other media types, Facebook, and Instagram return an unsupported result.

## Fallback

The reader tries Lightpanda first when configured. It can then try Firecrawl if needed and `FIRECRAWL_KEY` is set. Firecrawl uses raw HTML for HTTP 403. After a successful render on HTTP 403, the reader reports the rendered response without a JavaScript limitation. Other HTTP errors do not trigger fallback.

If a successful HTTP response for a supported text format arrives compressed, the reader tries to get rendered HTML. The reader detects compression from `Content-Encoding` or the gzip header. If rendering cannot run or fails, the reader reports `unreadable_response` or the applicable access restriction.

For uncompressed HTTP 200 HTML, the reader checks short pages with a script other than JSON-LD. The check applies when body text outside navigation has fewer than 200 characters. With `OPENROUTER_API_KEY` set, the reader sends up to 8,000 characters of extracted Markdown and 3,000 characters of body HTML to the OpenRouter Decisions model. The HTML has no scripts, comments, header, navigation, or footer. It keeps attributes that can identify app mounts and loading indicators.

The request asks whether the page has usable event information and whether a substantial section still needs JavaScript. The reader keeps the direct response when the usable content score is at least 0.7 and the missing content score is below 0.8. The reader also uses this check on short Lightpanda results with scripts before it tries Firecrawl. An empty Markdown extraction or an unavailable decision uses the existing fallback. The SDK requires both token counts in the response.

A successful Firecrawl HTML response has no minimum text length. The reader keeps its extracted content, including links from images with no ordinary body text. If fallback cannot run or fails, the direct page stays `ok` with `javascript_required`.

The decision request counts as a model call and can take up to 5 seconds. Check `Source render decision` logs for the decision score and outcome. When tracing is on, the `openrouter-decisions` classifier span records the scores and reported token counts. The span omits the page input. When Mastra has no rate for Decider V1.2, the run metrics estimate cost from the OpenRouter list price of $0.02 per million input tokens and $0 for output tokens.

Lightpanda uses a fixed 10-second timeout. Firecrawl uses a fixed 30-second timeout. The run deadline cancels requests and rendering. A Lightpanda connection in progress can wait for its own timeout. If it connects after the deadline, the reader closes it before it loads the page.

Head metadata, generated link labels, and output-only image text do not count toward the 200-character threshold. They form part of the Markdown that the model can assess.

A selected render keeps available direct text, YAML metadata, JSON-LD, and map references in the direct-response section. Rendered content keeps its own source section. The reader does not merge metadata across these sections. Fallback uses the shared request and time limits. `CATALOG_MAX_PAGE_BYTES` applies to direct HTTP and Firecrawl responses.

### Lightpanda pilot

Compose starts Lightpanda with Studio on a dedicated network. For standalone Studio, run a trusted Lightpanda renderer with `--block-private-networks` and set `LIGHTPANDA_URL` to its CDP endpoint.

Compose sets a 5 MiB limit on each HTTP response that Lightpanda loads, including scripts. Studio applies a separate 5 MiB limit to the rendered HTML it reads from Lightpanda. A robots restriction reported by the renderer stops fallback.

For `lightpanda_render_failed`, check `renderStage`, `renderFailure`, and `renderHttpStatus` in the log. `httpStatus` is the status of the direct request.

## Maps

The reader finds map references in anchors, iframe sources, `data-src`, `data-lazy-src`, and `noscript`. It merges repeated references and keeps distinct labels and nearby text.

After page fallback, it reads each unique public My Maps `mid` once within the same call. Supported forms are `embed`, `viewer`, and `edit`. Maps use bounded HTTP requests without rendering, script execution, Firecrawl, or following marker links. Ordinary Google Maps and short map URLs remain references only.

Map Markdown keeps the source URL, title, description, source years, layer names, and all point names, descriptions, latitude, and longitude. Parking and camping remain visible. Lines and polygons are skipped with a notice; their display coordinates are not points.

Reader retains literal evidence about map points, labels, and years. Location checks which points apply to the Edition and selects the coordinates. See the [location rules](ingestion-process.md#resolve-location) for point selection.

A map failure keeps the readable page `ok`, with the map URL and a limitation notice. The reason is `map_read_incomplete` unless a page limitation reason already exists. Unread data does not prove that markers are absent.

## Response and limits

Retrieval returns full canonical Markdown and transport metadata to the shared collection session. Research uses `inspectPage`, which returns source identity, URLs, a bounded overview, page coverage, lead URLs, retrieval and processing outcomes, limitations, and remaining budget. It receives neither page bodies nor evidence IDs. Lead URLs are not inspected-source records.

Reader reports page coverage in two short lists: `found` names information collected from that page; `notPublished` names only explicit source statements that information is unavailable or not yet announced. Page silence does not establish absence. Field descriptions recommend entries under 100 characters. Longer text remains valid. Return at most nine found entries and six absence entries. Location coverage keeps an explicit source country and distinguishes a collected festival venue/address from a town, country or office alone. A short label need not repeat the literal address or Edition year when the full quotation retains its scope. Coverage is navigation context, not evidence or a completeness decision. Research can avoid a separate page for an already covered question, but must still account for required context and relevant blocked or unprocessed pages. Ordinary absent optional facts and explicit nonpublication are not extraction limitations. Catalog updates still require bound literal evidence.

Requests, fallback and maps share transport safety checks and the run budget. Requested and final URLs share cached inspection results, including Reader processing and persistence. Concurrent inspection of one page shares the same in-flight work. Independent pages can run in parallel under bounded native tool concurrency.

Reader receives the whole saved page, the requested name, the fixed date and the relevant field assignments, including the first page. It retains assigned facts and the context needed for identity, country and requested temporal selection. Task instructions do not permit other fields. Optional absence is not a Reader limitation. Code adds a page-local numeric ID to each nonblank line and splits long lines into shorter segments. If a complete reply fails the schema, Reader can correct it once with the failed rules and the same numbered page. A correction uses a Reader call and the shared run deadline. If the correction fails or the allowance has no call left, ingestion records failed source processing and stops before interpretation.

If the model API returns a success status with an empty body or a body that cannot be parsed as JSON, Reader can retry that call once with the same numbered page. This retry uses the same Reader allowance and run deadline as a schema correction.

Reader selects one segment ID or an inclusive range for each quotation and each separate context passage. Independent facts such as separate FAQ answers use separate items. Each item keeps the claim with its year and conditions. A distant condition can use a separate range in the same item. When the page names the Event, retain that identity in a bound quotation. Include a title or heading when necessary. Each retained quotation needs at least one topic for routing to specialists. Code discards untagged items and items with invalid selections. It records a source limitation and keeps other usable items. An empty page topic list is valid.

Code maps selected segments to half-open UTF-16 offsets in immutable canonical text. It copies the original text between those boundaries, including intervening whitespace. The offsets distinguish repeated text. Code reads link anchors from the selected passages and resolves relative destinations against the source URL. The page overview and Markdown links support navigation. General compares quoted identity evidence with the catalog. Reader uses medium reasoning effort for literal extraction. Interpretation roles use the configured effort.

Reader requests through OpenRouter mark only the fixed system instructions for prompt caching. The assignment, source metadata, and page text stay after that boundary without cache markers. Explicit cache mode disables automatic cache boundaries on OpenAI models that support it. Other providers apply their own cache rules. OpenCode Go requests use no explicit cache settings.

`CATALOG_READER_CALLS` defaults to 18. `CATALOG_READER_INPUT_CHARACTERS` defaults to 360000 with `CATALOG_READER_RESERVE_CHARACTERS` of 72000. The input allowance includes segment IDs and JSON encoding. `CATALOG_READER_OUTPUT_TOKENS` defaults to 12000. Pages over the input allowance stay saved and unprocessed. Collection and later roles use the same run deadline. Collection closes before interpretation, settles admitted work and freezes one corpus for all specialists.

## Check a read

Inspect the source paths in the saved collection result and the [private source directory](ingestion-tools.md#saved-source-evidence).

PortAmérica's [directions page](https://portamerica.es/comollegar/) is a useful example. Recorded data has a festival point, separate parking and camping points, and a layer marked 2026. Live content can change.

Check the saved canonical Markdown for labels, coordinates, source URL, year and limitation notices. Then check the report's Location result for the chosen point and Edition. A successful page read alone does not establish a correct location choice.
