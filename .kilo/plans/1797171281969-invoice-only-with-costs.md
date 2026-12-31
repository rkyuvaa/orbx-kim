# Plan: Service Invoice only when spares/services exist

## Goal
A Service Tax Invoice number (`VSComplaint.invoice_no`) is generated **only when the work order has at least one cost line** (`vs_service_costs` row = spares/services). Resolving a work order with zero cost lines produces no invoice.

## Decisions (confirmed with user)
1. Generation is gated on `count(VSServiceCost where complaint_id) >= 1` at every point that can mint `invoice_no`:
   - RESOLVED transition in `update_complaint`
   - `POST /complaints/{id}/costs` (add cost to an already RESOLVED/CLOSED order)
   - `POST /complaints/{id}/generate-invoice` (returns 409 when no cost lines exist)
2. An issued `invoice_no` is **never revoked** (accounting integrity). Deleting the last cost line is allowed; the number stays.
3. Legacy data untouched: existing RESOLVED/CLOSED rows with `invoice_no` but zero costs keep their number and stay listed. No migration. Tab filter stays `invoice_no && (RESOLVED || CLOSED)`.
4. CLOSED guard extended: `POST` and `DELETE /complaints/{id}/costs/...` get the same 409 as `PATCH` already has, so a closed order cannot gain/lose lines (and cannot mint an invoice via add).

## Current behavior (to change)
- `server/app/api/v1/vehicle_service.py:1926-1927` mints `invoice_no` on every RESOLVED transition, unconditionally.
- `generate_complaint_invoice` (`vehicle_service.py:2053-2068`) mints unconditionally.
- `add_service_cost` (`vehicle_service.py:2295`) / `delete_service_cost` (`vehicle_service.py:2322`) have no CLOSED guard (only `update_service_cost` at `:2363-2368` does).
- Frontend: tab filter `VSServiceInvoiceTab.tsx:62-65`; print lazily calls `generateVSInvoiceNumber` (`VSServiceInvoiceTab.tsx:70-72`); costs are added from the Work Orders tab `ComponentsPanel.tsx:148-187` and the invoice tab Edit Spares dialog.

## Changes

### 1. Backend — `server/app/api/v1/vehicle_service.py`
- Add helper near `_generate_service_invoice_no` (~line 204):
  ```python
  def _ensure_service_invoice_no_if_costs(db: Session, complaint: VSComplaint) -> None:
      """Mint invoice_no only when the work order has at least one spare/service cost line."""
      if complaint.invoice_no:
          return
      has_cost = db.query(VSServiceCost.id).filter(VSServiceCost.complaint_id == complaint.id).first() is not None
      if has_cost:
          complaint.invoice_no = _generate_service_invoice_no(db)
  ```
- `update_complaint` RESOLVED branch (`~1923-1927`): replace unconditional mint with `_ensure_service_invoice_no_if_costs(db, complaint)`.
- `generate_complaint_invoice` (`2053-2068`): if complaint has no cost rows, raise `HTTPException(409, "Add at least one spare/service line before generating the invoice")`; otherwise keep existing idempotent mint.
- `add_service_cost` (`2295`): add CLOSED guard (same 409 message as PATCH: "Cannot edit spares on a closed work order. Create a credit note for corrections."); after `db.add(cost)`/before commit, call `_ensure_service_invoice_no_if_costs(db, complaint)` so a cost added to a RESOLVED/CLOSED order mints the invoice immediately.
- `delete_service_cost` (`2322`): add the same CLOSED guard. Do NOT touch `invoice_no` on delete (decision 2).

### 2. Frontend — `client/src/components/vehicleService/VSServiceInvoiceTab.tsx`
- `handlePrint` (`67-89`): the lazy `generateVSInvoiceNumber` branch can now 409 for zero-cost rows; surface `err.data.detail` in the error toast instead of only the generic message. No other frontend change required — rows without `invoice_no` never enter the tab, and cost additions invalidate `VSComplaints` (`vehicleServiceApi.ts:288,299,310,323`) so newly invoiced orders appear after refetch.

### 3. Tests — `server/tests/test_vehicle_service_workflow.py`
Add tests (existing fixtures: `client`, `db`, `make_user`, `auth_headers`, `login`):
- Resolve with zero costs → 200, `invoice_no` is None.
- Add cost, then resolve → `invoice_no` is set (matches `SER-BLR-` prefix).
- Resolve with zero costs, then POST a cost → response complaint / GET shows `invoice_no` set.
- `POST generate-invoice` with zero costs → 409; after adding a cost → 200 and idempotent on repeat.
- CLOSED order: POST/DELETE/PATCH cost → 409 each.
- Delete the last cost from an invoiced RESOLVED order → 204 and `invoice_no` unchanged.

## Validation
- `cd server && ruff check app/api/v1/vehicle_service.py`
- `cd server && python -m pytest tests/test_vehicle_service_workflow.py -q`
- `cd client && tsc` (typecheck only; no type changes expected)
- Manual: resolve a work order with no services → no invoice in Service Invoice tab; add a service in Work Orders tab → invoice appears; print works; CLOSED rows reject edits.

## Risks / notes
- No new DB fields, so the AGENTS.md field-verification rule (model/migration/schema round-trip) is N/A.
- `complaint.costs` is a relationship on `VSComplaint`; the helper uses an explicit `VSServiceCost` count query to avoid lazy-load surprises mid-transaction.
- Per repo rule "Always Push Changes", the implementing agent should commit and push to `main` when done.
