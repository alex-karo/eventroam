import type { testFixtures } from "./fixtures";

export const conferenceFixtureSlugs = {
  hybrid: "fictional-cloud-qa",
  topicOnly: "fictional-testing-days",
  onlineOnly: "fictional-stream",
  draft: "fictional-draft",
} as const;

export function addConferenceFixtures(fx: ReturnType<typeof testFixtures>) {
  const qa = fx.existingTerm("topic", "testing-qa");
  const hybrid = fx.publishedEvent({
    event: {
      homeScope: "it",
      slug: conferenceFixtureSlugs.hybrid,
      canonicalName: "Fictional Cloud QA",
    },
    editions: [
      {
        editionKey: "helsinki-2027",
        startsOn: "2027-03-08",
        endsOn: "2027-03-12",
        countryCode: "FI",
        locality: "Helsinki",
        venueName: "Example Hall",
        latitude: 60.17,
        longitude: 24.94,
        coordinatePrecision: "locality",
        timeZone: "Europe/Helsinki",
        attendanceMode: "hybrid",
        languages: ["en", "fi"],
        priceKind: "exact",
        priceCurrency: "EUR",
        priceMinMinor: 24000,
        priceMaxMinor: 24000,
        priceCoverage: "full_programme",
        priceQualification: "One person, all venue days.",
        priceDetails: [
          {
            label: "Conference pass",
            amount: 240,
            currency: "EUR",
            terms: "One person, all five days in Helsinki.",
          },
          {
            label: "Day pass",
            amount: 80,
            currency: "EUR",
            terms: "One person, one day at the venue.",
          },
        ],
      },
      {
        editionKey: "online-2026",
        startsOn: "2026-03-07",
        attendanceMode: "online_only",
      },
    ],
  });
  const [venue, online] = hybrid.editions;
  fx.assignTerm(venue, qa);
  fx.assignTerm(venue, fx.existingTerm("technology", "kubernetes"));
  fx.eventLink(hybrid.event, {
    url: "https://example.org/cloud-qa",
  });
  fx.editionLink(venue, {
    kind: "ticketing",
    url: "https://example.org/cloud-qa/tickets",
  });
  fx.editionLink(venue, {
    kind: "other",
    url: "https://example.org/PRIVATE_VALUE",
    label: "Free online stream, 7–9 April.",
    official: false,
  });
  fx.alias(hybrid.event, { path: "/events/fictional-cloud-days" });
  fx.alias(hybrid.event, {
    edition: venue,
    path: "/events/fictional-cloud-days/spring",
  });
  fx.alias(hybrid.event, {
    edition: online,
    path: "/events/fictional-cloud-days/online",
  });
  const topicOnly = fx.publishedEvent({
    event: {
      homeScope: "it",
      slug: conferenceFixtureSlugs.topicOnly,
      canonicalName: "Fictional Testing Days",
    },
    editions: [
      {
        editionKey: "2027",
        startsOn: "2027-03-15",
        endsOn: "2027-03-18",
        priceDetails: [
          {
            label: "Group pass",
            amount: 949,
            currency: "EUR",
            terms:
              "Two days, from €949 per person plus VAT. Buy at least three tickets.",
            url: "https://example.org/PRIVATE_VALUE",
          },
        ],
      },
    ],
  });
  fx.assignTerm(topicOnly.editions[0], qa);
  const onlineOnly = fx.publishedEvent({
    event: {
      homeScope: "it",
      slug: conferenceFixtureSlugs.onlineOnly,
      canonicalName: "Fictional Stream",
    },
    editions: [{ attendanceMode: "online_only" }],
  });
  const draft = fx.event({
    homeScope: "it",
    slug: conferenceFixtureSlugs.draft,
    canonicalName: "Private conference draft",
  });
  fx.edition(draft);
  return { hybrid, topicOnly, onlineOnly, draft };
}
