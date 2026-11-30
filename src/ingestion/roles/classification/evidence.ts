import type { ProposalGroup } from "../../groups";
import { roleEvidenceTopics } from "../contracts";

export function classificationEvidenceTopics(groups: readonly ProposalGroup[]) {
  const describesFestival = groups.some(
    (group) => group.owner === "classification" && group.target === "event",
  );
  return describesFestival
    ? ([...roleEvidenceTopics.classification, "location"] as const)
    : roleEvidenceTopics.classification;
}
