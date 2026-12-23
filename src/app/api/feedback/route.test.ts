import { existsSync, writeFileSync, unlinkSync } from "node:fs";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { feedback } from "@/db/schema";
import { testDatabase } from "@/test/database";
import { testFixtures } from "@/test/fixtures";
import { POST } from "./route";

const host = "festivals.localhost:3000";
beforeEach(() => {
  vi.stubEnv("DATABASE_PATH", testDatabase().path);
  vi.stubEnv("CATALOG_MAINTENANCE_FILE", undefined);
  for (const site of ["APEX", "IT", "FESTIVALS"]) {
    vi.stubEnv("PUBLIC_" + site + "_ORIGIN", undefined);
  }
});
afterEach(() => {
  vi.unstubAllEnvs();
});

async function send(
  fields: object,
  target = host,
  origin = "http://" + target,
) {
  const request = new Request("http://" + target + "/api/feedback", {
    method: "POST",
    headers: {
      host: target,
      origin,
      "content-type": "application/json",
    },
    body: JSON.stringify({ id: crypto.randomUUID(), ...fields }),
  });
  return (await POST(request)).status;
}
const rows = () => testDatabase().db.select().from(feedback).all();

test("stores the three types once and resolves public identities", async () => {
  const {
    event,
    editions: [edition],
  } = testFixtures().publishedEvent();
  const note = {
    id: crypto.randomUUID(),
    type: "feedback",
    message: " Hello ",
  };
  expect(await send(note, "localhost:3000")).toBe(204);
  expect(await send(note, "localhost:3000")).toBe(204);
  expect(
    await send(
      {
        type: "suggestion",
        eventName: "Example",
        sourceUrl: "https://example.org",
        email: "a@example.org",
      },
      "it.localhost:3000",
    ),
  ).toBe(204);
  const path = "/events/" + event.slug;
  expect(await send({ type: "correction", path, message: "Name" })).toBe(204);
  expect(
    await send({
      type: "correction",
      path: path + "/" + edition.editionKey,
      message: "Dates",
    }),
  ).toBe(204);
  expect(rows()).toMatchObject([
    { site: "apex", message: "Hello", email: null, status: "new" },
    {
      site: "it",
      eventName: "Example",
      sourceUrl: "https://example.org",
      email: "a@example.org",
      message: null,
    },
    { eventId: event.id, editionId: null },
    { eventId: event.id, editionId: edition.id },
  ]);
});

test("rejects foreign, missing and forged targets", async () => {
  const { event } = testFixtures().publishedEvent();
  const report = {
    type: "correction",
    path: "/events/" + event.slug,
    message: "Name",
  };
  expect(await send(report, "it.localhost:3000")).toBe(404);
  expect(await send({ ...report, path: "/events/missing" })).toBe(404);
  expect(await send({ ...report, eventId: event.id })).toBe(400);
  expect(await send(report, host, "https://example.org")).toBe(403);
  expect(rows()).toEqual([]);
});

test.each([
  { type: "feedback", message: "  " },
  { type: "feedback", message: "a", website: "bot" },
  { type: "feedback", message: "a", email: "bad" },
  { type: "suggestion", eventName: "Name" },
  { type: "suggestion", eventName: "Name", sourceUrl: "https://" },
  { type: "suggestion", eventName: "Name", sourceUrl: "javascript:alert(1)" },
])("rejects invalid input %j", async (fields) => {
  expect(await send(fields)).toBe(400);
  expect(rows()).toEqual([]);
});

test("limits the body and accepts repeated valid requests", async () => {
  expect(await send({ message: "a".repeat(17000) })).toBe(413);
  const note = { type: "feedback", message: "Hello" };
  for (let i = 0; i < 6; i++) {
    expect(await send(note)).toBe(204);
  }
  expect(rows()).toHaveLength(6);
});

test("backup pauses feedback writes until the marker is removed", async () => {
  const marker = testDatabase().path + ".pause";
  vi.stubEnv("CATALOG_MAINTENANCE_FILE", marker);
  const note = { type: "feedback", message: "Hello" };
  const { readable, writable } = new TransformStream<Uint8Array>();
  const init = {
    method: "POST",
    headers: {
      host,
      origin: "http://" + host,
      "content-type": "application/json",
    },
    body: readable,
    duplex: "half",
  };
  const pending = POST(new Request("http://" + host + "/api/feedback", init));
  writeFileSync(marker, "backup");
  const writer = writable.getWriter();
  await writer.write(
    new TextEncoder().encode(
      JSON.stringify({ id: crypto.randomUUID(), ...note }),
    ),
  );
  await writer.close();
  expect((await pending).status).toBe(503);
  expect(await send(note)).toBe(503);
  expect(rows()).toEqual([]);
  unlinkSync(marker);
  expect(await send(note)).toBe(204);
});

test("fails without creating a missing catalog", async () => {
  const path = testDatabase().path + ".missing";
  vi.stubEnv("DATABASE_PATH", path);
  expect(await send({ type: "feedback", message: "Hello" })).toBe(503);
  expect(existsSync(path)).toBe(false);
});
