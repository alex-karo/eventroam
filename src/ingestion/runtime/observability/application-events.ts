// Application event messages used by the ingestion and queue loggers.
export const applicationEvents = new Set([
  "Ingestion job started",
  "Ingestion job processing failed",
  "Ingestion job interrupted",
  "Ingestion job done",
  "Ingestion job workflow started",
  "Ingestion job workflow ended",
  "Research started",
  "Research finished",
  "Required run finalization failed",
  "Catalog write finished",
  "Plan prepared",
  "Plan skipped",
  "Plan rejected",
  "Source render decision",
  "Source rendered with Lightpanda",
  "Lightpanda fallback failed",
  "Blocked source uses Firecrawl fallback",
  "Source uses Firecrawl render fallback",
  "JavaScript source Firecrawl fallback failed",
  "Compressed source Firecrawl fallback failed",
  "Provider retry scheduled",
  "Tool call started",
  "Tool call finished",
  "Tool call failed",
  "Model step started",
  "Model step completed",
]);

export function applicationSessionId(
  message: string,
  data?: Record<string, unknown> | null,
) {
  if (!applicationEvents.has(message)) {
    return undefined;
  }
  if (typeof data?.runId === "string" && data.runId) {
    return data.runId;
  }
  if (
    typeof data?.jobId === "string" &&
    data.jobId &&
    message.startsWith("Ingestion job ")
  ) {
    return data.jobId;
  }
  return undefined;
}
