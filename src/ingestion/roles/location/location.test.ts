import { afterEach, expect, test, vi } from "vitest";
import { createResearchBudget } from "../../runtime/budget";
import { createGeocodingSession } from "../../tools/geocode/tool";
import type {
  GeocodingRequest,
  GeocodingResult,
  GeocodingClient,
} from "../../tools/geocode/contracts";
import { distanceKm } from "./geometry";
import { locationOutputSchema, locationTextFields } from "./contracts";
import { locationInputSchema, type LocationInput } from "./input";
import { prepareInitialGeocoding } from "./initial";
import { validateLocation } from "./validate";
import { resolveLocation } from "./agent";
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test.each(["none", "truncated", "provider_unavailable"] as const)(
  "native Location keeps its evidence rules and geocoding results (%s)",
  async (firstFailure) => {
    const fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const request = JSON.parse(String(init?.body));
      expect(request.response_format.json_schema.schema).toMatchObject({
        type: "object",
        required: ["decision"],
      });
      const instructions = JSON.stringify(
        request.messages.filter(
          (message: { role: string }) => message.role === "system",
        ),
      );
      expect(instructions).toContain(
        "does not independently establish the festival location",
      );
      expect(instructions).toContain("If a source confirms only the town");
      return Response.json({
        id: "location-fixture",
        object: "chat.completion",
        created: 1,
        model: "fixture/model",
        choices: [
          {
            index: 0,
            message: { role: "assistant", content: JSON.stringify(output()) },
            finish_reason: "stop",
          },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 },
      });
    });
    if (firstFailure === "truncated") {
      fetch.mockResolvedValueOnce(
        new Response('{"choices":', {
          headers: { "content-type": "application/json" },
        }),
      );
    }
    if (firstFailure === "provider_unavailable") {
      fetch.mockResolvedValueOnce(
        Response.json(
          {
            error: {
              message: "Capacity unavailable",
              metadata: { error_type: "provider_unavailable" },
            },
          },
          { status: 503 },
        ),
      );
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    }
    const timer =
      firstFailure === "provider_unavailable"
        ? vi.spyOn(globalThis, "setTimeout")
        : undefined;
    vi.stubGlobal("fetch", fetch);
    const budget = createResearchBudget();
    const geocodingClient = vi.fn(async (request: GeocodingRequest) =>
      response(request),
    );
    const pending = resolveLocation(
      pointInput(),
      budget,
      { apiKey: "fixture", model: "fixture/model", limits: budget.limits },
      {
        geocodingClient,
      },
    );
    if (timer) {
      await vi.waitFor(() =>
        expect(timer.mock.calls.some(([, delay]) => delay === 10_000)).toBe(
          true,
        ),
      );
      await vi.advanceTimersByTimeAsync(10_000);
    }
    const result = await pending;
    const expectedCalls = firstFailure === "none" ? 1 : 2;
    expect(result.status).toBe("success");
    expect(fetch).toHaveBeenCalledTimes(expectedCalls);
    expect(budget.snapshot().modelCalls).toBe(expectedCalls);
    expect(geocodingClient).toHaveBeenCalledOnce();
  },
);
function input(): LocationInput {
  return locationInputSchema.parse({
    festival: { name: "Festival", summary: null, format: ["open_air"] },
    currentDate: "2026-10-25T12:00:00Z",
    countryBaseline: "PT",
    sources: [
      {
        url: "https://festival.test/venue",
        information: "The park is the venue.",
      },
    ],
    history: [],
    evidence: [
      {
        id: "e1",
        quote: "Central Park, Lisbon, Portugal, 2027",
        context: [],
        topics: ["location"],
        editionClues: ["2027"],
        anchors: [],
      },
    ],
    selection: {
      eventReason: null,
      unresolved: [],
      previousEdition: null,
      currentOrNextEdition: { editionKey: "2027", reason: "New Edition" },
    },
    previousEdition: null,
    currentOrNextEdition: {
      editionKey: "2027",
      editionYear: 2027,
      startsOn: "2027-06-01",
      endsOn: "2027-06-03",
      scheduleStatus: "scheduled",
      saved: null,
      previousPoint: null,
    },
  });
}
function output() {
  return {
    decision: {
      status: "ready",
      previousEdition: null,
      currentOrNextEdition: {
        fields: Object.fromEntries(
          locationTextFields.map((key) => [
            key,
            { action: "keep", reason: "Preserve" },
          ]),
        ),
        coordinates: { action: "keep", reason: "Preserve" },
        evidenceIds: ["e1"],
        unresolved: [],
      },
    },
  };
}
test("fills the supported Festival country on a new Edition after dropping place changes", () => {
  const data = input();
  data.selection = { currentOrNextEdition: { evidenceIds: ["e1"] } };
  const raw = output();
  raw.decision.currentOrNextEdition.evidenceIds = [];
  const session = { points: new Map(), targets: {}, observations: [] };

  const festival = validateLocation(raw, data, session);
  expect(festival.slots.currentOrNextEdition).toMatchObject({
    countryCode: { action: "set", value: "PT" },
    locality: { action: "keep" },
    coordinates: { action: "keep" },
  });
  expect(festival.support.currentOrNextEdition).toEqual(["e1"]);
  const conference = validateLocation(
    raw,
    { ...data, homeScope: "it", countryBaseline: null },
    session,
  );
  expect(conference.slots.currentOrNextEdition?.countryCode.action).toBe(
    "keep",
  );
});
const forward = {
  status: "success",
  direction: "forward",
  candidates: [
    {
      latitude: 38.72,
      longitude: -9.14,
      placeId: null,
      label: "Lisbon",
      name: null,
      countryCode: "PT",
      locality: "Lisbon",
      address: null,
      objectType: "locality",
      originalType: "city",
      category: null,
      confidence: null,
    },
  ],
} satisfies GeocodingResult;
function response(request: GeocodingRequest): GeocodingResult {
  return request.direction === "forward"
    ? forward
    : {
        status: "success",
        direction: "reverse",
        queriedPoint: {
          latitude: request.latitude,
          longitude: request.longitude,
        },
        nearby: forward.candidates[0],
        distanceKm: distanceKm(request, forward.candidates[0]),
      };
}

function pointInput(): LocationInput {
  const data = input();
  data.currentOrNextEdition!.saved = {
    id: "saved",
    eventId: "event",
    editionKey: "2027",
    version: 2,
    editionYear: 2027,
    startsOn: null,
    endsOn: null,
    scheduleStatus: "announced",
    latitude: 38.7,
    longitude: -9.1,
    coordinatePrecision: "exact",
    venueName: "Old Park",
    venueAddress: null,
    locality: "Lisbon",
    administrativeArea: null,
    countryCode: "PT",
  };
  return data;
}
test("strict decisions reject numeric coordinates and removed reference fields", () => {
  expect(locationOutputSchema.safeParse(output()).success).toBe(true);
  expect(
    locationOutputSchema.safeParse({
      decision: {
        status: "rejected",
        reason: "Wrong festival. ".repeat(150).trim(),
      },
    }).success,
  ).toBe(true);
  for (const patch of [
    { fields: {} },
    { coordinates: { action: "set", latitude: 1, longitude: 2 } },
    { pointRefs: [] },
  ]) {
    const raw = output();
    Object.assign(raw.decision.currentOrNextEdition, patch);
    expect(locationOutputSchema.safeParse(raw).success).toBe(false);
  }
});
test("initial context uses reverse only and equal slot pairs share it", async () => {
  const data = pointInput();
  data.previousEdition = structuredClone(data.currentOrNextEdition);
  data.previousEdition!.editionKey = "2026";
  data.currentOrNextEdition!.previousPoint = data.previousEdition!.saved;
  const client = vi.fn(async (request: GeocodingRequest) => response(request));
  const session = createGeocodingSession(data, createResearchBudget(), {
    client,
  });
  const { previousEdition, currentOrNextEdition } = session.targets;
  expect(previousEdition?.targetId).toBeDefined();
  expect(currentOrNextEdition?.targetId).toBe(previousEdition?.targetId);
  expect(currentOrNextEdition?.previousPointId).toBeDefined();
  expect(currentOrNextEdition?.previousPointId).not.toBe(
    currentOrNextEdition?.targetId,
  );
  expect(currentOrNextEdition).toHaveProperty("sourceId", undefined);
  await prepareInitialGeocoding(data, session);
  expect(client).toHaveBeenCalledTimes(1);
  expect(session.observations[0].request.direction).toBe("reverse");
  expect(session.observations[0].slots).toHaveLength(2);
  expect(
    [...session.points.values()].every((point) => point.kind !== "candidate"),
  ).toBe(true);
});
test("forward queries belong to the agent and share its six-call allowance", async () => {
  const client = vi.fn(async () => forward);
  const session = createGeocodingSession(input(), createResearchBudget(), {
    client,
  });
  await prepareInitialGeocoding(input(), session);
  expect(client).not.toHaveBeenCalled();
  for (let i = 0; i < 7; i++) {
    await session.forward({ query: "Central Park, Lisbon", countryCode: "ES" });
  }
  expect(client).toHaveBeenCalledTimes(1);
  expect(session.calls).toBe(6);
  expect(session.observations[1].cacheHit).toBe(true);
  expect(session.observations.at(-1)?.result).toEqual({
    status: "error",
    code: "limit_reached",
  });
  expect(session.observations[0].request).toMatchObject({ countryCode: "PT" });
});
test("short point IDs are local and candidate precision follows its object", async () => {
  const first = createGeocodingSession(input(), createResearchBudget(), {
    client: async () => forward,
  });
  const second = createGeocodingSession(input(), createResearchBudget(), {
    client: async () => ({
      ...forward,
      candidates: [{ ...forward.candidates[0], latitude: 38.8 }],
    }),
  });
  await Promise.all([
    first.forward({ query: "Lisbon", countryCode: "PT" }),
    second.forward({ query: "Lisbon", countryCode: "PT" }),
  ]);
  expect(first.points.get("p1")?.latitude).toBe(38.72);
  expect(second.points.get("p1")?.latitude).toBe(38.8);
  const raw = output();
  Object.assign(raw.decision.currentOrNextEdition.coordinates, {
    action: "select",
    pointId: "p1",
    precision: "exact",
  });
  expect(() => validateLocation(raw, input(), first)).toThrow(
    "is a locality result and cannot use exact precision",
  );
  Object.assign(raw.decision.currentOrNextEdition.coordinates, {
    precision: "locality",
  });
  Object.assign(raw.decision.currentOrNextEdition.fields.locality, {
    action: "set",
    value: "Loures",
    reason: "Source names Loures.",
  });
  expect(validateLocation(raw, input(), first)).toMatchObject({
    slots: {
      currentOrNextEdition: {
        locality: { action: "set", value: "Loures" },
        coordinates: { action: "keep" },
      },
    },
    unresolved: [{ field: "coordinates" }],
  });
  Object.assign(raw.decision.currentOrNextEdition.fields.locality, {
    value: "Lisboa",
    reason: "Use the local name from the source.",
  });
  expect(
    validateLocation(
      raw,
      { ...input(), evidence: [{ id: "e1", quote: "Lisboa (Lisbon)" }] },
      first,
    ).slots.currentOrNextEdition?.coordinates,
  ).toMatchObject({ action: "set", value: { precision: "locality" } });
  Object.assign(raw.decision.currentOrNextEdition.fields.locality, {
    value: "Lisbon",
    reason: "Source names Lisbon.",
  });
  expect(
    validateLocation(raw, input(), first).slots.currentOrNextEdition
      ?.coordinates,
  ).toMatchObject({ action: "set", value: { precision: "locality" } });
  Object.assign(raw.decision.currentOrNextEdition.coordinates, {
    pointId: "unknown",
  });
  expect(() => validateLocation(raw, input(), first)).toThrow("Unknown");
});

test("keeps locality text when a candidate name only occurs within that locality name", async () => {
  const data = input();
  data.evidence = [
    { id: "e1", quote: "Festival takes place in Vila do Porto." },
  ];
  const session = createGeocodingSession(data, createResearchBudget(), {
    client: async () => ({
      ...forward,
      candidates: [
        { ...forward.candidates[0], label: "Porto", locality: "Porto" },
      ],
    }),
  });
  await session.forward({ query: "Vila do Porto", countryCode: "PT" });
  const plan = output();
  Object.assign(plan.decision.currentOrNextEdition.fields.locality, {
    action: "set",
    value: "Vila do Porto",
  });
  Object.assign(plan.decision.currentOrNextEdition.coordinates, {
    action: "select",
    pointId: "p1",
    precision: "locality",
  });
  expect(validateLocation(plan, data, session)).toMatchObject({
    slots: {
      currentOrNextEdition: {
        locality: { action: "set", value: "Vila do Porto" },
        coordinates: { action: "keep" },
      },
    },
    unresolved: [{ field: "coordinates" }],
  });
});

test("a venue candidate cannot replace a saved point at locality precision", async () => {
  const data = pointInput();
  const session = createGeocodingSession(data, createResearchBudget(), {
    client: async () => ({
      ...forward,
      candidates: [
        {
          ...forward.candidates[0],
          label: "Central Park sports field",
          objectType: "venue",
          originalType: "amenity",
          category: "sport.pitch",
        },
      ],
    }),
  });
  const { pointIds } = await session.forward({
    query: "Lisbon",
    countryCode: "PT",
  });
  const raw = output();
  Object.assign(raw.decision.currentOrNextEdition.coordinates, {
    action: "select",
    pointId: pointIds[0],
    precision: "locality",
  });
  expect(() => validateLocation(raw, data, session)).toThrow(
    "is a venue result and cannot use locality precision",
  );
  Object.assign(raw.decision.currentOrNextEdition.coordinates, {
    precision: "exact",
  });
  expect(() => validateLocation(raw, input(), session)).toThrow(
    "needs a venue name or address for this Edition",
  );
});
test("saved precision can only decrease for its own target", () => {
  const data = pointInput(),
    session = createGeocodingSession(data, createResearchBudget()),
    raw = output();
  const pointId = session.targets.currentOrNextEdition!.targetId;
  Object.assign(raw.decision.currentOrNextEdition.coordinates, {
    action: "select",
    pointId,
    precision: "locality",
  });
  expect(
    validateLocation(raw, data, session).slots.currentOrNextEdition
      ?.coordinates,
  ).toMatchObject({ value: { precision: "locality" } });
  Object.assign(raw.decision.currentOrNextEdition.coordinates, {
    precision: "exact",
  });
  expect(() => validateLocation(raw, data, session)).toThrow("lower");
  session.targets.currentOrNextEdition = {};
  Object.assign(raw.decision.currentOrNextEdition.coordinates, {
    precision: "locality",
  });
  expect(() => validateLocation(raw, data, session)).toThrow("own");
});
test("reusePrevious binds the earlier record without a model point ID", async () => {
  const data = input();
  data.currentOrNextEdition!.previousPoint = {
    ...pointInput().currentOrNextEdition!.saved!,
    editionKey: "2026",
    editionYear: 2026,
    coordinatePrecision: "locality",
    version: 4,
  };
  const session = createGeocodingSession(data, createResearchBudget(), {
    client: async (request) => response(request),
  });
  await prepareInitialGeocoding(data, session);
  expect(
    [...session.points.values()].some((point) => point.kind === "candidate"),
  ).toBe(false);
  const raw = output();
  Object.assign(raw.decision.currentOrNextEdition.coordinates, {
    action: "reusePrevious",
  });
  const materialized = validateLocation(raw, data, session);
  expect(materialized.previousPoints[0].version).toBe(4);
  expect(materialized.slots.currentOrNextEdition?.coordinates).toMatchObject({
    action: "set",
    value: { precision: "locality" },
  });
  expect(() =>
    validateLocation(
      raw,
      input(),
      createGeocodingSession(input(), createResearchBudget()),
    ),
  ).toThrow("Unknown");
});
test("keep never reuses a point and clear requires a saved target", () => {
  const data = input();
  data.currentOrNextEdition!.previousPoint =
    pointInput().currentOrNextEdition!.saved;
  const session = createGeocodingSession(data, createResearchBudget());
  expect(validateLocation(output(), data, session).previousPoints).toEqual([]);
  const raw = output();
  Object.assign(raw.decision.currentOrNextEdition.coordinates, {
    action: "clear",
  });
  expect(() => validateLocation(raw, data, session)).toThrow(
    "Cannot clear absent",
  );
});
test("a country change clears the saved point even if Location asks to keep it", () => {
  const data = pointInput();
  data.homeScope = "it";
  data.countryBaseline = null;
  const reason = "The organizer confirmed the move to Madrid, Spain.";
  data.evidence = [{ id: "e1", quote: reason, topics: ["location"] }];

  const raw = output();
  const { fields } = raw.decision.currentOrNextEdition;
  Object.assign(fields.countryCode, { action: "set", value: "ES", reason });
  Object.assign(fields.locality, { action: "set", value: "Madrid", reason });
  const session = createGeocodingSession(data, createResearchBudget());

  expect(
    validateLocation(raw, data, session).slots.currentOrNextEdition,
  ).toMatchObject({
    countryCode: { action: "set", value: "ES" },
    locality: { action: "set", value: "Madrid" },
    coordinates: { action: "clear" },
  });
});
test("literal source points retain evidence support and malformed pairs are absent", () => {
  const data = input();
  data.evidence = [
    {
      id: "e1",
      quote: "Festival map 2027. Latitude: 38.7; Longitude: -9.1",
      context: [],
    },
  ];
  const session = createGeocodingSession(data, createResearchBudget());
  expect(session.targets.currentOrNextEdition!.sourceId).toBe("p1");
  const raw = output();
  raw.decision.currentOrNextEdition.evidenceIds = [];
  Object.assign(raw.decision.currentOrNextEdition.coordinates, {
    action: "select",
    pointId: "p1",
    precision: "exact",
  });
  expect(
    validateLocation(raw, data, session).support.currentOrNextEdition,
  ).toEqual(["e1"]);

  expect(session.points.get("p1")).toMatchObject({
    kind: "source",
    evidenceIds: ["e1"],
    editionKey: "2027",
  });
});
test("successful empty responses are cached and cancellation stops requests", async () => {
  const abort = new AbortController();
  const client = vi.fn<GeocodingClient>(async () => ({
    status: "success",
    direction: "forward",
    candidates: [],
  }));
  const session = createGeocodingSession(input(), createResearchBudget(), {
    client,
    abortSignal: abort.signal,
  });
  await session.forward({ query: "Park", countryCode: "PT" });
  await session.forward({ query: "Park", countryCode: "PT" });
  expect(client).toHaveBeenCalledTimes(1);
  expect(session.observations[1].cacheHit).toBe(true);
  abort.abort();
  await session.forward({ query: "Other", countryCode: "PT" });
  expect(client).toHaveBeenCalledTimes(1);
  expect(session.observations.at(-1)?.result).toEqual({
    status: "error",
    code: "cancelled",
  });
});
test("changed place text requires supplied evidence IDs and the same slot", () => {
  const data = input(),
    session = createGeocodingSession(data, createResearchBudget()),
    raw = output();
  Object.assign(raw.decision.currentOrNextEdition.fields.locality, {
    action: "set",
    value: "Lisbon",
  });
  raw.decision.currentOrNextEdition.evidenceIds = [];
  expect(() => validateLocation(raw, data, session)).toThrow("references");
  raw.decision.currentOrNextEdition.evidenceIds = ["wrong"];
  expect(() => validateLocation(raw, data, session)).toThrow("references");
  raw.decision.currentOrNextEdition.evidenceIds = ["e1"];
  expect(
    validateLocation(raw, data, session).support.currentOrNextEdition,
  ).toEqual(["e1"]);
  raw.decision.previousEdition = raw.decision.currentOrNextEdition as never;
  expect(() => validateLocation(raw, data, session)).toThrow("target");
});
test.each(["unique", "ambiguous", "other country", "no lookup"] as const)(
  "a new Edition uses a town point only for a unique match (%s)",
  async (match) => {
    const raw = output();
    Object.assign(raw.decision.currentOrNextEdition.fields.locality, {
      action: "set",
      value: "Lisbon",
    });
    Object.assign(raw.decision.currentOrNextEdition.fields.countryCode, {
      action: "set",
      value: "PT",
    });
    const data = input();
    data.previousEdition = {
      ...data.currentOrNextEdition!,
      editionKey: "2026",
      editionYear: 2026,
    };
    const decision = {
      ...raw.decision,
      previousEdition: structuredClone(raw.decision.currentOrNextEdition),
    };
    const candidate = forward.candidates[0];
    const triedVenue = match !== "no lookup";
    const geocodingClient = vi.fn<GeocodingClient>();
    if (triedVenue) {
      geocodingClient.mockResolvedValueOnce({
        status: "error",
        code: "unavailable",
      });
    }
    geocodingClient.mockResolvedValueOnce({
      ...forward,
      candidates: {
        unique: [candidate],
        ambiguous: [candidate, { ...candidate, latitude: 38.8 }],
        "other country": [{ ...candidate, countryCode: "ES" }],
        "no lookup": [candidate],
      }[match],
    });
    const budget = createResearchBudget();
    const result = await resolveLocation(
      data,
      budget,
      { apiKey: "fixture", model: "fixture", limits: budget.limits },
      {
        generateLocation: async (_prompt, context) => {
          if (triedVenue) {
            await context.geocode({
              query: "Central Park, Lisbon",
              countryCode: "PT",
            });
          }
          return { decision };
        },
        geocodingClient,
      },
    );
    expect(result.status).toBe("success");
    expect(result.observations.map(({ request }) => request)).toEqual([
      ...(triedVenue
        ? [
            {
              direction: "forward",
              query: "Central Park, Lisbon",
              countryCode: "PT",
            },
          ]
        : []),
      { direction: "forward", query: "Lisbon", countryCode: "PT" },
    ]);
    const expected =
      match === "unique" || match === "no lookup"
        ? {
            action: "set",
            value: { latitude: 38.72, longitude: -9.14, precision: "locality" },
          }
        : { action: "keep" };
    expect(
      result.materialized?.slots.previousEdition?.coordinates,
    ).toMatchObject({ action: "keep" });
    expect(
      result.materialized?.slots.currentOrNextEdition?.coordinates,
    ).toMatchObject(expected);
    expect(budget.snapshot().modelCalls).toBe(1);
  },
);
test("schema failures retain issue paths while technical errors omit raw messages", async () => {
  const config = {
    apiKey: "fixture",
    model: "fixture",
    limits: createResearchBudget().limits,
  };
  const raw = output();
  raw.decision.currentOrNextEdition.coordinates.reason = "";
  const invalid = await resolveLocation(
    pointInput(),
    createResearchBudget(),
    config,
    {
      generateLocation: async () => raw,
      geocodingClient: async () => ({ status: "error", code: "unavailable" }),
    },
  );
  expect(invalid.errors[0].message).toBe(
    "decision.currentOrNextEdition.coordinates.reason:too_small",
  );
  const failed = await resolveLocation(
    pointInput(),
    createResearchBudget(),
    config,
    {
      generateLocation: async () => {
        throw new Error("https://provider.test/?apiKey=secret");
      },
      geocodingClient: async () => ({ status: "error", code: "unavailable" }),
    },
  );
  expect(failed.errors[0].message).toBe(
    "Location execution or validation failed (type=error)",
  );
  expect(JSON.stringify(failed)).not.toContain("secret");
});

test("Location reports safe nested provider diagnostics without transport data", async () => {
  const result = await resolveLocation(
    pointInput(),
    createResearchBudget(),
    {
      apiKey: "fixture",
      model: "fixture",
      limits: createResearchBudget().limits,
    },
    {
      generateLocation: async () => {
        throw Object.assign(new Error("secret outer message"), {
          name: "MastraError",
          cause: Object.assign(new Error("secret provider response"), {
            name: "AI_APICallError",
            statusCode: 503,
            url: "https://provider.test/?apiKey=secret",
            data: {
              error: {
                message: "secret body",
                metadata: { error_type: "provider_unavailable", key: "secret" },
              },
            },
          }),
        });
      },
      geocodingClient: async () => ({ status: "error", code: "unavailable" }),
    },
  );
  expect(result.errors).toEqual([
    {
      code: "location_failed",
      stage: "location",
      message:
        "Location execution or validation failed (type=api_call; httpStatus=503; providerCode=provider_unavailable)",
    },
  ]);
  expect(JSON.stringify(result)).not.toContain("secret");
});

test("injected Location shares cancellation and retains initial errors", async () => {
  const controller = new AbortController();
  const result = await resolveLocation(
    pointInput(),
    createResearchBudget(),
    {
      apiKey: "fixture",
      model: "fixture",
      limits: createResearchBudget().limits,
    },
    {
      generateLocation: async (_prompt, context) => {
        controller.abort();
        context.abortSignal.throwIfAborted();
        return output();
      },
      geocodingClient: async () => ({
        status: "error",
        code: "provider_error",
      }),
    },
    undefined,
    controller.signal,
  );
  expect(result.status).toBe("failed");
  expect(result.observations[0].result).toEqual({
    status: "error",
    code: "provider_error",
  });
});

test("active initial cancellation stops the transport before model generation", async () => {
  const controller = new AbortController();
  let started!: () => void;
  const ready = new Promise<void>((resolve) => {
    started = resolve;
  });
  const generateLocation = vi.fn(async () => output());
  const execution = resolveLocation(
    pointInput(),
    createResearchBudget(),
    {
      apiKey: "fixture",
      model: "fixture",
      limits: createResearchBudget().limits,
    },
    {
      generateLocation,
      geocodingClient: (_request, signal) => {
        started();
        return new Promise((_resolve, reject) =>
          signal.addEventListener("abort", () => reject(signal.reason), {
            once: true,
          }),
        );
      },
    },
    undefined,
    controller.signal,
  );
  await ready;
  controller.abort();
  const result = await execution;
  expect(result.status).toBe("failed");
  expect(result.observations[0].result).toEqual({
    status: "error",
    code: "cancelled",
  });
  expect(generateLocation).not.toHaveBeenCalled();
});
