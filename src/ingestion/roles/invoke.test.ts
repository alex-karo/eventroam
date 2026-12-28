import { fixtureTargets } from "@/test/ingestion";
import { bindEvidence } from "../evidence/contracts";
import { ProposalRepairs } from "../repairs";
import { generalValidation } from "./validation";
import { z } from "zod";
import { createTool } from "@mastra/core/tools";
import { modelReply, providerPrompt } from "@/test/ingestion-provider";
import { afterEach, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { invokeRole, invokeSpecialist } from "./invoke";
import { generalOutputSchema } from "./general/contracts";
import { createResearchBudget } from "../runtime/budget";
import { createCorpusStorage } from "../evidence/storage";
afterEach(() => vi.unstubAllGlobals());

it("keeps a native saved-source result available during a tool-free reference correction", async () => {
  const root = await mkdtemp(join(tmpdir(), "eventroam-specialist-lookup-"));
  try {
    const storage = createCorpusStorage("native-lookup", Date.now(), root);
    const savedResult = "Only guests over 18 are eligible.";
    const heading = "# Festival passes 2027";
    const source = await storage.savePage({
      attemptedUrl: "https://example.org/tickets",
      finalUrl: "https://example.org/tickets",
      retrievedAt: "2026-10-31T00:00:00Z",
      method: "http",
      status: "ok",
      markdown: heading + "\n" + savedResult,
    });
    const evidenceId = source.id + "-tickets-" + (heading.length + 1);
    const corrected = { evidenceIds: [evidenceId] };
    const fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const request = JSON.parse(String(init?.body));
      if (fetch.mock.calls.length === 1) {
        expect(
          request.tools.map(
            (tool: { function: { name: string } }) => tool.function.name,
          ),
        ).toEqual(["searchSavedSource"]);
        return modelReply(null, {
          id: "lookup",
          name: "searchSavedSource",
          args: { sourceId: source.id, query: "over 18" },
        });
      }
      expect(JSON.stringify(request.messages)).toContain(savedResult);
      if (fetch.mock.calls.length === 2) {
        return modelReply(JSON.stringify({ evidenceIds: ["s1-e99"] }));
      }
      expect(
        providerPrompt(request).validationFeedback.errors[0].message,
      ).toContain("unknown evidence reference s1-e99");
      expect(request.tools ?? []).toEqual([]);
      return modelReply(JSON.stringify(corrected));
    });
    vi.stubGlobal("fetch", fetch);
    const budget = createResearchBudget();
    const result = await invokeSpecialist({
      role: "tickets",
      version: "test",
      instructions: "Check ticket requirements.",
      input: {},
      schema: z.strictObject({ evidenceIds: z.array(z.string()) }),
      referenceCorpus: storage.freeze(),
      signal: AbortSignal.timeout(10_000),
      budget,
      config: {
        apiKey: "fixture",
        model: "fixture/model",
        limits: budget.limits,
      },
    });
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(budget.snapshot().modelCalls).toBe(3);
    expect(result.status).toBe("success");
    expect(result.output).toEqual(corrected);
    expect(result.supplementalEvidence).toMatchObject([
      { id: evidenceId, quote: savedResult, context: [{ quote: heading }] },
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("uses a tool-free repair round when the first reply is unreadable", async () => {
  const output = { decision: "keep" };
  const fetch = vi.fn(async (_input: unknown, init?: RequestInit) => {
    if (fetch.mock.calls.length === 1) {
      return modelReply("I could not produce a location response.");
    }
    const request = JSON.parse(String(init?.body));
    expect(request.tools ?? []).toEqual([]);
    expect(providerPrompt(request).validationFeedback.instructions).toContain(
      "required response schema",
    );
    return modelReply(JSON.stringify(output));
  });
  vi.stubGlobal("fetch", fetch);
  const budget = createResearchBudget();
  const validated = vi.fn();
  const result = await invokeRole({
    role: "location",
    version: "test",
    instructions: "Check the location.",
    input: {},
    schema: z.strictObject({ decision: z.literal("keep") }),
    tools: {
      lookup: createTool({
        id: "lookup",
        description: "Find the place.",
        inputSchema: z.object({}),
        execute: async () => "Confirmed city",
      }),
    },
    budget,
    config: {
      apiKey: "fixture",
      model: "fixture/model",
      limits: budget.limits,
    },
    validation: {
      async *validate({ raw }, _signal, options) {
        validated(raw, options?.roundsUsed);
        return { output: raw };
      },
    },
  });
  expect(result).toMatchObject({ status: "success", output });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(validated).toHaveBeenCalledExactlyOnceWith(output, 1);
});

it("uses the same General transport wrapper for a proposal and its correction", async () => {
  const domain = {
    decision: "uncertain",
    reason: "Official identity is not established",
    unresolved: [],
  };
  const corrected = { ...domain, reason: "The official source is ambiguous." };
  const fetch = vi.fn(async (_input: unknown, init?: RequestInit) => {
    const request = JSON.parse(String(init?.body));
    const schema = request.response_format.json_schema.schema;
    expect(schema.type).toBe("object");
    expect(schema.required).toEqual(["result"]);
    expect(schema.properties.result.anyOf).toHaveLength(2);
    return modelReply(
      JSON.stringify({
        result: fetch.mock.calls.length === 1 ? domain : corrected,
      }),
    );
  });
  vi.stubGlobal("fetch", fetch);
  const budget = createResearchBudget();
  const result = await invokeRole({
    role: "general",
    version: "test",
    instructions: "Fixture",
    input: {},
    schema: generalOutputSchema,
    budget,
    config: {
      apiKey: "fixture",
      model: "fixture/model",
      limits: budget.limits,
    },
    validation: {
      async *validate({ raw }) {
        expect(raw).toEqual(domain);
        const output = yield { instructions: "Explain the uncertainty." };
        return { output };
      },
    },
  });
  expect(result.errors).toEqual([]);
  expect(result.output).toEqual(corrected);
  expect(result.modelResponse?.object).toEqual({ result: domain });
  expect(fetch).toHaveBeenCalledTimes(2);
});
it("accepts a valid domain decision with a reason above the length guidance", async () => {
  const budget = createResearchBudget();
  const result = await invokeRole({
    role: "general",
    version: "test",
    instructions: "Fixture",
    input: {},
    schema: generalOutputSchema,
    budget,
    config: {
      apiKey: "fixture",
      model: "fixture/model",
      limits: budget.limits,
    },
    generate: async () => ({
      decision: "uncertain",
      reason: "No identity support. ".repeat(101).trim(),
      unresolved: [],
    }),
  });
  expect(result.status).toBe("success");
  expect(result.output).toEqual({
    decision: "uncertain",
    reason: "No identity support. ".repeat(101).trim(),
    unresolved: [],
  });
  expect(result.errors).toEqual([]);
});

it.each([
  {
    field: {
      action: "set",
      value: null,
      finding: "verified",
      reason: "Invalid null set",
      evidenceIds: ["s1-e1"],
    },
    valid: false,
  },
  {
    field: {
      action: "set",
      value: 2027,
      finding: "verified",
      reason: "Official year",
      evidenceIds: ["s1-e1"],
    },
    valid: true,
  },
])(
  "validates required action values after nullable wire normalization: $valid",
  async ({ field, valid }) => {
    const budget = createResearchBudget();
    const raw = {
      decision: "targets",
      eventId: null,
      observedEventName: "Festival",
      reason: "Official identity",
      evidenceIds: ["s1-e1"],
      previousEdition: null,
      currentOrNextEdition: {
        editionKey: "2027",
        reason: "Announced Edition",
        evidenceIds: ["s1-e1"],
        fields: { year: field, dates: null, sizeEstimate: null },
      },
      checks: [],
      unresolved: [],
    };
    const result = await invokeRole({
      role: "general",
      version: "test",
      instructions: "Fixture",
      input: {},
      schema: generalOutputSchema,
      budget,
      config: {
        apiKey: "fixture",
        model: "fixture/model",
        limits: budget.limits,
      },
      generate: async () => raw,
    });
    expect(result.status).toBe(valid ? "success" : "failed");
    expect(result.modelResponse?.object).toEqual(raw);
    if (valid) {
      expect(result.output).toMatchObject({
        currentOrNextEdition: { fields: { year: field } },
      });
      if (result.output?.decision === "targets") {
        expect(result.output.currentOrNextEdition!.fields).not.toHaveProperty(
          "dates",
        );
      }
    } else {
      expect(result.errors[0].message).toContain(
        "currentOrNextEdition.fields.year",
      );
    }
  },
);

it.each([true, false])(
  "limits General question correction to one retry (recovered %s)",
  async (recover) => {
    const question = {
      message: "Which Edition is next?",
      field: "dates",
      editionKey: null,
    };
    const initial = {
      decision: "uncertain",
      reason: "The organizer is unclear.",
      unresolved: [question],
    };
    const fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const request = JSON.parse(String(init?.body));
      for (const branch of request.response_format.json_schema.schema.properties
        .result.anyOf) {
        const field = branch.properties.unresolved.items.properties.field;
        expect(field.anyOf[0].enum).toContain("identity");
        expect(field.anyOf[0].enum).not.toContain("dates");
        expect(field.anyOf[1]).toEqual({ type: "null" });
      }
      if (fetch.mock.calls.length === 2) {
        expect(providerPrompt(request).validationFeedback.questions).toEqual([
          question,
        ]);
      }
      const field =
        fetch.mock.calls.length === 1
          ? "dates"
          : recover
            ? "identity"
            : "unknown";
      return modelReply(
        JSON.stringify({
          result: { ...initial, unresolved: [{ ...question, field }] },
        }),
      );
    });
    vi.stubGlobal("fetch", fetch);
    const budget = createResearchBudget();
    const result = await invokeRole({
      role: "general",
      version: "test",
      instructions: "Check identity.",
      input: {},
      schema: generalOutputSchema,
      budget,
      config: {
        apiKey: "fixture",
        model: "fixture/model",
        limits: budget.limits,
      },
      validation: {
        async *validate({ raw }) {
          return { output: generalOutputSchema.parse(raw) };
        },
      },
    });
    expect(fetch).toHaveBeenCalledTimes(2);
    if (recover) {
      expect(result.output?.unresolved).toEqual([
        { field: "identity", message: question.message },
      ]);
    } else {
      expect(result.errors[0]?.message).toContain("unresolved.0.field");
      expect(result.modelResponse?.object).toEqual({ result: initial });
    }
  },
);

it.each(["live", "fixed"])(
  "keeps the first General reply if corrected dates lack evidence (%s)",
  async (mode) => {
    const initial = {
      ...fixtureTargets(),
      unresolved: [
        { message: "Which day?", editionKey: "2027", field: "dates" },
      ],
    };
    const corrected = fixtureTargets();
    corrected.currentOrNextEdition!.fields.dates!.evidenceIds = [];
    const replies = [initial, corrected];
    vi.stubGlobal("fetch", async () =>
      modelReply(JSON.stringify({ result: replies.shift() })),
    );
    const budget = createResearchBudget();
    const quote = "Example Fest in 2027";
    const corpus = {
      version: "test",
      sources: [],
      evidence: bindEvidence(
        "s1",
        quote,
        { limitations: [], evidence: [{ quote, topics: ["identity"] }] },
        "https://example.org/",
      ).evidence,
    };
    const validation = generalValidation(new ProposalRepairs({ budget }), {
      input: { mode: "add" },
      currentDate: "2026-12-18",
      terms: [],
      savedEvent: undefined,
      corpus,
    });
    const result = await invokeRole({
      role: "general",
      version: "test",
      instructions: "Check dates.",
      input: {},
      schema: generalOutputSchema,
      budget,
      config: {
        apiKey: "fixture",
        model: "fixture/model",
        limits: budget.limits,
      },
      validation,
      ...(mode === "fixed" && { generate: async () => replies.shift() }),
    });
    expect(replies).toHaveLength(0);
    expect(result.errors[0]?.message).toContain("Missing evidence");
    expect(result.modelResponse?.object).toEqual(
      mode === "live" ? { result: initial } : initial,
    );
    expect(validation.targets).toBeNull();
  },
);
