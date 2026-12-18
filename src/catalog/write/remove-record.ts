import { createHash, randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { and, asc, eq, inArray, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import {
  catalogChanges,
  editions,
  events,
  externalLinks,
  editionTerms,
  urlAliases,
} from "@/db/schema";
import {
  routableEditionIds,
  type RecordTarget,
} from "@/catalog/read/management";
import { jobWorkflowInput, type IngestionJob } from "@/ingestion/jobs/store";
import { editionRow, eventRow } from "./apply-operation";

const previewLimit = 60 * 1024;

function removalSummary(client: Database.Database, target: RecordTarget) {
  const db = drizzle(client);
  const selected =
    target.kind === "edition" ? editionRow(client, target.id) : undefined;
  const event = eventRow(client, selected?.eventId ?? target.id);
  const children = db
    .select()
    .from(editions)
    .where(eq(editions.eventId, event.id))
    .orderBy(asc(editions.id))
    .all();
  const visible = routableEditionIds(client, event);
  const deleting = children.filter(
    (child) => !selected || child.id === selected.id,
  );
  const ids = deleting.map(({ id }) => id);
  const eventRemoved = target.kind === "event";
  const eventVisibleAfter =
    !eventRemoved &&
    children.some(({ id }) => visible.has(id) && !ids.includes(id));
  const ownLinkCount = client
    .prepare("SELECT count(*) FROM external_links WHERE event_id=?")
    .pluck()
    .get(event.id) as number;
  const editionLinkCount = client
    .prepare("SELECT count(*) FROM external_links WHERE edition_id=?")
    .pluck();
  const termCount = client
    .prepare("SELECT count(*) FROM edition_terms WHERE edition_id=?")
    .pluck();
  const editionState = ({
    id,
    version,
    editionKey,
    displayName,
    editionYear,
    startsOn,
    endsOn,
    scheduleStatus,
    publicationState,
  }: typeof editions.$inferSelect) => ({
    id,
    version,
    editionKey,
    displayName,
    editionYear,
    startsOn,
    endsOn,
    scheduleStatus,
    publicationState,
    public: visible.has(id),
  });
  const paths = db
    .select({
      scope: urlAliases.scope,
      path: urlAliases.path,
      editionId: urlAliases.editionId,
    })
    .from(urlAliases)
    .where(eq(urlAliases.eventId, event.id))
    .orderBy(asc(urlAliases.scope), asc(urlAliases.path))
    .all()
    .filter(
      (alias) =>
        eventRemoved ||
        (alias.editionId ? ids.includes(alias.editionId) : !eventVisibleAfter),
    )
    .map((alias) => ({
      ...alias,
      currentlyVisible:
        alias.scope === event.homeScope &&
        (alias.editionId ? visible.has(alias.editionId) : visible.size > 0),
      visibleAfter: false,
    }));
  return {
    target: { kind: target.kind, id: target.id },
    event: {
      id: event.id,
      version: event.version,
      slug: event.slug,
      canonicalName: event.canonicalName,
      homeScope: event.homeScope,
      publicationState: event.publicationState,
      removed: eventRemoved,
      publicBefore: visible.size > 0,
      publicAfter: eventVisibleAfter,
      linksToDelete: eventRemoved ? ownLinkCount : 0,
    },
    editionsToDelete: deleting.map((edition) => ({
      ...editionState(edition),
      linksToDelete: editionLinkCount.get(edition.id) as number,
      termAssignmentsToDelete: termCount.get(edition.id) as number,
    })),
    remainingEditions: children
      .filter((child) => !ids.includes(child.id))
      .map(editionState),
    affectedPublicPaths: paths,
  };
}

function preview(client: Database.Database, target: RecordTarget) {
  const summary = removalSummary(client, target);
  const json = JSON.stringify(summary);
  if (Buffer.byteLength(json) > previewLimit) {
    throw new Error("Complete removal preview exceeds the output limit");
  }
  const previewDigest = createHash("sha256").update(json).digest("hex");
  return { ...summary, previewDigest };
}

export function previewRemoveCatalogRecord(
  client: Database.Database,
  target: RecordTarget,
) {
  return client.transaction(() => preview(client, target))();
}

function checkRefreshJobs(client: Database.Database, eventId: string) {
  const active = client
    .prepare(
      "SELECT * FROM ingestion_jobs WHERE mode='refresh' AND status IN ('pending','running')",
    )
    .all() as IngestionJob[];
  for (const job of active) {
    let input;
    try {
      input = jobWorkflowInput(job);
    } catch {
      throw new Error(`Active refresh job ${job.id} has an unreadable request`);
    }
    if (input.mode === "refresh" && input.input.eventId === eventId) {
      throw new Error(`Active refresh job ${job.id} blocks removal`);
    }
  }
}

function removalReceipt(
  client: Database.Database,
  target: RecordTarget,
  operationKey: string,
) {
  const rows = drizzle(client)
    .select()
    .from(catalogChanges)
    .where(eq(catalogChanges.operationKey, operationKey))
    .orderBy(asc(catalogChanges.editionId), asc(catalogChanges.eventId))
    .all();
  if (!rows.length) {
    return undefined;
  }
  const subject = rows.find(
    (row) =>
      row.actor === "catalog-mcp" &&
      row.changedFields.some(
        (change) =>
          change.field === "deleted" &&
          change.newValue === true &&
          JSON.stringify(change.oldValue) ===
            JSON.stringify({ kind: target.kind, id: target.id }),
      ) &&
      (target.kind === "event"
        ? row.eventId === target.id
        : row.editionId === target.id),
  );
  if (!subject) {
    throw new Error("Removal digest belongs to another target");
  }
  return {
    target,
    operationKey,
    removedAt: subject.changedAt,
    deletedEventId: target.kind === "event" ? target.id : null,
    deletedEditionIds: rows.flatMap((row) =>
      row.editionId ? [row.editionId] : [],
    ),
    changes: rows.map((row) => ({
      id: row.id,
      subjectId: row.editionId ?? row.eventId,
      subjectVersion: row.subjectVersion,
    })),
  };
}

export function removeCatalogRecord(
  client: Database.Database,
  { target, previewDigest }: { target: RecordTarget; previewDigest: string },
) {
  return client
    .transaction(() => {
      const operationKey = `remove:v1:${previewDigest}`;
      const receipt = removalReceipt(client, target, operationKey);
      if (receipt) {
        return receipt;
      }
      const current = preview(client, target);
      if (current.previewDigest !== previewDigest) {
        throw new Error("Removal preview is stale. Read a new preview");
      }
      checkRefreshJobs(client, current.event.id);
      const db = drizzle(client);
      const ids = current.editionsToDelete.map(({ id }) => id);
      const affected = inArray(externalLinks.editionId, ids);
      db.delete(externalLinks)
        .where(
          current.event.removed
            ? or(eq(externalLinks.eventId, current.event.id), affected)
            : affected,
        )
        .run();
      db.delete(editionTerms).where(inArray(editionTerms.editionId, ids)).run();
      db.delete(editions)
        .where(
          and(
            eq(editions.eventId, current.event.id),
            inArray(editions.id, ids),
          ),
        )
        .run();
      if (current.event.removed) {
        db.delete(events).where(eq(events.id, current.event.id)).run();
      }
      const now = new Date().toISOString();
      const subjects = [
        ...current.editionsToDelete.map(({ id, version }) => ({
          eventId: null,
          editionId: id,
          version,
        })),
        ...(current.event.removed
          ? [
              {
                eventId: current.event.id,
                editionId: null,
                version: current.event.version,
              },
            ]
          : []),
      ];
      for (const { eventId, editionId, version } of subjects) {
        db.insert(catalogChanges)
          .values({
            id: randomUUID(),
            eventId,
            editionId,
            subjectVersion: version + 1,
            changedFields: [
              { field: "deleted", oldValue: current.target, newValue: true },
              ...(editionId
                ? [
                    {
                      field: "event_id",
                      oldPresent: true,
                      oldValue: current.event.id,
                      newValue: null,
                    },
                  ]
                : []),
            ],
            operationKey,
            actor: "catalog-mcp",
            changedAt: now,
          })
          .run();
      }
      return removalReceipt(client, target, operationKey)!;
    })
    .immediate();
}
