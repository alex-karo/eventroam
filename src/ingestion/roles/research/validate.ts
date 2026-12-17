import type { Source } from "../../evidence/contracts";
import type { ResearchError } from "../../research/contracts";
import { selectionCheck } from "../general/contracts";
import type { CollectionOutput } from "./contracts";

export function groundCollectionBlockers(
  output: CollectionOutput,
  sources: Source[],
): CollectionOutput {
  const inspected = new Set(
    sources.flatMap(({ attemptedUrl, finalUrl }) => [attemptedUrl, finalUrl]),
  );
  const leads = new Set(
    sources.flatMap(({ leads }) => leads?.map(({ url }) => url) ?? []),
  );
  const saved = new Set(sources.map(({ id }) => id));
  return {
    ...output,
    checks: output.checks.map((check) => {
      const { blocker, blockerBasis: basis, sourceIds } = check;
      if (!blocker) {
        return check;
      }
      const grounded = (() => {
        switch (basis?.kind) {
          case "unread_lead":
            return leads.has(basis.url) && !inspected.has(basis.url);
          case "source_limit":
            return (
              sourceIds.includes(basis.sourceId) && saved.has(basis.sourceId)
            );
          case "discovery":
            return basis.question === "identity"
              ? check.check === "identity"
              : Object.values(selectionCheck).some(
                  (key) => key === check.check,
                ) || check.check.endsWith(".fields.dates");
          default:
            // Older replies can cite a source without a structured basis.
            return basis === undefined && sourceIds.some((id) => saved.has(id));
        }
      })();
      return grounded ? check : { ...check, blocker: null, blockerBasis: null };
    }),
  };
}

export function validateResearchSummary(
  output: CollectionOutput | undefined,
  sources: Source[],
): ResearchError | undefined {
  const checks = output?.checks ?? [];
  const saved = new Set(sources.map(({ id }) => id));
  if (
    new Set(checks.map(({ check }) => check)).size !== checks.length ||
    checks.some(({ sourceIds }) => sourceIds.some((id) => !saved.has(id)))
  ) {
    return {
      code: "invalid_candidate",
      stage: "validation",
      message: "Collection check references are invalid",
    };
  }
}
