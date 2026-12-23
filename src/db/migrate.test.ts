import { expect, test } from "vitest";
import {
  readFileSync,
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDatabase } from "@/db/connection";
import { migrateCatalogConnection } from "@/db/migrate";
import { taxonomyTerms } from "@/db/schema";
import { validateCatalogValues } from "@/catalog/write/validate-values";
import { testDatabase } from "@/test/database";
import { testFixtures } from "@/test/fixtures";

test("fresh migration creates the current catalog structure", () => {
  const { client } = testDatabase();
  const objects = client
    .prepare(
      "SELECT type,name FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' AND name != '__drizzle_migrations' ORDER BY type,name",
    )
    .all() as { type: string; name: string }[];

  expect(
    objects.filter(({ type }) => type === "table").map(({ name }) => name),
  ).toEqual([
    "catalog_changes",
    "edition_terms",
    "editions",
    "events",
    "external_links",
    "feedback",
    "ingestion_jobs",
    "ingestion_runs",
    "taxonomy_terms",
    "url_aliases",
  ]);
  expect(
    objects.filter(({ type }) => type === "index").map(({ name }) => name),
  ).toEqual([
    "catalog_changes_edition_operation_uq",
    "catalog_changes_event_operation_uq",
    "editions_coordinates_idx",
    "editions_country_idx",
    "editions_date_idx",
    "editions_event_idx",
    "editions_event_key_uq",
    "events_slug_uq",
    "external_links_edition_uq",
    "external_links_event_uq",
    "ingestion_jobs_batch_position_uq",
    "ingestion_jobs_queue_idx",
    "ingestion_runs_job_idx",
    "taxonomy_terms_facet_slug_uq",
  ]);
  expect(
    objects.filter(({ type }) => type === "trigger").map(({ name }) => name),
  ).toEqual([
    "catalog_changes_immutable_delete",
    "catalog_changes_immutable_update",
    "url_aliases_immutable_delete",
    "url_aliases_immutable_update",
  ]);
  expect(
    client.prepare("SELECT * FROM __drizzle_migrations").all(),
  ).toHaveLength(14);
  expect(client.pragma("foreign_keys", { simple: true })).toBe(1);
  expect(client.pragma("foreign_key_check")).toEqual([]);
  expect(client.pragma("integrity_check", { simple: true })).toBe("ok");
  expect(
    (
      client.pragma("table_info('editions')") as {
        name: string;
        dflt_value: string | null;
      }[]
    ).find(({ name }) => name === "price_details")?.dflt_value,
  ).toBe("'[]'");
});

test("fresh migration loads a valid starter vocabulary without catalog records", () => {
  const { client, db } = testDatabase();
  const terms = db.select().from(taxonomyTerms).all();
  expect(terms.length).toBeGreaterThan(0);
  client.transaction(() => {
    for (const term of terms) {
      validateCatalogValues(client, "taxonomy_terms", term);
    }
  })();
  for (const table of ["events", "editions", "edition_terms"]) {
    expect(client.prepare(`SELECT count(*) FROM ${table}`).pluck().get()).toBe(
      0,
    );
  }
});

test("starter vocabulary preserves imported terms and assignments", () => {
  const { client, db } = testDatabase();
  const vocabulary = db.select().from(taxonomyTerms).all();
  const child = vocabulary.find((term) => term.parentId)!;
  const parent = vocabulary.find((term) => term.id === child.parentId)!;
  db.delete(taxonomyTerms).run();
  const fx = testFixtures(client);
  const custom = fx.term({ facet: parent.facet });
  const imported = fx.term({
    ...parent,
    id: "imported-parent",
    name: "Imported parent",
    parentId: custom.id,
  });
  const event = fx.event();
  const edition = fx.edition(event);
  fx.assignTerm(edition, imported);
  const oldTerms = db.select().from(taxonomyTerms).all();
  const assignments = client.prepare("SELECT * FROM edition_terms").all();

  // The data migration needs only the existing schema, already supplied by the test database.
  client.transaction(() =>
    client.exec(
      readFileSync("src/db/migrations/0001_starter_taxonomy.sql", "utf8"),
    ),
  )();

  const terms = db.select().from(taxonomyTerms).all();
  expect(terms).toEqual(
    expect.arrayContaining([
      ...oldTerms,
      expect.objectContaining({
        facet: child.facet,
        slug: child.slug,
        parentId: imported.id,
      }),
    ]),
  );
  expect(client.prepare("SELECT * FROM edition_terms").all()).toEqual(
    assignments,
  );
});

test("repeating migration preserves data, journal and immutable history", () => {
  const connection = testDatabase();
  const { client } = connection;
  const fx = testFixtures(client);
  const event = fx.event();
  const edition = fx.edition(event);
  fx.assignTerm(edition, fx.term());
  const alias = fx.alias(event, { edition });
  client
    .prepare(
      "INSERT INTO catalog_changes(id,event_id,subject_version,changed_fields,operation_key,actor,changed_at) VALUES(?,?,?,?,?,?,?)",
    )
    .run("change", event.id, 1, "[]", "migration-test", "owner", "2026-10-17");

  const before = client
    .prepare(
      "SELECT type,name,tbl_name,sql FROM sqlite_schema ORDER BY type,name",
    )
    .all();
  const migrations = client.prepare("SELECT * FROM __drizzle_migrations").all();
  const rows = client.prepare("SELECT * FROM editions").all();
  const terms = client
    .prepare("SELECT * FROM taxonomy_terms ORDER BY id")
    .all();
  const assignments = client.prepare("SELECT * FROM edition_terms").all();
  migrateCatalogConnection(connection);

  expect(
    client
      .prepare(
        "SELECT type,name,tbl_name,sql FROM sqlite_schema ORDER BY type,name",
      )
      .all(),
  ).toEqual(before);
  expect(client.prepare("SELECT * FROM __drizzle_migrations").all()).toEqual(
    migrations,
  );
  expect(client.prepare("SELECT * FROM editions").all()).toEqual(rows);
  expect(
    client.prepare("SELECT * FROM taxonomy_terms ORDER BY id").all(),
  ).toEqual(terms);
  expect(client.prepare("SELECT * FROM edition_terms").all()).toEqual(
    assignments,
  );
  expect(() =>
    client
      .prepare("UPDATE url_aliases SET path='/changed' WHERE path=?")
      .run(alias.path),
  ).toThrow(/immutable/);
  expect(() =>
    client.prepare("DELETE FROM url_aliases WHERE path=?").run(alias.path),
  ).toThrow(/immutable/);
  expect(() =>
    client
      .prepare("UPDATE catalog_changes SET actor='other' WHERE id='change'")
      .run(),
  ).toThrow(/immutable/);
  expect(() =>
    client.prepare("DELETE FROM catalog_changes WHERE id='change'").run(),
  ).toThrow(/immutable/);
});

function restorePreFeedbackSchema(
  client: ReturnType<typeof testDatabase>["client"],
) {
  client.exec(`
    DROP TABLE feedback;
    DELETE FROM __drizzle_migrations
      WHERE created_at = (SELECT max(created_at) FROM __drizzle_migrations);
  `);
}

test("feedback migration keeps existing events and starts with no messages", () => {
  const connection = testDatabase();
  const { client } = connection;
  restorePreFeedbackSchema(client);
  const event = testFixtures(client).event();
  migrateCatalogConnection(connection);
  expect(client.prepare("SELECT id FROM events").all()).toEqual([
    { id: event.id },
  ]);
  expect(client.prepare("SELECT * FROM feedback").all()).toEqual([]);
});

function restorePreRemovalSchema(
  client: ReturnType<typeof testDatabase>["client"],
) {
  restorePreFeedbackSchema(client);
  const initial = readFileSync(
    "src/db/migrations/0000_initial.sql",
    "utf8",
  ).split("--> statement-breakpoint");
  for (const table of ["catalog_changes", "url_aliases"]) {
    const buffer = `rollback_${table}`;
    client.exec(
      `CREATE TEMP TABLE ${buffer} AS SELECT * FROM ${table}; DROP TABLE ${table};`,
    );
    client.exec(
      initial
        .filter(
          (statement) =>
            statement.trim().startsWith(`CREATE TABLE \`${table}\``) ||
            statement.includes(` ON \`${table}\``) ||
            statement.includes(` ON ${table} BEGIN`),
        )
        .join("\n"),
    );
    if (table === "catalog_changes") {
      client.exec(
        "ALTER TABLE catalog_changes ADD run_id text REFERENCES ingestion_runs(id)",
      );
    }
    const columns = (
      client.pragma(`table_info(${table})`) as { name: string }[]
    )
      .map(({ name }) => name)
      .join(",");
    client.exec(
      `INSERT INTO ${table} (${columns}) SELECT ${columns} FROM ${buffer}; DROP TABLE ${buffer};`,
    );
  }
  client.exec(
    "DELETE FROM __drizzle_migrations WHERE created_at = (SELECT max(created_at) FROM __drizzle_migrations)",
  );
}

function restorePreItEditionSchema(
  client: ReturnType<typeof testDatabase>["client"],
) {
  restorePreRemovalSchema(client);
  client.exec(`
    ALTER TABLE editions DROP COLUMN languages;
    ALTER TABLE editions DROP COLUMN attendance_mode;
    DELETE FROM __drizzle_migrations
      WHERE created_at = (SELECT max(created_at) FROM __drizzle_migrations);
  `);
}

test("IT Edition field migration preserves a festival and a legacy draft", () => {
  const connection = testDatabase();
  const { client } = connection;
  const fx = testFixtures(client);
  const festival = fx.publishedEvent();
  const draft = fx.event();
  restorePreItEditionSchema(client);

  migrateCatalogConnection(connection);

  expect(
    client.prepare("SELECT home_scope FROM events WHERE id = ?").get(draft.id),
  ).toEqual({ home_scope: null });
  expect(
    client
      .prepare(
        `
      SELECT home_scope, editions.publication_state, attendance_mode, languages
      FROM editions JOIN events ON events.id = editions.event_id
      WHERE editions.id = ?
    `,
      )
      .get(festival.editions[0].id),
  ).toEqual({
    home_scope: "festivals",
    publication_state: "published",
    attendance_mode: null,
    languages: "[]",
  });
});

function restoreOperationReceipts(
  client: ReturnType<typeof testDatabase>["client"],
) {
  restorePreItEditionSchema(client);
  client.exec(`
    CREATE TABLE operation_receipts (
      operation_key text PRIMARY KEY NOT NULL,
      payload_hash text NOT NULL,
      result text NOT NULL,
      applied_at text NOT NULL
    );
    DELETE FROM __drizzle_migrations
      WHERE created_at = (SELECT max(created_at) FROM __drizzle_migrations);
  `);
}

test("dropping operation receipts preserves catalog history and saved reports", () => {
  const connection = testDatabase();
  const { client } = connection;
  const event = testFixtures(client).event();
  restoreOperationReceipts(client);
  const operationKey = "legacy-op";
  const result = { id: event.id, version: event.version, changed: true };
  const report = { operations: [{ operationKey }], receipts: [result] };
  client
    .prepare(
      "INSERT INTO ingestion_runs(id,mode,status,started_at,input_json,report_json) VALUES ('attempt','add','completed','2026-11-01','{}',?)",
    )
    .run(JSON.stringify(report));
  client
    .prepare(
      "INSERT INTO catalog_changes(id,event_id,run_id,subject_version,changed_fields,operation_key,actor,changed_at) VALUES ('change',?,'attempt',?,'[]',?,'ingestion','2026-11-01')",
    )
    .run(event.id, event.version, operationKey);
  client
    .prepare("INSERT INTO operation_receipts VALUES (?,'hash',?,'2026-11-01')")
    .run(operationKey, JSON.stringify(result));
  const read = () => [
    client.prepare("SELECT * FROM events").all(),
    client.prepare("SELECT * FROM catalog_changes").all(),
    client.prepare("SELECT * FROM ingestion_runs").all(),
  ];
  const before = read();

  migrateCatalogConnection(connection);

  expect(
    client
      .prepare("SELECT name FROM sqlite_schema WHERE name='operation_receipts'")
      .get(),
  ).toBeUndefined();
  expect(read()).toEqual(before);
});

function restorePreCatalogChangeRunSchema(
  client: ReturnType<typeof testDatabase>["client"],
) {
  restoreOperationReceipts(client);
  client.exec(`
    ALTER TABLE catalog_changes DROP COLUMN run_id;
    DELETE FROM __drizzle_migrations
      WHERE created_at = (SELECT max(created_at) FROM __drizzle_migrations);
  `);
}

test("catalog change run migration preserves immutable history and enforces run references", () => {
  const connection = testDatabase();
  const { client } = connection;
  restorePreCatalogChangeRunSchema(client);
  client.exec(`
    INSERT INTO catalog_changes(id,subject_version,changed_fields,operation_key,actor,changed_at)
      VALUES ('legacy',1,'[]','legacy-op','owner','2026-11-01');
  `);

  migrateCatalogConnection(connection);

  const history = client.prepare(
    "SELECT run_id, changed_fields FROM catalog_changes WHERE id='legacy'",
  );
  expect(history.get()).toEqual({ run_id: null, changed_fields: "[]" });
  expect(() =>
    client.exec("UPDATE catalog_changes SET note='edited' WHERE id='legacy'"),
  ).toThrow(/immutable/);
  const insert = client.prepare(
    "INSERT INTO catalog_changes(id,subject_version,changed_fields,operation_key,actor,changed_at,run_id) VALUES ('new',1,'[]','new-op','ingestion','2026-11-01',?)",
  );
  expect(() => insert.run("missing")).toThrow(/FOREIGN KEY/);
  client.exec(`
    INSERT INTO ingestion_runs(id,mode,status,started_at,input_json)
      VALUES ('attempt','refresh','running','2026-11-01','{}');
  `);
  insert.run("attempt");
  expect(() =>
    client.exec("DELETE FROM ingestion_runs WHERE id='attempt'"),
  ).toThrow(/FOREIGN KEY/);
});

function restorePreTaxonomyDescriptionSchema(
  client: ReturnType<typeof testDatabase>["client"],
) {
  restorePreCatalogChangeRunSchema(client);
  client.exec(`
    ALTER TABLE taxonomy_terms DROP COLUMN description;
    DELETE FROM __drizzle_migrations
      WHERE created_at = (SELECT max(created_at) FROM __drizzle_migrations);
  `);
}

test("taxonomy description migration preserves terms and Edition assignments", () => {
  const connection = testDatabase();
  const { client, db } = connection;
  const fx = testFixtures(client);
  const edition = fx.edition(fx.event());
  fx.assignTerm(edition, fx.term());
  const terms = db.select().from(taxonomyTerms).orderBy(taxonomyTerms.id).all();
  const assignments = client.prepare("SELECT * FROM edition_terms").all();
  restorePreTaxonomyDescriptionSchema(client);

  migrateCatalogConnection(connection);

  expect(
    db.select().from(taxonomyTerms).orderBy(taxonomyTerms.id).all(),
  ).toEqual(terms);
  expect(client.prepare("SELECT * FROM edition_terms").all()).toEqual(
    assignments,
  );
});

function restorePreSellOutSchema(
  client: ReturnType<typeof testDatabase>["client"],
) {
  restorePreTaxonomyDescriptionSchema(client);
  client.exec(`
    ALTER TABLE editions DROP COLUMN sold_out_source_url;
    DELETE FROM __drizzle_migrations
      WHERE created_at = (SELECT max(created_at) FROM __drizzle_migrations);
  `);
}

test("sell-out migration preserves an existing Edition", () => {
  const connection = testDatabase();
  const { client } = connection;
  const fixtures = testFixtures(client);
  const edition = fixtures.edition(fixtures.event(), {
    priceDetails: [{ label: "Early Bird", availability: "sold_out" }],
  });
  restorePreSellOutSchema(client);

  migrateCatalogConnection(connection);

  expect(
    client.prepare("SELECT * FROM editions WHERE id = ?").get(edition.id),
  ).toMatchObject({
    edition_key: edition.editionKey,
    price_details: JSON.stringify(edition.priceDetails),
    sold_out_source_url: null,
  });
});

function restoreSummarySchema(
  client: ReturnType<typeof testDatabase>["client"],
) {
  restorePreSellOutSchema(client);
  client.exec(`
    ALTER TABLE events DROP COLUMN short_description;
    ALTER TABLE events RENAME COLUMN description TO summary;
    DELETE FROM __drizzle_migrations
      WHERE created_at = (SELECT max(created_at) FROM __drizzle_migrations);
  `);
}

test("description migration preserves saved text and nulls", () => {
  const connection = testDatabase();
  const { client } = connection;
  const fx = testFixtures(client);
  const filled = fx.event({ description: "An open-air festival." });
  const blank = fx.event({ description: null });
  restoreSummarySchema(client);

  migrateCatalogConnection(connection);

  const read = client.prepare(
    "SELECT description, short_description FROM events WHERE id=?",
  );
  expect(read.get(filled.id)).toEqual({
    description: "An open-air festival.",
    short_description: null,
  });
  expect(read.get(blank.id)).toEqual({
    description: null,
    short_description: null,
  });
});

test.each([
  { version: "0003", hasAddJobs: false },
  { version: "0004", hasAddJobs: true },
])(
  "job migration from $version preserves the queue and run links",
  ({ hasAddJobs }) => {
    const connection = testDatabase();
    const { client } = connection;
    const event = testFixtures(client).event();
    restoreSummarySchema(client);
    const note = '  Festival "name"\nhttps://organizer.test/\n';
    client.pragma("foreign_keys = OFF");
    client.exec("DROP TABLE ingestion_jobs");
    client.exec(
      readFileSync("src/db/migrations/0003_ingestion_jobs.sql", "utf8").split(
        "ALTER TABLE",
      )[0],
    );
    if (hasAddJobs) {
      client.exec(
        readFileSync("src/db/migrations/0004_add_job_inputs.sql", "utf8"),
      );
    }
    client
      .prepare(
        "INSERT INTO ingestion_jobs(id,batch_id,position,event_id,scope,dry_run,status,created_at) VALUES(?,?,?,?,?,?,?,?)",
      )
      .run(
        "refresh-job",
        "refresh-batch",
        0,
        event.id,
        "current",
        0,
        "running",
        "2026-11-01",
      );
    if (hasAddJobs) {
      client
        .prepare(
          "INSERT INTO ingestion_jobs(id,batch_id,position,add_input,dry_run,status,created_at) VALUES(?,?,?,?,?,?,?)",
        )
        .run("add-job", "add-batch", 1, note, 1, "cancelled", "2026-11-01");
    }
    client
      .prepare(
        "INSERT INTO ingestion_runs(id,job_id,mode,status,started_at,input_json) VALUES('attempt','refresh-job','refresh','running','2026-11-01','{}')",
      )
      .run();
    client
      .prepare(
        "DELETE FROM __drizzle_migrations WHERE created_at IN (SELECT created_at FROM __drizzle_migrations ORDER BY created_at DESC LIMIT ?)",
      )
      .run(hasAddJobs ? 1 : 2);
    client.pragma("foreign_keys = ON");
    const rootPage = client
      .prepare("SELECT rootpage FROM sqlite_schema WHERE name='ingestion_jobs'")
      .pluck();
    const oldRootPage = rootPage.get();

    migrateCatalogConnection(connection);

    const rows = client
      .prepare(
        "SELECT id,batch_id,position,mode,input,dry_run,status,created_at FROM ingestion_jobs ORDER BY position",
      )
      .all() as { input: string }[];
    expect(
      rows.map((row) => ({ ...row, input: JSON.parse(row.input) })),
    ).toEqual([
      {
        id: "refresh-job",
        batch_id: "refresh-batch",
        position: 0,
        mode: "refresh",
        input: { eventId: event.id, scope: "current" },
        dry_run: 0,
        status: "running",
        created_at: "2026-11-01",
      },
      ...(hasAddJobs
        ? [
            {
              id: "add-job",
              batch_id: "add-batch",
              position: 1,
              mode: "add",
              input: note,
              dry_run: 1,
              status: "cancelled",
              created_at: "2026-11-01",
            },
          ]
        : []),
    ]);
    if (hasAddJobs) {
      expect(rootPage.get()).toBe(oldRootPage);
    }
    expect(
      client
        .prepare("SELECT job_id FROM ingestion_runs WHERE id='attempt'")
        .pluck()
        .get(),
    ).toBe("refresh-job");
    expect(client.pragma("foreign_key_check")).toEqual([]);
    expect(client.pragma("index_list(ingestion_jobs)")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "ingestion_jobs_batch_position_uq" }),
        expect.objectContaining({ name: "ingestion_jobs_queue_idx" }),
      ]),
    );
  },
);

test("upgrade from the previous schema keeps published aliases and audit rows after removal", () => {
  const folder = mkdtempSync(join(tmpdir(), "pre-removal-migrations-"));
  const connection = openDatabase(":memory:");
  const { client } = connection;
  try {
    const journal = JSON.parse(
      readFileSync("src/db/migrations/meta/_journal.json", "utf8"),
    );
    journal.entries = journal.entries.filter(
      ({ idx }: { idx: number }) => idx < 12,
    );
    mkdirSync(join(folder, "meta"));
    writeFileSync(join(folder, "meta/_journal.json"), JSON.stringify(journal));
    for (const { tag } of journal.entries) {
      writeFileSync(
        join(folder, `${tag}.sql`),
        readFileSync(`src/db/migrations/${tag}.sql`),
      );
    }
    client.pragma("foreign_keys = OFF");
    migrate(connection.db, { migrationsFolder: folder });
    client.pragma("foreign_keys = ON");
    const fx = testFixtures(client);
    const {
      event,
      editions: [edition],
    } = fx.publishedEvent();
    client
      .prepare(
        "INSERT INTO catalog_changes(id,event_id,subject_version,changed_fields,operation_key,actor,changed_at) VALUES ('old-change',?,1,'[]','original','owner','2026-12-01')",
      )
      .run(event.id);
    const before = [
      client.prepare("SELECT * FROM url_aliases ORDER BY path").all(),
      client
        .prepare(
          "SELECT id,event_id,edition_id,run_id,subject_version,changed_fields,operation_key,actor,initiated_by,changed_at,note FROM catalog_changes",
        )
        .all(),
    ];
    expect(() =>
      client.prepare("DELETE FROM editions WHERE id=?").run(edition.id),
    ).toThrow(/FOREIGN KEY/);
    migrateCatalogConnection(connection);
    client
      .prepare("DELETE FROM edition_terms WHERE edition_id=?")
      .run(edition.id);
    client.prepare("DELETE FROM editions WHERE id=?").run(edition.id);
    client.prepare("DELETE FROM events WHERE id=?").run(event.id);
    expect([
      client.prepare("SELECT * FROM url_aliases ORDER BY path").all(),
      client
        .prepare(
          "SELECT id,event_id,edition_id,run_id,subject_version,changed_fields,operation_key,actor,initiated_by,changed_at,note FROM catalog_changes",
        )
        .all(),
    ]).toEqual(before);
    expect(client.pragma("foreign_key_check")).toEqual([]);
    expect(() => client.exec("DELETE FROM url_aliases")).toThrow(/immutable/);
    expect(() =>
      client.exec("UPDATE catalog_changes SET note='change'"),
    ).toThrow(/immutable/);
    expect(() =>
      client.exec("INSERT INTO url_aliases SELECT * FROM url_aliases LIMIT 1"),
    ).toThrow(/UNIQUE/);
    expect(() => fx.alias(event, { path: "/events/missing-owner" })).toThrow(
      /not found/,
    );
  } finally {
    client.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
