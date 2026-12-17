import { expect, it } from "vitest";
import { testDatabase } from "@/test/database";
import { fixtureTargets, keep } from "@/test/ingestion";
import { testFixtures } from "@/test/fixtures";
import { loadResearchContext } from "../../research/context";
import { bindEvidence } from "../../evidence/contracts";
import { createResearchBudget } from "../../runtime/budget";
import { runGeneral } from "./agent";
import type { RoleOptions } from "../options";

it.each(["add", "full", "current"] as const)(
  "keeps General identity and saved facts without other role instructions (%s)",
  async (mode) => {
    const db = testDatabase();
    const fixtures = testFixtures(db.client);
    const event = fixtures.event({
      aliases: ["Other festival name"],
      description: "Saved description",
    });
    const edition = fixtures.edition(event, {
      editionKey: "import-next",
      sizeEstimate: 12000,
      timeZone: "Europe/Lisbon",
    });
    fixtures.link(
      { event },
      { kind: "official_site", official: true, url: "https://example.org/" },
    );
    const input =
      mode === "add"
        ? { mode: "add" as const, input: event.canonicalName, actor: "test" }
        : {
            mode: "refresh" as const,
            scope: mode,
            eventId: event.id,
            actor: "test",
          };
    const context = loadResearchContext(
      db.client,
      input,
      "2026-11-01T00:00:00Z",
    );
    const original = JSON.stringify(context);
    const budget = createResearchBudget();
    const options: RoleOptions = {
      input,
      context,
      corpus: {
        version: "fixture",
        sources: [
          {
            id: "s1",
            attemptedUrl: "https://example.org/",
            finalUrl: "https://example.org/",
            retrievedAt: context.currentDate,
            method: "http",
            status: "ok",
            processing: "complete",
            limitations: [],
          },
        ],
        evidence: bindEvidence(
          "s1",
          "The festival takes place in Ireland.",
          {
            limitations: [],
            evidence: [
              {
                quote: "The festival takes place in Ireland.",
                topics: ["location"],
              },
            ],
          },
          "https://example.org/",
        ).evidence,
      },
      budget,
      config: { apiKey: "fixture", model: "fixture", limits: budget.limits },
      signal: new AbortController().signal,
      deps: {
        client: db.client,
        generateRole: async (_role, prompt) => {
          const data = JSON.parse(prompt);
          expect(Object.keys(data.assignment).sort()).toEqual([
            "currentDate",
            "fields",
            "identityContext",
            "identityTask",
            "permissions",
          ]);
          expect(data.corpus.evidence).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                quote: "The festival takes place in Ireland.",
                topics: ["location"],
              }),
            ]),
          );
          expect(data.assignment.permissions.eventFields).toBe(
            mode !== "current",
          );
          expect(data.assignedChecks).toEqual(
            mode === "current"
              ? ["identity", "currentAnnouncement"]
              : ["identity", "currentAnnouncement", "previousCompletedEdition"],
          );
          expect(data).not.toHaveProperty("candidates");
          expect(data.assignment.identityContext).not.toHaveProperty(
            "knownNames",
          );
          if (mode === "add") {
            expect(data).not.toHaveProperty("savedEvent");
          } else {
            expect(data.savedEvent).not.toHaveProperty("description");
            expect(data.savedEvent).toMatchObject({
              id: event.id,
              version: event.version,
              aliases: event.aliases,
              links: [{ kind: "official_site", url: "https://example.org/" }],
            });
            expect(data.savedEvent.editions[0]).toMatchObject({
              id: edition.id,
              eventId: event.id,
              editionKey: "import-next",
              sizeEstimate: 12000,
              countryCode: edition.countryCode,
              dateState: edition.dateState,
              timeZone: "Europe/Lisbon",
            });
            for (const field of [
              "priceDetails",
              "priceMinMinor",
              "terms",
              "latitude",
              "longitude",
              "createdAt",
              "updatedAt",
            ]) {
              expect(data.savedEvent.editions[0]).not.toHaveProperty(field);
            }
          }
          if (mode === "current") {
            const answer = fixtureTargets(event.id, "current");
            answer.currentOrNextEdition!.fields.dates = {
              ...keep("Two announcements give different dates.", [
                data.corpus.evidence[0].id,
              ]),
              finding: "unfinished",
            };
            return answer;
          }
          return {
            decision: "uncertain",
            reason: "No source evidence supplied",
            unresolved: [],
          };
        },
      },
    };
    const execution = await runGeneral(options);
    expect(execution.status).toBe("success");
    if (mode === "current") {
      expect(execution.output).toMatchObject({
        currentOrNextEdition: {
          fields: {
            dates: { action: "keep", finding: "unfinished" },
          },
        },
      });
    }
    expect(JSON.stringify(context)).toBe(original);
  },
);
