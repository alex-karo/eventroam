import type Database from "better-sqlite3";
import { z } from "zod";

type LegacyReport = { operations?: unknown; receipts?: unknown };
const operationSchema = z.array(
  z.object({
    kind: z.string(),
    operationKey: z.string(),
    owner: z.object({ type: z.string() }).optional(),
  }),
);
const receiptSchema = z.array(
  z.object({ id: z.string(), version: z.number(), changed: z.boolean() }),
);

type Change = {
  id: string;
  run_id: string | null;
  event_id: string | null;
  edition_id: string | null;
  parent: string | null;
  subject_version: number;
  operation_key: string;
};
function matchKey(change: Change) {
  return JSON.stringify([
    change.operation_key,
    change.edition_id ? "edition" : "event",
    change.edition_id ?? change.event_id,
    change.subject_version,
  ]);
}
function operationSubject(operation: z.infer<typeof operationSchema>[number]) {
  if (operation.kind === "replaceLinks") {
    return operation.owner?.type;
  }
  if (operation.kind.endsWith("Event")) {
    return "event";
  }
  if (
    operation.kind.endsWith("Edition") ||
    ["replaceTerms", "replacePriceBlock"].includes(operation.kind)
  ) {
    return "edition";
  }
  return undefined;
}
function operationKeys(report: LegacyReport) {
  const ops = operationSchema.safeParse(report.operations);
  const receipts = receiptSchema.safeParse(report.receipts);
  if (
    !ops.success ||
    !receipts.success ||
    ops.data.length !== receipts.data.length
  ) {
    return [];
  }
  return ops.data.flatMap((operation, i) => {
    const receipt = receipts.data[i];
    const subject = operationSubject(operation);
    return receipt.changed && subject
      ? [
          JSON.stringify([
            operation.operationKey,
            subject,
            receipt.id,
            receipt.version,
          ]),
        ]
      : [];
  });
}

function countChanges(changes: Change[]) {
  const created = changes.filter((change) => change.subject_version === 1);
  const addedEvents = new Set(
    created.flatMap((c) => (c.event_id ? [c.event_id] : [])),
  );
  const addedEditions = new Set(
    created.flatMap((c) => (c.edition_id ? [c.edition_id] : [])),
  );
  const updatedEvents = new Set<string>();
  const updatedEditions = new Set<string>();
  for (const change of changes) {
    const event = change.event_id ?? change.parent;
    if (event && !addedEvents.has(event)) {
      updatedEvents.add(event);
    }
    if (change.edition_id && !addedEditions.has(change.edition_id)) {
      updatedEditions.add(change.edition_id);
    }
  }
  return { addedEvents, addedEditions, updatedEvents, updatedEditions };
}

export function loadAudit(client: Database.Database) {
  const changes = client
    .prepare(
      `WITH removed_editions AS (
        SELECT c.edition_id, json_extract(f.value,'$.oldValue') AS event_id
        FROM catalog_changes c, json_each(c.changed_fields) f
        WHERE c.actor='catalog-mcp' AND c.operation_key GLOB 'remove:v1:*'
          AND c.edition_id IS NOT NULL AND json_extract(f.value,'$.field')='event_id'
      )
      SELECT c.id,c.run_id,c.event_id,c.edition_id,coalesce(d.event_id,r.event_id) AS parent,c.subject_version,c.operation_key
      FROM catalog_changes c LEFT JOIN editions d ON d.id=c.edition_id
      LEFT JOIN removed_editions r ON r.edition_id=c.edition_id`,
    )
    .all() as Change[];
  const byRun = new Map<string, Change[]>();
  const legacy = new Map<string, Change>();
  for (const change of changes) {
    if (change.run_id) {
      appendChange(byRun, change.run_id, change);
    } else {
      legacy.set(matchKey(change), change);
    }
  }
  return { byRun, legacy, owners: new Map<string, string | null>() };
}
type Audit = ReturnType<typeof loadAudit>;
function appendChange(
  byRun: Map<string, Change[]>,
  id: string,
  change: Change,
) {
  const rows = byRun.get(id) ?? [];
  rows.push(change);
  byRun.set(id, rows);
}
export function assignLegacy(
  audit: Audit,
  runId: string,
  report: LegacyReport,
) {
  if (!audit.legacy.size) {
    return;
  }
  for (const key of operationKeys(report)) {
    if (audit.legacy.has(key)) {
      audit.owners.set(
        key,
        audit.owners.has(key) && audit.owners.get(key) !== runId ? null : runId,
      );
    }
  }
}
function linkLegacyChanges(
  audit: Audit,
  selected: Map<string, string | undefined>,
) {
  for (const [key, owner] of audit.owners) {
    const change = audit.legacy.get(key);
    if (owner && selected.has(owner) && change) {
      appendChange(audit.byRun, owner, change);
    }
  }
}
export function summarizeChanges(
  audit: Audit,
  selected: Map<string, string | undefined>,
) {
  linkLegacyChanges(audit, selected);
  const subjects = {
    addedEvents: new Set<string>(),
    updatedEvents: new Set<string>(),
    addedEditions: new Set<string>(),
    updatedEditions: new Set<string>(),
  };
  let changed = 0,
    unchanged = 0;
  for (const [id, outcome] of selected) {
    const rows = audit.byRun.get(id) ?? [];
    if (!rows.length) {
      if (outcome === "unchanged") {
        unchanged++;
      }
      continue;
    }
    changed++;
    const counts = countChanges(rows);
    for (const key of Object.keys(subjects) as (keyof typeof subjects)[]) {
      counts[key].forEach((subject) => subjects[key].add(subject));
    }
  }
  return {
    addedEvents: subjects.addedEvents.size,
    updatedEvents: subjects.updatedEvents.size,
    addedEditions: subjects.addedEditions.size,
    updatedEditions: subjects.updatedEditions.size,
    changed,
    unchanged,
  };
}
