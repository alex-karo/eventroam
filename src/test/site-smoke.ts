import assert from "node:assert/strict";
import { load, type CheerioAPI } from "cheerio";
import {
  beginTestDatabase,
  endTestDatabase,
  testDatabase,
} from "@/test/database";
import { isPastEdition } from "@/catalog/domain/dates";
import { syncTaxonomy } from "@/catalog/write/sync-taxonomy";
import vocabulary from "@/catalog/taxonomy.json";
import { addConferenceFixtures } from "@/test/conference-site-fixtures";
import { testFixtures } from "@/test/fixtures";
import { applyCatalogOperation } from "@/catalog/write/apply-operation";
import {
  previewRemoveCatalogRecord,
  removeCatalogRecord,
} from "@/catalog/write/remove-record";

import {
  apex,
  festivals,
  it,
  statisticsOrigin,
  httpGet,
  withSmokeServer,
  type GetPage,
} from "./site-smoke-server";

const jsonLdSelector = "script[type='application/ld+json']";
const contactHref = "mailto:hello@eventroam.org";
const seriesPath = "/events/fictional-cloud-qa";
const venuePath = seriesPath + "/helsinki-2027";

function checkMetadata(html: string, url: string, title: string) {
  const $ = load(html);
  assert.equal($("title").text(), title);
  assert($("meta[name='description']").attr("content"));
  assert.equal($("link[rel='canonical']").attr("href"), url);
  assert.equal($("meta[property='og:url']").attr("content"), url);
  assert.equal($("meta[property='og:title']").attr("content"), title);
  assert.equal(
    $("meta[property='og:description']").attr("content"),
    $("meta[name='description']").attr("content"),
  );
  assert.equal(
    $("meta[name='twitter:card']").attr("content"),
    "summary_large_image",
  );
  assert.equal($("meta[name='twitter:title']").attr("content"), title);
  assert.equal(
    $("meta[name='twitter:description']").attr("content"),
    $("meta[name='description']").attr("content"),
  );
  const origin = new URL(url).origin;
  const images: Record<string, string> = {
    [apex]: "eventroam",
    [festivals]: "festivals",
    [it]: "it",
  };
  const image = `${origin}/social/${images[origin]}.png`;
  assert.equal($("meta[property='og:image']").attr("content"), image);
  assert.equal($("meta[name='twitter:image']").attr("content"), image);
  assert.equal($("meta[property='og:image:width']").attr("content"), "1200");
  assert.equal($("meta[property='og:image:height']").attr("content"), "630");
  assert.equal(
    $("meta[property='og:image:type']").attr("content"),
    "image/png",
  );
  assert.equal($("meta[property='og:site_name']").attr("content"), "Eventroam");
  const imageAlt = $("meta[property='og:image:alt']").attr("content");
  assert(imageAlt);
  if (origin === it) {
    assert.match(imageAlt, /IT conference/);
  }
  assert.equal($("meta[name='twitter:image:alt']").attr("content"), imageAlt);
  assert.equal($("link[rel='icon'][href^='/favicon.ico']").length, 1);
  assert.equal($("link[rel='icon'][href^='/icon.svg']").length, 1);
  assert.equal(
    $("link[rel='apple-touch-icon'][href^='/apple-icon.png']").length,
    1,
  );
  assert(!$("meta[name='robots']").attr("content")?.includes("noindex"));
  return $;
}

const locations = (xml: string) =>
  load(xml, { xml: true })("loc")
    .map((_, node) => load(node).text())
    .get();

function checkCatalogHeader(page: CheerioAPI, origin: string) {
  const conference = origin === it;
  const homeLabel = conference
    ? "Eventroam IT conferences"
    : "Eventroam festivals";
  const logo = page(`header a[aria-label='${homeLabel}']`);
  assert.equal(logo.length, 1);
  assert.equal(new URL(logo.attr("href")!, origin).href, `${origin}/`);
  assert.equal(logo.text(), conference ? "Eventroam.IT" : "Eventroam.Fest");
  const menu = page("header nav[aria-label='Site links']");
  assert.equal(menu.find("a[href='/by-country']").text(), "Browse by country");
  assert.equal(menu.find("a[href='/privacy']").text(), "Privacy policy");
  assert.equal(menu.find(`a[href='${apex}']`).text(), "About project");
  const search = page("header form[role='search']");
  assert.equal(search.attr("action"), "/");
  assert.equal(search.attr("method"), "get");
  assert.equal(search.find("input[name='q']").length, 1);
}

function checkDiscoveryPage(page: CheerioAPI, origin: string, heading: string) {
  checkCatalogHeader(page, origin);
  const title = page("main h1").clone();
  title.find("[role='status']").remove();
  assert.equal(title.text(), heading);
  assert.equal(page("footer").length, 0);
}

function checkPrivacyPage(html: string, origin: string) {
  const page = checkMetadata(
    html,
    `${origin}/privacy`,
    "Privacy policy | Eventroam",
  );
  assert.equal(page("h1").text(), "Privacy policy");
  assert(page("a[href='/privacy?analytics=off']").length > 0);
  assert(page("a[href='/privacy?analytics=basic']").length > 0);
  assert(page(`a[href="${it}/privacy?analytics=off"]`).length > 0);
  if (origin === apex) {
    assert.equal(page("header form[role='search']").length, 0);
  } else {
    checkCatalogHeader(page, origin);
  }
}

function checkCatalogFooters(...pages: CheerioAPI[]) {
  for (const page of pages) {
    const footer = page("main + footer");
    assert.equal(footer.length, 1);
    assert.equal(footer.find("a[href='/privacy']").text(), "Privacy policy");
    assert.equal(footer.find(`a[href='${apex}']`).text(), "About project");
    assert.equal(footer.find("[role='status']").length, 0);
  }
}

function checkPromoPage(page: CheerioAPI) {
  assert.equal(
    page("h2").filter((_, node) => page(node).text() === "Work with us").length,
    1,
  );
  const contacts = page(`a[href='${contactHref}']`);
  assert(contacts.length > 0);
  for (const contact of contacts) {
    const label = page(contact).text().trim();
    assert(label.length > 0 && !label.includes("@"));
  }
  assert.equal(page("a[href*='eurockeennes.fr']").length, 0);
  for (const link of page("a[href]")) {
    const href = page(link).attr("href");
    assert(href);
    const url = new URL(href, apex);
    const external =
      url.origin !== apex &&
      (url.protocol === "https:" || url.protocol === "http:");
    assert.equal(
      page(link).attr("target") ?? "_self",
      external ? "_blank" : "_self",
      href,
    );
  }
}

async function checkApexPortal(port: number, get: GetPage) {
  const apexPage = checkMetadata(
    await get(apex, "/"),
    `${apex}/`,
    "Structured data and custom agent pipelines | Eventroam",
  );
  checkPromoPage(apexPage);
  assert(apexPage(`a[href='${festivals}']`).length > 0);
  assert(apexPage(`a[href='${it}']`).length > 0);
  for (const [path, title] of [
    ["/data", "Data for your product | Eventroam"],
    ["/custom-systems", "Custom agent pipelines | Eventroam"],
  ]) {
    assert(apexPage(`a[href='${path}']`).length > 0);
    const servicePage = checkMetadata(
      await get(apex, path),
      `${apex}${path}`,
      title,
    );
    assert(servicePage("a[href='/']").length > 0);
    checkPromoPage(servicePage);
    assert.equal((await httpGet(port, festivals, path)).status, 404);
  }
  assert(apexPage("a[href='/api-mcp']").length > 0);
  const apiMcp = checkMetadata(
    await get(apex, "/api-mcp"),
    `${apex}/api-mcp`,
    "API and MCP | Eventroam",
  );
  assert.match(apiMcp("main").text(), /Coming soon/);
  const waitlistHref = apiMcp(`a[href^='${contactHref}?']`).attr("href");
  assert(waitlistHref);
  assert.equal(
    new URL(waitlistHref).searchParams.get("subject"),
    "Eventroam API and MCP waitlist",
  );
  for (const origin of [festivals, it]) {
    assert.equal((await httpGet(port, origin, "/api-mcp")).status, 404);
  }
  assert.equal(apexPage("a[href='/privacy']").length, 1);
  assert.equal(apexPage(jsonLdSelector).length, 0);
}

async function checkFestivalDiscovery(port: number, get: GetPage) {
  const discovery = await httpGet(port, festivals, "/", {
    "cf-ipcountry": "PT",
  });
  assert.equal(discovery.status, 200);
  assert(!discovery.body.includes("PRIVATE_VALUE"));
  assert.match(discovery.cacheControl ?? "", /\bprivate\b/);
  assert.match(discovery.cacheControl ?? "", /\bno-store\b/);
  const discoveryPage = checkMetadata(
    discovery.body,
    `${festivals}/`,
    "Festivals | Eventroam",
  );
  checkDiscoveryPage(discoveryPage, festivals, "Festivals");
  assert.equal(discoveryPage(jsonLdSelector).length, 0);
  assert.equal(
    discoveryPage("#edition-results a").attr("href"),
    "/events/smoke-festival/summer",
  );
  const filtered = load(
    await get(
      festivals,
      "/?country=PT&place=Lisbon&from=2027-01-01&to=2027-12-31&topic=music&topic=music&format=openair&format=indoor&format=openair&view=list",
    ),
  );
  assert.equal(
    filtered("link[rel='canonical']").attr("href"),
    `${festivals}/?from=2027-01-01&to=2027-12-31&topic=music&format=indoor&format=openair`,
  );
  assert.match(
    filtered("meta[name='robots']").attr("content") ?? "",
    /noindex, follow/,
  );
}

async function checkFestivalDetails(get: GetPage, futureYear: number) {
  const eventPage = checkMetadata(
    await get(festivals, "/events/smoke-festival?utm_source=smoke"),
    `${festivals}/events/smoke-festival`,
    "Smoke Festival | Eventroam",
  );
  assert.equal(eventPage("#similar-festivals-heading").length, 0);
  const sparseEventPage = checkMetadata(
    await get(festivals, "/events/sparse-festival"),
    `${festivals}/events/sparse-festival`,
    "Sparse Festival | Eventroam",
  );
  assert.deepEqual(
    sparseEventPage("main > section > h2")
      .map((_, heading) => sparseEventPage(heading).text())
      .get(),
    ["Festivals like Sparse Festival", "Published editions and history"],
  );
  const alternative = sparseEventPage(".similar-festivals li a");
  assert.equal(alternative.length, 1);
  assert.equal(alternative.attr("href"), "/events/smoke-festival/summer");
  const editionPage = checkMetadata(
    await get(
      festivals,
      "/events/smoke-festival/summer?view=map&utm_source=smoke",
    ),
    `${festivals}/events/smoke-festival/summer`,
    `Smoke Festival ${futureYear} | Scheduled | Eventroam`,
  );
  checkCatalogHeader(eventPage, festivals);
  checkCatalogHeader(editionPage, festivals);
  checkCatalogFooters(eventPage, editionPage);
  assert.equal(eventPage(jsonLdSelector).length, 0);
  assert.equal(editionPage(jsonLdSelector).length, 1);
  const jsonLd = JSON.parse(editionPage(jsonLdSelector).text());
  assert.equal(jsonLd["@type"], "Event");
  assert.equal(jsonLd.url, `${festivals}/events/smoke-festival/summer`);
  const sparsePage = checkMetadata(
    await get(festivals, "/events/sparse-festival/2025"),
    `${festivals}/events/sparse-festival/2025`,
    "Sparse Festival 2025 | Cancelled · Past edition | Eventroam",
  );
  assert.equal(sparsePage(jsonLdSelector).length, 0);
}

async function checkPublicAssetsAndPrivacy(port: number, get: GetPage) {
  for (const origin of [apex, festivals, it]) {
    for (const [path, contentType] of [
      ["/favicon.ico", "image/x-icon"],
      ["/icon.svg", "image/svg+xml"],
      ["/apple-icon.png", "image/png"],
      ["/brand/icon-192.png", "image/png"],
      ["/brand/icon-512.png", "image/png"],
      ["/social/avatar.png", "image/png"],
      ["/social/eventroam.png", "image/png"],
      ["/social/festivals.png", "image/png"],
      ["/social/it.png", "image/png"],
    ]) {
      const asset = await httpGet(port, origin, path);
      assert.equal(asset.status, 200, `${origin}${path}`);
      assert.equal(asset.contentType?.split(";")[0], contentType, path);
    }
    checkPrivacyPage(await get(origin, "/privacy"), origin);
  }
  assert.equal(
    (await httpGet(port, "https://unknown.example", "/privacy")).status,
    404,
  );
}

async function checkPublicSitemaps(port: number, get: GetPage) {
  for (const origin of [apex, festivals, it]) {
    const robots = await get(origin, "/robots.txt");
    assert.match(robots, /User-Agent: \*/i);
    assert.match(robots, /Allow: \//);
    assert(!robots.includes("Disallow:"));
    assert.deepEqual(
      robots.split("\n").filter((line) => line.startsWith("Sitemap:")),
      [`Sitemap: ${origin}/sitemap.xml`],
    );
  }
  assert.deepEqual(locations(await get(apex, "/sitemap.xml")), [
    `${apex}/`,
    `${apex}/data`,
    `${apex}/custom-systems`,
    `${apex}/api-mcp`,
    `${apex}/privacy`,
  ]);
  assert.deepEqual(locations(await get(festivals, "/sitemap.xml")), [
    `${festivals}/`,
    `${festivals}/privacy`,
    `${festivals}/by-country`,
    `${festivals}/by-country/pt`,
    `${festivals}/by-country/us`,
    `${festivals}/events/smoke-festival`,
    `${festivals}/events/smoke-festival/summer`,
    `${festivals}/events/sparse-festival`,
    `${festivals}/events/sparse-festival/2025`,
  ]);
  const unknown = await httpGet(
    port,
    "https://unknown.example",
    "/sitemap.xml",
  );
  assert.equal(unknown.status, 404);
  assert(!unknown.body.includes("<urlset"));
}

async function checkITDiscovery(get: GetPage) {
  const conferenceRoot = checkMetadata(
    await get(it, "/"),
    it + "/",
    "IT conferences | Eventroam",
  );
  checkDiscoveryPage(conferenceRoot, it, "IT conferences");
  assert.match(
    conferenceRoot("meta[name=description]").attr("content") ?? "",
    /IT conferences worldwide/,
  );
  const conferenceList = load(await get(it, "/?from=2027-03-01&to=2027-03-31"));
  assert.deepEqual(
    conferenceList("#edition-results [data-testid='result-name']")
      .map((_, row) => conferenceList(row).text())
      .get(),
    ["Fictional Cloud QA", "Fictional Testing Days"],
  );
  assert.equal(
    conferenceList("#edition-results a").first().attr("href"),
    `${seriesPath}/helsinki-2027`,
  );
  const selected = load(
    await get(
      it,
      "/?technology=kubernetes&topic=testing-qa&technology=kubernetes",
    ),
  );
  assert.equal(
    selected("link[rel=canonical]").attr("href"),
    it + "/?topic=testing-qa&technology=kubernetes",
  );
  assert.match(
    selected("meta[name=robots]").attr("content") ?? "",
    /noindex, follow/,
  );
}

async function checkDiscoveryApi(
  port: number,
  get: GetPage,
  conferences: ReturnType<typeof addConferenceFixtures>,
  festivalEditionId: string,
) {
  const [venue, online] = conferences.hybrid.editions;
  const topicOnly = conferences.topicOnly.editions[0];
  const catalog = JSON.parse(await get(it, "/api/discovery"));
  assert.deepEqual(
    Object.keys(catalog).sort((a, b) => a.localeCompare(b)),
    ["summaries", "technologies", "topics"],
  );
  assert.deepEqual(
    catalog.summaries.map((row: { id: string }) => row.id),
    [venue.id, topicOnly.id],
  );
  assert.deepEqual(catalog.summaries[0].technologies, ["kubernetes"]);
  assert.deepEqual(catalog.summaries[1].technologies, []);
  for (const row of catalog.summaries) {
    assert(!("genres" in row || "formats" in row));
  }
  const festivalInventory = JSON.parse(await get(festivals, "/api/discovery"));
  assert(!("technologies" in festivalInventory));
  assert.deepEqual(
    festivalInventory.summaries.map((row: { id: string }) => row.id),
    [festivalEditionId],
  );
  const preview = JSON.parse(await get(it, "/api/discovery/" + venue.id));
  assert.equal(preview.attendanceMode, "hybrid");
  assert.deepEqual(preview.languages, ["en", "fi"]);
  assert.equal(
    JSON.parse(await get(it, "/api/discovery/" + topicOnly.id)).attendanceMode,
    null,
  );
  const festivalPreview = JSON.parse(
    await get(festivals, "/api/discovery/" + festivalEditionId),
  );
  assert(
    !("attendanceMode" in festivalPreview || "languages" in festivalPreview),
  );
  for (const [origin, id] of [
    [it, festivalEditionId],
    [festivals, venue.id],
    [it, online.id],
  ]) {
    assert.equal(
      (await httpGet(port, origin, "/api/discovery/" + id)).status,
      404,
    );
  }
}

async function checkITDetails(
  get: GetPage,
  conferences: ReturnType<typeof addConferenceFixtures>,
) {
  const [venue] = conferences.hybrid.editions;
  const conferenceHistory = checkMetadata(
    await get(it, seriesPath),
    it + seriesPath,
    "Fictional Cloud QA | Eventroam",
  );
  assert.equal(conferenceHistory("#similar-festivals-heading").length, 0);
  assert.equal(
    conferenceHistory(`a[href="${seriesPath}/online-2026"]`).length,
    0,
  );
  assert(conferenceHistory(`a[href="${venuePath}"]`).length > 0);
  const conference = checkMetadata(
    await get(it, `${venuePath}?utm_source=smoke`),
    it + venuePath,
    "Fictional Cloud QA 2027 | Scheduled" +
      (isPastEdition(
        { endsOn: venue.endsOn!, timeZone: venue.timeZone },
        new Date(),
      )
        ? " · Past edition"
        : "") +
      " | Eventroam",
  );
  const fallback =
    "Fictional Cloud QA is a conference listed in the Eventroam catalog.";
  for (const page of [conferenceHistory, conference]) {
    checkCatalogHeader(page, it);
    assert(!page("main").text().includes(fallback));
    assert(page("meta[name=description]").attr("content")?.includes(fallback));
  }
  assert.match(
    conference("meta[name=description]").attr("content") ?? "",
    /Helsinki, Finland/,
  );
  checkCatalogFooters(conferenceHistory, conference);
  assert.match(
    conference(".edition-facts").text(),
    /Talk languages: English, Finnish/,
  );
  checkConferenceBooking(conference);
  const structured = JSON.parse(conference(jsonLdSelector).text());
  assert.equal(structured.description, fallback);
  assert.equal(structured.url, it + venuePath);
}

function checkConferenceBooking(conference: CheerioAPI) {
  const booking = conference(".edition-booking");
  assert.equal(booking.find(".price-amount").text(), "€240.00");
  assert.equal(
    booking
      .find('[aria-label="Organizer links"] a[aria-label="Website"]')
      .attr("href"),
    "https://example.org/cloud-qa",
  );
  assert.equal(
    booking.find(".external-link-primary").attr("href"),
    "https://example.org/cloud-qa/tickets",
  );
  assert.equal(
    conference(".edition-featured-ticket h3").text(),
    "Conference pass",
  );
  assert.match(conference("#tickets").text(), /Day pass/);
}

async function checkITRoutes(port: number, get: GetPage) {
  assert.deepEqual(locations(await get(it, "/sitemap.xml")), [
    it + "/",
    it + "/privacy",
    it + "/by-country",
    it + "/by-country/fi",
    it + "/by-country/pt",
    it + seriesPath,
    it + venuePath,
    it + "/events/fictional-testing-days",
    it + "/events/fictional-testing-days/2027",
  ]);
  for (const origin of [apex, festivals, it]) {
    for (const path of [
      seriesPath + "/online-2026",
      "/events/fictional-cloud-days/online",
      "/events/fictional-stream",
      "/events/fictional-stream/2027",
      "/events/fictional-draft",
    ]) {
      const hidden = await httpGet(port, origin, path);
      assert.equal(hidden.status, 404, origin + path);
      assert.equal(hidden.location, undefined);
    }
    for (const [path, destination] of [
      ["/events/fictional-cloud-days/spring", venuePath],
      ["/events/fictional-cloud-days", seriesPath],
      ...(origin === it
        ? []
        : [
            [venuePath, venuePath],
            [seriesPath, seriesPath],
          ]),
    ]) {
      const redirected = await httpGet(port, origin, path);
      assert.equal(redirected.status, 308, origin + path);
      assert.equal(redirected.location, it + destination);
    }
  }
  const festivalRedirect = await httpGet(
    port,
    it,
    "/events/smoke-festival/summer",
  );
  assert.equal(festivalRedirect.status, 308);
  assert.equal(
    festivalRedirect.location,
    festivals + "/events/smoke-festival/summer",
  );
}

async function checkCountryPages(port: number, get: GetPage) {
  const titles = new Set<string>();
  const descriptions = new Set<string>();
  for (const [origin, path, title] of [
    [festivals, "/by-country", "Festivals by country"],
    [festivals, "/by-country/pt", "Festivals in Portugal"],
    [festivals, "/by-country/us", "Festivals in United States"],
    [it, "/by-country", "IT conferences by country"],
    [it, "/by-country/fi", "IT conferences in Finland"],
    [it, "/by-country/pt", "IT conferences in Portugal"],
  ] as const) {
    const page = checkMetadata(
      await get(origin, path),
      origin + path,
      title + " | Eventroam",
    );
    titles.add(page("title").text());
    descriptions.add(page("meta[name='description']").attr("content")!);
    assert.equal(page("main h1").text(), title);
    if (path !== "/by-country") {
      assert.equal(page("main a[href='/by-country']").length, 1);
    }
  }
  assert.equal(titles.size, 6);
  assert.equal(descriptions.size, 6);

  const index = load(await get(festivals, "/by-country"));
  assert.deepEqual(
    index("main section")
      .map((_, section) => [
        [
          index(section).find("h2").text(),
          index(section).find("a").attr("href"),
        ],
      ])
      .get(),
    [
      ["Americas", "/by-country/us"],
      ["Europe", "/by-country/pt"],
    ],
  );
  const festival = load(await get(festivals, "/by-country/pt"));
  assert.deepEqual(
    festival("thead th")
      .map((_, cell) => festival(cell).text())
      .get(),
    ["Edition", "Dates", "City", "Topics", "Genres"],
  );
  assert.equal(
    festival("tbody a").attr("href"),
    "/events/smoke-festival/summer",
  );
  assert.match(festival("tbody").text(), /Hardstyle/);
  const past = load(await get(festivals, "/by-country/us"));
  assert.equal(past("tbody a").attr("href"), "/events/sparse-festival/2025");
  assert.match(past("tbody").text(), /Cancelled/);
  assert.equal(past("tbody td").eq(1).text(), "");
  const conference = load(await get(it, "/by-country/fi"));
  assert.equal(conference("thead th").last().text(), "Technologies");
  assert.equal(conference("tbody a").attr("href"), venuePath);
  for (const fact of [
    "8–12 Mar 2027",
    "Helsinki",
    "Testing & QA",
    "Kubernetes",
  ]) {
    assert(conference("tbody").text().includes(fact), fact);
  }
  const portugal = load(await get(it, "/by-country/pt"));
  assert.deepEqual(
    portugal("tbody a")
      .map((_, link) => portugal(link).attr("href"))
      .get(),
    ["/events/fictional-testing-days/2027"],
  );

  const accept = { Accept: "text/markdown" };
  for (const [origin, path] of [
    [apex, "/by-country"],
    [apex, "/by-country/pt"],
    [festivals, "/by-country/fi"],
    [it, "/by-country/zz"],
  ] as const) {
    for (const response of [
      await httpGet(port, origin, path),
      await httpGet(port, origin, `/markdown${path}`),
      await httpGet(port, origin, path, accept),
    ]) {
      assert.equal(response.status, 404, origin + path);
      assert.equal(response.location, undefined);
    }
  }
}

async function checkAgentResponses(port: number, get: GetPage) {
  for (const [origin, title, links] of [
    [apex, "Eventroam", [festivals + "/", it + "/", apex + "/data"]],
    [
      festivals,
      "Eventroam Festivals",
      [
        festivals + "/",
        festivals + "/by-country",
        festivals + "/sitemap.xml",
        apex + "/",
      ],
    ],
    [
      it,
      "Eventroam IT conferences",
      [it + "/", it + "/by-country", it + "/sitemap.xml", apex + "/"],
    ],
  ] as const) {
    const guide = await httpGet(port, origin, "/llms.txt");
    assert.equal(guide.status, 200);
    assert.match(guide.contentType ?? "", /^text\/plain/);
    assert.equal(guide.body.split("\n")[0], `# ${title}`);
    for (const url of links) {
      assert(guide.body.includes(`](${url})`));
    }
  }
  assert.equal(
    (await httpGet(port, statisticsOrigin, "/llms.txt")).status,
    404,
  );

  const accept = { Accept: "text/markdown" };
  for (const [origin, path, facts] of [
    [
      festivals,
      "/events/smoke-festival",
      ["# Smoke Festival\n", `<${festivals}/events/smoke-festival/summer>`],
    ],
    [
      it,
      venuePath,
      [
        "Dates: 2027-03-08 to 2027-03-12",
        "Location: Example Hall, Helsinki, Finland",
        "<https://example.org/cloud-qa>",
      ],
    ],
    [festivals, "/by-country", ["## Europe", `<${festivals}/by-country/pt>`]],
    [
      festivals,
      "/by-country/pt",
      [
        "# Festivals in Portugal",
        "Hardstyle",
        `<${festivals}/events/smoke-festival/summer>`,
      ],
    ],
    [it, "/by-country", ["## Europe", `<${it}/by-country/fi>`]],
    [
      it,
      "/by-country/fi",
      [
        "# IT conferences in Finland",
        "Helsinki",
        "Kubernetes",
        `<${it}${venuePath}>`,
      ],
    ],
    [
      festivals,
      "/by-country/us",
      [String.raw`[Sparse \| Summer \[2025\]]`, "Cancelled"],
    ],
  ] as const) {
    const html = await httpGet(port, origin, path);
    const alternate = load(html.body)(
      "link[rel=alternate][type='text/markdown']",
    ).attr("href");
    assert.equal(alternate, origin + "/markdown" + path);
    const direct = await httpGet(port, origin, new URL(alternate).pathname);
    const negotiated = await httpGet(port, origin, path, accept);
    assert.equal(html.status, 200);
    assert.match(html.contentType ?? "", /^text\/html/);
    assert.match(html.cacheControl ?? "", /\bno-store\b/);
    assert.match(html.vary ?? "", /\bAccept\b/i);
    assert.match(html.vary ?? "", /\bRSC\b/i);
    for (const response of [direct, negotiated]) {
      assert.equal(response.status, 200);
      assert.match(
        response.contentType ?? "",
        /^text\/markdown; charset=utf-8$/i,
      );
      assert.match(response.cacheControl ?? "", /\bno-store\b/);
      assert.match(response.vary ?? "", /\bAccept\b/i);
      assert(response.body.includes(`<${origin}${path}>`));
      assert(!response.body.includes("PRIVATE_VALUE"));
    }
    assert.equal(direct.body, negotiated.body);
    for (const fact of facts) {
      assert(direct.body.includes(fact), origin + path + " missing " + fact);
    }
  }

  const sparse = "/markdown/events/sparse-festival";
  assert.match(
    await get(festivals, sparse + "/2025"),
    /Status: Cancelled · Past edition/,
  );

  const redirected = await httpGet(
    port,
    festivals,
    "/events/fictional-cloud-days/spring",
    accept,
  );
  assert.equal(redirected.status, 308);
  assert.equal(redirected.location, it + "/markdown" + venuePath);
  assert.match(redirected.vary ?? "", /\bAccept\b/i);
  const hidden = await httpGet(
    port,
    it,
    "/markdown/events/fictional-cloud-days/online",
  );
  assert.equal(hidden.status, 404);
  assert.equal(hidden.location, undefined);
}

async function checkMarkdownDateLabels(
  database: ReturnType<typeof testDatabase>,
  get: GetPage,
) {
  testFixtures(database.client).publishedEvent({
    event: { slug: "date-labels" },
    editions: [
      {
        editionKey: "2023",
        startsOn: "2023-07-01",
        scheduleStatus: "postponed",
      },
      {
        editionKey: "2024",
        startsOn: "2024-07-01",
        dateState: "provisional",
      },
    ],
  });
  const path = "/markdown/events/date-labels";
  assert.match(
    await get(festivals, path + "/2023"),
    /Previous dates: 2023-07-01/,
  );
  assert.match(
    await get(festivals, path + "/2024"),
    /Dates: 2024-07-01 \(tentative\)/,
  );
  const country = load(await get(festivals, "/by-country/pt"));
  assert.match(
    country("tbody tr").has("a[href='/events/date-labels/2023']").text(),
    /Postponed.*Previous dates/,
  );
  assert.match(
    country("tbody tr").has("a[href='/events/date-labels/2024']").text(),
    /Tentative/,
  );
}

async function checkStatistics(port: number) {
  const statsResponse = await httpGet(
    port,
    statisticsOrigin,
    "/stats?catalog=it&period=today&mode=refresh",
  );
  assert.equal(statsResponse.status, 200);
  assert.match(
    statsResponse.cacheControl ?? "",
    /private.*no-store|no-store.*private/,
  );
  const statsPage = load(statsResponse.body);
  assert.equal(
    statsPage("section#overview, section#ingestion, section#catalog-health")
      .length,
    3,
  );
  for (const [name, value] of Object.entries({
    catalog: "it",
    period: "today",
    mode: "refresh",
  })) {
    assert.equal(
      statsPage(`select[name=${name}] option[selected]`).attr("value"),
      value,
    );
  }
  assert.match(statsPage("meta[name=robots]").attr("content") ?? "", /noindex/);
  const styles = statsPage("link[rel=stylesheet]")
    .map((_, link) => statsPage(link).attr("href"))
    .get();
  assert(styles.length > 0);
  for (const style of styles) {
    const css = await httpGet(port, statisticsOrigin, style);
    assert.equal(css.status, 200);
    assert(!/Space Grotesk|IBM Plex Mono|mapboxgl|--font-sans/.test(css.body));
  }
  const invalid = (
    await httpGet(port, statisticsOrigin, "/stats?period=private-value")
  ).body;
  assert.match(invalid, /Invalid filters/);
  assert(!load(invalid)("main").text().includes("private-value"));
  await checkStatisticsPrivacy(port, statsResponse.body);
}

async function checkStatisticsPrivacy(port: number, html: string) {
  const privateComponent = await httpGet(
    port,
    statisticsOrigin,
    "/stats?_rsc",
    { RSC: "1" },
  );
  assert.equal(privateComponent.status, 200);
  assert.match(privateComponent.body, /Total events/);
  for (const body of [html, privateComponent.body]) {
    assert(!/PRIVATE_VALUE|Fictional Cloud QA/.test(body));
  }
  assert.match(
    (await httpGet(port, statisticsOrigin, "/robots.txt")).body,
    /Disallow: \//,
  );
  for (const origin of [apex, festivals, it, "https://unknown.example"]) {
    const denied = await httpGet(port, origin, "/stats");
    assert.equal(denied.status, 404, `${origin} must deny Statistics`);
    assert(!denied.body.includes("Total events"));
    // Next sends notFound in the Flight response when the RSC request has its cache key.
    const component = await httpGet(port, origin, "/stats?_rsc", { RSC: "1" });
    assert.match(component.body, /NEXT_HTTP_ERROR_FALLBACK;404/);
    assert(!component.body.includes("Total events"));
  }
}

function seedSmokeCatalog(database: ReturnType<typeof testDatabase>) {
  const fx = testFixtures(database.client);
  syncTaxonomy(database, vocabulary, true);
  const conferences = addConferenceFixtures(fx);
  const futureYear = new Date().getUTCFullYear() + 1;
  const published = fx.publishedEvent({
    event: { slug: "smoke-festival", canonicalName: "Smoke Festival" },
    editions: [
      {
        editionKey: "summer",
        editionYear: futureYear,
        startsOn: `${futureYear}-07-01`,
      },
    ],
  });
  const sparse = fx.publishedEvent({
    event: {
      slug: "sparse-festival",
      canonicalName: "Sparse Festival",
      description: null,
      shortDescription: null,
    },
    editions: [
      {
        editionKey: "2025",
        displayName: "Sparse | Summer [2025]",
        startsOn: "2025-07-01",
        countryCode: "US",
        locality: null,
        venueName: null,
        scheduleStatus: "cancelled",
      },
    ],
  });
  const genre = fx.existingTerm("genre", "hardstyle");
  fx.assignTerm(published.editions[0], genre);
  fx.assignTerm(sparse.editions[0], genre);
  const draft = fx.event({
    slug: "private-value",
    canonicalName: "PRIVATE_VALUE",
  });
  fx.edition(draft);
  fx.eventLink(published.event, {
    official: false,
    url: "https://example.org/PRIVATE_VALUE",
  });
  return { conferences, futureYear, edition: published.editions[0] };
}

async function checkWithdrawal(
  port: number,
  database: ReturnType<typeof testDatabase>,
  edition: ReturnType<typeof seedSmokeCatalog>["edition"],
  get: GetPage,
) {
  applyCatalogOperation(database.client, {
    kind: "withdrawEdition",
    operationKey: "smoke:withdraw",
    actor: "owner",
    id: edition.id,
    expectedVersion: edition.version,
  });
  assert.deepEqual(locations(await get(festivals, "/sitemap.xml")), [
    `${festivals}/`,
    `${festivals}/privacy`,
    `${festivals}/by-country`,
    `${festivals}/by-country/us`,
    `${festivals}/events/sparse-festival`,
    `${festivals}/events/sparse-festival/2025`,
  ]);
  const countries = load(await get(festivals, "/by-country"));
  assert.equal(countries("main a[href='/by-country/pt']").length, 0);
  assert.equal((await httpGet(port, festivals, "/by-country/pt")).status, 404);
  assert.equal(
    (await httpGet(port, festivals, "/markdown/events/smoke-festival/summer"))
      .status,
    404,
  );
}

async function checkRemovedPublicPaths(
  port: number,
  database: ReturnType<typeof testDatabase>,
) {
  const { client } = database;
  const fx = testFixtures(client);
  for (const [homeScope, origin] of [
    ["festivals", festivals],
    ["it", it],
  ] as const) {
    const {
      event,
      editions: [edition],
    } = fx.publishedEvent({
      event: { homeScope, slug: `removed-${homeScope}` },
      editions: [{ attendanceMode: homeScope === "it" ? "in_person" : null }],
    });
    const old = `/events/${event.slug}`;
    const renamed = `${event.slug}-renamed`;
    applyCatalogOperation(client, {
      kind: "updateEvent",
      operationKey: `smoke:rename-${homeScope}`,
      actor: "owner",
      id: event.id,
      expectedVersion: event.version,
      data: { slug: renamed },
    });
    const current = `/events/${renamed}`;
    const suffix = `/${edition.editionKey}`;
    for (const path of [current, current + suffix]) {
      assert.equal((await httpGet(port, origin, path)).status, 200);
    }
    for (const path of [old, old + suffix]) {
      assert.equal((await httpGet(port, origin, path)).status, 308);
    }
    const target = { kind: "edition" as const, id: edition.id };
    const { previewDigest } = previewRemoveCatalogRecord(client, target);
    removeCatalogRecord(client, { target, previewDigest });
    for (const host of [apex, festivals, it]) {
      for (const path of [old, old + suffix, current, current + suffix]) {
        const removed = await httpGet(port, host, path);
        assert.equal(removed.status, 404, host + path);
        assert.equal(removed.location, undefined);
      }
    }
  }
  assert.equal(
    (await httpGet(port, festivals, "/events/sparse-festival/2025")).status,
    200,
  );
  assert.equal(
    (await httpGet(port, it, "/events/fictional-cloud-qa/helsinki-2027"))
      .status,
    200,
  );
}

async function main() {
  beginTestDatabase();
  try {
    const database = testDatabase();
    const { conferences, futureYear, edition } = seedSmokeCatalog(database);
    await withSmokeServer(database.path, async (port, get) => {
      await checkApexPortal(port, get);
      await checkFestivalDiscovery(port, get);
      await checkFestivalDetails(get, futureYear);
      await checkPublicAssetsAndPrivacy(port, get);
      await checkPublicSitemaps(port, get);
      await checkStatistics(port);
      await checkITDiscovery(get);
      await checkDiscoveryApi(port, get, conferences, edition.id);
      await checkITDetails(get, conferences);
      await checkITRoutes(port, get);
      await checkCountryPages(port, get);
      await checkAgentResponses(port, get);
      await checkWithdrawal(port, database, edition, get);
      await checkRemovedPublicPaths(port, database);
      await checkMarkdownDateLabels(database, get);
    });
    console.log("Public site HTTP smoke checks passed.");
  } finally {
    endTestDatabase();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
