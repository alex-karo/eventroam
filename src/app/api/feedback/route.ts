import { existsSync } from "node:fs";
import { z } from "zod";
import { resolvePublicPath } from "@/catalog/read/public-catalog";
import { openDatabase } from "@/db/connection";
import { feedback } from "@/db/schema";
import { siteForHost, siteOrigins, type Site } from "@/site/site";

const common = {
  id: z.uuidv4(),
  email: z.string().trim().max(254).pipe(z.email()).optional(),
  website: z.literal("").optional(),
};
const message = z.string().trim().min(1).max(2000);
const sourceUrl = z
  .string()
  .trim()
  .max(2048)
  .regex(/^https?:\/\//i)
  .refine((value) => {
    const url = URL.parse(value);
    return url && !url.username && !url.password;
  });

const submission = z.discriminatedUnion("type", [
  z.strictObject({ ...common, type: z.literal("feedback"), message }),
  z.strictObject({
    ...common,
    type: z.literal("suggestion"),
    eventName: z.string().trim().min(1).max(200),
    sourceUrl,
    message: message.optional(),
  }),
  z.strictObject({
    ...common,
    type: z.literal("correction"),
    path: z.string().max(1024),
    message,
    sourceUrl: sourceUrl.optional(),
  }),
]);

// Caddy sets the last forwarded address. Never trust a client-supplied prefix.
const windows = new Map<string, { until: number; count: number }>();
function limited(site: Site, headers: Headers) {
  const now = Date.now();
  const address = headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  const key = site + ":" + (address || "local");
  const current = windows.get(key);
  if (current && current.until > now) {
    return ++current.count > 5;
  }
  for (const [id, entry] of windows) {
    if (entry.until > now) {
      break;
    }
    windows.delete(id);
  }
  if (windows.size >= 10000) {
    return true;
  }
  windows.set(key, { until: now + 600000, count: 1 });
  return false;
}

function save(site: Site, input: z.infer<typeof submission>) {
  const { client, db } = openDatabase(undefined, { fileMustExist: true });
  try {
    return client
      .transaction(() => {
        const detail =
          input.type === "correction"
            ? resolvePublicPath(client, input.path)
            : null;
        if (input.type === "correction" && detail?.event.homeScope !== site) {
          return 404;
        }
        db.insert(feedback)
          .values({
            id: input.id,
            createdAt: new Date().toISOString(),
            site,
            type: input.type,
            message: input.message,
            email: input.email,
            sourceUrl: input.type === "feedback" ? undefined : input.sourceUrl,
            eventName:
              input.type === "suggestion"
                ? input.eventName
                : detail?.event.name,
            eventId: detail?.event.id,
            editionId: detail?.edition?.id,
          })
          .onConflictDoNothing({ target: feedback.id })
          .run();
        return 204;
      })
      .immediate();
  } finally {
    client.close();
  }
}

export async function POST(request: Request) {
  const { headers } = request;
  const origins = siteOrigins();
  const site = siteForHost(headers.get("host"), origins);
  if (!site || headers.get("origin") !== origins[site]) {
    return new Response(null, { status: 403 });
  }
  if (headers.get("content-type")?.split(";")[0] !== "application/json") {
    return new Response(null, { status: 415 });
  }
  const pauseFile = process.env.CATALOG_MAINTENANCE_FILE;
  if (pauseFile && existsSync(pauseFile)) {
    return new Response(null, {
      status: 503,
      headers: { "Retry-After": "60" },
    });
  }
  if (limited(site, headers)) {
    return new Response(null, { status: 429 });
  }
  if (!request.body) {
    return new Response(null, { status: 400 });
  }
  let body: unknown;
  try {
    const bytes = Buffer.alloc(16384);
    let offset = 0;
    for await (const chunk of request.body) {
      if (offset + chunk.length > bytes.length) {
        return new Response(null, { status: 413 });
      }
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    body = JSON.parse(bytes.toString("utf8", 0, offset));
  } catch {
    return new Response(null, { status: 400 });
  }
  const parsed = submission.safeParse(body);
  if (!parsed.success || (site === "apex" && parsed.data.type !== "feedback")) {
    return new Response(null, { status: 400 });
  }
  try {
    return new Response(null, { status: save(site, parsed.data) });
  } catch {
    return new Response(null, { status: 503 });
  }
}
