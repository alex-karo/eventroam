import {
  Agent,
  type AgentExecutionOptions,
  type MessageList,
  type ToolsInput,
} from "@mastra/core/agent";
import { Mastra } from "@mastra/core/mastra";
import { noopLogger } from "@mastra/core/logger";
import type { AnySpan } from "@mastra/core/observability";
import { z } from "zod";
import type { ResearchConfig } from "../runtime/config";
import type { ResearchBudget } from "../runtime/budget";
import { traceFailure } from "../runtime/tracing";
import { ResearchLimitError } from "../runtime/budget";
import type { ResearchError } from "../research/contracts";
import type { RunObservability } from "../runtime/observability/runtime";
import { completedObject, modelOutputSchema } from "../runtime/model-output";
import {
  createResearchModelOptions,
  modelResponseRetry,
  MAX_PROVIDER_UNAVAILABLE_RETRIES,
  MAX_INVALID_RESPONSE_BODY_RETRIES,
} from "../runtime/openrouter";
import { shrinkText, type ResearchLogger } from "../runtime/logging";
import type { Processor } from "@mastra/core/processors";
import { randomUUID } from "node:crypto";
import { MAX_GROUP_RETURNS, record, type GroupOwner } from "../groups";
import { classifyModelError } from "../runtime/model-errors";
import { validateSchema, type ReplyValidation } from "./validation";
import { normalizeRoleWire } from "./wire";
import type { Evidence, FrozenCorpus } from "../evidence/contracts";
import {
  savedSourceInstructions,
  savedSourceLookup,
} from "../evidence/saved-pages";
import type { SpecialistRole } from "../specialist-results";
import {
  failProposal,
  invalidProposalReferences,
  RepairFailure,
} from "./proposal-validation";
import type { LocationValidationContext } from "./location/group-validation";

export type Role =
  | "research"
  | "reader"
  | "general"
  | "tickets"
  | "classification"
  | "links"
  | "location";
export type GenerateRole = (
  role: Role,
  prompt: string,
  context: {
    budget: ResearchBudget;
    abortSignal: AbortSignal;
    tools?: ToolsInput;
  },
) => Promise<unknown>;
export type RoleExecution<T = unknown> = {
  status: "success" | "failed" | "not_run";
  output?: T;
  modelResponse: { text: string | null; object: unknown } | null;
  /** The saved reply failed before a repair changed the role status. */
  responseFailed?: true;
  errors: ResearchError[];
  skipReason?: string;
  model: string;
  promptVersion: string;
  durationMs: number;
  supplementalEvidence?: Evidence[];
};

function logStep(
  log: ResearchLogger | undefined,
  step: { finishReason?: string; text?: string; reasoningText?: string },
) {
  log?.info("Model step completed", {
    finishReason: step.finishReason,
    commentaryAvailable: !!step.text,
    reasoningAvailable: !!step.reasoningText,
    complete: step.finishReason !== "error" && step.finishReason !== "retry",
  });
  for (const [channel, text] of [
    ["commentary", step.text],
    ["reasoning", step.reasoningText],
  ] as const) {
    if (!text) {
      continue;
    }
    if (channel === "commentary") {
      try {
        JSON.parse(text);
        continue;
      } catch {
        /* Log non-structured commentary. */
      }
    }
    log?.info(
      channel === "commentary"
        ? "Model commentary observed at step completion"
        : "Provider reasoning observed at step completion",
      {
        text: shrinkText(text),
        originalCharacters: [...text].length,
        truncated: [...text].length > 4000,
        origin:
          channel === "commentary" ? "model-reported" : "provider-returned",
        channel,
      },
    );
  }
}

export type RoleProposal = {
  raw: unknown;
  schema: z.ZodType;
  instructions: string;
  input: string;
  supplementalEvidence?: readonly Evidence[];
};

export type ValidatedRoleReply = { output: unknown; responseFailed?: true };

export type RoleValidation = {
  validate(
    reply: RoleProposal,
    signal: AbortSignal,
    options?: {
      location?: LocationValidationContext;
      fixed?: true;
      roundsUsed?: number;
    },
  ): AsyncGenerator<unknown, ValidatedRoleReply, unknown>;
};

export async function validateFixedRoleReply(
  validation: RoleValidation,
  reply: RoleProposal,
  signal: AbortSignal,
  location?: LocationValidationContext,
) {
  const result = await validation
    .validate(reply, signal, { fixed: true, location })
    .next();
  if (!result.done) {
    throw new Error("Fixed reply validation requested a correction");
  }
  return result.value;
}

type LiveValidation = {
  role?: RoleValidation;
  checkReply?: (value: unknown) => ReplyValidation<unknown>;
  referenceCorpus?: FrozenCorpus;
  supplementalEvidence?: readonly Evidence[];
  prepare?: (
    raw: unknown,
  ) => Promise<{ raw: unknown; location: LocationValidationContext }>;
  prepareRevision?: (raw: unknown) => Promise<unknown>;
};

function repairableRole(role: Role): role is GroupOwner {
  return role !== "research" && role !== "reader";
}

type RoleModelOptions<T> = {
  role: Role;
  instructions: string;
  cacheInstructions?: boolean;
  schema: z.ZodType<T>;
  budget: ResearchBudget;
  config: ResearchConfig;
  tools?: ToolsInput;
  steps?: number;
  outputTokens?: number;
  reserveRetry?: () => boolean;
};

type RoleInvocation<T> = RoleModelOptions<T> & {
  version: string;
  input: unknown;
  validation?: RoleValidation;
  validateReply?: (value: unknown) => ReplyValidation<T>;
  referenceCorpus?: FrozenCorpus;
  supplementalEvidence?: Evidence[];
  signal?: AbortSignal;
  tracing?: RunObservability;
  generate?: GenerateRole;
};

type MastraReplyOptions = RoleModelOptions<unknown> & {
  prompt: string;
  signal: AbortSignal;
  parentSpan?: AnySpan;
  log?: ResearchLogger;
  recoverRaw: boolean;
  liveValidation?: LiveValidation;
  toolCallConcurrency?: AgentExecutionOptions["toolCallConcurrency"];
};

function createLiveValidation(
  options: MastraReplyOptions,
  validation: LiveValidation,
) {
  const { role, signal, prompt } = options;
  let rounds: ReturnType<RoleValidation["validate"]> | undefined;
  let feedback: unknown;
  let corrected = false;
  let rawReply: unknown;
  let rawText: string | null = null;
  let accepted: ValidatedRoleReply | undefined;
  let replyErrors: ResearchError[] | undefined;
  let validationFailure: unknown;
  let feedbackMessageId: string | undefined;

  function retryInitialReply(
    result: Exclude<ReplyValidation<unknown>, { status: "accepted" }>,
    message: string,
  ) {
    if (canCorrect(result, corrected, options.reserveRetry)) {
      corrected = true;
      feedback = { validationFeedback: correctionPrompt(result) };
      return message;
    }
    if (validation.role) {
      throw new RepairFailure(result.errors[0]);
    }
    replyErrors = result.errors;
  }

  async function startRounds(
    groupValidation: RoleValidation,
    raw: unknown,
    location?: LocationValidationContext,
  ) {
    rounds = groupValidation.validate(
      {
        raw,
        schema: options.schema,
        instructions: options.instructions,
        input: corrected
          ? [prompt, JSON.stringify(feedback)].join("\n")
          : prompt,
        supplementalEvidence: validation.supplementalEvidence,
      },
      signal,
      { location, ...(corrected && { roundsUsed: 1 }) },
    );
    return rounds.next();
  }

  async function firstReply(response: unknown, text?: string) {
    rawReply = response;
    rawText = text ?? null;
    if (validation.role && response == null) {
      return retryInitialReply(
        {
          status: "retry",
          instructions: "Return a JSON object in the required response schema.",
          errors: [
            {
              code: "invalid_candidate",
              stage: "validation",
              message: `${role}: no usable reply`,
            },
          ],
        },
        "Correct the response format.",
      );
    }
    const prepared = await validation.prepare?.(rawReply);
    const raw = normalizeRoleWire(role, prepared ? prepared.raw : rawReply);
    const errors = proposalReferenceErrors(role, raw, validation);
    if (
      errors.length &&
      (!validation.role ||
        errors.some(({ field }) => field !== "evidenceIds")) &&
      !(role === "general" && corrected && validation.role)
    ) {
      return retryInitialReply(
        { status: "retry", instructions: referenceInstructions, errors },
        "Correct the evidence references.",
      );
    }
    if (validation.role) {
      return updateRound(
        await startRounds(validation.role, raw, prepared?.location),
      );
    }
    const result =
      validation.checkReply?.(raw) ?? validateSchema(options.schema, raw, role);
    if (result.status === "accepted") {
      accepted = { output: result.output };
      return;
    }
    return retryInitialReply(result, "Correct the listed fields.");
  }

  function updateRound(next: IteratorResult<unknown, ValidatedRoleReply>) {
    if (next.done) {
      accepted = next.value;
      return;
    }
    feedback = next.value;
    return "Return the requested corrections.";
  }

  async function checkReply(text?: string) {
    signal.throwIfAborted();
    const object = completedObject({ steps: [{ text }] });
    const response = role === "general" ? record(object)?.result : object;
    if (!rounds) {
      return firstReply(response, text);
    }
    const revision = validation.prepareRevision
      ? await validation.prepareRevision(response)
      : response;
    return updateRound(await rounds.next(revision));
  }

  const processor = {
    id: "ingestion-role-validation",
    async processOutputStep({ text, finishReason, abort, messageList }) {
      if (finishReason !== "stop") {
        return messageList;
      }
      let retry: string | undefined;
      try {
        retry = await checkReply(text);
      } catch (error) {
        validationFailure = error;
        abort("Role validation failed.");
      }
      if (retry) {
        abort(retry, { retry: true });
      }
      return messageList;
    },
  } satisfies Processor;
  return {
    processor,
    addFeedback(messageList: MessageList) {
      if (feedback === undefined) {
        return false;
      }
      if (feedbackMessageId) {
        messageList.removeByIds([feedbackMessageId]);
      }
      feedbackMessageId = randomUUID();
      messageList.add(
        {
          id: feedbackMessageId,
          role: "user",
          content: JSON.stringify(feedback),
        },
        "input",
      );
      return true;
    },
    complete(
      finishReason: string | undefined,
      providerError: unknown,
      stepLimitReached: boolean,
    ) {
      if (validationFailure) {
        throw validationFailure;
      }
      if (finishReason !== "stop" || (accepted === undefined && !replyErrors)) {
        if (
          !validation.role &&
          finishReason === "tool-calls" &&
          stepLimitReached
        ) {
          throw new ResearchLimitError("steps");
        }
        throw (
          providerError ??
          new RepairFailure({
            code: "model_failed",
            stage: "validation",
            message: `${role}: validation did not complete (${finishReason})`,
          })
        );
      }
      return {
        modelResponse: {
          text: rawText,
          object: role === "general" ? { result: rawReply } : rawReply,
        },
        accepted,
        replyErrors,
      };
    },
    async fail(error: unknown) {
      const failure = validationFailure ?? error;
      await rounds?.throw(failure);
      throw failure;
    },
  };
}

function configureRoleModel(options: MastraReplyOptions) {
  const validation = options.liveValidation;
  const live = validation && createLiveValidation(options, validation);
  const { model, instructions, providerOptions } = createResearchModelOptions(
    options.config,
    options,
  );
  // General uses a union. The provider requires a root object.
  const wireSchema =
    options.role === "general"
      ? z.strictObject({ result: options.schema })
      : options.schema;
  return {
    model,
    instructions,
    providerOptions,
    wireSchema,
    live,
    validationRetries:
      Number(!!validation) + (validation?.role ? MAX_GROUP_RETURNS : 0),
  };
}

async function generateMastraReply(
  runtime: Mastra,
  tracing: RunObservability | undefined,
  options: MastraReplyOptions,
) {
  const { role, budget, config, signal, prompt, log } = options;
  let providerError: unknown;
  let providerRetries = 0;
  let startedSteps = 0;
  let modelLog = log?.child({ stage: role, step: 0, attempt: 0 });
  const ordinarySteps = options.steps ?? 1;
  const outputAllowance =
    options.outputTokens ?? budget.limits.modelOutputTokens;
  const {
    model,
    instructions,
    providerOptions,
    wireSchema,
    live,
    validationRetries,
  } = configureRoleModel(options);
  const agent = new Agent({
    id: `festival-${role}`,
    name: `Festival ${role}`,
    // Each call has its own agent. Calls with the same role share a runtime.
    mastra: runtime,
    instructions,
    model,
    tools: options.tools,
    errorProcessorDefaults: false,
    maxProcessorRetries:
      MAX_INVALID_RESPONSE_BODY_RETRIES +
      MAX_PROVIDER_UNAVAILABLE_RETRIES +
      validationRetries,
    outputProcessors: live ? [live.processor] : undefined,
    errorProcessors: [
      modelResponseRetry(
        budget,
        {
          reserveResponseRetry: options.reserveRetry,
          onRetry: () => {
            providerRetries += 1;
            startedSteps -= 1;
          },
        },
        log?.child({ stage: role }),
      ),
    ],
  });
  tracing?.observability.setLogger({ logger: tracing.logger });
  let generated;
  let validated;
  try {
    generated = await agent.generate(prompt, {
      tracingOptions: tracing?.options,
      tracingContext: options.parentSpan
        ? { currentSpan: options.parentSpan }
        : undefined,
      structuredOutput: {
        schema: modelOutputSchema(wireSchema),
        errorStrategy: "warn",
        logger: noopLogger,
      },
      maxSteps: ordinarySteps,
      toolCallConcurrency: options.toolCallConcurrency,
      providerOptions,
      modelSettings: {
        maxOutputTokens: outputAllowance,
        maxRetries: 0,
        timeout: {
          totalMs: Math.max(1, budget.remaining().durationMs),
        },
      },
      abortSignal: signal,
      onError: ({ error }) => {
        providerError = error;
      },
      onStepFinish: log ? (step) => logStep(modelLog, step) : undefined,
      prepareStep: ({ messageList }) => {
        signal.throwIfAborted();
        budget.consumeModelCall();
        startedSteps += 1;
        modelLog = log?.child({
          stage: role,
          step: startedSteps,
          attempt: startedSteps + providerRetries,
        });
        modelLog?.info("Model step started", {
          model: config.model,
          reasoningEffort: config.reasoningEffort,
          serviceTier: config.serviceTier,
          outputAllowance,
          remaining: budget.remaining(),
        });
        if (live?.addFeedback(messageList)) {
          return { messageList, toolChoice: "none", activeTools: [] };
        }
        return startedSteps >= ordinarySteps
          ? { toolChoice: "none", activeTools: [] }
          : undefined;
      },
    });
    validated = live?.complete(
      generated.finishReason,
      providerError,
      startedSteps >= ordinarySteps,
    );
  } catch (error) {
    if (live) {
      await live.fail(error);
    }
    throw error;
  }
  const completed = generated.finishReason === "stop";
  const shared = {
    finishReason: generated.finishReason,
    providerError,
    stepLimitReached: startedSteps >= ordinarySteps,
  };
  if (validated) {
    return { ...shared, ...validated };
  }
  return {
    ...shared,
    accepted: undefined,
    replyErrors: undefined,
    modelResponse: {
      text: generated.text ?? null,
      object:
        options.recoverRaw && completed
          ? completedObject(generated)
          : (generated.object ?? null),
    },
  };
}

export function createRoleModelRunner(tracing?: RunObservability) {
  let runtime: Mastra | undefined;
  return {
    generate(options: MastraReplyOptions) {
      runtime ??=
        tracing?.mastra ??
        new Mastra({ logger: false, loggerOptions: { export: false } });
      return generateMastraReply(runtime, tracing, options);
    },
    async close() {
      if (runtime && !tracing) {
        await runtime.shutdown();
      }
    },
  };
}

const referenceInstructions =
  "Fix the listed references. Use IDs from the supplied sources and evidence. Keep supported findings. If a change has no support, omit it and mark its check unfinished.";

type Correction = Extract<ReplyValidation<unknown>, { status: "retry" }>;

function canCorrect<T>(
  result: ReplyValidation<T>,
  corrected: boolean,
  reserveRetry?: () => boolean,
): result is Extract<ReplyValidation<T>, Correction> {
  return result.status === "retry" && !corrected && reserveRetry?.() !== false;
}

function correctionPrompt({ instructions, errors }: Correction) {
  return { instructions, errors };
}

function proposalReferenceErrors(
  role: Role,
  raw: unknown,
  {
    referenceCorpus,
    supplementalEvidence,
  }: Pick<LiveValidation, "referenceCorpus" | "supplementalEvidence">,
) {
  if (!referenceCorpus || !repairableRole(role)) {
    return [];
  }
  const corpus = {
    ...referenceCorpus,
    evidence: [...referenceCorpus.evidence, ...(supplementalEvidence ?? [])],
  };
  if (role === "general") {
    const eventClaims = Object.fromEntries(
      Object.entries(record(raw) ?? {}).filter(
        ([key]) =>
          !["previousEdition", "currentOrNextEdition", "checks"].includes(key),
      ),
    );
    // General handles identity and country claims at its fail-closed boundary.
    if (invalidProposalReferences(role, eventClaims, corpus).length) {
      return [];
    }
  }
  return invalidProposalReferences(role, raw, corpus);
}

async function checkFixedReply<T>(
  options: RoleInvocation<T>,
  raw: unknown,
  prompt: string,
  signal: AbortSignal,
): Promise<ReplyValidation<T> & { responseFailed?: true }> {
  const { role, supplementalEvidence } = options;
  const normalized = normalizeRoleWire(role, raw);
  const errors =
    role === "general"
      ? []
      : proposalReferenceErrors(role, normalized, options);
  if (
    errors.length &&
    (!options.validation || errors.some(({ field }) => field !== "evidenceIds"))
  ) {
    return {
      status: "retry",
      instructions: referenceInstructions,
      errors,
    } as const;
  }
  if (options.validation) {
    if (normalized == null) {
      failProposal(`${role}: no usable reply`);
    }
    const accepted = await validateFixedRoleReply(
      options.validation,
      {
        raw: normalized,
        schema: options.schema,
        instructions: options.instructions,
        input: prompt,
        supplementalEvidence,
      },
      signal,
    ).catch((error: unknown) => {
      if (error instanceof RepairFailure || signal.aborted) {
        throw error;
      }
      throw new RepairFailure({
        code: "workflow_failed",
        stage: "workflow",
        message: "Ingestion workflow failed",
      });
    });
    return {
      status: "accepted",
      output: accepted.output as T,
      responseFailed: accepted.responseFailed,
    };
  }
  return (
    options.validateReply?.(normalized) ??
    validateSchema(options.schema, normalized, role)
  );
}

export async function invokeSpecialist<T>(
  options: RoleInvocation<T> & {
    role: Exclude<SpecialistRole, "location">;
    referenceCorpus: FrozenCorpus;
    input: Record<string, unknown>;
    signal: AbortSignal;
  },
): Promise<RoleExecution<T>> {
  const lookup = savedSourceLookup(
    options.referenceCorpus,
    options.role,
    options.signal,
  );
  if (!lookup) {
    return invokeRole(options);
  }
  const execution = await invokeRole({
    ...options,
    instructions: `${options.instructions}\n${savedSourceInstructions(options.role)}`,
    input: { ...options.input, savedSources: lookup.sourceFiles },
    tools: { searchSavedSource: lookup.tool },
    steps: lookup.maxLookups + 1,
    supplementalEvidence: lookup.evidence,
  });
  if (lookup.evidence.length) {
    execution.supplementalEvidence = lookup.evidence;
  }
  return execution;
}

function rolePrompt(input: unknown) {
  const prompt = JSON.stringify(input);
  if (prompt.length > 400000) {
    throw new ResearchLimitError("context");
  }
  return prompt;
}

function applyReply<T>(
  execution: RoleExecution<T>,
  result: ReplyValidation<T> & { responseFailed?: true },
) {
  if (result.status === "accepted") {
    execution.output = result.output;
    execution.status = "success";
    if (result.responseFailed) {
      execution.responseFailed = true;
    }
  } else {
    execution.errors.push(...result.errors);
  }
}

async function applyFixedReply<T>(
  generate: GenerateRole,
  options: RoleInvocation<T>,
  signal: AbortSignal,
  execution: RoleExecution<T>,
) {
  const { role, budget, tools } = options;
  const read = async (input: unknown, activeTools?: ToolsInput) => {
    signal.throwIfAborted();
    const prompt = rolePrompt(input);
    budget.consumeModelCall();
    const raw = await generate(role, prompt, {
      budget,
      abortSignal: signal,
      tools: activeTools,
    });
    signal.throwIfAborted();
    execution.modelResponse = { text: null, object: raw ?? null };
    return checkFixedReply(options, raw, prompt, signal);
  };
  const initial = await read(options.input, tools);
  const result = canCorrect(initial, false, options.reserveRetry)
    ? await read({
        ...(record(options.input) ?? { input: options.input }),
        validationFeedback: correctionPrompt(initial),
      })
    : initial;
  applyReply(execution, result);
}

async function applyModelReply<T>(
  options: RoleInvocation<T>,
  runner: ReturnType<typeof createRoleModelRunner>,
  signal: AbortSignal,
  execution: RoleExecution<T>,
) {
  const {
    role,
    validation,
    referenceCorpus,
    supplementalEvidence,
    validateReply,
    tracing,
  } = options;
  const liveValidation =
    validation || referenceCorpus || validateReply
      ? {
          role: validation,
          referenceCorpus,
          supplementalEvidence,
          checkReply: validateReply,
        }
      : undefined;
  const recoverRaw = repairableRole(role) || !!validateReply;
  const reply = await runner.generate({
    ...options,
    prompt: rolePrompt(options.input),
    signal,
    parentSpan: tracing?.root,
    log: tracing?.log,
    recoverRaw,
    toolCallConcurrency: { limit: 3, strategy: "called" },
    liveValidation,
  });
  signal.throwIfAborted();
  execution.modelResponse = reply.modelResponse;
  if (reply.accepted) {
    applyReply(execution, {
      status: "accepted",
      output: reply.accepted.output as T,
      responseFailed: reply.accepted.responseFailed,
    });
    return;
  }
  if (reply.replyErrors) {
    execution.errors.push(...reply.replyErrors);
    return;
  }
  validateCompletion(reply, recoverRaw, role);
  const object = reply.modelResponse.object;
  const raw = role === "general" ? record(object)?.result : object;
  applyReply(
    execution,
    validateSchema(options.schema, normalizeRoleWire(role, raw), role),
  );
}

function validateCompletion(
  reply: Awaited<ReturnType<typeof generateMastraReply>>,
  recoverRaw: boolean,
  role: Role,
) {
  const { finishReason, providerError, stepLimitReached } = reply;
  if (!reply.modelResponse.object) {
    if (
      providerError &&
      (finishReason === "error" || finishReason === "retry")
    ) {
      throw providerError;
    }
    if (stepLimitReached && finishReason === "tool-calls") {
      throw new ResearchLimitError("steps");
    }
  }
  if (recoverRaw && finishReason !== "stop") {
    throw new Error(`The ${role} response did not finish: ${finishReason}`);
  }
}

export async function invokeRole<T>(
  options: RoleInvocation<T>,
): Promise<RoleExecution<T>> {
  const { role, budget, config, tracing } = options;
  const started = Date.now();
  const execution: RoleExecution<T> = {
    status: "failed",
    modelResponse: null,
    errors: [],
    model: config.model,
    promptVersion: options.version,
    durationMs: 0,
  };
  const runner = createRoleModelRunner(tracing);
  try {
    budget.assertTime();
    const signal = AbortSignal.any([
      ...(options.signal ? [options.signal] : []),
      AbortSignal.timeout(Math.max(1, budget.deadline - Date.now())),
    ]);
    if (options.generate) {
      await applyFixedReply(options.generate, options, signal, execution);
    } else {
      await applyModelReply(options, runner, signal, execution);
    }
  } catch (error) {
    if (error instanceof RepairFailure) {
      execution.errors.push(error.diagnostic);
      return execution;
    }
    const classified = classifyModelError(error, budget.deadline);
    if (
      !classified.limit &&
      options.signal?.aborted &&
      error === options.signal.reason
    ) {
      throw error;
    }
    traceFailure(tracing, "research_failed", {
      error,
      metadata: {
        role,
        model: config.model,
        ...classified.diagnostic,
        ...(classified.limit ? { limit: classified.limit.limit } : {}),
      },
    });
    execution.errors.push({
      code: classified.limit ? "limit_reached" : "model_failed",
      stage: "research",
      message: `${role} execution failed`,
      diagnostic: classified.diagnostic,
    });
  } finally {
    execution.durationMs = Date.now() - started;
    await runner.close();
  }
  return execution;
}
