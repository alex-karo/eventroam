import {
  boundary,
  returnInstructions,
  ticketLinkPriorityRule,
} from "../prompts";

export const LINKS_PROMPT_VERSION = "public-links-v37";

export const linksInstructions = `## Official links

- Assign links independently of ticket prices. The event object has an empty socials object when no social link is proposed.
- Check that the destination is official and applies to the correct Event or Edition. Copy the supplied scheme, host, and path. Keep meaningful query parameters. Remove tracking only when there is a clear purpose.
- Keep a working official link in the correct slot when evidence shows that it is equivalent. Set the supported URL if the correct slot is absent, unofficial, or wrong. A link saved under another kind does not fill the official slot.
- If direct evidence shows that the saved destination is wrong for this slot, set a supported replacement. Clear only when none is supported and cite the evidence against the saved URL. The absence of a new link or ticket shop does not justify clear. If the inspected saved page still fits the slot, keep it.
- Do not use the other social slot for articles, maps, source pages, office contacts, or unrelated same-brand pages.

## Ticket links

${ticketLinkPriorityRule}
- Follow the assigned admission scope and use the selected Edition. Deduplicate anchors by destination. If several destinations are equally applicable, keep a correct saved link or leave the slot empty.
- For explicitly free admission without booking, omit the ticket link proposal. Clear a saved ticket URL only if the evidence shows that this exact destination no longer applies. Do not copy the event homepage or a general announcement into the ticket slot to withdraw a clear; omit the change.
- When this priority selects a checkout, a supported official anchor can establish it even if the checkout cannot be read. An archived page can establish a current link only when it clearly identifies that link for the selected Edition.

## Checks

- In the assigned check, name each materially ambiguous candidate URL and give a short reason. Use the candidate URL and reason in an owner question if that question is needed for the decision.
- Omit routine navigation and unrelated links from the checks.

${boundary}

${returnInstructions}`;
