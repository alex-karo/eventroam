import type { ResearchBudget } from "../../runtime/budget";
import type { ResearchLogger } from "../../runtime/logging";
import { scoreDecisions } from "../../runtime/openrouter-decisions";

const minimumUsableContentScore = 0.7;
const minimumMissingMainContentScore = 0.8;
const maxMarkdownCharacters = 8_000;

export async function hasUsablePageContent(
  { markdown, renderHtml }: { markdown: string; renderHtml?: string },
  url: string,
  method: "http" | "lightpanda",
  {
    budget,
    signal,
    log,
  }: { budget: ResearchBudget; signal?: AbortSignal; log?: ResearchLogger },
): Promise<boolean> {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  const timeoutMs = Math.min(5_000, budget.remaining().durationMs);
  if (!apiKey || !timeoutMs || signal?.aborted || !markdown.trim()) {
    return false;
  }
  budget.consumeModelCall();
  const started = Date.now();
  const decision = await scoreDecisions(
    { page: markdown.slice(0, maxMarkdownCharacters), html: renderHtml ?? "" },
    {
      usable_content:
        "Does the page contain an event detail, an explicit publication or ticket status, or a link to a specific event resource such as the lineup, schedule, ticket shop, or poster? Count a notice that the organizer has not published details yet, and count relevant links, structured data, and image labels in any page region.",
      missing_main_content:
        "Is there a substantial event section still waiting for JavaScript, such as a ticket shop, a schedule, or the main app? Answer yes if the main section contains an empty app mount, for example a main element whose only child is an empty root or app element. Also look for loading or skeleton placeholders in the main section. An optional widget, a framework name, or a notice that the organizer has not published details is insufficient.",
    },
    { apiKey, signal, timeoutMs },
  );
  const scores = "scores" in decision ? decision.scores : {};
  const score = scores.usable_content;
  const missingMainContentScore = scores.missing_main_content;
  const usable =
    score !== undefined &&
    score >= minimumUsableContentScore &&
    missingMainContentScore !== undefined &&
    missingMainContentScore < minimumMissingMainContentScore;
  log?.info("Source render decision", {
    attemptedUrl: url,
    method,
    provider: "openrouter",
    score,
    missingMainContentScore,
    usable,
    durationMs: Date.now() - started,
    reasonCode:
      score === undefined || missingMainContentScore === undefined
        ? "render_decision_unavailable"
        : undefined,
  });
  return usable;
}
