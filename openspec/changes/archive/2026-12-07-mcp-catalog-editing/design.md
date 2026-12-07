# Design

## TL;DR

- Use one tool for fields, one for links, and one for publication. A tool call can edit several records. One transaction applies the changes for each record.
- Mastra lists the tool schemas. Each tool checks the original arguments before it opens the catalog. The catalog writer applies the same validation, versions, URL aliases, and audit rules as other write paths.
- Return one short receipt for each target in request order. Use the same receipt for structured MCP results and text results.

See the [proposal](proposal.md) for user requirements and acceptance criteria.

## Contracts

Proposed calls. Use value schemas from the [catalog operations](../../../../src/catalog/operations/operation.ts).

```ts
update_catalog_fields({ targets: [{ kind, id, set }] });
edit_catalog_links({ targets: [{ kind, id, add?, update?, remove? }] });
set_catalog_publication({ action: "publish" | "withdraw", targets: [{ kind, id }] });
```

For field edits, an omitted field keeps its value. An explicit null clears a nullable field. The `price` block and `termIds` replace the saved sets. For link updates, send `{ id, set }`. For link removal, send a list of IDs. A saved link belongs to one Event or Edition. A link that appears on an Edition page can belong to its Event. Existing inheritance and ingestion rules still apply.

The result contains `targets`. Each target has its identity and `changed`, `unchanged`, or `failed` status. Field results use the names from the edit input, including `price` and `termIds`. Link results give saved IDs for additions and updates, including replacement IDs, and IDs removed by this call. Publication results give the stored publication state. A failed target has an error code and message. A call rejected before target execution has an empty `targets` list, a top-level error, and MCP `isError: true`. Invalid arguments include issue paths. Use `isError: false` for a completed batch, including a batch with failed targets. A network failure can leave a caller without a receipt. The caller can check the current state with `query_catalog` before it repeats an edit. For a URL change, look up the saved ID by owner, kind, and URL.

## Key decisions

- Use one tool for all link actions. Separate add, update, and remove tools require multiple calls to replace a set of links. A general tool for fields and links can commit both together but puts link actions in a second level of arguments. The three tools let an agent select the part of the record it wants to change. Field and link edits use separate calls and can succeed independently.
- Use the existing authenticated MCP route and the tool definitions without shared registry IDs. Mastra can retry validation after it removes null fields. A test call with an unknown null field removed a valid null clear as well. Use the Zod Standard Schema conversion for discovery and pass the input through the framework layer. Each tool checks the exact arguments with the same Zod schema before opening the catalog. Use the result schema and the MCP result hook to mark call-level errors without throwing expected validation errors.
- Read the current record and its version in the same write transaction. Use the existing catalog operation writer and record changes under `catalog-mcp`. Commit once per target and keep processing other targets after a failure.
- Apply link actions to the current owned set and use `replaceLinks`. Reject repeated target identities and repeated IDs across update and removal actions before any write. Reject a link ID owned by a different target and reject updates to missing IDs. Removal of an absent ID is unchanged. An add with the same normalized link and values matches the saved ID unless it duplicates another add or also requests removal of the same key. Report conflicting actions as a target failure. A URL or kind edit can assign a new ID. Return the saved ID and the request ID for that edit. Use the existing catalog URL normalization.
- Publish requested Editions before Events in the same batch because an Event needs a published Edition. Preserve the request order in the receipt. Withdrawing an Event hides its Editions on the site and keeps their stored states. Use the existing draft and withdrawal rules.

## Risks and validation

Use the local Studio MCP fixture to check advertised schemas, the two result forms, and the same behavior through actual calls. Check mixed success, unknown keys with explicit null, loss of a link ID on URL change, repeat removal, owner mismatches, and rollback of edits to one target. Check the existing token, maintenance, and REST restrictions on the new writes.
