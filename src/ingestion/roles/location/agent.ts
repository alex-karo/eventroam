import { SpanType, type AnySpan } from "@mastra/core/observability";
import { observeTrace, traceFailure } from "../../runtime/tracing/spans";
import {
  createRoleModelRunner,
  validateFixedRoleReply,
  type RoleValidation,
} from "../invoke";
import { z } from "zod";
import type { ResearchBudget } from "../../runtime/budget";
import type { ResearchConfig } from "../../runtime/config";
import type { RunObservability } from "../../runtime/observability/runtime";
import type { GeocodingClient } from "../../tools/geocode/contracts";
import { evidencePacket, type FrozenCorpus } from "../../evidence/contracts";
import {
  savedSourceInstructions,
  savedSourceLookup,
} from "../../evidence/saved-pages";
import {
  createGeocodingSession,
  type GeocodingSession,
} from "../../tools/geocode/tool";
import { locationOutputSchema } from "./contracts";
import type { LocationInput, LocationTarget } from "./input";
import { prepareInitialGeocoding } from "./initial";
import { LOCATION_PROMPT_VERSION, getLocationInstructions } from "./prompt";
import {
  LocationCountryConflictError,
  LocationValidationError,
  validateLocation,
  type MaterializedLocation,
} from "./validate";
import {
  emptyLocationExecution,
  locationExecutionSchema,
  type LocationExecution,
} from "./execution";
import { locationFailureMessage } from "./failure";
import { RepairFailure } from "../proposal-validation";
import { atPath } from "../../groups";
export { emptyLocationExecution, type LocationExecution } from "./execution";
export type GenerateLocation = (
  prompt: string,
  context: {
    budget: ResearchBudget;
    abortSignal: AbortSignal;
    geocode: (input: {
      query: string;
      countryCode: string | null;
    }) => Promise<unknown>;
    searchSavedSource?: NonNullable<
      ReturnType<typeof savedSourceLookup>
    >["search"];
  },
) => Promise<unknown>;
function validationMessage(error: unknown): string {
  if (error instanceof LocationValidationError) {
    return error.message;
  }
  if (error instanceof z.ZodError) {
    return error.issues
      .slice(0, 5)
      .map((issue) => `${issue.path.join(".")}:${issue.code}`)
      .join("; ");
  }
  return locationFailureMessage(error);
}
function locationDiagnostic(
  error: unknown,
  budget: ResearchBudget,
  signal: AbortSignal,
): LocationExecution["errors"][number] {
  if (error instanceof RepairFailure) {
    return locationExecutionSchema.shape.errors.element.parse(error.diagnostic);
  }
  const timedOut =
    budget.remaining().durationMs <= 0 ||
    signal.reason?.name === "TimeoutError";
  if (error instanceof LocationCountryConflictError) {
    return {
      code: "country_conflict",
      stage: "validation",
      editionKey: error.editionKey,
      field: "countryCode",
      message: error.message,
    };
  }
  return {
    code: timedOut ? "limit_reached" : "location_failed",
    stage: "location",
    message: timedOut
      ? "Location reached the run deadline"
      : validationMessage(error),
  };
}

function locationModelConfig(config: ResearchConfig) {
  return {
    ...config,
    model: config.locationModel ?? config.model,
    reasoningEffort:
      config.reasoningEffort === "low"
        ? ("medium" as const)
        : config.reasoningEffort,
  };
}

async function generateFixedLocation(
  generate: GenerateLocation,
  prompt: string,
  budget: ResearchBudget,
  session: GeocodingSession,
  lookup: ReturnType<typeof savedSourceLookup>,
) {
  budget.consumeModelCall();
  return new Promise<unknown>((resolve, reject) => {
    const aborted = () => reject(session.signal.reason);
    session.signal.addEventListener("abort", aborted, { once: true });
    generate(prompt, {
      budget,
      abortSignal: session.signal,
      geocode: session.forward,
      ...(lookup && { searchSavedSource: lookup.search }),
    })
      .then(resolve, reject)
      .finally(() => session.signal.removeEventListener("abort", aborted));
  });
}

function assertLocationComplete(
  output: Awaited<
    ReturnType<ReturnType<typeof createRoleModelRunner>["generate"]>
  >,
) {
  if (output.finishReason === "error" && output.providerError) {
    throw output.providerError;
  }
  if (output.finishReason !== "stop") {
    throw new Error("Location response did not finish");
  }
}

type StartGeocodingObservation = NonNullable<
  NonNullable<Parameters<typeof createGeocodingSession>[2]>["startObservation"]
>;

function observeGeocoding(
  tracing: RunObservability | undefined,
  span: AnySpan | undefined,
  direction: Parameters<StartGeocodingObservation>[0],
  origin: Parameters<StartGeocodingObservation>[1],
): ReturnType<StartGeocodingObservation> {
  let requestSpan: AnySpan | undefined;
  try {
    requestSpan = (span ?? tracing?.root)?.createChildSpan({
      type: SpanType.GENERIC,
      name: "geocoding",
      entityId: "geocoding",
    });
  } catch {
    tracing?.diagnose("trace_export_failed");
  }
  return (observation) => {
    observeTrace(tracing, requestSpan, {
      name: `geocoding · ${origin} · ${direction}`,
      input: { direction, origin },
      output: {
        status: observation.result.status,
        ...(observation.result.status === "error"
          ? { code: observation.result.code }
          : {}),
        cacheHit: observation.cacheHit,
        slots: observation.slots,
        candidateCount: observation.pointIds.length,
      },
    });
    if (observation.result.status === "error") {
      traceFailure(tracing, "geocoding_failed", { span: requestSpan });
    }
    try {
      requestSpan?.end();
    } catch {
      tracing?.diagnose("trace_export_failed");
    }
  };
}

function shouldLookUpTown(
  observations: GeocodingSession["observations"],
  town: string,
  countryCode: string,
) {
  let hadForwardLookup = false;
  let failedDetailedLookup = false;
  for (const { request, slots, result } of observations) {
    if (
      request.direction !== "forward" ||
      !slots.includes("currentOrNextEdition") ||
      request.countryCode !== countryCode
    ) {
      continue;
    }
    const query = request.query.toLowerCase();
    if (query.split(",")[0].trim() === town) {
      return false;
    }
    hadForwardLookup = true;
    if (!query.includes(town)) {
      continue;
    }
    // A failed detailed place search can justify trying only the town.
    failedDetailedLookup ||=
      result.status === "error"
        ? result.code === "unavailable"
        : result.direction === "forward" && !result.candidates.length;
  }
  return !hadForwardLookup || failedDetailedLookup;
}

function canRecoverLocalityPoint(
  target: LocationTarget | null,
  session: GeocodingSession,
) {
  return (
    target !== null &&
    !target.saved &&
    !target.previousPoint &&
    !session.targets.currentOrNextEdition?.sourceId &&
    session.calls < 6
  );
}

async function lookUpLocalityPoint(
  query: string,
  countryCode: string,
  session: GeocodingSession,
) {
  const town = query.toLowerCase();
  if (!shouldLookUpTown(session.observations, town, countryCode)) {
    return;
  }
  const { result, pointIds } = await session.forward({ query, countryCode });
  if (result.status !== "success" || result.direction !== "forward") {
    return;
  }
  const matches = result.candidates.flatMap((candidate, index) =>
    candidate.objectType === "locality" &&
    candidate.countryCode === countryCode &&
    (candidate.name ?? candidate.locality)?.toLowerCase() === town
      ? [pointIds[index]]
      : [],
  );
  return matches.length === 1 ? matches[0] : undefined;
}

async function recoverLocalityPoint(
  raw: unknown,
  target: LocationTarget | null,
  session: GeocodingSession,
) {
  if (!canRecoverLocalityPoint(target, session)) {
    return raw;
  }
  const { data } = locationOutputSchema.safeParse(raw);
  if (data?.decision.status !== "ready") {
    return raw;
  }
  const plan = data.decision.currentOrNextEdition;
  const locality = plan?.fields.locality;
  const country = plan?.fields.countryCode;
  if (
    !plan?.evidenceIds.length ||
    plan.coordinates.action !== "keep" ||
    locality?.action !== "set" ||
    country?.action !== "set"
  ) {
    return raw;
  }
  const pointId = await lookUpLocalityPoint(
    locality.value,
    country.value,
    session,
  );
  if (!pointId) {
    return raw;
  }
  plan.coordinates = {
    action: "select",
    pointId,
    precision: "locality",
    reason: "The confirmed town matched the forward locality result.",
  };
  return data;
}

export async function resolveLocation(
  input: LocationInput,
  budget: ResearchBudget,
  config: ResearchConfig,
  deps: {
    generateLocation?: GenerateLocation;
    geocodingClient?: GeocodingClient;
    savedCorpus?: FrozenCorpus;
  } = {},
  tracing?: RunObservability,
  abortSignal?: AbortSignal,
  validation?: RoleValidation,
): Promise<LocationExecution> {
  const execution = emptyLocationExecution();
  execution.status = "failed";
  let span: AnySpan | undefined;
  try {
    span = tracing?.root?.createChildSpan({
      type: SpanType.GENERIC,
      name: "resolve-location",
      entityId: "resolve-location",
    });
  } catch {
    tracing?.diagnose("trace_export_failed");
  }
  const session = createGeocodingSession(input, budget, {
    apiKey: config.geoapifyKey,
    client: deps.geocodingClient,
    abortSignal,
    startObservation: (direction, origin) =>
      observeGeocoding(tracing, span, direction, origin),
  });
  const runner = createRoleModelRunner(tracing);

  try {
    await prepareInitialGeocoding(input, session);
    session.signal.throwIfAborted();
    budget.assertTime();
    const lookup = savedSourceLookup(
      deps.savedCorpus,
      "location",
      session.signal,
    );
    const recoverPoint = (raw: unknown) =>
      recoverLocalityPoint(raw, input.currentOrNextEdition, session);
    const prepare = async (raw: unknown) => {
      session.signal.throwIfAborted();
      budget.assertTime();
      let preparedInput = input;
      if (lookup?.evidence.length && deps.savedCorpus) {
        execution.supplementalEvidence = lookup.evidence;
        preparedInput = {
          ...input,
          evidence: [
            ...input.evidence,
            ...evidencePacket(
              { ...deps.savedCorpus, evidence: lookup.evidence },
              ["location"],
            ).evidence,
          ],
        };
      }
      const proposal = await recoverPoint(raw);
      session.signal.throwIfAborted();
      budget.assertTime();
      if (atPath(proposal, "decision.status") === "rejected") {
        const { decision } = locationOutputSchema.parse(proposal);
        if (decision.status === "rejected") {
          throw new RepairFailure({
            code: "location_rejected",
            stage: "location",
            message: decision.reason,
          });
        }
      }
      return { raw: proposal, location: { input: preparedInput, session } };
    };
    const rules = getLocationInstructions(input.homeScope === "it");
    const instructions = lookup
      ? `${rules}\n${savedSourceInstructions("location")}`
      : rules;
    const prompt = JSON.stringify({
      ...input,
      ...(lookup && { savedSources: lookup.sourceFiles }),
      prepared: session.observations,
      points: [...session.points.values()],
      targetPoints: session.targets,
      remainingCalls: 6 - session.calls,
      remaining: budget.remaining(),
    });
    let accepted;
    if (deps.generateLocation) {
      execution.modelResponse = {
        text: null,
        object: await generateFixedLocation(
          deps.generateLocation,
          prompt,
          budget,
          session,
          lookup,
        ),
      };
      if (validation) {
        const { raw, location } = await prepare(execution.modelResponse.object);
        accepted = await validateFixedRoleReply(
          validation,
          {
            raw,
            schema: locationOutputSchema,
            instructions,
            input: prompt,
            supplementalEvidence: execution.supplementalEvidence,
          },
          session.signal,
          location,
        );
      }
    } else {
      const output = await runner.generate({
        role: "location",
        instructions,
        prompt,
        signal: session.signal,
        schema: locationOutputSchema,
        budget,
        config: locationModelConfig(config),
        steps: 8 + (lookup?.maxLookups ?? 0),
        parentSpan: span,
        log: tracing?.log,
        tools: {
          geocode: session.tool,
          ...(lookup && { searchSavedSource: lookup.tool }),
        },
        recoverRaw: true,
        ...(validation && {
          liveValidation: {
            role: validation,
            supplementalEvidence: lookup?.evidence,
            prepare,
            prepareRevision: recoverPoint,
          },
        }),
      });
      execution.modelResponse = output.modelResponse;
      assertLocationComplete(output);
      accepted = output.accepted;
    }
    if (accepted) {
      execution.materialized = accepted.output as MaterializedLocation;
      if (accepted.responseFailed) {
        execution.responseFailed = true;
      }
      execution.status = "success";
      return execution;
    }
    const { raw, location } = await prepare(execution.modelResponse.object);
    execution.materialized = validateLocation(raw, location.input, session);
    execution.status = "success";
  } catch (error) {
    const diagnostic = locationDiagnostic(error, budget, session.signal);
    if (diagnostic.code === "location_rejected") {
      execution.status = "rejected";
    }
    execution.errors.push(diagnostic);
  } finally {
    observeTrace(tracing, span, {
      name: "resolve-location",
      metadata: { promptVersion: LOCATION_PROMPT_VERSION },
      output: { status: execution.status, geocodingCalls: session.calls },
    });
    if (execution.status === "failed") {
      traceFailure(tracing, "location_failed", { span });
    }
    try {
      span?.end();
    } catch {
      tracing?.diagnose("trace_export_failed");
    }
    execution.observations = session.observations;
    execution.points = [...session.points.values()];
    await runner.close();
  }
  return execution;
}
