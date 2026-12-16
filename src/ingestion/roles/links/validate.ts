import { atPath, type ProposalGroup } from "../../groups";
import {
  checkGroups,
  validateProposalBoundary,
  type GroupValidationInput,
  failProposal,
} from "../proposal-validation";
import type { SemanticRule } from "../semantic-validation";

const officialLinkRule: SemanticRule = {
  id: "official-destination",
  question:
    "Does the proposed URL match a supplied official destination for the correct Event and link slot? Match its scheme, host, path and meaningful query parameters against the inspected URL, anchor or redirect. Apply the role prompt when an applicable official destination is already saved.",
  correction:
    "Use the exact supported official destination for this slot, or preserve a saved link that still fits.",
};

const ticketLinkRule: SemanticRule = {
  id: "admission-destination",
  question:
    "Is the exact proposed ticket URL official, supported by the supplied URL, anchor or redirect, and applicable to the selected Edition under the assigned admission scope? Follow the role's priority for the official overview, booking entry or checkout. An official anchor can establish a checkout when that is the supported destination, even if it cannot be inspected.",
  correction:
    "Use the supported official admission destination under the assigned priority. Keep an equivalent applicable saved link.",
};

const clearLinkRule: SemanticRule = {
  id: "clear-destination",
  question:
    "Does the supplied evidence directly show that the exact saved URL is wrong for this slot, with no supported replacement? The absence of a new link is insufficient. Preserve an applicable saved link.",
  correction:
    "Withdraw the clear by leaving the field empty unless the evidence refutes the saved URL. Set a replacement only when it is a supported destination for this exact link slot.",
};

export function linksSemanticRules(
  group: ProposalGroup,
  proposal: unknown,
): readonly SemanticRule[] {
  if (proposal == null) {
    return [];
  }
  if (atPath(proposal, "action") === "clear") {
    return [clearLinkRule];
  }
  return [group.field === "links.tickets" ? ticketLinkRule : officialLinkRule];
}

export function validateLinksReply(options: GroupValidationInput) {
  validateProposalBoundary("links", options);
  if (
    !options.ctx.targets?.currentOrNextEdition &&
    atPath(options.reply.raw, "currentOrNextEdition") != null
  ) {
    failProposal("Link proposal for an absent target");
  }
  return checkGroups("links", options);
}
