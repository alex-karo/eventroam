import { assignedGroups, scopeGroups } from "../groups";
import { z } from "zod";
import { bindFixtureEvidence } from "./fixed-reader";
import { roleEvidenceTopics } from "../roles/contracts";
import { replyReferences } from "../roles/proposal-validation";
import { collectionOutputSchema } from "../roles/research/contracts";
import { generalOutputSchema } from "../roles/general/contracts";
import { ticketsOutputSchema } from "../roles/tickets/contracts";
import { classificationReplySchema } from "../roles/classification/contracts";
import { classificationEvidenceTopics } from "../roles/classification/evidence";
import { linksOutputSchema } from "../roles/links/contracts";
import { locationOutputSchema } from "../roles/location/contracts";
import { locationEvidenceTopics } from "../roles/location/input";
import { readerSelectionSchema } from "../roles/reader/contracts";
import { assignedSpecialists } from "../specialist-results";
import type { ResearchDependencies } from "../contracts";
import type { PipelineEvalCase } from "./fixtures";
import type { FrozenCorpus } from "../evidence/contracts";

export const roleHandoffSchema = z.strictObject({
  schemaVersion: z.literal(7),
  provenance: z.string().min(1),
  pages: z
    .array(
      z.strictObject({
        url: z.url(),
        sourceId: z.string().min(1),
        reader: readerSelectionSchema.optional(),
      }),
    )
    .min(1),
  collection: collectionOutputSchema,
  roles: z.strictObject({
    general: generalOutputSchema.optional(),
    tickets: ticketsOutputSchema.optional(),
    classification: classificationReplySchema.optional(),
    links: linksOutputSchema.optional(),
    location: locationOutputSchema.optional(),
  }),
});

const fixtureEvidenceTopics = {
  ...roleEvidenceTopics,
  location: locationEvidenceTopics,
};

/** Check fixed citations before the CLI starts any model calls. */
export function assertValidationFixture(item: PipelineEvalCase) {
  const fixture = item.roleHandoff;
  if (!fixture) {
    return;
  }
  const evidence = validationFixtureSources(item, fixture);
  assertValidationFixtureCitations(item, fixture, evidence);
}

function validationFixtureSources(
  item: PipelineEvalCase,
  fixture: z.infer<typeof roleHandoffSchema>,
) {
  const evidence = fixture.pages.flatMap((page, index) => {
    const source = item.sources.find(
      (source) => source.attemptedUrl === page.url,
    );
    if (!source || page.sourceId !== `s${index + 1}`) {
      throw new Error(`${item.id}: invalid fixed source ${page.url}`);
    }
    if (source.status !== "ok") {
      if (page.reader) {
        throw new Error(`${item.id}: failed source has Reader output`);
      }
      return [];
    }
    if (!page.reader) {
      throw new Error(
        `${item.id}: missing fixed Reader output for ${page.url}`,
      );
    }
    return bindFixtureEvidence(item.id, page.sourceId, source, page.reader);
  });
  const urls = fixture.pages.map((page) => page.url);
  const destinations = fixture.pages.map(
    (page) =>
      item.sources.find((source) => source.attemptedUrl === page.url)!.finalUrl,
  );
  const links = item.initial.event.links ?? [];
  const initial = (
    links.find((link) => link.kind === "official_site") ??
    links.find((link) => link.official) ??
    links[0]
  )?.url;
  if (
    new Set(urls).size !== urls.length ||
    new Set(destinations).size !== destinations.length ||
    (initial && urls[0] !== initial)
  ) {
    throw new Error(
      `${item.id}: fixed pages must start with the initial source`,
    );
  }
  return evidence;
}

function assertValidationFixtureCitations(
  item: PipelineEvalCase,
  fixture: z.infer<typeof roleHandoffSchema>,
  evidence: FrozenCorpus["evidence"],
) {
  const sources = new Set(fixture.pages.map((page) => page.sourceId));
  const general = fixture.roles.general;
  if (evidence.length && !general) {
    throw new Error(`${item.id}: missing fixed General input`);
  }
  const specialists =
    general?.decision === "targets"
      ? assignedSpecialists(assignedGroups(item.input.scope, general))
      : [];
  for (const finding of fixture.collection.checks) {
    if (finding.sourceIds.some((id) => !sources.has(id))) {
      throw new Error(`${item.id}: unknown fixed collection source`);
    }
  }
  for (const role of Object.keys(
    fixtureEvidenceTopics,
  ) as (keyof typeof fixtureEvidenceTopics)[]) {
    const reply = fixture.roles[role];
    if (role === "location" && !reply) {
      continue;
    }
    if (role !== "general" && specialists.includes(role) && !reply) {
      throw new Error(`${item.id}: missing fixed ${role} input`);
    }
    const topics: readonly string[] =
      role === "classification"
        ? classificationEvidenceTopics(scopeGroups(item.input.scope))
        : fixtureEvidenceTopics[role];
    const allowed = new Set(
      evidence
        .filter((item) => item.topics.some((topic) => topics.includes(topic)))
        .map((item) => item.id),
    );
    if (
      replyReferences(reply, "evidenceIds").some(
        (id) => typeof id !== "string" || !allowed.has(id),
      )
    ) {
      throw new Error(`${item.id}: unknown fixed ${role} citation`);
    }
  }
}

/** Replay Research and specialist replies for the role validators. */
export function validationFixtureRoles(
  item: PipelineEvalCase,
): ResearchDependencies["generateRoles"] {
  const fixture = item.roleHandoff;
  if (!fixture) {
    return undefined;
  }
  return {
    research: async (_role, _prompt, context) => {
      const tool = context.tools?.inspectPage;
      if (!tool || !("execute" in tool) || !tool.execute) {
        throw new Error("Fixed role handoff requires inspectPage");
      }
      for (const page of fixture.pages) {
        const result = await tool.execute(
          { url: page.url },
          { abortSignal: context.abortSignal },
        );
        if (
          !result ||
          typeof result !== "object" ||
          !("sourceId" in result) ||
          result.sourceId !== page.sourceId
        ) {
          throw new Error(`${item.id}: fixed source order changed`);
        }
      }
      return structuredClone(fixture.collection);
    },
    ...Object.fromEntries(
      (
        Object.keys(roleEvidenceTopics) as (keyof typeof roleEvidenceTopics)[]
      ).map((role) => [
        role,
        async () => {
          const output = fixture.roles[role];
          if (!output) {
            throw new Error(`${item.id}: unexpected ${role} execution`);
          }
          return structuredClone(output);
        },
      ]),
    ),
  };
}
