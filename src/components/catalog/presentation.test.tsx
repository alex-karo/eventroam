import { createRef } from "react";
import { load } from "cheerio";
import { SelectedPreview } from "@/features/discovery/components/selected-preview";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { testDatabase } from "@/test/database";
import { testFixtures } from "@/test/fixtures";
import { publicEvent } from "@/catalog/read/public-catalog";
import { Dates, Location } from "./catalog";
import { dateRange, placeName } from "./format";
import { ExternalLinks, namedLinks } from "./external-links";
import { EditionDetailsPage } from "@/features/event-details/edition-page";
import { editionMetadata, eventMetadata } from "@/site/server/metadata";
import { editionStructuredData } from "@/site/server/structured-data";
import { EventDetailsPage } from "@/features/event-details/event-page";

function event() {
  const client = testDatabase().client;
  const fixture = testFixtures(client).publishedEvent({
    event: { description: "A general festival description." },
    editions: [
      { editionKey: "2027", startsOn: "2027-12-31", endsOn: "2028-01-01" },
      { editionKey: "2027-b", startsOn: "2027-01-01", endsOn: "2027-01-01" },
      {
        editionKey: "2025",
        startsOn: "2025-01-01",
        endsOn: "2025-01-01",
        scheduleStatus: "cancelled",
      },
    ],
  });
  return publicEvent(client, fixture.event.id)!;
}
test("facts have readable dates, inclusive duration, country names, and decorative icons", () => {
  const edition = event().editions[0];
  expect(renderToStaticMarkup(<Dates edition={edition} />)).toContain(
    "31 Dec 2027",
  );
  expect(renderToStaticMarkup(<Dates edition={edition} />)).toContain(
    "1 Jan 2028",
  );
  expect(renderToStaticMarkup(<Dates edition={edition} />)).toContain("2 days");
  expect(
    renderToStaticMarkup(
      <Dates
        edition={{ ...edition, startsOn: "2027-07-01", endsOn: "2027-07-03" }}
      />,
    ),
  ).toContain("3 days");
  expect(
    renderToStaticMarkup(
      <Dates edition={{ ...edition, endsOn: edition.startsOn }} />,
    ),
  ).toContain("1 day");
  const place = renderToStaticMarkup(
    <Location
      edition={{
        ...edition,
        venueName: null,
        locality: null,
        administrativeArea: null,
        countryCode: "PT",
      }}
    />,
  );
  expect(place).toContain("Portugal");
  expect(place).toContain(
    'title="Map location unavailable">· Not mapped</span>',
  );
  expect(place).toContain('aria-hidden="true"');
  expect(place).not.toContain("null");
});

test.each([
  ["Test Region", "Test Region, Portugal"],
  [null, "Festival grounds, Portugal"],
] as const)(
  "compact place without a locality (%s)",
  (administrativeArea, expected) => {
    expect(
      placeName(
        {
          locality: null,
          administrativeArea,
          venueName: "Festival grounds",
          countryCode: "PT",
        },
        true,
      ),
    ).toBe(expected);
  },
);

test("link groups deduplicate URLs, distinguish repeated hosts, and name historical tickets", () => {
  const links = [
    { kind: "ticketing", url: "https://example.org/a", label: null },
    { kind: "ticketing", url: "https://example.org/b", label: null },
    { kind: "other", url: "https://example.org/a", label: null },
  ];
  const names = namedLinks(links, 2025);
  expect(names).toHaveLength(2);
  expect(new Set(names.map((link) => link.name)).size).toBe(2);
  expect(names[0].name).toContain("2025");
  const output = renderToStaticMarkup(
    <ExternalLinks links={links} historicalYear={2025} />,
  );
  expect(output.match(/class="external-link"/g)).toHaveLength(2);
  expect(output).toContain('title="Tickets (2025)');
  expect(output).toContain('aria-label="Tickets (2025)');
  for (const link of names) {
    expect(output).toContain(`<span>${link.name}</span>`);
  }
});

test("a confirmed sell-out shows an outlined link and keeps the ticket destination", () => {
  const data = event();
  const ticketUrl = "https://tickets.example.org/festival";
  const siteUrl = "https://festival.example.org/";
  const edition = {
    ...data.editions[0],
    soldOut: true,
    links: [
      { kind: "official_site", url: ticketUrl, label: null },
      { kind: "official_site", url: siteUrl, label: "Visitor information" },
      { kind: "ticketing", url: ticketUrl, label: "Buy tickets" },
    ],
  };
  const $ = load(
    renderToStaticMarkup(
      <EditionDetailsPage
        event={data}
        edition={edition}
        now={new Date("2026-10-01")}
      />,
    ),
  );
  const links = $(".edition-booking a");
  expect(
    links
      .map((_, link) =>
        [$(link).attr("href"), $(link).attr("aria-label")].join(" "),
      )
      .get(),
  ).toEqual([`${ticketUrl} Sold out`, `${siteUrl} Visitor information`]);
  expect($(`a[href="${siteUrl}"]`).text()).toBe("");
  expect(links.filter(".external-link-primary")).toHaveLength(0);
});
test("Edition shows past years under the description and Event keeps all editions", () => {
  const data = event();
  const edition = data.editions[0];
  const output = renderToStaticMarkup(
    <EditionDetailsPage
      event={data}
      edition={edition}
      now={new Date("2026-10-01")}
    />,
  );
  const $ = load(output);
  expect($("#location")).toHaveLength(0);
  const history = $(".edition-facts .edition-about > p + .past-editions");
  expect(history.find("a").text()).toBe("2025");
  expect(history.find("a").attr("href")).toBe(`/events/${data.slug}/2025`);
  expect(history.find("a").attr("title")).toContain("Cancelled");
  expect(history.find("button")).toHaveLength(0);
  expect($(`a[href="/events/${data.slug}"]`)).toHaveLength(0);
  expect($("#tickets")).toHaveLength(0);
  expect(output).not.toContain("Add to calendar");
  expect(output).not.toContain("Ticket information not available");
  expect(output).not.toContain("location-canvas");
  expect(output).not.toContain("Show on map");
  expect(output).not.toContain("Back to results");
  expect(output).not.toContain("discovery=");
  expect(output).toContain('target="_blank" rel="noopener noreferrer"');
  const small = renderToStaticMarkup(
    <EventDetailsPage event={data} alternatives={[]} />,
  );
  for (const page of [$, load(small)]) {
    const footer = page("main + footer");
    expect(
      footer
        .find("a")
        .map((_, link) => page(link).text())
        .get(),
    ).toEqual(["Privacy policy", "About project"]);
  }
  expect(load(small)("section#editions .edition-history")).toHaveLength(1);
  expect(small).toContain("A general festival description.");
  expect(small).not.toContain("Current edition");
  expect(small).not.toContain("Tickets");
  expect(small).not.toContain("location-canvas");
  expect(small.indexOf("31 Dec 2027")).toBeLessThan(
    small.indexOf("1 Jan 2027"),
  );
  expect(small).toContain("Cancelled");
  expect(small).not.toContain("Back to results");
  expect(small).not.toContain("discovery=");
  expect(small).toContain('target="_blank" rel="noopener noreferrer"');
  const withMap = renderToStaticMarkup(
    <EditionDetailsPage
      event={data}
      edition={{
        ...edition,
        latitude: 38,
        longitude: -9,
        coordinatePrecision: "locality",
        venueAddress: "Test street 12",
        ticketCategories: [{ label: "Regular" }],
      }}
    />,
  );
  const mapped = load(withMap);
  expect(mapped("main > #tickets + #location > h2").text()).toBe("Location");
  expect(mapped("#location .edition-venue-address").text()).toContain(
    "Test street 12",
  );
  expect(mapped(".edition-facts").text()).not.toContain("Test street 12");
  expect(withMap).toContain("Open in Google Maps");
  expect(withMap).toContain("www.google.com/maps/search/");
  expect(withMap).not.toContain("Show on map");
});

test("Older edition pages omit the row when they have no earlier editions", () => {
  const data = event();
  const edition = data.editions.find(({ year }) => year === 2025)!;
  const $ = load(
    renderToStaticMarkup(
      <EditionDetailsPage
        event={data}
        edition={edition}
        now={new Date("2028-10-01")}
      />,
    ),
  );
  expect($(".past-editions")).toHaveLength(0);
});

test("Event alternatives show facts from the selected Edition", () => {
  const data = event();
  const edition = testFixtures(testDatabase().client).build.summary({
    eventName: "River Beats",
    eventSlug: "river-beats",
    key: "summer",
    startsOn: "2027-06-10",
    endsOn: "2027-06-12",
    dateState: "provisional",
    locality: "Ghent",
    countryCode: "BE",
  });
  const $ = load(
    renderToStaticMarkup(
      <EventDetailsPage
        event={data}
        alternatives={[
          {
            edition: { ...edition, genres: ["electronic"] },
            sharedGenreName: "Electronic",
          },
        ]}
      />,
    ),
  );
  const section = $("section[aria-labelledby='similar-festivals-heading']");
  expect(section.find("h2").text()).toBe(`Festivals like ${data.name}`);
  const card = section.find("li");
  expect(card).toHaveLength(1);
  expect(card.find("a").text()).toBe("River Beats");
  expect(card.text()).toContain("10–12 Jun 2027");
  expect(card.text()).toContain("3 days");
  expect(card.text()).toContain("Ghent, Belgium");
  expect(card.text()).toContain("Shared genre · Electronic");
  expect(card.text()).toContain("Tentative dates");
});

test("Edition opening shows facts, price and booking links", () => {
  const data = { ...event(), shortDescription: "A short festival summary." };
  const edition = {
    ...data.editions[0],
    terms: [
      { facet: "format", name: "Open-air" },
      { facet: "genre", name: "Electronic" },
    ],
    dateState: "provisional" as const,
    priceKind: "from",
    priceCurrency: "EUR",
    priceMinMinor: 6990,
    priceCoverage: "day_pass",
    priceQualification: "Plus fees. Check the ticket site.",
    ticketCategories: [{ label: "Regular", availability: "sold_out" as const }],
    venueName: "Riverside Park",
    venueAddress: "Test street 12",
    locality: "Lisbon",
    administrativeArea: null,
    countryCode: "PT",
    links: [
      { kind: "official_site", url: "https://example.org/", label: null },
      { kind: "ticketing", url: "https://example.org/tickets", label: null },
      {
        kind: "ticketing",
        url: "https://example.org/other-tickets",
        label: null,
      },
      { kind: "other", url: "https://example.org/social", label: null },
      { kind: "instagram", url: "https://example.org/social", label: null },
      { kind: "facebook", url: "https://example.org/facebook", label: null },
      { kind: "youtube", url: "https://example.org/youtube", label: null },
    ],
  };
  const $ = load(
    renderToStaticMarkup(
      <EditionDetailsPage
        event={data}
        edition={edition}
        now={new Date("2026-10-01")}
      />,
    ),
  );
  expect(
    $(".edition-opening .fact-tags > li")
      .map((_, el) => $(el).text())
      .get(),
  ).toEqual(["Electronic", "Open-air"]);
  expect($("main").text()).not.toContain(data.shortDescription);
  expect($(".edition-facts .edition-about > p").text()).toBe(data.description);
  const booking = $(".edition-booking");
  expect(booking.find(".edition-offer-price").text()).toBe(
    "TicketsFrom €69.90",
  );
  expect(booking.find(".price-qualification").text()).toContain("(day pass)");
  expect(booking.text()).toContain(edition.priceQualification);
  expect(booking.text()).not.toContain("Sold out");
  expect(booking.find(".external-link-primary")).toHaveLength(1);
  expect(booking.find(".external-link-primary").attr("href")).toBe(
    edition.links[1].url,
  );
  expect(
    booking
      .find(".external-links a")
      .map((_, el) => $(el).attr("href"))
      .get(),
  ).toEqual(edition.links.slice(1, 3).map((link) => link.url));
  expect($(".edition-headline").children("h1 + .fact-tags")).toHaveLength(1);
  const channels = booking.children(".external-links + .edition-channels");
  expect(channels.find(".edition-channel-row a").first().attr("href")).toBe(
    edition.links[0].url,
  );
  expect(channels.find(".edition-channel-row a").first().text()).toBe(
    "Website",
  );
  const socialLinks = channels.find(".edition-channel-row a").slice(1);
  expect(socialLinks.map((_, el) => $(el).attr("href")).get()).toEqual(
    edition.links.slice(4, 7).map((link) => link.url),
  );
  expect(socialLinks.map((_, el) => $(el).attr("aria-label")).get()).toEqual([
    "Instagram",
    "Facebook",
    "YouTube",
  ]);
  expect(socialLinks.text()).toBe("");
  expect(socialLinks.find("svg")).toHaveLength(3);
  expect(booking.find(".external-link-primary").text()).toBe("Get tickets");
  expect(
    $(".edition-facts .date-range").closest("p").next("p").text(),
  ).toContain("Riverside Park, Lisbon, Portugal");
  expect($(".edition-key-facts .fact-venue-address").text()).toBe(
    edition.venueAddress,
  );
  expect($(".edition-opening").text()).not.toContain("Not mapped");
  expect($(".edition-opening .edition-state")).toHaveLength(0);
  expect($(".edition-opening .date-badge").text()).toBe("Tentative dates");
  expect($("#location")).toHaveLength(0);
  expect(booking.find('a[href="#tickets"]')).toHaveLength(0);
  expect($("#tickets").text()).toContain("Sold out");
  expect(
    $("main section > h2")
      .map((_, el) => $(el).text())
      .get(),
  ).toEqual(["Ticket categories"]);
});

test.each([
  ["website only", ["official_site"], ["Website"], "Website"],
  ["tickets only", ["ticketing"], ["Get tickets"], "Get tickets"],
  [
    "shared website and tickets",
    ["official_site", "ticketing"],
    ["Get tickets"],
    "Get tickets",
  ],
  ["socials only", ["instagram"], ["Instagram"], ""],
] as const)(
  "Edition keeps action labels for %s",
  (_, kinds, expected, primary) => {
    const data = event();
    const edition = {
      ...data.editions[0],
      links: kinds.map((kind) => ({
        kind,
        url: "https://example.org/",
        label: null,
      })),
    };
    const $ = load(
      renderToStaticMarkup(
        <EditionDetailsPage
          event={data}
          edition={edition}
          now={new Date("2026-10-01")}
        />,
      ),
    );
    expect($(".edition-booking[aria-label='Tickets']")).toHaveLength(
      kinds.some((kind) => kind === "ticketing") ? 1 : 0,
    );
    expect($(".edition-booking .external-link-primary").text()).toBe(primary);
    expect($(".edition-channels a[aria-label='Website']")).toHaveLength(0);
    expect(
      $(".edition-opening a")
        .map((_, el) => $(el).attr("aria-label"))
        .get(),
    ).toEqual(expected);
  },
);

test.each(["past", "cancelled", "postponed", "no-tickets"] as const)(
  "A confirmed sell-out keeps Website in view for %s",
  (state) => {
    const data = event();
    const edition = {
      ...data.editions[0],
      soldOut: true,
      status:
        state === "cancelled" || state === "postponed"
          ? state
          : ("scheduled" as const),
      links: [
        { kind: "official_site", url: "https://example.org/", label: null },
        ...(state === "no-tickets"
          ? []
          : [
              {
                kind: "ticketing",
                url: "https://example.org/tickets",
                label: null,
              },
            ]),
      ],
    };
    const $ = load(
      renderToStaticMarkup(
        <EditionDetailsPage
          event={data}
          edition={edition}
          now={new Date(state === "past" ? "2029-01-01" : "2026-10-01")}
        />,
      ),
    );
    const website =
      state === "no-tickets"
        ? $(".edition-booking .external-link-primary")
        : $(".edition-channels a");
    expect(website.attr("href")).toBe(edition.links[0].url);
    expect(website.text()).toBe("Website");
    expect($(".edition-booking").text()).not.toContain("Sold out");
    expect($(".edition-opening .external-link-primary")).toHaveLength(
      state === "no-tickets" ? 1 : 0,
    );
    if (state === "past") {
      expect($(".edition-facts .edition-state").text()).toBe("Past edition");
      expect(
        $("a[href='https://example.org/tickets']").attr("aria-label"),
      ).toContain(String(edition.year));
    }
    if (state === "postponed") {
      expect($(".edition-facts").text()).toContain(
        "Postponed — new dates TBA. Previous dates:",
      );
    }
    if (state === "cancelled") {
      expect($(".edition-facts .edition-state").text()).toBe("Cancelled");
    }
  },
);

test.each([false, true])(
  "Edition keeps promotional terms and shows the regular price when the starting price is unavailable (%s)",
  (availableAtStartingPrice) => {
    const data = event();
    const edition = {
      ...data.editions[0],
      priceKind: "from",
      priceCurrency: "EUR",
      priceMinMinor: 6990,
      priceMaxMinor: 6990,
      priceCoverage: "full_programme",
      priceQualification: "Promotion price, plus fees.",
      ticketCategories: [
        {
          label: "Early Bird",
          amount: 69.9,
          currency: "EUR",
          availability: "sold_out" as const,
        },
        {
          label: "Regular",
          amount: 99.9,
          currency: "EUR",
          availability: "available" as const,
          terms:
            "Full festival pass. Check conditions and fees with the seller.",
        },
        { label: "Children", amount: 0 },
        {
          label: "Group",
          amount: 40,
          currency: "GBP",
          availability: "available" as const,
        },
        ...(availableAtStartingPrice
          ? [
              {
                label: "Standard",
                amount: 69.9,
                currency: "EUR",
                availability: "available" as const,
              },
            ]
          : []),
      ],
      links: [
        {
          kind: "official_site",
          url: "https://example.org/festival",
          label: null,
        },
        {
          kind: "official_site",
          url: "https://example.org/info",
          label: "Visitor information",
        },
        { kind: "instagram", url: "https://example.org/festival", label: null },
        {
          kind: "instagram",
          url: "https://instagram.com/fielddays",
          label: null,
        },
        {
          kind: "other",
          url: "https://example.org/programme",
          label: "Programme",
        },
      ],
    };
    const page = load(
      renderToStaticMarkup(
        <EditionDetailsPage
          event={data}
          edition={edition}
          now={new Date("2026-10-01")}
        />,
      ),
    );
    expect(page(".edition-booking .external-link-primary").text()).toBe(
      "Website",
    );
    expect(page("a[href='https://example.org/festival']")).toHaveLength(1);
    expect(
      page(".edition-facts .edition-about > p + .past-editions"),
    ).toHaveLength(1);
    expect(
      page(".edition-channels a")
        .map((_, el) => page(el).attr("aria-label"))
        .get(),
    ).toEqual(["Visitor information", "Instagram"]);
    expect(page('a[href="https://example.org/programme"]')).toHaveLength(0);
    expect(page(".edition-booking .price-amount").text()).toBe(
      availableAtStartingPrice ? "From €69.90" : "€99.90",
    );
    if (!availableAtStartingPrice) {
      expect(page(".edition-offer-price").text()).toContain("Regular");
      expect(page(".edition-booking .price-qualification").text()).toBe(
        "Check availability and fees.",
      );
      expect(page(".edition-featured-terms").text()).toContain(
        "Check conditions and fees",
      );
      expect(
        page(".edition-other-tickets .ticket-category-name strong")
          .map((_, el) => page(el).text())
          .get(),
      ).toEqual(["Children", "Group", "Early Bird"]);
      expect(page(".edition-published-price").text()).toContain("From €69.90");
      expect(page(".edition-published-price").text()).toContain(
        edition.priceQualification,
      );
    }
    expect(page(".edition-featured-ticket h3").text()).toBe(
      availableAtStartingPrice ? "Standard" : "Regular",
    );
    expect(page(".edition-featured-availability").text()).toBe("Available");
    const children = page("#tickets .ticket-category-heading").filter(
      (_, element) => page(element).find("strong").text() === "Children",
    );
    expect(children.find(".ticket-category-price").text()).toBe("Free");
    expect(children.find(".ticket-status")).toHaveLength(0);
  },
);

test.each([
  {
    name: "exact paid conference pass",
    expected: "",
    scope: "it",
  },
  {
    name: "explicit availability",
    expected: "Available",
    availability: "available",
  },
  { name: "ambiguous same price match", expected: null, extraMatch: true },
  { name: "past edition", expected: null, past: true },
  { name: "sold-out edition", expected: null, soldOut: true },
  { name: "sold-out category", expected: null, availability: "sold_out" },
  { name: "closed category", expected: null, availability: "closed" },
  { name: "missing amount", expected: null, amount: undefined },
  { name: "different currency", expected: null, currency: "GBP" },
  {
    name: "free base",
    expected: null,
    priceKind: "free",
    priceMinMinor: 0,
    priceMaxMinor: 0,
    amount: 0,
    currency: undefined,
  },
  {
    name: "range base",
    expected: null,
    priceKind: "range",
    priceMaxMinor: 28000,
  },
  { name: "day-pass base", expected: null, priceCoverage: "day_pass" },
] as const)(
  "Edition highlights a current programme price only when identifiable ($name)",
  (variant) => {
    const data = event();
    const ticket = {
      label: "Conference pass",
      amount: "amount" in variant ? variant.amount : 240,
      currency: "currency" in variant ? variant.currency : "EUR",
      availability:
        "availability" in variant ? variant.availability : undefined,
      terms: "One person, all venue days.",
    };
    const edition = {
      ...data.editions[0],
      priceKind: variant.priceKind ?? "exact",
      priceMinMinor: variant.priceMinMinor ?? 24000,
      priceMaxMinor: variant.priceMaxMinor ?? 24000,
      priceCurrency: variant.priceKind === "free" ? null : "EUR",
      priceCoverage: variant.priceCoverage ?? "full_programme",
      soldOut: "soldOut" in variant,
      ticketCategories:
        "extraMatch" in variant
          ? [
              ticket,
              {
                ...ticket,
                label: "Another pass",
                availability: "available" as const,
              },
            ]
          : [ticket],
    };
    const page = load(
      renderToStaticMarkup(
        <EditionDetailsPage
          event={{
            ...data,
            homeScope: variant.scope ?? "festivals",
          }}
          edition={edition}
          now={new Date("past" in variant ? "2029-01-01" : "2026-10-01")}
        />,
      ),
    );
    expect(page("#tickets").text()).toContain(ticket.terms);
    expect(page("#tickets").text()).toContain(ticket.label);
    expect(page(".edition-other-tickets")).toHaveLength(0);
    if (variant.expected !== null) {
      expect(page(".edition-featured-ticket h3").text()).toBe(ticket.label);
      expect(page(".edition-featured-price").text()).toBe("€240.00");
      expect(page(".edition-featured-availability").text()).toBe(
        variant.expected,
      );
      expect(page(".ticket-categories")).toHaveLength(0);
    } else {
      expect(page(".edition-featured-ticket")).toHaveLength(0);
      expect(page(".ticket-categories")).toHaveLength(1);
    }
  },
);

test("Edition category amounts do not become a missing base price", () => {
  const data = event();
  const edition = {
    ...data.editions[0],
    ticketCategories: [{ label: "Regular", amount: 100, currency: "EUR" }],
  };
  const $ = load(
    renderToStaticMarkup(<EditionDetailsPage event={data} edition={edition} />),
  );
  expect($(".edition-booking").text()).toContain("Price not available");
  expect($(".edition-booking").text()).not.toContain("€100.00");
  expect($("#tickets").text()).toContain("€100.00");
  expect($(".external-link-primary")).toHaveLength(0);
});

test("date ranges keep the year without repeated month text", () => {
  expect(dateRange("2027-06-10", "2027-06-12")).toBe("10–12 Jun 2027");
  expect(dateRange("2027-06-30", "2027-07-02")).toBe("30 Jun–2 Jul 2027");
  expect(dateRange("2027-12-31", "2028-01-01")).toBe("31 Dec 2027–1 Jan 2028");
  expect(dateRange("2027-06-10", "2027-06-10")).toBe("10 Jun 2027");
});
test("additional official sites use an information icon and retain distinct names", () => {
  const output = renderToStaticMarkup(
    <ExternalLinks
      links={[
        {
          kind: "official_site",
          url: "https://example.org",
          label: "Festival website",
        },
        {
          kind: "official_site",
          url: "https://example.org/info",
          label: "Visitor information",
        },
        { kind: "ticketing", url: "https://tickets.example.org", label: null },
      ]}
    />,
  );
  expect(output).toContain('aria-label="Festival website"');
  expect(output).toContain('aria-label="Visitor information"');
  expect(output).toContain("M12 11v6M12 7h.01");
  expect(output).toContain('aria-label="Tickets"');
});

test("selected preview shows compact facts, short text, and named link icons", () => {
  const edition = {
    ...event().editions[0],
    shortDescription: "Live music outdoors. Camping is available.",
    venueName: "Festival grounds",
    administrativeArea: "Test Region",
    terms: [
      { facet: "genre", name: "Electronic" },
      { facet: "topic", name: "Music" },
      { facet: "topic", name: "Wine" },
    ],
    sizeEstimate: 5000,
    priceKind: "free",
    links: [
      { kind: "instagram", url: "https://instagram.com/example", label: null },
      { kind: "facebook", url: "https://facebook.com/example", label: null },
      { kind: "ticketing", url: "https://festival.example/", label: null },
      { kind: "ticketing", url: "https://tickets.example/", label: null },
      { kind: "official_site", url: "https://festival.example/", label: null },
      {
        kind: "official_site",
        url: "https://festival.example/info",
        label: null,
      },
      { kind: "ticketing", url: "https://tickets.example/other", label: null },
    ],
  };
  const $ = load(
    renderToStaticMarkup(
      <SelectedPreview
        detailState={{ status: "ready", id: edition.id, data: edition }}
        panelRef={createRef<HTMLElement>()}
        onClose={() => undefined}
        onRetry={() => undefined}
        now={new Date("2026-10-01")}
      />,
    ),
  );
  const card = $(".detail-panel");
  expect(card.text()).toContain("Electronic");
  expect(card.text()).toContain("≈5,000 people");
  expect(card.text()).toContain("Tickets: Free");
  expect(card.text()).toContain("Test Valley, Portugal");
  expect(card.text()).not.toMatch(/Festival grounds|Test Region|Scheduled/);
  expect(
    card
      .find(".fact-tags li")
      .map((_, tag) => $(tag).text())
      .get(),
  ).toEqual(["Music", "Wine", "Electronic"]);
  expect(card.find(".preview-summary").text()).toBe(edition.shortDescription);
  const external = card.find(".card-footer .external-link");
  expect(external).toHaveLength(3);
  expect(external.eq(0).attr("aria-label")).toBe("Official site");
  expect(external.eq(1).attr("aria-label")).toBe("Tickets");
  expect(external.eq(2).attr("aria-label")).toBe("Facebook");
  expect(external.eq(0).attr("href")).toBe("https://festival.example/");
  expect(external.eq(1).attr("href")).toBe("https://tickets.example/");
  expect(external.eq(2).attr("href")).toBe("https://facebook.com/example");
  expect(external.text()).toBe("");
  expect(card.find('a[href="https://instagram.com/example"]')).toHaveLength(0);
  expect(card.find(".view-edition").text()).toContain("View festival");
  expect(
    card.find('button[aria-label="Expand details"]').attr("aria-expanded"),
  ).toBe("false");
  expect(card.find('button[aria-label="Close details"]')).toHaveLength(1);
  const pageLinks = card.find("h2 a, .view-edition");
  expect(pageLinks).toHaveLength(2);
  pageLinks.each((_, link) => {
    expect($(link).attr("target")).toBe("_blank");
    expect($(link).attr("rel")).toBe("noopener noreferrer");
    expect($(link).attr("href")).not.toContain("discovery=");
  });
});

test.each([
  {
    kinds: ["instagram", "official_site", "ticketing"],
    expected: ["Official site", "Tickets", "Instagram"],
  },
  {
    kinds: ["x", "youtube", "instagram", "tiktok", "facebook"],
    expected: ["Facebook", "Instagram", "YouTube"],
  },
  { kinds: ["other"], expected: [] },
])(
  "selected preview fills link slots in order ($kinds)",
  ({ kinds, expected }) => {
    const edition = {
      ...event().editions[0],
      links: kinds.map((kind) => ({
        kind,
        url: `https://example.org/${kind}`,
        label: null,
      })),
    };
    const $ = load(
      renderToStaticMarkup(
        <SelectedPreview
          detailState={{ status: "ready", id: edition.id, data: edition }}
          panelRef={createRef<HTMLElement>()}
          onClose={() => undefined}
          onRetry={() => undefined}
          now={new Date("2026-10-01")}
        />,
      ),
    );
    expect(
      $(".card-footer .external-link")
        .map((_, link) => $(link).attr("aria-label"))
        .get(),
    ).toEqual(expected);
    expect($(".view-edition")).toHaveLength(1);
  },
);

test.each([null, "  "])(
  "selected preview omits missing short text (%s)",
  (shortDescription) => {
    const edition = { ...event().editions[0], shortDescription };
    const $ = load(
      renderToStaticMarkup(
        <SelectedPreview
          detailState={{ status: "ready", id: edition.id, data: edition }}
          panelRef={createRef<HTMLElement>()}
          onClose={() => undefined}
          onRetry={() => undefined}
          now={new Date("2026-10-01")}
        />,
      ),
    );
    expect($(".preview-summary")).toHaveLength(0);
  },
);

test.each([
  ["Detailed text.", "Short text.", "Detailed text.", "Short text."],
  ["Detailed text.", "  ", "Detailed text.", "Detailed text."],
  ["\t", "Short text.", "Short text.", "Short text."],
  [null, "Short text.", "Short text.", "Short text."],
  ["", null, null, null],
] as const)(
  "festival text on pages and previews (%s, %s)",
  (description, shortDescription, structuredDescription, preview) => {
    const data = { ...event(), description, shortDescription };
    const edition = data.editions.find(({ year }) => year === 2025)!;
    const origin = "https://festivals.eventroam.org";
    const now = new Date("2026-10-01");
    const automatic = `${data.name} is a festival listed in the Eventroam catalog.`;
    const eventPage = load(
      renderToStaticMarkup(<EventDetailsPage event={data} alternatives={[]} />),
    );
    const editionPage = load(
      renderToStaticMarkup(
        <EditionDetailsPage event={data} edition={edition} now={now} />,
      ),
    );
    const fullText = description?.trim() || "";
    expect(eventPage("main > p")).toHaveLength(fullText ? 1 : 0);
    expect(eventPage("main > p").text()).toBe(fullText);
    const about = editionPage(".edition-facts .edition-about > p");
    expect(about).toHaveLength(fullText ? 1 : 0);
    expect(about.text()).toBe(fullText);
    expect(editionStructuredData(data, edition, origin)?.description).toBe(
      structuredDescription ?? automatic,
    );
    const metadata = eventMetadata(data, origin);
    const eventPreview = preview ? `${data.name}. ${preview}` : automatic;
    expect(metadata.description).toBe(eventPreview);

    const editionPreview = `${edition.name ?? data.name}, 2025. Cancelled · Past edition. Dates: 1 Jan 2025. ${preview ?? "Test Valley, Portugal."}`;
    const dated = editionMetadata(data, edition, origin, now);
    expect(dated.description).toBe(editionPreview);
  },
);

test("Event metadata does not repeat the name at the start of the preview", () => {
  const data = event();
  const shortDescription = `${data.name} is an outdoor music festival.`;
  const metadata = eventMetadata(
    { ...data, shortDescription },
    "https://festivals.eventroam.org",
  );
  expect(metadata.description).toBe(shortDescription);
});

test("conference previews keep a group-only rate with its terms on the edition page", () => {
  const conference = {
    ...event(),
    homeScope: "it" as const,
    slug: "fictional-testing-days",
  };
  const edition = {
    ...conference.editions[0],
    eventSlug: conference.slug,
    ticketCategories: [
      {
        label: "Group pass",
        amount: 949,
        currency: "EUR",
        terms:
          "Two days, from €949 per person plus VAT. Buy at least three tickets.",
      },
    ],
  };
  const preview = load(
    renderToStaticMarkup(
      <SelectedPreview
        scope="it"
        detailState={{ status: "ready", id: edition.id, data: edition }}
        panelRef={createRef()}
        onClose={() => {}}
        onRetry={() => {}}
        now={new Date("2026-12-01")}
      />,
    ),
  );
  expect(preview(".price-amount").length).toBe(0);
  expect(preview(".detail-panel").text()).not.toMatch(
    /949|VAT|Hybrid|In person/,
  );
  expect(preview(".view-edition").attr("href")).toBe(
    "/events/fictional-testing-days/2027",
  );
  const page = load(
    renderToStaticMarkup(
      <EditionDetailsPage event={conference} edition={edition} />,
    ),
  );
  expect(page(".edition-price-missing").text()).toBe(
    "Individual full-programme price unknown",
  );
  expect(page(".ticket-category-heading").text()).toContain("€949.00");
  expect(page("#tickets").text()).toContain(
    "Two days, from €949 per person plus VAT. Buy at least three tickets.",
  );
});

test("An edition without links, a price, or ticket categories has no actions area", () => {
  const data = event();
  const edition = { ...data.editions[0], links: [], terms: [] };
  const page = load(
    renderToStaticMarkup(
      <EditionDetailsPage
        event={data}
        edition={edition}
        now={new Date("2026-10-01")}
      />,
    ),
  );
  expect(page(".edition-booking, .edition-headline .fact-tags")).toHaveLength(
    0,
  );
});
