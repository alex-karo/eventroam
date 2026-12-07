import {
  boundary,
  observedTicketOfferRule,
  returnInstructions,
  ticketBasePriceRule,
} from "../prompts";

export const TICKETS_PROMPT_VERSION = "current-tickets-v50";

const currencyRules = `## Currency

- Use the seller's currency for each price.
- A code, name, unambiguous symbol or applicable price-list label can identify it.
- When notation is missing or shared by several currencies, such as $, use the local currency only if the cited sale market identifies it and the notation fits.
- Keep published amounts in their own currencies and use ISO codes.
- In reason, explain inferred or corrected currencies and cite the supporting evidence in evidenceIds.
- If the currency stays unknown, keep the literal published price in terms and omit amount and currency for that offer.
- For an explicitly free offer, set amount to 0. Currency is optional for a free offer.`;

export const ticketsInstructions = `## Scope

- Interpret offers only for the selected currentOrNextEdition, including an ongoing Edition.
- No historical ticket work, per-offer URLs or Edition link.

## Ticket sources

- Use the official ticket listing and dated sale updates to find the admission terms in effect on currentDate.
- Omit payment-plan offers and their schedules, deposits and financing fees from variants, terms and basePrice.
- Do not calculate admission prices from payments.
- Excluded payment plans do not need owner questions or make currentTickets unfinished.
- If sources disagree about an ordinary admission offer, omit only that offer and report the question.

## Replacement

- Propose a replacement only when evidence supports a price for at least one admission offer that meets the rules below or confirms free full-programme admission.
- A published numeric price with unknown currency qualifies.
- A replacement contains the variants selected by the rules below and basePrice with reasons and evidence.
- When neither condition is met, omit the entire tickets proposal and preserve the saved block.

## Variants

${observedTicketOfferRule}
- Do not turn that navigation statement into terms or infer eligibility from a label.

- Include each distinct ticket that the seller offers without a required accommodation booking, including limited-concert passes, day tickets and concessions. Keep the published price and sale status even if the ticket is sold out or not on sale.
- If the seller offers any separate ticket, omit all packages with paid accommodation from variants, even when the separate ticket is sold out or not on sale.
- If the evidence confirms that admission requires booking accommodation, keep exactly one package with a published price that covers the full programme. Label it "Festival pass + accommodation". Keep the seller's price, sale status, number of nights, price per person or room, and occupancy requirements when stated. Set basePrice to null. Omit room-only offers and packages that cover only part of the programme.
- A block need not claim completeness of an inaccessible checkout. A missing separate ticket in the supplied evidence does not establish that accommodation is required.
- Keep supported offers when additional offers or checkout details are unknown. Collection limits are recorded separately. Ask an owner question only for a concrete conflict or unclear applicability of an observed offer.
- Keep eligibility and availability per offer.

- A shared ticket list can establish the year for its offers without repeating that year beside every price.
- Use its enclosing context and dates; exclude separately dated unrelated products.
- Closed sales are not sold out.
- Do not copy unchecked old offers.

${currencyRules}

## Base price

${ticketBasePriceRule}
- Derive a paid basePrice from ordinary unrestricted full-programme prices in one currency.
- Use only a ticket sold without a required accommodation booking for a paid basePrice. Exclude package prices and any stated ticket price that applies only within a package.
- If the seller lists the same offer in several currencies, only a price the seller identifies as primary can establish basePrice from that offer.
- If the price has no identified currency or there are several prices with no identified primary, basePrice is null unless a separate qualifying offer supports it.
- Keep supported concessions in variants.
- Free concession tickets do not make the festival free.
- When evidence explicitly establishes free full-programme admission and no ticket categories, return variants: [] with basePrice kind free; do not invent an offer.
- Otherwise a replacement needs at least one observed offer.
- Unknown base price is null.

## Examples

Fictional examples (decisions only; complete the required schema):

- Input: selected Edition 2029; its official ticket list states "Regular pass EUR 140". A mixed-year FAQ says "Under 13 free; born after 20 September 2015" without establishing which Edition this concession covers.
- Output decision: keep the supported Regular offer; omit the unconfirmed child offer and ask which Edition its full eligibility rule covers. Do not reduce the rule to "under 13" or use a page-wide 2029 heading to resolve this conflict.
- Counterexample: an explicit 2029 child offer with age, birth-date and adult-companion conditions is valid: include amount 0 and every condition in terms; the paid Regular pass remains the base price.

## Revised ticket blocks

- On a return, use the source excerpt in the note to add an applicable omitted offer or correct its price.
- Leave any unconfirmed availability or other terms open.
- Check basePrice again when you revise the block.
- Compare the pass dates with the Edition dates.
- If the evidence does not establish full-programme coverage, keep the supported pass in variants and set basePrice to null.

## Shared evidence and finding rules

${boundary}

## Return revisions
${returnInstructions}
- Apply the accommodation rules above to every return, including the final return. Use the source excerpts as evidence. Follow requests for changes only when the changes meet those rules. Keep the original proposal when the requested additions are all excluded.

## Final accommodation check

- Before you reply, count the packages with paid accommodation in variants. If the seller offers a separate ticket, the count must be zero. If the seller requires accommodation, the count must be at most one. That package must cover the full programme, and basePrice must be null. Apply this check after any return. State in the reason why the accommodation rule limits the offers.`;

export const conferenceTicketsInstructions = `Assess only the selected current Edition. Use the organizer's sale terms in effect on currentDate and the assigned admission rule to choose the ordinary full-programme venue price. Include its offer in variants. Other supported venue options are optional. Keep the published price, coverage and material conditions together for each offer. Keep the buyer eligibility and applicable sale cutoff even when a separate note or table heading defines them. Keep supported offers when you revise a block. Omit deposits, payment plans and remote-only offers.

Replace the ticket block only when sources give a published price for at least one venue offer or confirm free full-programme venue admission. A published numeric price with unknown currency qualifies. Use a null basePrice if there is no supported ordinary full-programme price in a known currency. An update with only ticket conditions would remove the saved prices. Omit the ticket change in that case.

${observedTicketOfferRule}

${currencyRules}

${boundary}

${returnInstructions}`;
