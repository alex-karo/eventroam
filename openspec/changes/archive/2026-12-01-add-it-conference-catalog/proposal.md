# Proposal

## Why

Conference research and the IT website need the same answer to three questions. Which catalog owns this Event? What can an Edition record? What does it need for publication? An operator should be able to create and publish a conference through catalog operations before either consumer goes live.

## What Changes

- Give a conference series an IT home catalog from its first draft.
- Support conference fields, topics and technologies on each Edition. Apply the publication rules of the owning Event.
- Reserve public paths when the Event and its Edition are public.

## Requirements

- An operator can create an IT Event, then edit and publish its Editions. Existing festival records keep their catalog and publication rules.
- An operator can record the attendance mode and talk languages of an Edition. An operator can assign broad or narrow topics and technologies from the [IT vocabulary](../../../../docs/it-event-taxonomy.md).
- An IT Edition can publish with the usual public year, date range and country. Attendance, languages and IT terms are optional.
- The public path of an Edition uses the series slug at first publication. Previously reserved public paths remain valid.

## Acceptance criteria

- Create a draft IT Event. Preview and apply edits to an Edition's attendance and talk languages. The saved values match the preview. Clear both fields. The saved Edition has an unknown attendance mode and an empty language list.
- Publish a QA conference with the public minimum, unknown attendance and no assigned terms or talk languages. A legacy draft with no home catalog still follows festival publication rules.
- Sync the IT vocabulary twice. Existing assignments keep their IDs. An Edition can keep a broad topic or two supported sibling topics. The alias `K8s` resolves to Kubernetes, and C# and C++ resolve to different terms. A festival term edit rejects an IT-only topic.
- Publish an Edition under a draft Event, then rename and publish the Event. The Edition gets a path under the new slug. The earlier draft slug is available to another Event. Renaming a published Event preserves its old public paths.
- A base price marked as a day pass fails catalog validation on IT Edition creation, fixture load and price replacement.

## Impact

The [ingestion workflow](../2026-12-01-add-it-conference-ingestion/proposal.md) writes these records. The [portal](../../add-it-conference-portal/proposal.md) reads them. Both can start implementation against this contract once the catalog change is complete.
