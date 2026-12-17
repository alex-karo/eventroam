import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import type { SpecialistRole } from "../specialist-results";
import {
  bindSelectedEvidence,
  evidencePacket,
  type Evidence,
  type FrozenCorpus,
} from "./contracts";
import { segmentPage } from "./segments";
import { readCanonicalSource } from "./storage";

const maxSavedSourceLookups = 2;
const maxMatches = 3;
const lookupInputSchema = z.strictObject({
  sourceId: z.string().min(1),
  query: z.string().trim().min(2).max(100),
});

const lookupPurpose: Record<SpecialistRole, string> = {
  tickets:
    "Look for a missing price, cutoff, admission condition or heading that ties an offer to this Edition.",
  classification:
    "Look for a programme, artist or venue passage needed to support an assigned term. Missing optional genres alone do not need a search.",
  location:
    "Look for the specific venue, town or site directions for this Edition when the supplied passages do not establish the place.",
  links:
    "Look for the exact official link label or destination for an assigned link missing from the supplied passages.",
};

export function savedSourceInstructions(role: SpecialistRole) {
  return `
Use searchSavedSource only for a specific unresolved fact in your assignment when a listed saved source is likely to contain a decisive passage. ${lookupPurpose[role]} Search for a literal term or heading. Cite returned passages only when they support the proposed value for the selected Event and Edition. An empty result does not show that the fact is absent.`;
}

function isNavigation(line: string) {
  const contents = line.trim().replace(/^(?:[-*+]|\d+\.)\s+/, "");
  return (
    (contents.startsWith("[") || contents.startsWith("![")) &&
    contents.includes("](") &&
    contents.endsWith(")")
  );
}

export function savedSourceLookup(
  corpus: FrozenCorpus | undefined,
  role: SpecialistRole,
  signal: AbortSignal,
) {
  if (!corpus) {
    return undefined;
  }
  const searchableSources = corpus.sources.filter(
    ({ markdownPath, contentHash }) => markdownPath && contentHash,
  );
  if (!searchableSources.length) {
    return undefined;
  }
  const sourceFiles = searchableSources.map(({ id, finalUrl, overview }) => ({
    sourceId: id,
    url: finalUrl,
    overview: overview ?? null,
  }));
  const evidence: Evidence[] = [];
  let lookups = 0;
  const search = async ({
    sourceId,
    query,
  }: z.infer<typeof lookupInputSchema>) => {
    signal.throwIfAborted();
    if (lookups >= maxSavedSourceLookups) {
      return { results: [], status: "limit_reached" };
    }
    lookups += 1;
    const source = searchableSources.find(({ id }) => id === sourceId);
    if (!source) {
      return { results: [], status: "source_unavailable" };
    }
    let body: string;
    try {
      body = await readCanonicalSource(source);
    } catch {
      signal.throwIfAborted();
      return { results: [], status: "source_unavailable" };
    }
    signal.throwIfAborted();
    const { spans } = segmentPage(body);
    const needle = query.toLowerCase();
    const knownSpans = [...corpus.evidence, ...evidence]
      .filter((item) => item.sourceId === sourceId)
      .flatMap((item) => [item.span, ...item.context.map(({ span }) => span)]);
    const matches = spans
      .flatMap(({ start, end }, index) => {
        const line = body.slice(start, end);
        if (!line.toLowerCase().includes(needle)) {
          return [];
        }
        const known = knownSpans.some(
          (span) => span.start <= start && span.end >= end,
        );
        const rank = Number(isNavigation(line)) * 2 + Number(known);
        return [{ quote: index + 1, rank }];
      })
      .sort((left, right) => left.rank - right.rank)
      .slice(0, maxMatches);
    const bound = bindSelectedEvidence(
      sourceId,
      body,
      {
        evidence: matches.map(({ quote }) => ({
          quote,
          context: [quote - 1, quote + 1].filter(
            (index) => index > 0 && index <= spans.length,
          ),
          topics: [role],
          editionClues: [],
          uncertainty: null,
        })),
        limitations: [],
      },
      source.finalUrl,
      spans,
    );
    const found = bound.evidence.map((item) => ({
      ...item,
      id: `${sourceId}-${role}-${item.span.start}`,
    }));
    for (const item of found) {
      if (!evidence.some(({ id }) => id === item.id)) {
        evidence.push(item);
      }
    }
    const { evidence: results } = evidencePacket(
      { ...corpus, evidence: found },
      [role],
      { anchors: true },
    );
    return { results, status: "ok" };
  };
  const tool = createTool({
    id: "searchSavedSource",
    description:
      "Find a literal term on one saved source. Returns verified passages with evidence IDs. This search does not retrieve a web page. Up to two lookups.",
    inputSchema: lookupInputSchema,
    outputSchema: z.json(),
    execute: search,
  });
  return {
    sourceFiles,
    evidence,
    tool,
    search,
    maxLookups: maxSavedSourceLookups,
  };
}
