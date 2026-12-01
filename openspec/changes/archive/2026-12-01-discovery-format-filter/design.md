# Design

## TL;DR

- The catalog reader adds the format choices and the assigned formats of each edition to discovery.
- More uses its existing checkboxes and apply action. The shared filter model reads and writes the selection in the URL.

## Contracts

Proposed fields for the [catalog contracts](../../../../src/catalog/read/contracts.ts) and [filter model](../../../../src/features/discovery/model/discovery.ts).

```ts
// DiscoveryVocabulary.formats: DiscoveryTerm[]
// DiscoverySummary.formats: string[]
// Filters.formats: string[]
```

Use the repeatable `format` URL parameter. Accept known format slugs. Sort the slugs and remove duplicates with the same rules as for topic and genre.

## Key decisions

- Read the existing format facet in the same queries as topics and genres. Each edition can have one assigned format or none.
- Match any selected format by its exact slug. Apply the other selected filters to the same edition. Include editions without a format when the selection is empty.
- Put Format below Dates in More. Use the existing selection count for the More control and count Format as one group.
