import { expect, it } from "vitest";
import { testDatabase } from "@/test/database";
import { testFixtures } from "@/test/fixtures";
import { fixtureTargets, set } from "@/test/ingestion";
import { proposalGroup } from "../../groups";
import { loadResearchContext } from "../../research/context";
import { resolveSavedEditions } from "../options";
import type { ProposalValidationContext } from "../proposal-validation";
import { maxClassificationTerms } from "./contracts";
import {
  materializeClassificationReply,
  resolveClassificationChange,
} from "./terms";
import {
  classificationSemanticRules,
  keepsClassificationChanges,
  retainedClassificationChange,
} from "./validate";

const group = proposalGroup("currentOrNextEdition.fields.classification")!;

function fixture() {
  const { client } = testDatabase();
  const f = testFixtures(client);
  const event = f.event();
  const edition = f.edition(event);
  const input = { mode: "refresh" as const, eventId: event.id, actor: "test" };
  function context(): ProposalValidationContext {
    const { terms, catalog, currentDate } = loadResearchContext(client, input);
    const targets = fixtureTargets(event.id);
    const savedEvent = catalog[0];
    return {
      input,
      currentDate,
      terms,
      targets,
      savedEvent,
      savedEditions: resolveSavedEditions(savedEvent, targets),
      corpus: { version: "fixture", sources: [], evidence: [] },
    };
  }
  return { ...f, edition, context };
}

it("keeps independent terms and restores disputed saved terms", () => {
  const f = fixture();
  const openAir = f.existingTerm("format", "openair");
  const oldGenre = f.term({ slug: "old-genre" });
  f.assignTerm(f.edition, openAir);
  f.assignTerm(f.edition, oldGenre);
  f.term({ slug: "new-genre" });
  f.term({ slug: "disputed-genre" });
  const ctx = f.context();
  const change = set({
    eventType: "festival",
    format: "indoor",
    topics: ["music"],
    genres: ["new-genre", "disputed-genre"],
  });
  const rules = classificationSemanticRules(group, change, ctx);
  expect(new Set(rules.map(({ id }) => id))).toEqual(
    new Set([
      "edition-terms.eventType.add.festival",
      "edition-terms.format.replace.indoor",
      "edition-terms.topics.add.music",
      "edition-terms.genres.add.new-genre",
      "edition-terms.genres.add.disputed-genre",
      "edition-terms.genres.remove.old-genre",
    ]),
  );
  expect(
    rules.find(({ id }) => id === "edition-terms.format.replace.indoor")
      ?.correction,
  ).toContain('from "openair" to "indoor"');

  const failed = new Set([
    "edition-terms.format.replace.indoor",
    "edition-terms.genres.add.disputed-genre",
    "edition-terms.genres.remove.old-genre",
  ]);
  const retained = retainedClassificationChange(group, change, failed, ctx)!;
  expect(retained.value).toEqual({
    eventType: "festival",
    topics: ["music"],
    genres: ["old-genre", "new-genre"],
  });
  expect(retained.evidenceIds).toEqual(change.evidenceIds);
  expect(
    resolveClassificationChange(
      retained,
      ctx.savedEditions?.currentOrNextEdition,
      ctx.terms,
    ).value,
  ).toContain(openAir.id);
  expect(keepsClassificationChanges(group, retained, change, ctx)).toBe(true);
  expect(
    keepsClassificationChanges(
      group,
      retained,
      set({ eventType: "festival" }),
      ctx,
    ),
  ).toBe(false);
  const withRemoval = retainedClassificationChange(
    group,
    change,
    new Set([...failed].filter((id) => !id.includes("remove"))),
    ctx,
  );
  expect(
    keepsClassificationChanges(
      group,
      withRemoval,
      set({ ...change.value, genres: ["old-genre", "new-genre"] }),
      ctx,
    ),
  ).toBe(false);
  expect(
    retainedClassificationChange(
      group,
      change,
      new Set([...failed, "custom-instruction"]),
      ctx,
    ),
  ).toBeUndefined();
});

it("checks a descendant without asking to remove the ancestor that it represents", () => {
  const f = fixture();
  const parent = f.term({ slug: "parent-genre" });
  const child = f.term({ slug: "child-genre", parentId: parent.id });
  f.assignTerm(f.edition, parent);
  const ctx = f.context();
  const change = set({ topics: ["music"], genres: [parent.slug, child.slug] });
  expect(
    classificationSemanticRules(group, change, ctx).map(({ id }) => id),
  ).toEqual([
    "edition-terms.topics.add.music",
    "edition-terms.genres.add.child-genre",
  ]);
  const withoutChild = retainedClassificationChange(
    group,
    change,
    new Set(["edition-terms.genres.add.child-genre"]),
    ctx,
  )!;
  expect(withoutChild.value).toEqual({ topics: ["music"] });
  const withoutMusic = retainedClassificationChange(
    group,
    change,
    new Set(["edition-terms.topics.add.music"]),
    ctx,
  )!;
  expect(withoutMusic.value).toEqual({ genres: [child.slug] });
});

it("preserves supported changes when restoring a saved term fills the selection", () => {
  const f = fixture();
  f.assignTerm(f.edition, f.existingTerm("format", "openair"));
  const genres = Array.from({ length: maxClassificationTerms - 1 }, () =>
    f.term(),
  );
  genres.forEach((genre) => f.assignTerm(f.edition, genre));
  const [disputedRemoval, ...keptGenres] = genres;
  const addition = f.term();
  const ctx = f.context();
  const change = set({
    format: "indoor",
    genres: [...keptGenres, addition].map(({ slug }) => slug),
  });
  const retained = retainedClassificationChange(
    group,
    change,
    new Set([`edition-terms.genres.remove.${disputedRemoval.slug}`]),
    ctx,
  )!;
  expect(retained.value).toEqual({ format: "indoor" });
  expect(
    resolveClassificationChange(
      retained,
      ctx.savedEditions?.currentOrNextEdition,
      ctx.terms,
    ).value,
  ).toHaveLength(maxClassificationTerms);
});

it("preserves a keep action without resolving or replacing saved terms", () => {
  const ctx = fixture().context();
  const classification = {
    action: "keep" as const,
    finding: "verified" as const,
    reason: "The evidence supports keeping the saved classification.",
    evidenceIds: [],
  };
  const reply = {
    previousEdition: null,
    currentOrNextEdition: { classification },
    unresolved: [],
  };
  expect(
    materializeClassificationReply(reply, ctx.savedEditions!, ctx.terms),
  ).toEqual(reply);
  expect(
    retainedClassificationChange(group, classification, new Set(), ctx),
  ).toBeUndefined();
});
