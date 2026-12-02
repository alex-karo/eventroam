# Design

## TL;DR

The Event owns the catalog. Each Edition stores its conference facts and canonical term IDs. Preview, write and fixture loading use the owning Event to select the same publication and term checks. The portal and ingestion can use the same fields and term lookup independently.

## Contracts

These are the values used by the catalog operations and storage. See the [vocabulary types](../../../../src/catalog/domain/vocabulary.ts), [operation schemas](../../../../src/catalog/operations/operation.ts) and [database schema](../../../../src/db/schema.ts).

```ts
type HomeScope = "festivals" | "it"
type ItEditionFields = {
  attendanceMode: "in_person" | "hybrid" | "online_only" | null
  languages: string[]
}
```

Set `homeScope` in `createEvent.data`. An IT draft has its scope before first publication. A legacy draft with a null home scope uses Festivals and follows its existing first-publication rules.

On Edition creation, the defaults are a null attendance mode and an empty language list. Existing rows get the same defaults after migration. On update, omit a field to keep its value. Set `attendanceMode` to `null` or `languages` to `[]` to clear it. Use canonical language tags such as `en`, `pt` and `pt-BR` for the languages of the talks. Both fields support [direct edits](../../../../src/catalog/operations/direct-edit.ts) and field audit.

## Vocabulary and publication

Scope the [research lookups](../../../../src/catalog/read/research.ts) for terms, Event names and official series links by catalog. Existing callers default to Festivals, including legacy Events with a null home scope. This keeps IT terms out of festival classification and IT identities out of festival duplicate checks as soon as the catalog contains both.

Use the existing Edition term assignments for `event_type`, `topic` and `technology`. Keep catalog membership and technology aliases in the [application vocabulary](../../../../src/catalog/taxonomy.json). `readCatalogTerms(client, "it")` joins this metadata to stored terms by facet and slug. Terms without metadata belong to Festivals. Use `findTaxonomyTerm` to match a slug, name or alias in a facet. See the [term lookup](../../../../src/catalog/read/taxonomy.ts) and [matching rules](../../../../src/catalog/domain/taxonomy.ts).

Run [taxonomy sync](../../../../docs/infrastructure.md#local-database-maintenance) after migration to load IT terms. Use `parentSlug` for narrower topics. Technologies form a flat list. The [assignment rules](../../../../src/catalog/domain/classification.ts) keep the most specific supported topics, including siblings. Sync preserves existing broad assignments. To add a new term to an older Edition after sync, submit its saved IDs with the new ID. The [IT taxonomy](../../../../docs/it-event-taxonomy.md) gives the starter terms and the five-series rule for additions.

The Event selects the [Edition publication policy](../../../../src/catalog/domain/edition-publication.ts). Both catalogs need year, dates and country. IT adds no required facet. The [festival policy](../../../../src/catalog/domain/festival-edition-publication.ts) keeps its required facets. Ingestion can call `editionRulesFor(homeScope).isPublishable(record, terms)` before it proposes publication. The writer validates stored term IDs in its transaction. Writer preview, direct edits and fixtures reuse the [catalog validators](../../../../src/catalog/write/validate-values.ts). IT Edition writes and fixture loads also use the existing [base price coverage check](../../../../src/catalog/domain/price.ts). Ingestion owns evidence and intake decisions. The portal owns public visibility.

The writer reserves a public Edition path once both the Event and the Edition are published. If the Edition publishes first, publishing the Event reserves the series path and all published Edition paths together. The writer uses the current slug and keeps all previously reserved paths. The test fixtures use the same [path reservation](../../../../src/catalog/write/public-paths.ts).
