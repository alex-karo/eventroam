import { SpanType, type AnyExportedSpan } from "@mastra/core/observability";
import { decisionClassifierId } from "../openrouter-decisions";

const omitted = Symbol("omitted reasoning block");

function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object") {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

// Exported spans can share payloads with the live run.
function omitEncryptedReasoning(value: unknown): unknown {
  if (Array.isArray(value)) {
    const items = value.map(omitEncryptedReasoning);
    return items.some((item, index) => item !== value[index])
      ? items.filter((item) => item !== omitted)
      : value;
  }
  if (!isRecord(value)) {
    return value;
  }
  if (value.type === "reasoning.encrypted") {
    return omitted;
  }
  let result: Record<string, unknown> | undefined;
  for (const [key, part] of Object.entries(value)) {
    const cleaned = omitEncryptedReasoning(part);
    if (cleaned === part) {
      continue;
    }
    result ??= { ...value };
    if (cleaned === omitted) {
      delete result[key];
    } else {
      result[key] = cleaned;
    }
  }
  return result ?? value;
}

export function formatDuckDBSpan(span: AnyExportedSpan): AnyExportedSpan {
  if (
    span.type === SpanType.CLASSIFIER_EVALUATION &&
    span.entityId === decisionClassifierId
  ) {
    return { ...span, input: undefined };
  }
  if (
    span.type === SpanType.PROCESSOR_RUN &&
    span.entityId === "prepare-step" &&
    isRecord(span.input)
  ) {
    const input = { ...span.input };
    delete input.messages;
    delete input.systemMessages;
    span = { ...span, input };
  }
  return omitEncryptedReasoning(span) as AnyExportedSpan;
}
