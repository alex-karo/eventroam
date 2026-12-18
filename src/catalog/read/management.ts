import type Database from "better-sqlite3";
import { and, asc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { events, editions, externalLinks, urlAliases } from "@/db/schema";
import { pageResult, type Page } from "@/db/read-page";
import { normalizeCatalogUrl } from "@/catalog/domain/urls";
import type { HomeScope } from "@/catalog/domain/vocabulary";
import { publicEditionConditions } from "./public-catalog";
import { readEditionFacts, readOwnedLinks } from "./research";

export type RecordTarget = { kind: "event" | "edition"; id: string };
export type PublicOrigins = Partial<Record<HomeScope | "apex", string>>;

type Event = typeof events.$inferSelect;
type Edition = typeof editions.$inferSelect;

export function publicOrigins(env = process.env): PublicOrigins {
  const origins: PublicOrigins = {};
  for (const [scope, value] of Object.entries({
    apex: env.PUBLIC_APEX_ORIGIN,
    festivals: env.PUBLIC_FESTIVALS_ORIGIN,
    it: env.PUBLIC_IT_ORIGIN,
  })) {
    if (value) {
      origins[scope as keyof PublicOrigins] = new URL(value).origin;
    }
  }
  return origins;
}

export function routableEditionIds(client: Database.Database, event: Event) {
  if (!event.homeScope) {
    return new Set<string>();
  }
  return new Set(
    drizzle(client)
      .select({ id: editions.id })
      .from(editions)
      .innerJoin(events, eq(events.id, editions.eventId))
      .where(
        and(eq(events.id, event.id), publicEditionConditions(event.homeScope)),
      )
      .all()
      .map(({ id }) => id),
  );
}

function publicAddress(
  client: Database.Database,
  event: Event,
  edition: Edition | undefined,
  routable: Set<string>,
  origins: PublicOrigins,
) {
  if (
    !event.homeScope ||
    (edition ? !routable.has(edition.id) : !routable.size)
  ) {
    return { publicPath: null, publicUrl: null };
  }
  const suffix = edition ? `/${edition.editionKey}` : "";
  const path = `/events/${event.slug}${suffix}`;
  const alias = drizzle(client)
    .select()
    .from(urlAliases)
    .where(
      and(eq(urlAliases.scope, event.homeScope), eq(urlAliases.path, path)),
    )
    .get();
  if (
    alias?.eventId !== event.id ||
    alias.editionId !== (edition?.id ?? null)
  ) {
    return { publicPath: null, publicUrl: null };
  }
  const origin = origins[event.homeScope];
  return { publicPath: path, publicUrl: origin ? `${origin}${path}` : null };
}

function editionSummary(
  client: Database.Database,
  event: Event,
  edition: Edition,
  routable: Set<string>,
  origins: PublicOrigins,
) {
  const {
    id,
    editionKey,
    editionYear,
    displayName,
    startsOn,
    endsOn,
    scheduleStatus,
    publicationState,
    version,
  } = edition;
  return {
    id,
    editionKey,
    editionYear,
    displayName,
    startsOn,
    endsOn,
    scheduleStatus,
    publicationState,
    version,
    ...publicAddress(client, event, edition, routable, origins),
  };
}

function findUrlMatches(
  db: ReturnType<typeof drizzle>,
  query: string,
  eventById: Map<string, Event>,
  editionById: Map<string, Edition>,
  origins: PublicOrigins,
): RecordTarget[] {
  let url: URL;
  try {
    url = new URL(normalizeCatalogUrl(query.trim()));
  } catch {
    return [];
  }
  const matches: RecordTarget[] = [];
  for (const link of db
    .select()
    .from(externalLinks)
    .where(eq(externalLinks.official, true))
    .all()) {
    if (normalizeCatalogUrl(link.url) !== url.href) {
      continue;
    }
    if (link.eventId && eventById.has(link.eventId)) {
      matches.push({ kind: "event", id: link.eventId });
    }
    if (link.editionId && editionById.has(link.editionId)) {
      matches.push({ kind: "edition", id: link.editionId });
    }
  }
  if (!Object.values(origins).includes(url.origin)) {
    return matches;
  }
  for (const alias of db
    .select()
    .from(urlAliases)
    .where(eq(urlAliases.path, url.pathname.replace(/\/$/, "")))
    .all()) {
    const event = eventById.get(alias.eventId);
    if (alias.scope !== event?.homeScope) {
      continue;
    }
    if (!alias.editionId) {
      matches.push({ kind: "event", id: event.id });
    } else if (editionById.get(alias.editionId)?.eventId === event.id) {
      matches.push({ kind: "edition", id: alias.editionId });
    }
  }
  return matches;
}

export function searchCatalog(
  client: Database.Database,
  input: Page & { query: string; homeScope?: HomeScope },
  origins = publicOrigins(),
) {
  return client.transaction(() => {
    const db = drizzle(client);
    const query = new RegExp(
      RegExp.escape(input.query.trim().normalize("NFC")),
      "iu",
    );
    const matches = new Map<string, RecordTarget>();
    const add = (kind: RecordTarget["kind"], id: string) =>
      matches.set(`${kind}:${id}`, { kind, id });
    const owners = db.select().from(events).all();
    const eventById = new Map(
      owners
        .filter(
          (event) =>
            !input.homeScope ||
            (event.homeScope ?? "festivals") === input.homeScope,
        )
        .map((event) => [event.id, event]),
    );
    for (const event of eventById.values()) {
      if (
        event.slug === input.query.trim() ||
        [event.canonicalName, ...event.aliases].some((name) =>
          query.test(name.normalize("NFC")),
        )
      ) {
        add("event", event.id);
      }
    }
    const children = db.select().from(editions).all();
    const editionById = new Map(
      children
        .filter((edition) => eventById.has(edition.eventId))
        .map((edition) => [edition.id, edition]),
    );
    for (const target of findUrlMatches(
      db,
      input.query,
      eventById,
      editionById,
      origins,
    )) {
      add(target.kind, target.id);
    }
    const offset = input.offset ?? 0;
    const rows = [...matches.values()]
      .sort((a, b) => a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id))
      .slice(offset, offset + (input.limit ?? 20))
      .map((target) => {
        const edition =
          target.kind === "edition" ? editionById.get(target.id)! : undefined;
        const event = eventById.get(edition?.eventId ?? target.id)!;
        const routable = routableEditionIds(client, event);
        return {
          ...target,
          eventId: event.id,
          canonicalName: event.canonicalName,
          slug: event.slug,
          homeScope: event.homeScope,
          ...(edition
            ? editionSummary(client, event, edition, routable, origins)
            : {
                publicationState: event.publicationState,
                version: event.version,
                ...publicAddress(client, event, undefined, routable, origins),
              }),
        };
      });
    return pageResult(rows, offset, matches.size);
  })();
}

export function getCatalogRecord(
  client: Database.Database,
  target: RecordTarget & { editionsPage?: Page },
  origins = publicOrigins(),
) {
  return client.transaction(() => {
    const db = drizzle(client);
    const edition =
      target.kind === "edition"
        ? db.select().from(editions).where(eq(editions.id, target.id)).get()
        : undefined;
    if (target.kind === "edition" && !edition) {
      throw new Error("Edition not found");
    }
    const event = db
      .select()
      .from(events)
      .where(eq(events.id, edition?.eventId ?? target.id))
      .get();
    if (!event) {
      throw new Error("Event not found");
    }
    const routable = routableEditionIds(client, event);
    const links = readOwnedLinks(client, { type: "event", id: event.id });
    const address = publicAddress(client, event, edition, routable, origins);
    if (edition) {
      const facts = readEditionFacts(client, edition);
      const inheritedLinks = links.filter(
        (link) =>
          link.official && !facts.links.some((own) => own.kind === link.kind),
      );
      return {
        kind: target.kind,
        ...facts,
        ...address,
        inheritedLinks,
        parent: {
          id: event.id,
          canonicalName: event.canonicalName,
          slug: event.slug,
          version: event.version,
          homeScope: event.homeScope,
          publicationState: event.publicationState,
        },
      };
    }
    const children = db
      .select()
      .from(editions)
      .where(eq(editions.eventId, event.id))
      .orderBy(asc(editions.editionYear), asc(editions.id))
      .all();
    const { offset = 0, limit = 20 } = target.editionsPage ?? {};
    return {
      kind: target.kind,
      ...event,
      ...address,
      links,
      editions: pageResult(
        children
          .slice(offset, offset + limit)
          .map((child) =>
            editionSummary(client, event, child, routable, origins),
          ),
        offset,
        children.length,
      ),
    };
  })();
}
