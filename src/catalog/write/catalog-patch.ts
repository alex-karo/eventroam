import { randomUUID } from "node:crypto";
import { SqliteError, type Database } from "better-sqlite3";
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { normalizeCatalogUrl } from "@/catalog/domain/urls";
import type {
  PatchDetails,
  PatchFieldsTarget,
  PatchLinksTarget,
  PatchPublication,
  PatchResult,
  PatchTarget,
  PatchTargetError,
} from "@/catalog/operations/catalog-patch";
import type {
  CatalogOperation,
  CatalogOperationMeta,
} from "@/catalog/operations/operation";
import { editions, events, externalLinks } from "@/db/schema";
import {
  applyCatalogOperation,
  normalizedPriceDetails,
  readCatalogItemChanges,
} from "./apply-operation";
import { catalogEditFailure } from "./direct-edit";

type PatchOperation = Exclude<
  CatalogOperation,
  { kind: "createEvent" | "createEdition" }
>;
type PatchStep<Operation = PatchOperation> = Operation extends PatchOperation
  ? Omit<Operation, keyof CatalogOperationMeta | "expectedVersion">
  : never;

type ExternalLink = typeof externalLinks.$inferSelect;
type LinkValue = Pick<ExternalLink, "kind" | "url" | "official" | "label">;

class PatchError extends Error {
  constructor(
    readonly code: PatchTargetError["code"],
    message: string,
  ) {
    super(message);
  }
}

function applyTarget(
  client: Database,
  { kind, id, expectedVersion }: PatchTarget,
  edit: (version: number) => PatchDetails & { changed: boolean },
): PatchResult {
  try {
    return client
      .transaction((): PatchResult => {
        const table = kind === "event" ? events : editions;
        const row = drizzle(client)
          .select({ version: table.version })
          .from(table)
          .where(eq(table.id, id))
          .get();
        if (!row) {
          throw new PatchError(
            "target_not_found",
            "Check the target kind and ID",
          );
        }
        if (expectedVersion !== undefined && expectedVersion !== row.version) {
          throw new PatchError(
            "stale_version",
            "Read the current version before editing",
          );
        }
        const { changed, ...details } = edit(row.version);
        return {
          kind,
          id,
          status: changed ? "changed" : "unchanged",
          ...details,
        };
      })
      .immediate();
  } catch (error) {
    const sqlite =
      error instanceof SqliteError ||
      (error instanceof Error && error.cause instanceof SqliteError);
    const failureCode = sqlite ? "write_failed" : "invalid_change";
    return {
      kind,
      id,
      status: "failed",
      error: {
        code: error instanceof PatchError ? error.code : failureCode,
        message: catalogEditFailure(error).slice(0, 300),
      },
    };
  }
}

function patchMeta(expectedVersion: number) {
  return {
    expectedVersion,
    operationKey: randomUUID(),
    actor: "catalog-mcp",
  };
}

function fieldSteps(target: PatchFieldsTarget): PatchStep[] {
  const { id } = target;
  if (target.kind === "event") {
    return [{ kind: "updateEvent", id, data: target.set }];
  }
  const { price, termIds, ...data } = target.set;
  const steps: PatchStep[] = [];
  if (Object.keys(data).length) {
    steps.push({ kind: "updateEdition", id, data });
  }
  if (price) {
    if (
      normalizedPriceDetails(price.priceDetails).length !==
      price.priceDetails.length
    ) {
      throw new PatchError("invalid_change", "Use distinct price details");
    }
    steps.push({ kind: "replacePriceBlock", id, ...price });
  }
  if (termIds) {
    steps.push({ kind: "replaceTerms", id, termIds });
  }
  return steps;
}

function inputFieldName(field: string) {
  if (field.startsWith("price_")) {
    return "price";
  }
  if (field === "terms") {
    return "termIds";
  }
  return field.replace(/_([a-z])/g, (_, letter: string) =>
    letter.toUpperCase(),
  );
}

export function patchFields(client: Database, targets: PatchFieldsTarget[]) {
  return targets.map((target) =>
    applyTarget(client, target, (version) => {
      let expectedVersion = version;
      const operations = fieldSteps(target).map((step) => {
        const operation = { ...step, ...patchMeta(expectedVersion) };
        expectedVersion = applyCatalogOperation(client, operation).version;
        return operation;
      });
      const changes = readCatalogItemChanges(client, operations);
      const changedFields = [
        ...new Set(
          changes.flatMap(({ changedFields }) =>
            changedFields.map(({ field }) => inputFieldName(field)),
          ),
        ),
      ];
      return { changed: changedFields.length > 0, changedFields };
    }),
  );
}

function ownedLinks(client: Database, { kind, id }: PatchTarget) {
  const ownerId =
    kind === "event" ? externalLinks.eventId : externalLinks.editionId;
  return drizzle(client)
    .select()
    .from(externalLinks)
    .where(eq(ownerId, id))
    .all();
}

function linkKey({ kind, url }: LinkValue) {
  return `${kind}:${normalizeCatalogUrl(url)}`;
}

function checkLinkOwners(
  client: Database,
  current: Map<string, ExternalLink>,
  target: PatchLinksTarget,
) {
  const ids = [
    ...(target.remove ?? []),
    ...(target.update?.map(({ id }) => id) ?? []),
  ];
  const missing = ids.filter((id) => !current.has(id));
  if (!missing.length) {
    return;
  }
  const foreign = drizzle(client)
    .select({ id: externalLinks.id })
    .from(externalLinks)
    .where(inArray(externalLinks.id, missing))
    .get();
  if (foreign) {
    throw new PatchError(
      "link_wrong_owner",
      `Link ${foreign.id} belongs to another record`,
    );
  }
}

function planLinks(client: Database, target: PatchLinksTarget) {
  const current = new Map(
    ownedLinks(client, target).map((link) => [link.id, link]),
  );
  checkLinkOwners(client, current, target);
  const removed: string[] = [];
  const removedKeys = new Set<string>();
  for (const id of target.remove ?? []) {
    const link = current.get(id);
    if (!link) {
      continue;
    }
    removed.push(id);
    removedKeys.add(linkKey(link));
    current.delete(id);
  }
  const updates = (target.update ?? []).map(({ id, set }) => {
    const link = current.get(id);
    if (!link) {
      throw new PatchError(
        "link_not_found",
        `Link ${id} is missing. Look up the current link ID`,
      );
    }
    const next = { ...link, ...set };
    current.set(id, next);
    const key = linkKey(next);
    if (removedKeys.has(key)) {
      throw new PatchError(
        "link_conflict",
        "An updated link would replace a link marked for removal",
      );
    }
    return { previousId: id, key };
  });
  const desired = new Map<string, LinkValue>(
    [...current.values()].map((link) => [linkKey(link), link]),
  );
  if (desired.size !== current.size) {
    throw new PatchError(
      "link_conflict",
      "Two links would have the same kind and URL",
    );
  }
  const additions = addLinks(target.add ?? [], desired, removedKeys);
  return { desired, additions, updates, removed };
}

function addLinks(
  add: NonNullable<PatchLinksTarget["add"]>,
  desired: Map<string, LinkValue>,
  removedKeys: Set<string>,
) {
  const keys = new Set<string>();
  for (const { kind, url, official, label = null } of add) {
    const link = { kind, url, official, label };
    const key = linkKey(link);
    const saved = desired.get(key);
    if (
      keys.has(key) ||
      removedKeys.has(key) ||
      (saved && (saved.official !== official || saved.label !== label))
    ) {
      throw new PatchError(
        "link_conflict",
        "Use one action per link kind and URL. Use update to change a saved link",
      );
    }
    keys.add(key);
    desired.set(key, link);
  }
  return [...keys];
}

function linkValues({ kind, url, official, label }: LinkValue): LinkValue {
  return { kind, url, official, label };
}

export function patchLinks(client: Database, targets: PatchLinksTarget[]) {
  return targets.map((target) =>
    applyTarget(client, target, (version) => {
      const { desired, additions, updates, removed } = planLinks(
        client,
        target,
      );
      const { changed } = applyCatalogOperation(client, {
        kind: "replaceLinks",
        owner: { type: target.kind, id: target.id },
        links: [...desired.values()].map(linkValues),
        ...patchMeta(version),
      });
      const links =
        additions.length || updates.length ? ownedLinks(client, target) : [];
      const saved = new Map(links.map((link) => [linkKey(link), link]));
      const savedLink = (key: string) => {
        const link = saved.get(key);
        if (!link) {
          throw new PatchError(
            "write_failed",
            "A saved link could not be read",
          );
        }
        return link;
      };
      return {
        changed,
        links: {
          add: additions.map((key) => {
            const { id, kind, url } = savedLink(key);
            return { id, kind, url };
          }),
          update: updates.map(({ previousId, key }) => ({
            id: savedLink(key).id,
            previousId,
          })),
          removed,
        },
      };
    }),
  );
}

export function patchPublication(
  client: Database,
  { action, targets }: PatchPublication,
) {
  const operationKinds = {
    publish: { edition: "publishEdition", event: "publishEvent" },
    withdraw: { edition: "withdrawEdition", event: "withdrawEvent" },
  } as const;
  const ordered = targets.map((target, index) => ({ target, index }));
  if (action === "publish") {
    const priority = { edition: 0, event: 1 };
    ordered.sort((a, b) => priority[a.target.kind] - priority[b.target.kind]);
  }
  const results: PatchResult[] = [];
  for (const { target, index } of ordered) {
    results[index] = applyTarget(client, target, (version) => {
      const { changed } = applyCatalogOperation(client, {
        kind: operationKinds[action][target.kind],
        id: target.id,
        ...patchMeta(version),
      });
      return {
        changed,
        publicationState: action === "publish" ? "published" : "withdrawn",
      };
    });
  }
  return results;
}
