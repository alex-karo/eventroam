# Tasks

## 1. Catalog records and vocabulary

- [x] 1.1 Add the create-only Event home scope and the Edition fields `attendanceMode` and `languages` from the [catalog contract](design.md#contracts). Check field audit, direct edit preview, apply and clearing. Check an existing festival Edition and a legacy draft with no home scope after migration.
- [x] 1.2 Extend taxonomy sync and the shared term lookup with the [IT vocabulary](../../../docs/proposals/it-event-taxonomy.md). Check catalog membership, parent links, aliases and distinct matches for C# and C++. Check that a second sync preserves IDs and broad topic assignments.

- [x] 1.3 Scope the research term, name and official link lookups. With both catalogs present, check that the default festival lookups still include a legacy festival draft and exclude IT identities and terms. Check explicit IT lookups on the same records.

## 2. Validation and publication

- [x] 2.1 Select the Edition policy and allowed terms by the owning Event in writer preview, apply and fixture loading. Through catalog operations, create a draft IT Event, edit its Edition and publish with the public minimum and empty labels. Check that a festival still needs its facets and rejects an IT-only topic on direct edit. After sync, use direct edit to add an approved term to an older IT Edition and verify that it keeps its other terms.
- [x] 2.2 Apply the existing price coverage check to IT Edition creation and fixture loading. Verify that both reject a day pass as the base price, as price replacement already does.
- [x] 2.3 Reserve paths when the Event and Edition are public. Use the same publication rules in the [shared test fixtures](../../../src/test/fixtures.ts). Check that publishing a test conference keeps its IT scope and terms and reserves its paths at the same point as normal publication. Run the draft rename and first-publication case in the [acceptance criteria](proposal.md#acceptance-criteria) and the existing published-rename test for old paths.
