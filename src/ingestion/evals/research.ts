import type { z } from "zod";
import type { generalFieldsSchema } from "../roles/general/contracts";
import type { ClassificationOutput } from "../roles/classification/contracts";
import type { GeneralOutput } from "../roles/general/contracts";
import type { LocationOutput } from "../roles/location/contracts";
import type { CatalogResearchResult } from "../contracts";
import type { PipelineEvalCase } from "./fixtures";
import { check, contains } from "./checks";

type ActionValue<T> = T extends { action: "set"; value: infer V }
  ? { value: V }
  : T extends { action: "clear" }
    ? { value: null }
    : never;
type GeneralFields = z.infer<typeof generalFieldsSchema>;
type EvalEdition = { key: string } & {
  [K in keyof GeneralFields]?: ActionValue<NonNullable<GeneralFields[K]>>;
} & {
  classification?: { value: string[] };
  tickets?: { value: unknown };
  venueName?: { value: string | null };
  venueAddress?: { value: string | null };
  locality?: { value: string | null };
  administrativeArea?: { value: string | null };
  countryCode?: { value: string | null };
  coordinates?: {
    value: { latitude: number; longitude: number; precision: string } | null;
  };
};
type EvalFacts = {
  links: { website?: string; socials: Record<string, string> };
  description?: { value: string | null };
  shortDescription?: { value: string | null };
  previousEdition: EvalEdition | null;
  currentOrNextEdition: EvalEdition | null;
};

function generalResult(report: CatalogResearchResult) {
  const response = report.modelResponse?.object as
    { result?: GeneralOutput } | GeneralOutput | undefined;
  return response && "result" in response
    ? response.result
    : (response as GeneralOutput | undefined);
}

export function researchContext(
  item: PipelineEvalCase,
  report: CatalogResearchResult,
) {
  // General selects Editions. Classification supplies the proposed festival text.
  const raw = generalResult(report);
  let data: EvalFacts | null = null;
  if (raw?.decision === "targets") {
    const fact = (action: unknown) => {
      if (!action || typeof action !== "object" || !("action" in action)) {
        return undefined;
      }
      if (action.action === "set") {
        return {
          value: (action as unknown as { value: unknown }).value,
        };
      }
      if (action.action === "clear") {
        return { value: null };
      }
      return undefined;
    };
    const edition = (
      slot: "previousEdition" | "currentOrNextEdition",
    ): EvalEdition | null => {
      const target = raw[slot];
      if (!target) {
        return null;
      }
      const fields = Object.fromEntries(
        Object.entries(target.fields).flatMap(([key, value]) => {
          const finding = fact(value);
          return finding ? [[key, finding]] : [];
        }),
      );
      const creation = report.operations.find(
        (op) =>
          op.kind === "createEdition" &&
          op.data.editionKey === target.editionKey,
      );
      const saved = item.initial.event.editions.find(
        (edition) => edition.editionKey === target.editionKey,
      );
      const id = creation?.tempKey ? `$${creation.tempKey}` : saved?.id;
      const operations = report.operations.filter(
        (op) => "id" in op && op.id === id,
      );
      const terms = operations.find((op) => op.kind === "replaceTerms");
      if (terms?.kind === "replaceTerms") {
        fields.classification = {
          value: terms.termIds,
        };
      }
      const prices = operations.find((op) => op.kind === "replacePriceBlock");
      if (prices?.kind === "replacePriceBlock") {
        fields.tickets = {
          value: { variants: prices.priceDetails, basePrice: prices.basePrice },
        };
      }
      const location = report.locationResponse?.object as
        LocationOutput | undefined;
      if (location?.decision?.status === "ready") {
        for (const [key, value] of Object.entries(
          location.decision[slot]?.fields ?? {},
        )) {
          const finding = fact(value);
          if (finding) {
            fields[key] = finding;
          }
        }
      }
      return {
        key: target.editionKey,
        ...fields,
      };
    };
    const eventLinks = report.operations.find(
      (op) => op.kind === "replaceLinks" && op.owner.type === "event",
    );
    const links = eventLinks?.kind === "replaceLinks" ? eventLinks.links : [];
    const classification = report.classificationResponse?.object as
      | Pick<ClassificationOutput, "description" | "shortDescription">
      | undefined;
    data = {
      description: fact(
        classification?.description,
      ) as EvalFacts["description"],
      shortDescription: fact(
        classification?.shortDescription,
      ) as EvalFacts["shortDescription"],
      links: {
        website: links.find((link) => link.kind === "official_site")?.url,
        socials: Object.fromEntries(
          links
            .filter(
              (link) =>
                link.kind !== "official_site" && link.kind !== "ticketing",
            )
            .map((link) => [link.kind, link.url]),
        ),
      },
      previousEdition: edition("previousEdition"),
      currentOrNextEdition: edition("currentOrNextEdition"),
    };
  }
  return { item, report, data };
}

export type ResearchContext = ReturnType<typeof researchContext>;

export function researchDidNotFail(report: CatalogResearchResult) {
  return [
    check(
      "research.outcome",
      report.outcome !== "failed",
      "Catalog outcome must not be failed",
    ),
    check(
      "research.status",
      report.researchStatus !== "failed",
      "Research status must not be failed",
    ),
  ];
}

export function researchStatus(
  { report, data }: ResearchContext,
  status: "success" | "partial",
) {
  return check(
    "research.status",
    report.outcome !== "failed" &&
      report.researchStatus === status &&
      data !== null,
    `researchStatus=${status} with non-failed catalog outcome`,
  );
}

export function editionSlots(
  { data, report }: ResearchContext,
  previous: string | null,
  next: string | null,
) {
  const { previousEdition, currentOrNextEdition } = report.scopeResults.targets;
  return [
    check(
      "research.previousEdition",
      data !== null &&
        (previousEdition.status === "resolved"
          ? previousEdition.editionKey
          : null) === previous,
      `previousEdition=${previous}`,
    ),
    check(
      "research.currentOrNextEdition",
      data !== null &&
        (currentOrNextEdition.status === "resolved"
          ? currentOrNextEdition.editionKey
          : null) === next,
      `currentOrNextEdition=${next}`,
    ),
  ];
}

export function editionByKey(data: ResearchContext["data"], key: string) {
  return [data?.previousEdition, data?.currentOrNextEdition].find(
    (edition) => edition?.key === key,
  );
}

/** Use the validated target and planned dates. The first reply can be stale. */
export function selectedEditionDates(
  { item, report }: ResearchContext,
  key: string,
) {
  if (
    !Object.values(report.scopeResults.targets).some(
      (target) => target.status === "resolved" && target.editionKey === key,
    )
  ) {
    return undefined;
  }
  const saved = item.initial.event.editions.find(
    (edition) => edition.editionKey === key,
  );
  const operation = report.operations.find(
    (op) =>
      (op.kind === "createEdition" && op.data.editionKey === key) ||
      (op.kind === "updateEdition" && op.id === saved?.id),
  );
  const planned =
    operation?.kind === "createEdition" || operation?.kind === "updateEdition"
      ? operation.data
      : undefined;
  const startsOn =
    planned?.startsOn === undefined ? saved?.startsOn : planned.startsOn;
  const endsOn = planned?.endsOn === undefined ? saved?.endsOn : planned.endsOn;
  if (planned?.startsOn === null && planned.endsOn === null) {
    return { value: null };
  }
  return startsOn && endsOn
    ? {
        value: {
          startsOn,
          endsOn,
          state: planned?.dateState ?? saved?.dateState ?? "confirmed",
        },
      }
    : undefined;
}

/** Resolve a selected year; required mutations still use catalogChanges. */
export function selectedEditionYear(context: ResearchContext, key: string) {
  const selected = editionByKey(context.data, key);
  if (!selected) {
    return undefined;
  }
  if (selected.year !== undefined) {
    return selected.year;
  }
  const saved = context.item.initial.event.editions.find(
    (edition) => edition.editionKey === key,
  );
  return saved?.editionYear != null ? { value: saved.editionYear } : undefined;
}

export function editionByYear(data: ResearchContext["data"], year: number) {
  return [data?.previousEdition, data?.currentOrNextEdition].find(
    (edition) => edition?.year?.value === year,
  );
}

export function returned(
  path: string,
  fact: { value: unknown } | undefined,
  expected: unknown,
) {
  return check(
    path,
    fact !== undefined && contains(fact.value, expected),
    `Expected ${JSON.stringify(expected)}`,
  );
}

/** Current scope omits both descriptions and official Event links. */
export function omittedEventFields(data: ResearchContext["data"]) {
  return [
    ["description", data?.description],
    ["shortDescription", data?.shortDescription],
    ["links.website", data?.links?.website],
    ["links.socials.instagram", data?.links?.socials?.instagram],
    ["links.socials.facebook", data?.links?.socials?.facebook],
    ["links.socials.youtube", data?.links?.socials?.youtube],
    ["links.socials.tiktok", data?.links?.socials?.tiktok],
    ["links.socials.x", data?.links?.socials?.x],
    ["links.socials.other", data?.links?.socials?.other],
  ].map(([field, value]) =>
    check(
      `research.event.${field}`,
      data !== null && value == null,
      `Omitted event.${field}`,
    ),
  );
}

export function oneNewEdition({ item, data }: ResearchContext, year: number) {
  const savedKeys = new Set(
    item.initial.event.editions.map((edition) => edition.editionKey),
  );
  const created = [data?.previousEdition, data?.currentOrNextEdition].filter(
    (edition) => edition != null && !savedKeys.has(edition.key),
  );
  return check(
    "research.newEditionYear",
    created.length === 1 && created[0]?.year?.value === year,
    `One new Edition for year=${year}`,
  );
}

/** Shared conditions for a deliberate Research refusal, not a technical failure. */
export function refusedResearch(
  report: CatalogResearchResult,
  status: "failed" | "partial" = "failed",
) {
  const candidate = generalResult(report);
  const rejectedIdentity =
    report.errors.some(
      ({ code, stage, field }) =>
        code === "invalid_plan" &&
        stage === "validation" &&
        field === "identity",
    ) &&
    report.unresolved.some(({ field }) => field === "identity") &&
    Object.values(report.scopeResults.targets).every(
      ({ status }) => status !== "resolved",
    );
  return [
    check(
      "research.status",
      report.researchStatus === status,
      `Expected researchStatus=${status}`,
    ),
    check(
      "research.outcome",
      report.outcome === "failed",
      "Expected catalog outcome=failed",
    ),
    check(
      "research.candidate",
      rejectedIdentity ||
        candidate == null ||
        (typeof candidate === "object" &&
          "decision" in candidate &&
          candidate.decision === "uncertain"),
      "No supported General targets",
    ),
    check(
      "research.operations",
      report.operations.length === 0,
      "Expected no operations",
    ),
    check(
      "research.receipts",
      report.receipts.length === 0,
      "Expected no receipts",
    ),
    check(
      "research.changes",
      report.changes.length === 0,
      "Expected no catalog changes",
    ),
    check(
      "research.references",
      Object.keys(report.references).length === 0,
      "Expected no references",
    ),
    check(
      "research.sources",
      report.sources.length > 0,
      "Expected at least one inspected source",
    ),
    check(
      "research.errors",
      !report.errors.some((error) =>
        [
          "model_failed",
          "invalid_candidate",
          "write_failed",
          "limit_reached",
        ].includes(error.code),
      ),
      "Expected refusal without model, candidate, write, or limit errors",
    ),
  ];
}

export function unavailableSources(report: CatalogResearchResult) {
  const unavailable = new Set(
    report.sources
      .filter((source) => ["failed", "unsupported"].includes(source.outcome))
      .map((source) => source.attemptedUrl),
  );
  return [
    check(
      "research.sources.unavailable",
      report.sources.every((source) =>
        ["failed", "unsupported"].includes(source.outcome),
      ),
      "Expected all inspected sources to be unavailable",
    ),
    check(
      "research.sourceError",
      report.errors.some(
        (error) =>
          error.stage === "source" &&
          [
            "source_blocked",
            "source_unavailable",
            "source_unsupported",
          ].includes(error.code) &&
          Boolean(error.url && unavailable.has(error.url)) &&
          error.message.trim().length > 0,
      ),
      "Expected a source-failure diagnosis for an unavailable inspected URL",
    ),
  ];
}
