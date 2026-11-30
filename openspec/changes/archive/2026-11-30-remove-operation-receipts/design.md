# Design

## TL;DR

- Drop the `operation_receipts` table with a forward migration. The writer validates and applies operations in the existing catalog transactions.
- Studio keeps the native approval flow and uses its run and tool call IDs to form audit keys.
- Ingestion keeps its operation keys, audit records, and report results.

## Writer and storage

Remove the receipt lookup, payload hash, and result insert from the [catalog writer](../../../../src/catalog/write/apply-operation.ts). Keep a transaction for a single operation, each ingestion item, and each Studio target. Studio reads the live record version and link list inside the target transaction. The existing audit indexes and record version checks still apply.

Keep the [report builder](../../../../src/ingestion/report.ts). It reads `report.receipts` from writer results. Operation keys connect report operations to actual changes. The audit keeps the ingestion run ID and source URLs for changed fields.

The migration drops only the receipt table. Keep the prior migrations so existing catalogs can upgrade. An older writer needs a compatible catalog backup to run after rollback.

## Checks

Test the upgrade with an old receipt, a catalog change, and a saved ingestion report. Check Studio approval and a second request for the same completed card through the Studio API. Check the operation keys and results in a saved ingestion report against the audit.
