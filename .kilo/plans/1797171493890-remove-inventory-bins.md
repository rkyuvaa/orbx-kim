# Remove Inventory Bins — Plan (decided: full removal)

## Decision
User asked what Bins are for and chose **full removal** (not UI-hiding, not deprecation).

## Background
Bins were the smallest physical storage slot under a Location. The stock balance key was
`item + store + location + bin + batch + serial + expiry`, and every stock move, GR/issue/return/
adjustment line, transfer (`from_bin_id`/`to_bin_id`), and VS part reservation carried `bin_id`.
The API auto-created a "Default/DEF" bin per location (`_resolve_bin_id` in `api/v1/inventory.py`).
After removal the balance key is `item + store + location + batch + serial + expiry`.

## Scope of changes (implemented)
### Backend models
- `server/app/models/inventory.py`: deleted `InvBin` class + `InvLocation.bins` relationship;
  removed `bin_id` from `InvStockBalance`, `InvStockMove`, `InvGoodsReceiptLine`, `InvIssueLine`,
  `InvReturnLine`, `InvAdjustmentLine`; removed `from_bin_id`/`to_bin_id` from `InvTransferLine`;
  `uq_inv_stock_balance_key` now excludes `bin_id`.
- `server/app/models/__init__.py`: dropped `InvBin` import/export.
- `server/app/models/vs_breakdown_workflow.py`: dropped `VSPartReservation.bin_id`.
### Schemas
- `server/app/schemas/inventory.py`: deleted `InvBinCreate/Update/Out`; removed all
  `bin_id`/`from_bin_id`/`to_bin_id` fields (incl. `InvIssueMarkDoneRequest.bin_id`).
- `server/app/schemas/vs_breakdown_workflow.py`: dropped `VSPartReservationOut.bin_id`.
### Services
- `server/app/services/inventory_service.py`: `bin_id` removed from `_lock_balance`/`apply_delta`
  and all `post_*` functions; issue mark-done now requires only store+location; reservation
  release lock no longer uses bin.
- `server/app/services/vs_workflow_service.py`: reservation creation no longer stores `bin_id`.
### API
- `server/app/api/v1/inventory.py`: removed `GET/POST /bins`, `PATCH/DELETE /bins/{id}`;
  removed both `_resolve_bin_id` helpers and all bin validations in adjustment endpoints;
  `mark-done` no longer passes `bin_id`.
- `server/app/api/v1/sales.py`: stock deduction on quotation confirm uses balance's
  store/location directly, falls back to default location only (no bin lookup).
- `server/app/api/v1/vs_workflow.py`: reservation formatter drops `bin_id`.
### Migration
- `server/alembic/versions/20261213_remove_inv_bins.py` (down_revision `20261212_sales_numbering`):
  drops `uq_inv_stock_balance_key`, drops the 9 bin columns, recreates the unique constraint
  without `bin_id`, drops `inv_bins`. Downgrade restores table/columns/constraint (nullable).
### Tests
- `tests/test_sales_quotations.py`, `tests/test_vs_breakdown_workflow.py`,
  `tests/test_vs_workflow_crud_and_fields.py`: removed `InvBin` fixtures and `bin_id=` args.
### Frontend
- `client/src/types/inventory.ts`: removed `InvBin` interface and all bin fields.
- `client/src/types/vsWorkflow.ts`: removed `VSPartReservation.bin_id`.
- `client/src/api/inventoryApi.ts`: removed bin endpoints/hooks and `markDoneIssue` bin_id.
- `client/src/features/inventory/InventoryConfigurationPage.tsx`: removed "Bins" tab.
- `client/src/features/inventory/InventoryTransactionsPage.tsx`: removed bin form fields,
  payload keys, and bin fallback in mark-done (`storeLocBin` renamed `storeLoc`).

## Verification
- Alembic `upgrade head` run against live Postgres (`orbx-kim-db-1`): `inv_bins` dropped,
  no `bin_id`/`from_bin_id`/`to_bin_id` columns remain, unique constraint recreated without
  bin, existing rows intact, `alembic_version = 20261213_remove_inv_bins`.
- `import app.main` OK in api container with new code.
- Client `tsc --noEmit`: no errors in inventory/vsWorkflow files (unrelated pre-existing
  HR/recruitment errors remain).
- Remaining: live API smoke test (bins endpoint 404, adjustment create/approve without bin).

## Risks / notes
- Historical alembic versions referencing `inv_bins` were left untouched (migration history).
- API clients sending `bin_id` will now get 422 (extra fields forbidden by pydantic default
  ignore? — schemas ignore extra by default, so old clients degrade gracefully).
- Per AGENTS.md, changes are committed/pushed by the repo's normal flow; not committed here.
