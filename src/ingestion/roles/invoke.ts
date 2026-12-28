import {
  Agent,
  mastraDBMessageToSignal,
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
import { generalQuestionRule } from "./general/prompt";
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
  input: unknown;
  validation?: RoleValidation;
  prepare?: (raw: unknown) => Promise<{
    raw: unknown;
    location: LocationValidationContext;
  }>;
  prepareRevision?: (raw: unknown) => Promise<unknown>;
  parentSpan?: AnySpan;
  validateReply?: (value: unknown) => ReplyValidation<T>;
  referenceCorpus?: FrozenCorpus;
  supplementalEvidence?: Evidence[];
  signal?: AbortSignal;
  tracing?: RunObservability;
  generate?: GenerateRole;
};

type MastraReplyOptions = RoleInvocation<unknown> & {
  execution: RawRoleReply;
  prompt: string;
  signal: AbortSignal;
  log?: ResearchLogger;
  recoverRaw: boolean;
  toolCallConcurrency?: AgentExecutionOptions["toolCallConcurrency"];
};

function createLiveValidation(options: MastraReplyOptions) {
  const { role, signal, prompt } = options;
  const retryReason = "Return the requested corrections.";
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
  ) {
    if (
      !corrected &&
      role === "general" &&
      result.errors[0]?.field === "unresolved"
    ) {
      options.execution.modelResponse = {
        text: rawText,
        object: { result: rawReply },
      };
    }
    if (canCorrect(result, corrected, options.reserveRetry)) {
      corrected = true;
      feedback = { validationFeedback: correctionPrompt(result, rawReply) };
      return true;
    }
    if (options.validation) {
      throw new RepairFailure(result.errors[0]);
    }
    replyErrors = result.errors;
  }

  async function firstReply(response: unknown, text?: string) {
    rawReply = response;
    rawText = text ?? null;
    const result = await checkLiveFirstReply(
      options,
      response,
      corrected ? `${prompt}\n${JSON.stringify(feedback)}` : prompt,
      signal,
      corrected,
    );
    if ("next" in result) {
      rounds = result;
      return updateRound(await rounds.next());
    }
    if (result.status === "accepted") {
      accepted = { output: result.output };
      return;
    }
    return retryInitialReply(result);
  }

  function updateRound(next: IteratorResult<unknown, ValidatedRoleReply>) {
    if (next.done) {
      accepted = next.value;
      return;
    }
    feedback = next.value;
    return true;
  }

  async function checkReply(text?: string) {
    signal.throwIfAborted();
    const object = completedObject({ steps: [{ text }] });
    const response = role === "general" ? record(object)?.result : object;
    if (!rounds) {
      return firstReply(response, text);
    }
    const revision = options.prepareRevision
      ? await options.prepareRevision(response)
      : response;
    return updateRound(await rounds.next(revision));
  }

  const processor = {
    id: "ingestion-role-validation",
    async processOutputStep({ text, finishReason, abort, messageList }) {
      if (finishReason !== "stop") {
        return messageList;
      }
      let retry: boolean | undefined;
      try {
        retry = await checkReply(text);
      } catch (error) {
        validationFailure = error;
        abort("Role validation failed.");
      }
      if (retry) {
        abort(retryReason, { retry: true });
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
      // The correction payload already tells the model what to change.
      const obsolete = messageList.get.all.db().flatMap((message) => {
        if (message.role !== "signal") {
          return message.id === feedbackMessageId ? [message.id] : [];
        }
        const { type, tagName, contents } = mastraDBMessageToSignal(message);
        return type === "reactive" &&
          tagName === "system-reminder" &&
          contents === retryReason
          ? [message.id]
          : [];
      });
      messageList.removeByIds(obsolete);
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
          !options.validation &&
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
  const { model, instructions, providerOptions } = createResearchModelOptions(
    config,
    options,
  );
  const live =
    options.validation || options.referenceCorpus || options.validateReply
      ? createLiveValidation(options)
      : undefined;
  const validationRetries =
    Number(!!live) + (options.validation ? MAX_GROUP_RETURNS : 0);
  // General uses a union. The provider requires a root object.
  const wireSchema =
    role === "general"
      ? z.strictObject({ result: options.schema })
      : options.schema;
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

const referenceInstructions =
  "Fix the listed references. Use IDs from the supplied sources and evidence. Keep supported findings. Use keep for an unsupported field change and explain why in its reason.";

type Correction = Extract<ReplyValidation<unknown>, { status: "retry" }>;

function canCorrect<T>(
  result: ReplyValidation<T>,
  corrected: boolean,
  reserveRetry?: () => boolean,
): result is Extract<ReplyValidation<T>, Correction> {
  return result.status === "retry" && !corrected && reserveRetry?.() !== false;
}

function correctionPrompt({ instructions, errors }: Correction, raw: unknown) {
  return {
    instructions,
    errors,
    ...(errors[0]?.field === "unresolved" && {
      questions: record(raw)?.unresolved,
    }),
  };
}

function proposalReferenceErrors(
  role: Role,
  raw: unknown,
  {
    referenceCorpus,
    supplementalEvidence,
  }: Pick<RoleInvocation<unknown>, "referenceCorpus" | "supplementalEvidence">,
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

async function prepareRoleReply(
  options: RoleInvocation<unknown>,
  response: unknown,
  prompt: string,
  mode: "initial" | "corrected" | "fixed",
) {
  const prepared = await options.prepare?.(response);
  const raw = normalizeRoleWire(
    options.role,
    prepared ? prepared.raw : response,
  );
  return {
    reply: {
      raw,
      schema: options.schema,
      instructions: options.instructions,
      input: prompt,
      supplementalEvidence: options.supplementalEvidence,
    },
    location: prepared?.location,
    correction:
      questionCorrection(options, raw) ??
      referenceCorrection(options, raw, mode),
  };
}

function questionCorrection(
  options: RoleInvocation<unknown>,
  raw: unknown,
): Correction | undefined {
  if (options.role !== "general") {
    return;
  }
  const { error } = options.schema.safeParse(raw);
  if (!error?.issues.every((issue) => issue.path[0] === "unresolved")) {
    return;
  }
  return {
    status: "retry",
    instructions: generalQuestionRule,
    errors: error.issues.slice(0, 3).map((issue) => ({
      code: "invalid_candidate",
      stage: "validation",
      field: "unresolved",
      message: `general: ${issue.path.join(".")} ${shrinkText(issue.message, 400)}`,
    })),
  };
}

function referenceCorrection(
  options: RoleInvocation<unknown>,
  raw: unknown,
  mode: "initial" | "corrected" | "fixed",
): Correction | undefined {
  // General validates fixed replies and live corrections at the slot boundary.
  if (
    options.role === "general" &&
    (mode === "fixed" || (mode === "corrected" && options.validation))
  ) {
    return;
  }
  const errors = proposalReferenceErrors(options.role, raw, options);
  if (
    errors.length &&
    (!options.validation || errors.some(({ field }) => field !== "evidenceIds"))
  ) {
    return { status: "retry", instructions: referenceInstructions, errors };
  }
}

function validatePlainReply<T>(options: RoleInvocation<T>, raw: unknown) {
  return (
    options.validateReply?.(raw) ??
    validateSchema(options.schema, raw, options.role)
  );
}

async function checkLiveFirstReply(
  options: RoleInvocation<unknown>,
  response: unknown,
  prompt: string,
  signal: AbortSignal,
  corrected: boolean,
): Promise<ReplyValidation<unknown> | ReturnType<RoleValidation["validate"]>> {
  const { validation, role } = options;
  if (validation && response == null) {
    return {
      status: "retry",
      instructions: "Return a JSON object in the required response schema.",
      errors: [
        {
          code: "invalid_candidate",
          stage: "validation",
          message: `${role}: no usable reply`,
        },
      ],
    };
  }
  const { reply, location, correction } = await prepareRoleReply(
    options,
    response,
    prompt,
    corrected ? "corrected" : "initial",
  );
  if (correction) {
    return correction;
  }
  return validation
    ? validation.validate(reply, signal, {
        location,
        ...(corrected && { roundsUsed: 1 }),
      })
    : validatePlainReply(options, reply.raw);
}

async function checkFixedReply<T>(
  options: RoleInvocation<T>,
  response: unknown,
  prompt: string,
  signal: AbortSignal,
): Promise<ReplyValidation<T> & { responseFailed?: true }> {
  const { validation, role } = options;
  if (role === "location" && !validation) {
    return { status: "accepted", output: response as T };
  }
  if (validation && response == null && role !== "location") {
    failProposal(`${role}: no usable reply`);
  }
  const { reply, location, correction } = await prepareRoleReply(
    options,
    response,
    prompt,
    "fixed",
  );
  if (correction) {
    return correction;
  }
  if (!validation) {
    return validatePlainReply(options, reply.raw);
  }
  const { output, responseFailed } = await validateFixedRoleReply(
    validation,
    reply,
    signal,
    location,
  ).catch((error: unknown) => {
    if (
      role === "location" ||
      error instanceof RepairFailure ||
      signal.aborted
    ) {
      throw error;
    }
    throw new RepairFailure({
      code: "workflow_failed",
      stage: "workflow",
      message: "Ingestion workflow failed",
    });
  });
  return { status: "accepted", output: output as T, responseFailed };
}

export async function invokeSpecialist<T>(
  options: RoleInvocation<T> & {
    role: Exclude<SpecialistRole, "location">;
    version: string;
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

function rolePrompt(input: unknown, role: Role) {
  const prompt = JSON.stringify(input);
  if (role !== "location" && prompt.length > 400000) {
    throw new ResearchLimitError("context");
  }
  return prompt;
}

type RawRoleReply = Pick<RoleExecution, "modelResponse">;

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

async function readFixedReply<T>(
  generate: GenerateRole,
  options: RoleInvocation<T>,
  signal: AbortSignal,
  execution: RawRoleReply,
) {
  const { role, budget, tools } = options;
  let preserveQuestion = false;
  const read = async (input: unknown, activeTools?: ToolsInput) => {
    signal.throwIfAborted();
    const prompt = rolePrompt(input, role);
    budget.consumeModelCall();
    const raw = await generate(role, prompt, {
      budget,
      abortSignal: signal,
      tools: activeTools,
    });
    signal.throwIfAborted();
    const response = {
      text: null,
      object: role === "location" ? raw : (raw ?? null),
    };
    if (!preserveQuestion) {
      execution.modelResponse = response;
    }
    const result = await checkFixedReply(options, raw, prompt, signal);
    if (preserveQuestion && result.status === "accepted") {
      execution.modelResponse = response;
    }
    return result;
  };
  const initial = await read(options.input, tools);
  if (!canCorrect(initial, false, options.reserveRetry)) {
    return initial;
  }
  preserveQuestion =
    role === "general" && initial.errors[0]?.field === "unresolved";
  return read({
    ...(record(options.input) ?? { input: options.input }),
    validationFeedback: correctionPrompt(
      initial,
      execution.modelResponse?.object,
    ),
  });
}

async function readModelReply<T>(
  options: RoleInvocation<T>,
  runtime: Mastra,
  signal: AbortSignal,
  execution: RawRoleReply,
) {
  const { role, validateReply, tracing } = options;
  const recoverRaw = repairableRole(role) || !!validateReply;
  const reply = await generateMastraReply(runtime, tracing, {
    ...options,
    execution,
    prompt: rolePrompt(options.input, role),
    signal,
    parentSpan: options.parentSpan ?? tracing?.root,
    log: tracing?.log,
    recoverRaw,
    toolCallConcurrency:
      role === "location" ? undefined : { limit: 3, strategy: "called" },
  });
  signal.throwIfAborted();
  if (!reply.replyErrors || !execution.modelResponse) {
    execution.modelResponse = reply.modelResponse;
  }
  if (reply.accepted) {
    return {
      status: "accepted" as const,
      output: reply.accepted.output as T,
      responseFailed: reply.accepted.responseFailed,
    };
  }
  if (reply.replyErrors) {
    return { status: "failed" as const, errors: reply.replyErrors };
  }
  validateCompletion(reply, recoverRaw, role);
  const object = reply.modelResponse.object;
  if (role === "location") {
    return { status: "accepted" as const, output: object as T };
  }
  const raw = role === "general" ? record(object)?.result : object;
  return validateSchema(options.schema, normalizeRoleWire(role, raw), role);
}

function validateCompletion(
  reply: Awaited<ReturnType<typeof generateMastraReply>>,
  recoverRaw: boolean,
  role: Role,
) {
  const { finishReason, providerError, stepLimitReached } = reply;
  if (role === "location") {
    if (finishReason === "error" && providerError) {
      throw providerError;
    }
    if (finishReason !== "stop") {
      throw new Error("Location response did not finish");
    }
    return;
  }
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

export async function runRole<T>(
  options: RoleInvocation<T>,
  signal: AbortSignal,
  reply: RawRoleReply,
): Promise<ReplyValidation<T> & { responseFailed?: true }> {
  if (options.generate) {
    return readFixedReply(options.generate, options, signal, reply);
  }
  const { tracing } = options;
  const runtime =
    tracing?.mastra ??
    new Mastra({ logger: false, loggerOptions: { export: false } });
  try {
    return await readModelReply(options, runtime, signal, reply);
  } finally {
    if (!tracing) {
      await runtime.shutdown();
    }
  }
}

export async function invokeRole<T>(
  options: RoleInvocation<T> & { version: string },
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
  try {
    budget.assertTime();
    const signal = AbortSignal.any([
      ...(options.signal ? [options.signal] : []),
      AbortSignal.timeout(Math.max(1, budget.deadline - Date.now())),
    ]);
    applyReply(execution, await runRole(options, signal, execution));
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
  }
  return execution;
}
