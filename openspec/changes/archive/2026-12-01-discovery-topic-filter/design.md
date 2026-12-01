# Design

## TL;DR

- The catalog read layer sends topic choices and assigned topics to discovery. The server and browser use the same filter rules and URL format.
- Topic and Music share a collapsible picker. Topic opens on the tree with a clear action. The map card shows the selected edition's topic and genre labels.
- The map supplies the location scope. The shared filter model drops the former location parameters when it reads and writes a URL.
- The results header reserves space for the map area label. List rows use a short place label.

See the [proposal](proposal.md) for the expected results.

## Contracts

Proposed additions to the [catalog contracts](../../../../src/catalog/read/contracts.ts) and [filter model](../../../../src/features/discovery/model/discovery.ts).

```ts
// Added fields
// DiscoveryVocabulary.topics: DiscoveryTerm[]
// DiscoverySummary.topics: string[]
// Filters.topics: string[]
```

Use repeatable `topic` parameters with known slugs in the URL. The filter model sorts and removes duplicates from the slugs. The page, its metadata, and the browser use the same URL rules. The discovery endpoint and initial page use the same catalog reader. An edition with no assigned topics can appear when Topic has no selection.

## Key decisions

- Use one matching rule for topics and genres. Match any selected term within each facet. Apply the selected facets to the same edition. Read the parent of each term from the catalog.
- Share branch controls and selection rules between Topic and Music. Show all topic terms. Use search for the Music picker. Use the tree and Clear to edit topics. Removing a selected topic moves focus to Clear.
- Remove Where from both filter controls. Remove country and place from filter matching. The existing URL rules omit those keys and keep the supported filters and view.
- Dates are available in More and in the month strip.
- Put the results count and Follow map in the same row. Reserve a line under the count for the map area label. The mobile header also has the list view control.
- Use the city, region, and country fields for list rows. Use the existing place order and remove duplicate names. Get the card labels from the existing edition detail response.
