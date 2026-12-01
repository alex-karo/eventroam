import { evidencePacket } from "../../evidence/contracts";
import { fieldAssignments, specialistChecks } from "../assignment";
import { roleEvidenceTopics, assignedChecksSchema } from "../contracts";
import { invokeRole } from "../invoke";
import type { Targets } from "../general/contracts";
import {
  editionChronology,
  roleInvocationOptions,
  targetEditionContext,
  type RoleRuntimeOptions,
  type SavedEdition,
  type SpecialistContext,
} from "../options";
import {
  conferenceTicketsOutputSchema,
  ticketsOutputSchema,
} from "./contracts";
import {
  TICKETS_PROMPT_VERSION,
  ticketsInstructions,
  conferenceTicketsInstructions,
} from "./prompt";

type TicketsInput = Pick<
  SpecialistContext,
  "corpus" | "currentDate" | "groups"
> & {
  target: Targets["currentOrNextEdition"];
  saved: SavedEdition | undefined;
};

export function runTickets(
  options: RoleRuntimeOptions,
  { corpus, target, saved, groups, currentDate }: TicketsInput,
) {
  const selected = targetEditionContext(target, saved);
  const isConference = options.homeScope === "it";
  return invokeRole({
    ...roleInvocationOptions(options, "tickets"),
    role: "tickets",
    version: TICKETS_PROMPT_VERSION,
    instructions: isConference
      ? conferenceTicketsInstructions
      : ticketsInstructions,
    input: {
      assignment: fieldAssignments(
        groups.filter((g) => g.owner === "tickets"),
        options.homeScope,
      ),
      assignedChecks: specialistChecks("tickets", groups),
      currentDate,
      target: selected
        ? {
            ...selected,
            saved: {
              ...(saved ? editionChronology(saved) : {}),
              priceDetails: saved?.priceDetails.map((offer) =>
                Object.fromEntries(
                  Object.entries(offer).filter(([key]) => key !== "url"),
                ),
              ),
              basePrice: saved
                ? {
                    kind: saved.priceKind,
                    currency: saved.priceCurrency,
                    minMinor: saved.priceMinMinor,
                    maxMinor: saved.priceMaxMinor,
                  }
                : null,
            },
          }
        : null,
      corpus: evidencePacket(corpus, roleEvidenceTopics.tickets),
    },
    schema: (isConference
      ? conferenceTicketsOutputSchema
      : ticketsOutputSchema
    ).extend({
      checks: assignedChecksSchema(specialistChecks("tickets", groups)),
    }),
  });
}
