# Design

## TL;DR

Ingestion resolves citations from accepted proposals to page URLs in the run's evidence collection. The catalog writer saves those URLs with the fields it changed and saves the ingestion run ID once per audit record. Add a nullable run reference to the audit table. Keep the URLs in the existing field JSON.

## Contracts

Proposed addition to [CatalogFieldChange](../../../../src/db/schema.ts):

```ts
type CatalogFieldChangeSourceFields = {
  sourceUrls?: string[];
};
```

A source URL is the final URL of the inspected page. An absent property means the audit record has no page URLs for that field. Existing records use this shape with the property absent.

Proposed column in [catalogChanges](../../../../src/db/schema.ts):

```ts
runId: text("run_id").references(() => ingestionRuns.id),
```

Add the nullable column in place. Existing records get NULL. SQLite rejects deletion of a run while an audit record refers to it. The Studio workflow cleanup removes entries from the separate execution store. See [workflow history](../../../../docs/ingestion-tools.md#workflow-history).

## Source mapping

[Catalog planning](../../../../src/ingestion/catalog-plan.ts) already maps accepted actions to audit field names for explanations. Use the same mapping to collect citation IDs. Resolve the IDs against the frozen [evidence collection](../../../../src/ingestion/evidence/contracts.ts) at write time. Keep one entry per final URL for each field.

Use the accepted action's citations for each field. Use General identity and target citations for a new Event's name and a new Edition's key. For grouped actions, use the citations at the level at which the decision was made. Dates and price fields use the citations for their respective blocks. For the links field, compare the saved and proposed values for each slot with the writer's link comparison rules. Collect citations from slots with a difference.

[Location validation](../../../../src/ingestion/roles/location/validate.ts) combines place decision citations and selected source point citations for editor review. Retain both sets for audit use. Use the accepted place decision citations for changed location fields, including coordinates. For changed coordinate fields, also include the citations of the selected source point when available. A page can support a coordinate correction that uses a point from a geocoder. See the [Location prompt](../../../../src/ingestion/roles/location/prompt.ts).

## Audit write

Pass the field map to [the catalog writer](../../../../src/catalog/write/apply-operation.ts) as internal write metadata keyed by operation key and audit field. Pass the ID that [the ingestion attempt](../../../../src/ingestion/attempt.ts) gets when it creates its run row. Keep both inputs outside the operation objects that the ingestion report returns. The writer copies URLs only to fields in the final audit diff and writes the run ID on every audit record for the attempt. The catalog write, history, and receipt use the existing transaction.

Keep the existing apply result shape in [the workflow write step](../../../../src/ingestion/catalog-write-stage.ts). The workflow saves this result in its execution store. Project the audit rows to that shape before the workflow stores them.

Use the existing operation payload hash. A replay with the same operation key and payload returns the saved result, even if the supplied audit metadata differs. The first write determines the run ID and URLs in the immutable audit record.

Storing a list of pages for the full operation would lose the association between individual fields and pages. The existing field-level audit JSON keeps that association with no new table.
