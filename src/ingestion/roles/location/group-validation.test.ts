import { fixtureTargets } from "@/test/ingestion";
import { expect, it } from "vitest";
import { proposalGroup } from "../../groups";
import type { GroupValidationInput } from "../proposal-validation";
import {
  keepsLocationChanges,
  retainedLocationChange,
} from "./group-validation";

const group = proposalGroup("currentOrNextEdition.fields.location")!;
const keep = { action: "keep", reason: "Preserve the field." };
const country = {
  action: "set",
  value: "DE",
  reason: "Use the saved country.",
};
const proposal = {
  fields: {
    venueName: keep,
    venueAddress: keep,
    locality: { action: "set", value: "Wacken", reason: "Use the town." },
    administrativeArea: keep,
    countryCode: country,
  },
  coordinates: {
    action: "select",
    pointId: "p1",
    precision: "locality",
    reason: "Use the town point.",
  },
  evidenceIds: ["s1-e1"],
  unresolved: [],
};

function context(countryBaseline: string | null, homeScope?: "it") {
  return {
    corpus: { version: "fixture", sources: [], evidence: [] },
    currentDate: "2026-10-01",
    savedEvent: undefined,
    targets: fixtureTargets(),
    terms: [],
    input: { mode: "refresh", homeScope },
    location: {
      input: {
        homeScope,
        countryBaseline,
        currentDate: "2026-10-01",
        festival: { name: "Wacken Open Air", summary: null, format: [] },
        evidence: [],
        history: [],
        sources: [],
        selection: {},
        previousEdition: null,
        currentOrNextEdition: {
          editionKey: "2027",
          editionYear: 2027,
          startsOn: null,
          endsOn: null,
          scheduleStatus: "announced",
          saved: null,
          previousPoint: null,
        },
      },
      session: { points: new Map(), targets: {}, observations: [] },
    },
  } satisfies GroupValidationInput["ctx"];
}

it("keeps a bound festival country when other location actions fail", () => {
  const ctx = context("DE");
  const retained = retainedLocationChange(
    group,
    proposal,
    new Set(["edition-locality"]),
    ctx,
  );
  expect(retained).toMatchObject({
    fields: { countryCode: country, locality: { action: "keep" } },
    coordinates: { action: "keep" },
    evidenceIds: proposal.evidenceIds,
  });
});

it("keeps approved locality and country when the venue address is rejected", () => {
  const withOffice = {
    ...proposal,
    fields: {
      ...proposal.fields,
      venueAddress: {
        action: "set",
        value: "Town Tourist Office",
        reason: "Use the contact address.",
      },
    },
  };
  const retained = retainedLocationChange(
    group,
    withOffice,
    new Set(["edition-venue"]),
    context(null),
  );
  expect(retained).toMatchObject({
    fields: {
      locality: proposal.fields.locality,
      countryCode: country,
      venueAddress: { action: "keep" },
    },
    coordinates: { action: "keep" },
  });
  expect(keepsLocationChanges(retained, proposal)).toBe(true);
  expect(
    keepsLocationChanges(retained, {
      ...proposal,
      fields: { ...proposal.fields, locality: keep },
    }),
  ).toBe(false);
});

it("fills a missing locality after a venue rejection and preserves the saved point", () => {
  const ctx = context("DE");
  const target = ctx.location.input.currentOrNextEdition;
  const saved = {
    id: "edition-2027",
    eventId: "festival",
    version: 1,
    editionKey: target.editionKey,
    editionYear: target.editionYear,
    startsOn: null,
    endsOn: null,
    scheduleStatus: target.scheduleStatus,
    venueName: null,
    venueAddress: null,
    administrativeArea: null,
    locality: null,
    countryCode: "DE",
    latitude: 54.02,
    longitude: 9.38,
    coordinatePrecision: "approximate" as const,
  };
  const withSaved = {
    ...ctx,
    location: {
      ...ctx.location,
      input: {
        ...ctx.location.input,
        currentOrNextEdition: { ...target, saved },
      },
    },
  };
  const fields = { ...proposal.fields, countryCode: keep };
  const failed = new Set(["edition-venue"]);
  expect(
    retainedLocationChange(group, { ...proposal, fields }, failed, withSaved),
  ).toMatchObject({
    fields: {
      locality: fields.locality,
      venueName: { action: "keep" },
      countryCode: { action: "keep" },
    },
    coordinates: { action: "keep" },
  });
  expect(
    retainedLocationChange(group, { ...proposal, fields }, failed, {
      ...withSaved,
      location: {
        ...withSaved.location,
        input: {
          ...withSaved.location.input,
          currentOrNextEdition: {
            ...target,
            saved: { ...saved, locality: "Hamburg" },
          },
        },
      },
    }),
  ).toBeUndefined();
});

it.each([
  ["conflicting festival baseline", "DK", undefined],
  ["missing festival baseline", null, undefined],
  ["conference", "DE", "it"],
] as const)(
  "cannot retain a country independently with a %s",
  (_, baseline, homeScope) => {
    const ctx = context(baseline, homeScope);
    expect(
      retainedLocationChange(
        group,
        proposal,
        new Set(["edition-locality"]),
        ctx,
      ),
    ).toBeUndefined();
  },
);
