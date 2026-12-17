import { isDeepStrictEqual } from "node:util";
import type { z } from "zod";
import type { FrozenCorpus } from "../../evidence/contracts";
import { atPath, record, setPath, type ProposalGroup } from "../../groups";
import type { Repair } from "../../repairs";
import { keepChange } from "../contracts";
import type { FailedChange } from "../failed-changes";
import {
  checkGroups,
  validateProposalBoundary,
  type GroupIssue,
  type GroupValidationInput,
} from "../proposal-validation";
import type { SemanticRule } from "../semantic-validation";
import {
  ticketBlockSchema,
  ticketOfferSchema,
  ticketSetSchema,
} from "./contracts";

const ticketChangePath = "currentOrNextEdition.tickets";

const baseRule: SemanticRule = {
  id: "coverage",
  question:
    "Check only value.basePrice. Does it reflect ordinary full-programme admission under the assignment? Compare programme days, buyer conditions, sale terms, amount and seller currency. If a seller lists one offer in several currencies, only its primary price can establish a base. For a festival, a cited qualifying pass can support a base outside the variants. A paid conference base needs its corresponding venue offer in the variants. A shorter pass or unknown currency cannot establish a base. Accept null when the evidence supports no base, and accept explicitly free full-programme admission with no variants.",
  correction:
    "Set or correct the base price from a supported full-programme offer with applicable terms. Otherwise leave it null. Keep valid shorter offers.",
};

function offerRuleId(index: number) {
  return `offer-${index}.admission`;
}

function salePeriodRuleId(index: number) {
  return `offer-${index}.sale-period`;
}

function literalPrice(terms: string | undefined) {
  return !!terms && /(?:\p{Sc}\s*\d|\d\s*\p{Sc})/u.test(terms);
}

function matchingDollarPrice(text: string, amount: number) {
  return [
    ...text.matchAll(/(?<![a-z])\$\s*(\d+(?:\.\d{1,2})?)(?!\d|[.,]\d)/gi),
  ].some(([, literal]) => Number(literal) === amount);
}

function normalizeLiteralPrices(
  proposal: unknown,
  corpus: FrozenCorpus,
  approvedEvidence: readonly string[] = [],
) {
  const change = record(proposal);
  const value = record(change?.value);
  const offers = value?.variants;
  const evidenceIds = change?.evidenceIds;
  if (!Array.isArray(offers) || !Array.isArray(evidenceIds)) {
    return proposal;
  }
  const passages = corpus.evidence
    .filter(
      ({ id }) => evidenceIds.includes(id) || approvedEvidence.includes(id),
    )
    .flatMap(({ quote, context }) => [
      quote,
      ...context.map((item) => item.quote),
    ]);
  const normalized = offers.map((offer: unknown) => {
    const item = record(offer);
    if (!item) {
      return offer;
    }
    const { amount, currency, terms, ...rest } = item;
    if (
      typeof amount === "number" &&
      amount > 0 &&
      currency === undefined &&
      typeof terms === "string" &&
      matchingDollarPrice(terms, amount) &&
      passages.some((passage) => matchingDollarPrice(passage, amount))
    ) {
      return { ...rest, terms };
    }
    return offer;
  });
  return normalized.some((offer, index) => offer !== offers[index])
    ? { ...change, value: { ...value, variants: normalized } }
    : proposal;
}

export function ticketsSemanticRules(
  group: ProposalGroup,
  proposal: unknown,
  ctx?: GroupValidationInput["ctx"],
  approved?: unknown,
): readonly SemanticRule[] {
  if (group.field !== "tickets") {
    return [];
  }
  const { data: change } = ticketSetSchema.safeParse(proposal);
  if (!change) {
    return [];
  }
  const { variants, basePrice } = change.value;
  const kept = ticketSetSchema.safeParse(approved).data?.value;
  const firstNewOffer = kept?.variants.length ?? 0;
  const newOffers = variants.slice(firstNewOffer).map((offer, index) => ({
    ...offer,
    index: firstNewOffer + index,
  }));
  const checkBase =
    !kept?.basePrice && (!kept || basePrice !== null || newOffers.length > 0);
  const needsLiteralPrice =
    basePrice === null && variants.every(({ amount }) => amount === undefined);
  return [
    ...newOffers.map(({ label, index }) => ({
      id: offerRuleId(index),
      question: `Check only value.variants[${index}]. Does the exact seller offer qualify as admission for this Edition with the stated price, currency, availability and material terms, including buyer restrictions? A price with € is EUR and belongs in the structured amount and currency. Accept a literal price in terms if currency is unknown. The Event country alone cannot establish currency. If a mandatory stay is part of the only qualifying package, the label must say that it includes both admission and a stay. Standalone premium admission can include campsite benefits. Exclude upgrades that need an existing ticket, deposits, payment plans and packages that the role rules exclude. Check any repair passages. A question alone cannot establish a restriction.`,
      correction: `For offer ${index + 1} ${JSON.stringify(label)} (variants[${index}]), correct its price, currency, availability or terms as needed. Remove it if it is unsupported or does not qualify as admission.`,
    })),
    ...newOffers.flatMap(({ amount, label, index }) =>
      ctx?.input.homeScope === "it" && amount !== undefined && amount > 0
        ? [
            {
              id: salePeriodRuleId(index),
              question: `Check only the price in variants[${index}] for the stated buyer and pass. Which sale column or period applies on ${ctx.currentDate}? Use the seller's table headings and cutoff. Allow a future price only when the role rules allow it and its effective date is stated. Does the proposed amount match the applicable column?`,
              correction: `For ${JSON.stringify(label)}, cite the seller's heading or sale cutoff and use the price that applies on ${ctx.currentDate}.`,
            },
          ]
        : [],
    ),
    ...(checkBase
      ? [
          needsLiteralPrice
            ? {
                ...baseRule,
                question: `${baseRule.question} With no base or structured amount, replacement requires a supported variant that gives the seller's literal numeric admission price in its terms. Do the variants establish such a price?`,
                correction: `${baseRule.correction} Keep the saved block unless a variant preserves the seller's literal numeric admission price.`,
              }
            : baseRule,
        ]
      : []),
  ];
}

export function failedTicketPrices(
  proposal: unknown,
  failed: ReadonlySet<string>,
) {
  const { data: change } = ticketSetSchema.safeParse(proposal);
  return (
    change?.value.variants.flatMap((offer, index) =>
      failed.has(salePeriodRuleId(index)) ? [ticketPrice(offer)] : [],
    ) ?? []
  );
}

function ticketPrice({
  label,
  amount,
  currency,
}: {
  label: string;
  amount?: number;
  currency?: string;
}) {
  return JSON.stringify([label.toLowerCase(), amount, currency]);
}

function filterRepeatedTicketPrices(
  proposal: unknown,
  failed: ReadonlySet<string> | undefined,
  approved: unknown,
  original: unknown,
) {
  if (!failed?.size) {
    return;
  }
  const { data: change } = ticketSetSchema.safeParse(proposal);
  if (!change) {
    return;
  }
  const kept = ticketSetSchema.safeParse(approved).data?.value;
  const keptCount = kept?.variants.length ?? 0;
  const { basePrice, variants } = change.value;
  const filtered = variants.filter(
    (offer, index) => index < keptCount || !failed.has(ticketPrice(offer)),
  );
  if (filtered.length === variants.length) {
    return;
  }
  const originalBase =
    ticketSetSchema.safeParse(original).data?.value.basePrice;
  const newBase =
    basePrice &&
    !kept?.basePrice &&
    !isDeepStrictEqual(basePrice, originalBase) &&
    (filtered.length || basePrice.kind === "free");
  if (filtered.length === keptCount && !newBase) {
    return null;
  }
  return { ...change, value: { basePrice, variants: filtered } };
}

type TicketBlock = z.output<typeof ticketBlockSchema>;

function retainedBasePrice(
  { basePrice, variants }: TicketBlock,
  retained: TicketBlock["variants"],
  needsConferenceOffers: boolean,
) {
  if (!needsConferenceOffers || !basePrice || basePrice.kind === "free") {
    return basePrice;
  }
  const { currency, minAmount, maxAmount } = basePrice;
  const matching = variants.filter(
    (offer) =>
      offer.currency === currency &&
      (offer.amount === minAmount || offer.amount === maxAmount),
  );
  // Equal amounts do not prove that two venue offers have the same coverage.
  const supported =
    matching.some((offer) => offer.amount === minAmount) &&
    matching.some((offer) => offer.amount === maxAmount) &&
    matching.every((offer) => retained.includes(offer));
  return supported ? basePrice : null;
}

export function retainedTicketChange(
  group: ProposalGroup,
  proposal: unknown,
  failed: ReadonlySet<string>,
  ctx: GroupValidationInput["ctx"],
  approved?: unknown,
) {
  if (group.field !== "tickets") {
    return;
  }
  const { data: change } = ticketSetSchema.safeParse(proposal);
  if (!change) {
    return;
  }
  const { variants } = change.value;
  const offerIds = variants.flatMap((_, index) => [
    offerRuleId(index),
    salePeriodRuleId(index),
  ]);
  if ([...failed].some((id) => id !== baseRule.id && !offerIds.includes(id))) {
    return;
  }
  const retained = variants.filter(
    (_, index) =>
      !failed.has(offerRuleId(index)) && !failed.has(salePeriodRuleId(index)),
  );
  const baseRejected = failed.has(baseRule.id);
  const needsConferenceOffers =
    ctx.input.homeScope === "it" &&
    !ticketSetSchema.safeParse(approved).data?.value.basePrice;
  const base = baseRejected
    ? null
    : retainedBasePrice(change.value, retained, needsConferenceOffers);
  if (
    !base &&
    !retained.some(
      ({ amount, terms }) =>
        amount !== undefined || (!baseRejected && literalPrice(terms)),
    )
  ) {
    return;
  }
  const { data: value } = ticketBlockSchema.safeParse({
    variants: retained,
    basePrice: base,
  });
  return value && { ...change, value };
}

export function mergeApprovedTickets(
  approved: unknown,
  revision: unknown,
  corpus: FrozenCorpus,
) {
  const kept = ticketSetSchema.safeParse(approved).data;
  if (!kept) {
    return revision;
  }
  if (revision == null || keepChange.safeParse(revision).success) {
    return markUnfinishedTickets(kept);
  }
  const change = record(
    normalizeLiteralPrices(revision, corpus, kept.evidenceIds),
  );
  const value = record(change?.value);
  if (
    change?.action !== "set" ||
    !Array.isArray(value?.variants) ||
    !("basePrice" in value) ||
    !Array.isArray(change.evidenceIds) ||
    (change.sourceIds !== undefined && !Array.isArray(change.sourceIds))
  ) {
    return revision;
  }
  const approvedPrices = new Set(kept.value.variants.map(ticketPrice));
  const variants = value.variants.filter((offer: unknown) => {
    const parsed = ticketOfferSchema.safeParse(offer).data;
    return !parsed || !approvedPrices.has(ticketPrice(parsed));
  });
  if (!variants.length && (kept.value.basePrice || value.basePrice === null)) {
    return kept;
  }
  return {
    ...change,
    evidenceIds: [...new Set([...kept.evidenceIds, ...change.evidenceIds])],
    sourceIds: [
      ...new Set([...(kept.sourceIds ?? []), ...(change.sourceIds ?? [])]),
    ],
    value: {
      ...value,
      variants: [...kept.value.variants, ...variants],
      basePrice: kept.value.basePrice ?? value.basePrice,
    },
  };
}

export function applyTicketRevision(
  merged: unknown,
  { group, entry }: Repair,
  corpus: FrozenCorpus,
  previous?: FailedChange,
): GroupIssue | undefined {
  const change = mergeApprovedTickets(
    previous?.retained,
    entry.revision,
    corpus,
  );
  const filtered = filterRepeatedTicketPrices(
    change,
    previous?.ticketPrices,
    previous?.retained,
    entry.original,
  );
  if (filtered === null) {
    return {
      group,
      kind: "repeat",
      rule: "The revision repeats an offer price that failed the seller's sale-period check and contains no other correction.",
    };
  }
  setPath(merged, group.rawPath, filtered ?? change ?? undefined);
}

export function markUnfinishedTickets(retained: unknown) {
  const change = ticketSetSchema.safeParse(retained).data;
  if (!change) {
    return;
  }
  return {
    ...change,
    finding: "unfinished" as const,
    reason:
      "Kept the supported ticket details. Some proposed prices or terms did not pass validation.",
  };
}

export function validateTicketsReply(options: GroupValidationInput) {
  validateProposalBoundary("tickets", options);
  const { reply, ctx } = options;
  const original = atPath(reply.raw, ticketChangePath);
  const normalized = normalizeLiteralPrices(original, ctx.corpus);
  if (normalized !== original) {
    setPath(reply.raw, ticketChangePath, normalized);
  }
  return checkGroups("tickets", options);
}
