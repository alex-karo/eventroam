import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import { testDatabase } from "@/test/database";
import { testFixtures } from "@/test/fixtures";
import { readResearchEvent } from "@/catalog/read/research";
import { resolvePublicPath } from "@/catalog/read/public-catalog";
import { assertRefreshBaseline } from "@/ingestion/research/guards";
import { applyCatalogOperation } from "./apply-operation";
import {
  previewRemoveCatalogRecord,
  removeCatalogRecord,
} from "./remove-record";
import { submitJobs, cancelPendingJobs } from "@/ingestion/jobs/store";

function state(client: ReturnType<typeof testDatabase>["client"]) {
  return [
    "events",
    "editions",
    "external_links",
    "edition_terms",
    "catalog_changes",
    "url_aliases",
    "ingestion_runs",
  ].map((table) => client.prepare(`SELECT * FROM ${table}`).all());
}

test("removal previews reject changed parent or sibling and block active refresh jobs", () => {
  const { client } = testDatabase();
  const fx = testFixtures(client);
  const {
    event,
    editions: [edition, sibling],
  } = fx.publishedEvent({
    editions: [
      { editionKey: "2027" },
      { editionKey: "2028", startsOn: "2028-07-01" },
    ],
  });
  const target = { kind: "edition" as const, id: edition.id };
  const first = previewRemoveCatalogRecord(client, target);
  applyCatalogOperation(client, {
    kind: "updateEvent",
    id: event.id,
    expectedVersion: event.version,
    actor: "owner",
    operationKey: randomUUID(),
    data: { description: "Updated parent" },
  });
  const afterParent = state(client);
  expect(() =>
    removeCatalogRecord(client, { target, previewDigest: first.previewDigest }),
  ).toThrow(/stale/);
  expect(state(client)).toEqual(afterParent);
  const second = previewRemoveCatalogRecord(client, target);
  applyCatalogOperation(client, {
    kind: "updateEdition",
    id: sibling.id,
    expectedVersion: sibling.version,
    actor: "owner",
    operationKey: randomUUID(),
    data: { displayName: "Updated sibling" },
  });
  expect(() =>
    removeCatalogRecord(client, {
      target,
      previewDigest: second.previewDigest,
    }),
  ).toThrow(/stale/);
  const current = previewRemoveCatalogRecord(client, target);
  const { batchId } = submitJobs(client, {
    eventIds: [event.id],
    scope: "full",
  });
  const before = state(client);
  expect(() =>
    removeCatalogRecord(client, {
      target,
      previewDigest: current.previewDigest,
    }),
  ).toThrow(/Active refresh/);
  client
    .prepare("UPDATE ingestion_jobs SET status='running' WHERE batch_id=?")
    .run(batchId);
  expect(() =>
    removeCatalogRecord(client, {
      target,
      previewDigest: current.previewDigest,
    }),
  ).toThrow(/Active refresh/);
  client
    .prepare("UPDATE ingestion_jobs SET input='invalid' WHERE batch_id=?")
    .run(batchId);
  expect(() =>
    removeCatalogRecord(client, {
      target,
      previewDigest: current.previewDigest,
    }),
  ).toThrow(/unreadable/);
  expect(state(client)).toEqual(before);
  client
    .prepare("UPDATE ingestion_jobs SET status='pending' WHERE batch_id=?")
    .run(batchId);
  cancelPendingJobs(client, batchId);
  const baseline = readResearchEvent(client, event.id)!;
  const removed = removeCatalogRecord(client, {
    target,
    previewDigest: current.previewDigest,
  });
  expect(removed.deletedEditionIds).toEqual([edition.id]);
  expect(
    readResearchEvent(client, event.id)?.editions.map(({ id }) => id),
  ).toEqual([sibling.id]);
  expect(() =>
    assertRefreshBaseline(client, event.id, baseline.editions),
  ).toThrow(/baseline changed/);
});

test("whole Event removal preserves history and public path reservations with atomic rollback", () => {
  const { client } = testDatabase();
  const fx = testFixtures(client);
  const results = (["festivals", "it"] as const).map((homeScope) =>
    fx.publishedEvent({
      event: { homeScope, slug: `remove-${homeScope}` },
      editions: [
        { ...(homeScope === "it" && { attendanceMode: "in_person" }) },
      ],
    }),
  );
  for (const {
    event,
    editions: [edition],
  } of results) {
    fx.eventLink(event);
    fx.editionLink(edition);
    const old = `/events/${event.slug}`;
    const renamed = `${event.slug}-renamed`;
    applyCatalogOperation(client, {
      kind: "updateEvent",
      id: event.id,
      expectedVersion: event.version,
      data: { slug: renamed },
      actor: "owner",
      operationKey: randomUUID(),
    });
    const attempt = randomUUID();
    client
      .prepare(
        "INSERT INTO ingestion_runs(id,event_id,mode,status,started_at,input_json,report_json) VALUES(?,?,'refresh','completed','2026-12-01','{}','{}')",
      )
      .run(attempt, event.id);
    const target = { kind: "event" as const, id: event.id };
    const before = state(client);
    const preview = previewRemoveCatalogRecord(client, target);
    expect(state(client)).toEqual(before);
    expect(preview).toMatchObject({
      event: { publicBefore: true, publicAfter: false, linksToDelete: 1 },
      editionsToDelete: [{ id: edition.id, linksToDelete: 1 }],
    });
    expect(preview.affectedPublicPaths.map(({ path }) => path)).toEqual(
      expect.arrayContaining([
        old,
        `${old}/${edition.editionKey}`,
        `/events/${renamed}`,
        `/events/${renamed}/${edition.editionKey}`,
      ]),
    );
    client.exec(
      "CREATE TEMP TRIGGER fail_removal BEFORE INSERT ON catalog_changes BEGIN SELECT RAISE(FAIL,'Injected write failure'); END",
    );
    expect(() =>
      removeCatalogRecord(client, {
        target,
        previewDigest: preview.previewDigest,
      }),
    ).toThrow(/Injected/);
    expect(state(client)).toEqual(before);
    client.exec("DROP TRIGGER fail_removal");
    const receipt = removeCatalogRecord(client, {
      target,
      previewDigest: preview.previewDigest,
    });
    expect(receipt).toMatchObject({
      deletedEventId: event.id,
      deletedEditionIds: [edition.id],
    });
    expect(
      removeCatalogRecord(client, {
        target,
        previewDigest: preview.previewDigest,
      }),
    ).toEqual(receipt);
    expect(() =>
      removeCatalogRecord(client, {
        target: { kind: "edition", id: edition.id },
        previewDigest: preview.previewDigest,
      }),
    ).toThrow(/another target/);
    for (const path of preview.affectedPublicPaths) {
      expect(resolvePublicPath(client, path.path)).toBeNull();
    }
    expect(
      client
        .prepare("SELECT count(*) FROM url_aliases WHERE event_id=?")
        .pluck()
        .get(event.id),
    ).toBe(preview.affectedPublicPaths.length);
    expect(
      client
        .prepare("SELECT event_id FROM ingestion_runs WHERE id=?")
        .pluck()
        .get(attempt),
    ).toBe(event.id);
    expect(
      client
        .prepare("SELECT count(*) FROM catalog_changes WHERE event_id=?")
        .pluck()
        .get(event.id),
    ).toBe(2);
    expect(client.pragma("foreign_key_check")).toEqual([]);
    expect(() =>
      applyCatalogOperation(client, {
        kind: "createEvent",
        data: { canonicalName: "Other", slug: renamed },
        actor: "owner",
        operationKey: randomUUID(),
      }),
    ).toThrow(/reserved/);
  }
  const { event } = fx.publishedEvent({ event: { slug: "unrelated-visible" } });
  expect(resolvePublicPath(client, `/events/${event.slug}`)).not.toBeNull();
});
