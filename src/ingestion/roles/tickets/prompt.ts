import {
  boundary,
  observedTicketOfferRule,
  returnInstructions,
  ticketBasePriceRule,
} from "../prompts";

export const TICKETS_PROMPT_VERSION = "current-tickets-v53";

const currencyRules = `## Currency

- Use the seller's currency for each price.
- A code, name, unambiguous symbol or applicable price-list label can identify it.
- When notation is missing or shared by several currencies, such as $, use the local currency only if the cited sale market identifies it and the notation fits.
- Keep published amounts in their own currencies and use ISO codes.
- In reason, explain inferred or corrected currencies and cite the supporting evidence in evidenceIds.
- If the currency stays unknown, keep the literal published price in terms and omit amount and currency for that offer.
- For an explicitly free offer, set amount to 0. Currency is optional for a free offer.`;

const offerTermsRules = `## Public offer terms

- Aim for 10 words in each offer's terms. Keep only facts that affect ticket choice. Omit repeated details and routine registration steps.
- Always state any published restriction on who can buy in a short phrase. If a short summary could change who qualifies, say that eligibility rules apply.
- Give exact amounts or rates for extra charges when known. For example, write "21% VAT extra. Individual eligibility rules apply."`;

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

- Replace the ticket block only when a qualifying offer has a published price or the full programme is explicitly free.
- A published numeric price with unknown currency qualifies.
- Give variants and basePrice with reasons and evidence. If neither condition holds, preserve the saved block.

## Variants

${observedTicketOfferRule}
- Do not turn that navigation statement into terms or infer eligibility from a label.

- Include distinct tickets offered separately from accommodation, including limited passes, day tickets and concessions. Keep them even if sold out or not on sale.
- Include a paid accommodation package only if sources confirm that all admission requires booking a stay. Keep one priced package for the full programme. Label it "Festival pass + accommodation" and set basePrice to null.
- Keep each offer's published price, sale status and material terms, including eligibility and any stay or occupancy conditions.
- Keep supported offers when other offers or checkout details are unknown. Ask an owner question only for a concrete conflict or unclear applicability of an observed offer.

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

- Apply the same offer selection and base price rules on every return. Use the source excerpt in the note to support any change.
- Leave any unconfirmed availability or other terms open.
- Check basePrice again when you revise the block.
- Compare the pass dates with the Edition dates.
- If the evidence does not establish full-programme coverage, keep the supported pass in variants and set basePrice to null.

## Shared evidence and finding rules

${boundary}

## Return revisions
${returnInstructions}`;

export const conferenceTicketsInstructions = `Assess only the selected current Edition. Use the organizer's sale terms in effect on currentDate and the assigned admission rule to choose the ordinary full-programme venue price. Include its offer in variants. Other supported venue options are optional. Check notes and table headings for eligibility and the sale cutoff. Give the full conditions for the base offer in basePrice.qualification. Use the short public terms below for each variant. Keep supported offers when you revise a block. Omit deposits, payment plans and remote-only offers.

Replace the ticket block only when sources give a published price for at least one venue offer or confirm free full-programme venue admission. A published numeric price with unknown currency qualifies. Use a null basePrice if there is no supported ordinary full-programme price in a known currency. An update with only ticket conditions would remove the saved prices. Omit the ticket change in that case.

${observedTicketOfferRule}

${currencyRules}

${offerTermsRules}

${boundary}

${returnInstructions}`;
