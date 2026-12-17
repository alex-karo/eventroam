import {
  evidencePacket,
  topics,
  type FrozenCorpus,
} from "../../evidence/contracts";
import { replyReferences } from "../proposal-validation";
import {
  boundary,
  observedTicketOfferRule,
  returnInstructions,
  ticketAccommodationRule,
  ticketBasePriceRule,
} from "../prompts";

export const TICKETS_PROMPT_VERSION = "current-tickets-v66";

export function ticketRepairContext(
  currentDate: string,
  corpus: FrozenCorpus,
  originals: unknown[],
) {
  const ids = new Set(
    originals.flatMap((original) => replyReferences(original, "evidenceIds")),
  );
  const evidence = corpus.evidence.filter(({ id }) => ids.has(id));
  return {
    currentDate,
    priceInstructions:
      "Use the price table, buyer eligibility and seller cutoff for this date. Cite both the offer and the applicable sale period when the seller gives a cutoff. Return only new or corrected offers and any previously unapproved base price. Use [] for variants or null for basePrice when that part has no changes. The validator keeps the approved offers and base price.",
    citedPassages: evidencePacket({ ...corpus, evidence }, topics).evidence,
  };
}

const currencyRules = `## Currency

- Use the seller's currency for each price.
- A code, name, unambiguous symbol or applicable price-list label can identify it.
- If an eligible offer gives a price with €, record the amount and EUR in the structured price fields.
- When notation is missing or shared by several currencies, such as $, use the local currency only if the cited sale market identifies it and the notation fits.
- The festival country or the $ symbol alone does not identify a seller's currency.
- Keep published amounts in their own currencies and use ISO codes.
- In reason, explain inferred or corrected currencies and cite the supporting evidence in evidenceIds.
- If the currency stays unknown, keep the literal published price in terms and omit amount and currency for that offer.
- For an explicitly free offer, set amount to 0. Currency is optional for a free offer.`;

const offerTermsRules = `## Public offer terms

- State the facts that affect ticket choice. Aim for 10 words when the material conditions fit. Omit repeated details and routine registration steps.
- Always state any published restriction on who can buy in a short phrase. If a short summary could change who qualifies, say that eligibility rules apply.
- Give exact amounts or rates for extra charges when known. For example, write "21% VAT extra. Individual eligibility rules apply."`;

const ticketFinding = `Compare the final ticket block with the applicable passages and their context, including passages you have yet to cite. Check the offers and material conditions required by the assignment. For a keep action, explain what the evidence establishes about a replacement price or free full-programme admission.`;

export const ticketsInstructions = `## Scope

- Interpret offers only for the selected currentOrNextEdition, including an ongoing Edition.
- No historical ticket work, per-offer URLs or Edition link.

## Ticket sources

- Use the latest applicable official terms in effect on currentDate.
- Omit payment-plan offers and their schedules, deposits and financing fees from variants, terms and basePrice.
- Do not calculate admission prices from payments.
- Excluded payment plans do not make the ticket finding unfinished.
- If sources still disagree about an ordinary admission offer after you check which terms apply, omit only that offer and describe the conflict in the reason. Mark the finding unfinished.

## Replacement

- Replace the ticket block only when a qualifying offer has a published price or the full programme is explicitly free.
- A published numeric price with unknown currency qualifies.
- Give the full replacement with reasons and evidence. A qualifying offer can replace the saved block even if the latest source supports no base price. If neither replacement condition holds, preserve the saved block.

## Variants

${observedTicketOfferRule}

${ticketAccommodationRule}
- When admission is sold separately, keep distinct standalone offers, including limited passes, day tickets and concessions even if sold out or not on sale.
- When the seller lists separate advance and door prices for the same festival pass, give each published price its own variant. State the sale condition for each variant.
- Match each price and restriction to the offer it describes. Include an independently sold premium admission ticket. Omit any upgrade that requires an existing admission ticket, including its price in another offer's terms.
- Keep the published price, sale status and material terms of each eligible variant. Include stay and occupancy terms only for the selected mandatory package.
- Keep supported variants under these selection rules when other offers or checkout details are unknown. Mark the finding unfinished for a concrete conflict or unclear applicability of an observed offer.

- A shared ticket list can establish the year for its offers without repeating that year beside every price.
- Use its enclosing context and dates; exclude separately dated unrelated products.
- Closed sales are not sold out.
- Do not copy unchecked old offers.

${currencyRules}

${offerTermsRules}

## Base price

${ticketBasePriceRule}
- Derive a paid basePrice from unrestricted full-programme tickets sold separately from accommodation, using prices in one currency.
- If the seller lists the same offer in several currencies, only a price the seller identifies as primary can establish basePrice from that offer.
- If the price has no identified currency or there are several prices with no identified primary, basePrice is null unless a separate qualifying offer supports it.
- Free concession tickets do not make the festival free.
- When evidence explicitly establishes free full-programme admission and no ticket categories, return variants: [] with basePrice kind free; do not invent an offer.
- Otherwise a replacement needs at least one observed offer.

## Eligibility across Editions

- A section heading can supply the year of its offers when the terms agree. If a birth-date cutoff or other material condition puts an offer's Edition in doubt, omit that offer, mark the finding unfinished, and explain which terms make its Edition uncertain. Keep supported offers and all their material conditions.

## Revised ticket blocks

- Apply the same offer and base price rules to the new or corrected prices. The validator keeps approved offers and any approved base price.

## Shared evidence and finding rules

${ticketFinding}

${boundary}

## Return revisions
${returnInstructions}`;

export const conferenceTicketsInstructions = `Assess only currentOrNextEdition, including an ongoing Edition. Use the organizer's sale terms in effect on currentDate and the assigned admission rule to choose the ordinary full-programme venue price. Include its offer in variants. Other supported venue options are optional. Cite the applicable price row and any sale cutoff or table heading that determines which price applies. Use saved-source search when the supplied passages lack that cutoff or heading and the seller's saved page is available. Give the full conditions for the base offer in basePrice.qualification. Use the short public terms below for each variant. On a return, the validator keeps approved offers and any approved base price. Omit deposits, payment plans and remote-only offers.

Replace the ticket block only when sources give a published price for at least one venue offer or confirm free full-programme venue admission. A published numeric price with unknown currency qualifies. Use a null basePrice if there is no supported ordinary full-programme price in a known currency. An update with only ticket conditions would remove the saved prices. Use keep in that case.

${observedTicketOfferRule}

${currencyRules}

${offerTermsRules}

${ticketFinding}

${boundary}

${returnInstructions}`;
