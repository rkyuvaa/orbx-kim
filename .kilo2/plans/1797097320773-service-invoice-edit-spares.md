# Plan: Service Invoice Edit - Spares Management

## Goal
Add an "Edit Invoice" action in the Service Invoice tab that opens a dialog to manage spares (service cost items) - add, edit, remove.

## Current State
- `VSServiceInvoiceTab` shows invoiced work orders (RESOLVED + CLOSED) with only a Print action
- Backend has POST (add) and DELETE for `/complaints/{id}/costs` but no PATCH (update)
- Frontend has `addVSServiceCost` and `deleteVSServiceCost` mutations, no update mutation

## Required Changes

### 1. Backend (server/app/api/v1/vehicle_service.py)
- Add `VSServiceCostUpdate` schema (partial fields: item_name, quantity, unit_price, tax_pct)
- Add PATCH endpoint: `/complaints/{complaint_id}/costs/{cost_id}`
  - Validate complaint exists and user has access (_require_assigned_technician)
  - Recalculate `total_price` on update
  - Return updated `VSServiceCostOut`

### 2. Backend Schema (server/app/schemas/vehicle_service.py)
- Add `VSServiceCostUpdate` class with optional fields

### 3. Frontend API (client/src/api/vehicleServiceApi.ts)
- Add `updateVSServiceCost` mutation:
  ```typescript
  updateVSServiceCost: build.mutation<VSServiceCost, { complaintId: number; costId: number; body: VSServiceCostUpdate }>
  ```
- Export `useUpdateVSServiceCostMutation`

### 4. Frontend Types (client/src/types/vehicleService.ts)
- Add `VSServiceCostUpdate` interface matching backend schema

### 5. Frontend UI - VSServiceInvoiceTab (client/src/components/vehicleService/VSServiceInvoiceTab.tsx)
- Add "Edit" IconButton in Actions column (next to Print)
- Add state for edit dialog: `editDialogOpen`, `editingComplaint`
- Create `InvoiceEditDialog` component (inline or separate file):
  - Fetch complaint with costs on open
  - Display list of spares in editable table/rows
  - Each row: item_name, quantity, unit_price, tax_pct, total (calculated)
  - Actions per row: Save (update), Delete
  - "Add Spare" button to add new row
  - "Save All" / "Close" dialog actions
- Use `useUpdateVSServiceCostMutation`, `useAddVSServiceCostMutation`, `useDeleteVSServiceCostMutation`

### 6. Validation & Edge Cases
- Only allow edit for RESOLVED status (not CLOSED - accounting integrity)
- Or: Allow edit for both but warn for CLOSED
- Recalculate totals on quantity/unit_price/tax_pct change
- Validate required fields before save
- Show toast on success/error
- Invalidate `VSComplaints` tag after mutations to refresh table

## Implementation Order
1. Backend schema + PATCH endpoint
2. Frontend API mutation + types
3. Frontend dialog component
4. Integrate dialog into VSServiceInvoiceTab

## Open Questions
1. **Should CLOSED invoices be editable?** ERP best practice: No (posted entries immutable). Recommend: Disable edit for CLOSED, only allow for RESOLVED.
2. **Dialog vs Page?** Dialog is simpler for inline editing. Recommend: Dialog.
3. **Use VSServiceCatalog for item selection?** Could add autocomplete from service catalog. Recommend: v1 - free text input; v2 - catalog picker.

## Acceptance Criteria
- Edit button appears in Actions column for each invoiced work order
- Clicking Edit opens dialog showing current spares
- Can add new spare (item_name, qty, unit_price, tax%)
- Can edit existing spare inline
- Can delete spare
- Totals recalculate automatically
- Changes persist to backend
- Table refreshes after dialog closes
- CLOSED status shows disabled edit button with tooltip