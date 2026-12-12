# Inventory Module (Vehicle Service) — Implementation Plan

## Goal
Add a full **Inventory** module to the ORBX-KIM app for vehicle-service spare parts and consumables: Dashboard, Transactions, Stock (Inventory), Reports, Configuration. Greenfield relational module wired into the existing FastAPI + RTK Query + RBAC stack.

## Resolved Decisions
- **Scope:** full module in one plan (all 5 areas).
- **Valuation:** weighted-average cost. Each receipt records unit cost; issues/uses cost at current moving average.
- **Tracking:** every item always tracks **batch + serial + expiry**. Stock balances and moves carry `batch_no`, `serial_no`, `expiry_date`.
- **Approvals:** **every** transaction (PR, PO, GR, Issue, Return, Transfer, Adjustment) requires explicit approval before posting. Lifecycle `DRAFT -> PENDING_APPROVAL -> APPROVED (posts) -> CANCELLED`.
- **Job integration:** Parts Issue requires a target job (`VSComplaint.id`); on approval it writes a `VSServiceCost` line (item_name, qty, unit_price = moving cost, total). Vehicle derived from the complaint.
- **Menu:** top-level `Inventory` parent (Package icon) with 5 children, each its own route/page.
- **Tenancy:** single-tenant, **no `tenant_id`** (matches codebase; deviation from AGENTS.md noted).

## Assumptions / Deviations
- No multi-tenant `tenant_id` (codebase has none). Documented deviation from AGENTS.md §5.
- Prices stored **tax-exclusive**; tax computed from `inv_tax_rate` (GST). Currency `₹`, `en-IN` (existing convention).
- Reorder rules only raise low-stock alerts/dashboard items; they do **not** auto-create POs.
- Document numbers via existing `generate_next_document_number` (`purchase_order`, `goods_receipt`, `stock_issue`, `stock_transfer`, `stock_adjustment`, `purchase_request`, `stock_return`).
- Existing free-text `VSServiceCost` lines are preserved; inventory issues add to them (no migration of historical lines).

## Data Model (new `server/app/models/inventory.py`)
All tables: integer PK `id`, `created_at`/`updated_at` (`server_default=func.now()`, `onupdate`). Import in `models/__init__.py`.

Configuration:
- `inv_store` (name, code unique, is_active)
- `inv_location` (store_id FK, name, code, is_active)
- `inv_bin` (location_id FK, name, code, is_active)
- `inv_category` (name, code unique, parent_id self-FK nullable, is_active)
- `inv_unit` (name, code unique, is_active)
- `inv_brand` (name, code, is_active)
- `inv_supplier` (name, code, contact_name, phone, email, address, gstin, credit_terms, is_active)
- `inv_tax_rate` (name, rate Float, is_active)
- `inv_item` (sku unique, name, category_id FK, unit_id FK, brand_id FK null, default_supplier_id FK null, purchase_price Numeric, tax_rate_id FK null, reorder_level Float, reorder_qty Float, is_active)

Stock:
- `inv_stock_balance` (item_id, store_id, location_id, bin_id, batch_no, serial_no, expiry_date, qty Float, avg_cost Numeric, unique key on item+store+location+bin+batch+serial+expiry)
- `inv_stock_move` (immutable ledger: item_id, store_id, location_id, bin_id, batch_no, serial_no, expiry_date, move_type enum, qty signed Float, unit_cost, total_cost, document_no, source_doc_type, source_doc_id, created_by FK users, created_at)

Transactions (header + lines each):
- `inv_purchase_request` / `inv_purchase_request_line` (item_id, qty, est_unit_price)
- `inv_purchase_order` / `inv_purchase_order_line` (item_id, qty, unit_price, tax_rate_id, received_qty)
- `inv_goods_receipt` / `inv_goods_receipt_line` (item_id, qty, batch_no, serial_no, expiry_date, unit_cost, store/location/bin)
- `inv_issue` / `inv_issue_line` (complaint_id FK vs_complaints, vehicle_id null, item_id, qty, batch/serial, unit_cost, store/location/bin)
- `inv_return` / `inv_return_line` (return_type FROM_JOB|TO_SUPPLIER, complaint_id null, supplier_id null, item lines)
- `inv_transfer` / `inv_transfer_line` (from_store_id, to_store_id, item, qty, batch/serial/expiry, from/to location+bin)
- `inv_adjustment` / `inv_adjustment_line` (adjustment_type DAMAGE|WRITE_OFF|COUNT|OTHER, reason, item lines)

Status enum (`InvDocStatus`): `DRAFT, PENDING_APPROVAL, APPROVED, CANCELLED` on every transaction header.

## State Machine (per transaction)
`DRAFT` (editable) -> `PENDING_APPROVAL` (submit) -> `APPROVED` (approve; posts stock moves + balances + cost sync, locks) or `CANCELLED`. Approved docs immutable; corrections via new reversing adjustment/return.

## Backend Tasks
1. `server/app/models/inventory.py` — all models above; add to `models/__init__.py`.
2. `server/app/schemas/inventory.py` — Create/Update/Out trio per entity (Update = all Optional; Out `from_attributes=True`; nested lines default `[]`).
3. `server/app/services/inventory_service.py` — pure logic:
   - `post_receipt`, `post_issue`, `post_transfer`, `post_return`, `post_adjustment` update balances + append `inv_stock_move` + compute weighted-average cost.
   - `recompute_avg_cost`, `get_balance`, `get_low_stock`, `get_stock_valuation`.
   - Issue posting writes `VSServiceCost` line (idempotent per issue line).
   - All stock mutations in a single DB transaction; `SELECT ... FOR UPDATE` on balance rows (non-SQLite).
4. `server/app/api/v1/inventory.py` — `APIRouter(prefix="/inventory", tags=["inventory"])`; CRUD + `submit`/`approve`/`cancel` per doc; dashboard + reports endpoints. Guard with `require_permission(action, resource)` from `app.core.deps`.
5. Register router in `server/app/api/v1/api.py` (import + `include_router`).
6. `server/app/db/seed_rbac.py` — add module + resources (below).
7. Alembic revision `down_revision = '20261127_add_job_work_assigned_to_complaint'` creating all tables (batch style, defensive `if not exists`).

### RBAC additions (`seed_rbac.py`)
- `modules_data`: `{"name": "Inventory", "code": "inventory_module", "display_order": 6, "icon": "Package"}`
- `resources_data` (module `inventory_module`): `inv_dashboard`, `inv_transactions`, `inv_stock`, `inv_reports`, `inv_configuration`.
- Standard 7 actions auto-created; Super Admin/Admin get all.

### Key endpoints
- Config: `/inventory/stores|locations|bins|categories|units|brands|suppliers|tax-rates|items` (CRUD).
- Docs: `/inventory/purchase-requests`, `/purchase-orders`, `/goods-receipts`, `/issues`, `/returns`, `/transfers`, `/adjustments` (+ `/{id}/submit|approve|cancel`).
- Stock: `/inventory/stock/balances`, `/inventory/stock/moves`.
- Dashboard: `/inventory/dashboard` (low/out stock, pending POs & GRs, parts issued to open jobs, stock value, recent moves).
- Reports: `/inventory/reports/valuation|low-stock|non-moving|usage|purchase-history|returns-adjustments`.

## Frontend Tasks
1. `client/src/types/inventory.ts` — TS types for all entities.
2. `client/src/api/inventoryApi.ts` — `baseApi.injectEndpoints` with CRUD + action mutations; add tags (`InvItems`, `InvStock`, `InvDocs`, `InvDashboard`, `InvConfig`) to `baseApi.tagTypes` in `baseApi.ts`.
3. Pages under `client/src/features/inventory/`:
   - `InventoryDashboardPage.tsx` (alerts, pending POs/GRs, issued-to-open-jobs, stock value, recent movements)
   - `InventoryTransactionsPage.tsx` (tabs/lists for PR/PO/GR/Issue/Return/Transfer/Adjustment with submit/approve/cancel)
   - `InventoryStockPage.tsx` (balances by store/location/bin/batch/serial/expiry + movement history)
   - `InventoryReportsPage.tsx` (valuation, low-stock, non-moving, usage, purchase/supplier, returns/adjustments; xlsx export)
   - `InventoryConfigurationPage.tsx` (stores/locations/bins, categories, units, brands, suppliers, tax, reorder/approval settings)
   - Empty states with `[]` defaults; **no demo data**.
4. `client/src/App.tsx` — routes `/inventory` (redirect to `/inventory/dashboard`), `/inventory/dashboard|transactions|stock|reports|configuration`.
5. `client/src/components/layout/Sidebar.tsx` — new group `Inventory` (icon `Package`) with 5 children (`LayoutDashboard`, `ArrowLeftRight`/`Receipt`, `Boxes`/`Package`, `BarChart3`, `Settings2`); import any new icons.
6. `client/src/context/AuthPermissionContext.tsx` — `canAccessRoute` rules for `/inventory/*` mapped to `inv_dashboard|inv_transactions|inv_stock|inv_reports|inv_configuration`; add to `getFirstAccessibleRoute` fallback.

## Validation / Test Checklist
- Config CRUD round-trips; unique codes enforced.
- Receipt posts: balance qty increases, avg cost = weighted average, `inv_stock_move` row written.
- Issue posts: balance decreases, `VSServiceCost` line added to the complaint, vehicle derived correctly.
- Transfer: from-balance decreases, to-balance increases, two move rows, no net qty change.
- Return FROM_JOB increases stock; TO_SUPPLIER decreases.
- Adjustment DAMAGE/WRITE_OFF decreases with reason; APPROVED docs immutable (edit blocked).
- Approval gating: DRAFT/PENDING do not affect stock; only APPROVE posts.
- Low-stock/non-moving/valuation reports match balances.
- RBAC: user without `inv_*` view sees no menu/route (AccessDenied).
- `alembic upgrade head` succeeds; verify tables/columns exist and round-trip against real DB.
- Frontend: lint + typecheck (`npm run lint`, `npm run typecheck` in `client/`); backend import/compile.

## Risks
- Large surface; build in the order Config -> Item -> Stock -> Transactions -> Dashboard/Reports.
- Weighted-average + FOR UPDATE concurrency must be correct; all stock writes transactional.
- "Always track batch+serial+expiry" increases data-entry burden; ensure UI makes defaults easy.
- Single-tenant deviation from AGENTS.md must be accepted.

## Out of Scope
- Multi-tenant `tenant_id`, auto-PO generation from reorder, barcode scanning, supplier portal.

---

# Change Set: Item Master Expansion (Stock -> Catalogue)

Goal: extend `inv_items` with the requested fields, wire them end-to-end (DB -> schema -> API -> UI), and add Edit/Delete "manage item" to the catalogue. All fields link to the DB; Current Stock Qty is computed read-only.

## Resolved Decisions
- `Inventory Tracking` drives validation: `BY_QUANTITY` -> serial/batch optional; `BY_SERIAL_NUMBER` -> serial required on receipt/issue/transfer/return/adjustment lines. Batch/expiry columns remain.
- `Type` (GOODS/SERVICE) is classification only; no posting branches. UI defaults Service -> `BY_QUANTITY`.
- Taxes are numeric percent columns `sales_tax_pct`, `purchase_tax_pct` (e.g. 18.00). Keep legacy `tax_rate_id` column but remove it from the form.
- Manage = Edit (PATCH) + Delete. Current Stock Qty shown read-only in list + dialog.
- Barcode optional but unique when present (DB unique index). Internal Reference free text, not unique.
- Form shows ONLY: Product Name, Category, Type, Inventory Tracking, Current Stock Qty (read-only), Sales Price, Sales Tax %, Purchase Cost, Purchase Tax %, Internal Reference, Barcode, HSN/SAC Code. SKU becomes auto-generated internally (not in form). Unit/Brand/Supplier/Reorder columns stay in DB but are not in the form.
- `purchase_price` precision changes to 2 decimals; `sales_price` is 2 decimals.

## Data Model changes (`server/app/models/inventory.py`, class `InvItem`)
Add columns:
- `item_type: String(20)` default `"GOODS"`, not null
- `tracking_mode: String(20)` default `"BY_QUANTITY"`, not null
- `sales_price: Numeric(14,2)` default 0
- `sales_tax_pct: Numeric(5,2)` default 0
- `purchase_tax_pct: Numeric(5,2)` default 0
- `internal_reference: String(100)` nullable
- `barcode: String(100)` nullable, `unique=True, index=True`
- `hsn_sac_code: String(40)` nullable
Change:
- `purchase_price` -> `Numeric(14,2)` (was 14,4)
Keep `sku` (unique, auto-generated), `tax_rate_id` (legacy, nullable).
`current_stock_qty` is NOT stored — computed as `sum(inv_stock_balances.qty)` per item.

## Migration (`server/alembic/versions/20261128_expand_inv_items.py`)
- `down_revision = '20261128_create_inventory_tables'` (current head).
- Defensive `batch_alter_table('inv_items')`: add the 8 new columns if missing; alter `purchase_price` to `Numeric(14,2)`; create unique index `ix_inv_items_barcode` on `barcode` (SQLite/Postgres allow multiple NULLs).
- `downgrade` drops the index/columns and reverts `purchase_price` to `Numeric(14,4)`.

## Schemas (`server/app/schemas/inventory.py`)
- `InvItemCreate`: make `sku` Optional (auto-gen); add `item_type`, `tracking_mode`, `sales_price`, `sales_tax_pct`, `purchase_tax_pct`, `internal_reference`, `barcode`, `hsn_sac_code`. `purchase_price` stays (Purchase Cost).
- `InvItemUpdate`: add the same fields as Optional; do not require `sku`.
- `InvItemOut`: add all new fields + computed `current_stock_qty: float = 0`.

## API (`server/app/api/v1/inventory.py`)
- `create_item`: if `sku` blank/None -> `generate_next_document_number(db, "inventory_item", default_prefix="ITEM-", default_padding=4)`. Enforce barcode uniqueness with friendly 400 (`Barcode already exists`). Default `item_type="GOODS"`, `tracking_mode="BY_QUANTITY"`.
- `list_items`: after query, build `available_qty_by_item(db)` map and set `current_stock_qty` per item (construct `InvItemOut` with the value, or set attribute before serialization).
- `update_item`: apply new fields; if `barcode` provided, enforce uniqueness excluding self (400 otherwise). Ignore `sku` changes from the form.
- No RBAC change (uses existing `inv_stock` create/edit/delete/view).

## Frontend
1. `client/src/types/inventory.ts` `InvItem`: add `item_type`, `tracking_mode`, `sales_price`, `sales_tax_pct`, `purchase_tax_pct`, `internal_reference`, `barcode`, `hsn_sac_code`, `current_stock_qty`.
2. `client/src/api/inventoryApi.ts`: no new endpoints (create/update/list exist); types flow through.
3. `client/src/features/inventory/InventoryStockPage.tsx` `CatalogueTab`:
   - Form fields exactly as listed; `Current Stock Qty` read-only (`disabled`), 0 for new, item value for edit.
   - Type select `GOODS`/`SERVICE`; Tracking select `BY_QUANTITY`/`BY_SERIAL_NUMBER`; Category select from `useListCategoriesQuery`.
   - Sales Price / Purchase Cost numeric `step="0.01"`; tax `%` numeric.
   - Add Edit (row action, prefilled, calls `useUpdateItemMutation`) and Delete (row action, `useDeleteItemMutation`, confirm).
   - List columns: SKU, Name, Type, Tracking, Current Stock, Sales Price, Purchase Cost, Actions.
   - Empty state unchanged; no demo data.

## Validation (per AGENTS.md field rule — verify end-to-end vs DB)
- Model columns + types + barcode unique index present.
- `alembic upgrade head` succeeds; `downgrade` works.
- Schemas create/update/out include every new field.
- API: POST create (auto SKU, defaults, barcode dup -> 400); PATCH update (barcode dup -> 400); GET list returns `current_stock_qty` reflecting balances.
- DB round-trip: write a new item via API/service, read back all fields; post a receipt and confirm `current_stock_qty` increases.
- Frontend: `npx tsc --noEmit` clean for inventory files; add/edit/delete round-trip in the catalogue.
- Report explicitly whether DB round-trip was actually executed.

## Risks
- Altering `purchase_price` precision can round existing values (greenfield, no real data yet).
- Auto-SKU sequence must be race-safe (reuse `generate_next_document_number`, which locks).
- Relaxing serial requirement must not break existing always-track data (all current balances have serial/batch; `BY_QUANTITY` items simply allow blanks going forward).

---

# Change Set: Catalogue List Columns + 3-Dot Action Menu

Goal: change the Stock -> Catalogue table to the required columns and move Edit/Delete into a 3-dot menu. UI-only; no backend/schema/API changes.

## Required columns (in order)
1. Internal Reference (`internal_reference`, `-` if empty)
2. Name (`name`)
3. Type (`item_type` shown as `Goods`/`Service`)
4. Category (category name resolved from `category_id` via the already-fetched `categories`; `-` if none)
5. Stock Qty (`current_stock_qty`)
6. Barcode (`barcode`, `-` if empty)
7. Sales Price (`money(sales_price)`)
8. Actions (3-dot menu)

SKU and Purchase Cost columns are removed from the list (fields remain in the form/DB).

## Implementation (single file: `client/src/features/inventory/InventoryStockPage.tsx`)
- Imports: add `MoreVertical` from `lucide-react`; add `Menu`, `IconButton` from `@mui/material`.
- In `CatalogueTab`:
  - Add `const categoryMap = useMemo(() => Object.fromEntries(categories.map((c) => [c.id, c.name])), [categories]);`
  - Add state: `const [menuAnchor, setMenuAnchor] = useState<null | HTMLElement>(null);` and `const [menuItem, setMenuItem] = useState<InvItem | null>(null);`
  - Replace the `<thead>` header array with `['Internal Reference', 'Name', 'Type', 'Category', 'Stock Qty', 'Barcode', 'Sales Price', 'Actions']`.
  - Replace each `<tr>` body to render the 8 cells above; Type via `i.item_type === 'SERVICE' ? 'Service' : 'Goods'`; Category via `categoryMap[i.category_id as number] || '-'`.
  - Actions cell: `<IconButton size="small" onClick={(e) => { setMenuAnchor(e.currentTarget); setMenuItem(i); }}><MoreVertical size={16} /></IconButton>`.
  - Add one shared `<Menu anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={() => setMenuAnchor(null)}>` with two `<MenuItem>`s:
    - Edit -> `if (menuItem) openEdit(menuItem); setMenuAnchor(null);`
    - Delete -> `if (menuItem) remove(menuItem); setMenuAnchor(null);`
  - Keep existing `openAdd`, `openEdit`, `save`, `remove`, and the add/edit dialog unchanged.
- No changes to `BalancesTab`, `MovesTab`, API, types, or backend.

## Validation
- `npx tsc --noEmit` clean for inventory files.
- Manual: catalogue shows the 7 columns + Actions; 3-dot opens menu with Edit/Delete; Edit opens prefilled dialog; Delete confirms and removes; empty category/barcode/internal reference render `-`.

## Risks
- None material; purely presentational. `MoreVertical` and MUI `Menu`/`IconButton` are already available in the project dependencies.

---

# Change Set: Item Master Import (Excel/CSV)

Goal: let users bulk-import the item master from an Excel/CSV file with all item fields, using the existing `UniversalImportModal` wizard, backed by a new atomic bulk endpoint.

## Resolved Decisions
- Reuse `client/src/components/ui/UniversalImportModal.tsx` (client-side SheetJS parse -> column mapping -> `onImport(mappedRows)`).
- Entry point: Catalogue tab header gets **Import** and **Download Template** buttons (next to Add Item).
- Duplicate policy: **create-only, skip** rows whose Barcode already exists. Rows without a barcode always create.
- Category: resolve by name/code case-insensitively; if not found, leave `category_id = null` (no auto-create).
- Validation: **atomic** — validate every row first; if any row is invalid, write nothing and return 400 with row-level errors. Barcode duplicates are "skipped", not errors.
- Template: headers-only `.xlsx` (no sample rows, per no-demo-data rule).
- Permission: `require_permission("import", "inv_stock")` (standard `import` action already exists).
- SKU auto-generated per created row; `current_stock_qty` in the file is ignored (computed).

## Import columns (ERP field keys)
`name` (required), `category`, `item_type` (GOODS/SERVICE), `tracking_mode` (BY_QUANTITY/BY_SERIAL_NUMBER), `sales_price`, `sales_tax_pct`, `purchase_price`, `purchase_tax_pct`, `internal_reference`, `barcode`, `hsn_sac_code`.

## Backend
1. `server/app/schemas/inventory.py`: add
   - `InvItemImportRow` (all Optional[str] except `name: str`), 
   - `InvItemImportRequest { rows: List[InvItemImportRow] }`,
   - `InvItemImportResult { created: int; skipped: int; failed: int; errors: List[str] }`.
2. `server/app/api/v1/inventory.py`: add `POST /items/import` (`require_permission("import","inv_stock")`):
   - Parse/normalize each row in memory: `item_type` upper in {GOODS,SERVICE} (blank -> GOODS); `tracking_mode` upper in {BY_QUANTITY,BY_SERIAL_NUMBER} (blank -> BY_QUANTITY); numeric fields via `float()` (blank -> 0); invalid number/enum or blank `name` -> append `Row N: <message>` to errors.
   - Resolve category: `InvCategory` match on `name`/`code` case-insensitive; else `None`.
   - If any errors -> `HTTPException(400, detail=errors)` with **no writes**.
   - Otherwise in one transaction: for each row, if `barcode` present and `InvItem.barcode` exists -> `skipped += 1`; else create `InvItem` with `sku = generate_next_document_number(db, "inventory_item", default_prefix="ITEM-", default_padding=4)`, barcode normalized (blank -> None), and fields. `created += 1`. Single `db.commit()`; on exception `db.rollback()` and 400.
   - Return `InvItemImportResult`.
   - No model/migration changes.
3. No RBAC seed change (uses existing `inv_stock:import`).

## Frontend
4. `client/src/api/inventoryApi.ts`: add `importItems: build.mutation<InvItemImportResult, { rows: Record<string,string>[] }>` -> `POST /inventory/items/import`; export `useImportItemsMutation`; invalidate `InvItems`/`InvStock`.
5. `client/src/components/ui/UniversalImportModal.tsx`: add optional `showDuplicateOptions?: boolean` (default `true`); when `false`, hide the duplicate-handling `Paper` (items use server-side create-only/skip). No other behavior change.
6. `client/src/features/inventory/InventoryStockPage.tsx` `CatalogueTab`:
   - State `importOpen`.
   - Header buttons: `Import` (opens modal) and `Download Template` (builds headers-only xlsx via `import * as XLSX from 'xlsx'`, `XLSX.writeFile`).
   - `erpFields` = the 11 keys above (`name` required).
   - `onImport(mappedRows)`: call `importItems({ rows: mappedRows })`; on success return `created` (modal shows count) and `showToast` if `skipped>0`; on failure `throw new Error(formatted detail)` so the modal displays the message.
   - Render `<UniversalImportModal open={importOpen} ... showDuplicateOptions={false} />`.

## Validation
- Backend `py_compile`; TestClient (auth overridden) cases: valid rows -> created; duplicate barcode -> skipped; invalid row (bad number / blank name) -> 400 and DB count unchanged (atomic). Verify columns round-trip.
- Frontend `npx tsc --noEmit` clean for inventory files.
- Manual: Download Template -> fill -> Import -> success count; re-import same file -> all skipped.

## Risks
- Concurrent imports of the same new barcode can race on the unique index; atomic rollback would reject the batch (acceptable, user re-runs).
- Number parsing assumes dot decimals; locale-formatted numbers (e.g. "1.000,00") are out of scope.
- Shared modal has some hardcoded "Employee" copy; left as-is (only duplicate options hidden for items).

---

# Change Set: Barcode Visibility Clarification (no model change)

## Model clarification (confirmed)
- A different barcode = a **different item**. `inv_items.barcode` stays unique and item-level; no multi-barcode table and no migration.
- One item with multiple receipts/batches shows a single **aggregated Stock Qty** in the catalogue (`current_stock_qty` = sum of balances). Its Barcode column shows that item's barcode.
- Import creates one item per row; rows whose barcode already exists are skipped.

## UI change (single file: `client/src/features/inventory/InventoryStockPage.tsx`)
- `BalancesTab`: insert a `Barcode` column after `Item`; cell value `itemMap[b.item_id]?.barcode || '-'`. Header array becomes `['Item', 'Barcode', 'Store', 'Batch', 'Serial', 'Expiry', 'Qty', 'Avg Cost']`.
- `MovesTab`: insert a `Barcode` column after `Item`; cell value `itemMap[m.item_id]?.barcode || '-'`. Header array becomes `['Date', 'Item', 'Barcode', 'Type', 'Qty', 'Unit Cost', 'Document']`.
- No API/type/backend changes (barcode already returned on `InvItem`).

## Validation
- `npx tsc --noEmit` clean for inventory files.
- Manual: catalogue shows aggregated qty + barcode per item; Stock by Location and Movement History show the barcode column ('-' when absent).

---

# Change Set: Work Order Dialogs UI Polish (styling only)

Goal: tighten and modernize the **Create New Work Order** and **Manage Work Order** dialogs in `client/src/components/vehicleService/VSWorkOrdersTab.tsx` **without changing any field, field order, or field placement**. No API/state/logic changes.

## Hard constraints
- Do **not** add/remove/reorder fields or move fields between columns.
- Do **not** change form state, validation, submit, auto-save, or workflow actions.
- Only styling/layout tokens and container structure (borders/spacing/radii/scroll/footer/header close).

## Target design tokens
- Dialog: centered, `maxWidth: 1120`, `height: { xs:'auto', md:'88vh' }`, `maxHeight: '90vh'`, `borderRadius: 12`, internal scroll; backdrop `rgba(15,23,42,0.45)`.
- Spacing scale: related items `gap:1` (8px), fields `gap:2` (16px), major sections `gap:3` (24px).
- Radii: dialog `12`, cards/sections `8`, controls `6`; `Chip` stays pill.
- Controls: `size="small"`, input height ~36, `slotProps={{ inputLabel:{ shrink:true } }}`, helper text `fontSize:10.5`.
- Changelog column: fixed `flex: '0 0 300px'`, `maxWidth:300`, independently scrollable.

## Create dialog (currently ~lines 2155–2691)
1. ` maxWidth={false}` → `maxWidth="lg"` (or keep false) and set Paper `maxWidth:1120`, `height:{xs:'auto',md:'88vh'}`, `maxHeight:'90vh'`, `borderRadius:'12px'`; add backdrop tint.
2. Header: add a small `IconButton` (X, already imported) on the right that calls `setIsNewDialogOpen(false)`; keep the "NEW" chip.
3. `DialogContent`: `p:{xs:2,md:2}`, `gap:3`, keep `overflow` behavior.
4. Left column: `gap:2`; convert the small `Paper variant="outlined"` groups (Vehicle & Customer ~2227, assignment ~2369, Source ~2460, Description ~2514, notes ~2558) to **borderless** sections: remove `variant="outlined"`, set `p:0`, `borderRadius:8`, and separate with `borderBottom:'1px solid #EEF2F0'` + `pb:2` (last section no border). Keep section caption labels and field order.
5. Compact the Source field (~2473) and Problem Description (~2548, `rows={3}`→`rows={2}`); tighten helper text.
6. Right column (~2575): change to fixed `flex:'0 0 300px'`, `maxWidth:300`, `borderRadius:8`; remove the inner `Divider` (~2621) and rely on spacing; keep custom fields but compact (`gap:1.5`).
7. Footer (~2661): make slim (`px:3, py:1.5`); keep the primary "Create Work Order" and a small "Cancel"; remove the long helper caption (or shorten).

## Manage dialog (currently ~lines 2697–4294)
1. Paper: `maxWidth:1120`, `height:{xs:'auto',md:'88vh'}`, `maxHeight:'90vh'`, `borderRadius:'12px'`; backdrop tint.
2. Header (~2729): add a small Close `IconButton` (X) calling `handleCloseSelectedComplaint()`; keep title/status/severity chips.
3. `DialogContent`: `p:2`, `gap:3`.
4. Left column (~2776): `gap:2`; convert small `Paper variant="outlined"` groups (Vehicle ~2793, Assignment ~2854, Details/Save Details ~2981, and the checklist/attachment cards ~3511/3652/3732/3812/3892) to borderless sections with `borderRadius:8` + light `borderBottom` separators; keep "Save Details" button inside the details section. Preserve field order and the tabbed sections.
5. Right changelog column (~4028): fixed `0 0 300px`, `maxWidth:300`, `borderRadius:8`; remove the tall `Divider` (~4143); make the notes list `overflowY:auto` with `gap:0.75`.
6. Changelog entries (~4162): borderless compact timeline — remove per-entry card border/shadow, use `borderLeft:'2px solid'` accent (blue for status change, green otherwise) + small dot, `p:1`, `borderRadius:6`, hairline separator; keep recent-first sort.
7. Footer (~4224): slim (`px:3, py:1.5`); **remove the "Close" button**; keep auto-save status and the "Close Work Order" action (RESOLVED only). Header Close replaces dismissal.

## Validation
- `npx tsc --noEmit` clean (no new errors).
- Manual: open Create and Manage; confirm dialog is centered/capped with internal scroll; page behind dimmed; no field moved/removed; vehicle+assignment grouped; changelog narrow + independently scrollable + recent-first; footer slim; header Close works; Save Details and Close Work Order still function; responsive xs stacks columns.

## Risks
- File is ~4500 lines; apply edits region-by-region and keep JSX balanced.
- Do not alter `Grid item` spans/order (field alignment must stay).
- Preserve auto-save effects and workflow action handlers untouched.

---

# Change Set: Align Manage Work Order field placement to Create New Work Order

Goal: reorder/relocate the **Manage Work Order** left-column fields so their placement matches **Create New Work Order**. **Reorder only** — no feature removal, no behavior change; read-only fields stay read-only. File: `client/src/components/vehicleService/VSWorkOrdersTab.tsx`.

## Target Manage structure (mirror Create)
1. **Top row (unchanged):** `VEHICLE & CUSTOMER DETAILS` (left) + `Assign Technician` (right).
2. **REPORTED BY** section (new Paper, placed after the top row, before the tabs) — mirrors Create's block:
   - Reporter Name (read-only text), Reporter Phone (read-only text), **Source** (editable `AppDropdown`, same disabled logic), Address (read-only).
   - Remove Reported By/Address/Source from the Vehicle card.
3. **Tabs** (unchanged): Service Workflow / Issue Matrix / Technician Advice.
4. **Tab 0 → SERVICE WORKFLOW** paper:
   - Move **Category** + **Problem Description** here (from the current Details card), at the top of the paper, matching Create.
   - Keep the existing workflow fields (delivery date, service type, odometer, etc.) and the checklists/attachments below them.
   - Keep the **Save Details** button (relocated with the details; same `handleSaveIntakeDetails`).
5. **AFFECTED KIT COMPONENT** section at the **bottom** of the left column (after the tabs/panel), moved out of the Assign Technician card; keep the component label, serial, and `Replace This Component Serial` button.
6. Remove the now-empty Details card (Category/Description/Save Details) from its current pre-tabs position.

## Ordered tasks
1. Read/confirm exact JSX boundaries: top Grid close (~2979), Details card (~2981–3019), fieldset+Tabs (~3021–3045), Service Workflow Paper (~3506–4020), left-column close (~4024–4025).
2. Vehicle card (~2793–2849): delete the `Reported By`, `Address`, and `Source` blocks; keep vehicle/owner/contact/installation/location.
3. Assign Technician card (~2854–2977): delete the `affected_component_label` block; keep technician, severity, job-work, timers.
4. Replace the Details card (~2981–3019) with the **REPORTED BY** Paper (read-only name/phone/address + editable Source + Save Details moved out).
5. In Tab 0 Service Workflow Paper (~3506): insert Category + Problem Description at the top (with `disabled={!selectedComplaint.assigned_to_id}`), then existing fields/checklists; place **Save Details** after the description.
6. Add **AFFECTED KIT COMPONENT** Paper after the tabs/fieldset (before left-column close), reusing the moved component block + Replace button.
7. Do not change any state, handlers, `disabled` expressions, or API calls — only JSX position.

## Validation
- `npx tsc --noEmit` clean for `VSWorkOrdersTab`.
- Manual: Manage shows Vehicle+Assignment → Reported By/Source → Tabs → Service Workflow(Category, Description, Save Details, workflow, checklists) → Affected Kit Component; all Manage actions (assign, replace component, save details, issue matrix, technician advice, close) still work; read-only fields remain read-only.

## Risks
- Large JSX moves can unbalance tags; move whole blocks and re-run typecheck.
- Keep the `fieldset` disabled semantics intact when relocating Category/Description into it.
- Do not alter Create form (reference only).

---

# Change Set: Unify Create + Manage Work Order into one shared form (presentational)

Goal: one shared left-form component used by both dialogs, with Create’s placement as the reference. **Both dialogs keep their own state/handlers**; the component is presentational (`mode` + props/nodes). No behavior change. File: new `client/src/components/vehicleService/WorkOrderForm.tsx` + edits to `VSWorkOrdersTab.tsx`.

## New component API (`WorkOrderForm.tsx`)
```ts
type WorkOrderFormProps = {
  mode: 'create' | 'manage';
  vehicleSection: React.ReactNode;               // create: search+summary; manage: read-only summary+location
  assignedTo: number | ''; onAssignedToChange: (v: number | '') => void;
  severity: string; onSeverityChange: (v: string) => void;
  jobWorkAssignedTo: number | ''; onJobWorkAssignedToChange: (v: number | '') => void;
  assignmentDisabled?: boolean; timers: React.ReactNode;
  reportedBy: string; reportedPhone: string; reporterAddress: string;
  reportedByEditable?: boolean;                  // create true, manage false
  onReportedByChange?: (v: string) => void; onReportedPhoneChange?: (v: string) => void;
  onReporterAddressChange?: (v: string) => void;
  source: string; onSourceChange: (v: string) => void;
  sourceOptions: { value: string; label: string }[]; sourceDisabled?: boolean;
  category: string; onCategoryChange: (v: string) => void; categoryDisabled?: boolean;
  description: string; onDescriptionChange: (v: string) => void; descriptionDisabled?: boolean;
  saveDetails?: React.ReactNode;                 // manage Save Details button
  tabs: { label: string; disabled?: boolean }[]; tabValue: number; onTabChange: (v: number) => void;
  fieldsetDisabled?: boolean;                    // manage: disable tabs when unassigned
  workflowChildren?: React.ReactNode;            // manage extra workflow fields + checklists
  issueMatrixPanel?: React.ReactNode;            // manage tab 1
  technicianAdvicePanel?: React.ReactNode;       // manage tab 2
  componentSection?: React.ReactNode;            // create Affected Kit Component
};
```

## Component layout (Create order)
1. `vehicleSection`
2. Assignment card (Assigned Technician, Severity, Job Work Assigned to, `timers`)
3. REPORTED BY card (Name, Phone, Source, Address; editable only when `reportedByEditable`)
4. Tabs (`tabs`/`tabValue`/`onTabChange`), wrapped in a `fieldset disabled={fieldsetDisabled}` when provided
5. Tab 0 → SERVICE WORKFLOW paper: Category + Problem Description + `saveDetails` + `workflowChildren`
6. Tab 1 → `issueMatrixPanel`; Tab 2 → `technicianAdvicePanel`
7. `componentSection` (create only)

## Edits to `VSWorkOrdersTab.tsx`
1. **Create dialog** (~2194–2572): replace the entire left `<Box>` with `<WorkOrderForm mode="create" ... />`:
   - `vehicleSection` = existing vehicle search + selected-kit summary.
   - assignment from `newAssignedTo/newSeverity/newJobWorkAssignedTo`; `timers` = the static start/end/total block.
   - `reportedByEditable` with `newReportedBy/newReportedPhone/newReporterAddress/newSource`.
   - `category=newCategory`, `description=newDescription`.
   - `tabs=[{Service Workflow},{Issue Matrix,disabled},{Technician Advice,disabled}]`, `tabValue=0`, `onTabChange=()=>{}`.
   - `componentSection` = existing Affected Kit Component block (when `selectedKit`).
2. **Manage dialog** (~2776–4007): replace the left `<Box>` with `<WorkOrderForm mode="manage" ... />`:
   - `vehicleSection` = existing read-only vehicle/customer + `LocationDisplay`.
   - assignment from `selectedComplaint.assigned_to_id` (`onAssignedToChange = handleAssignUser`), `manageSeverity`, `manageJobWorkAssignedTo`; `timers` = live timer block.
   - `reportedByEditable=false`, values from `selectedComplaint.reported_*`, `source=manageSource`.
   - `category=manageCategory`, `description=manageDescription`, `saveDetails` = Save Details button (`handleSaveIntakeDetails`).
   - `tabs` functional, `tabValue=selectedWorkOrderTab`, `onTabChange=setSelectedWorkOrderTab`, `fieldsetDisabled={!selectedComplaint.assigned_to_id}`.
   - `workflowChildren` = existing manage workflow fields + checklists/attachments (moved into tab 0).
   - `issueMatrixPanel` / `technicianAdvicePanel` = existing tab 1 / tab 2 content.
3. Keep dialog shells, headers, footers, right changelog panels, all state/effects/handlers unchanged.
4. Delete the now-duplicated left-column markup from both dialogs.

## Validation
- `npx tsc --noEmit` clean.
- Manual: Create unchanged visually/functionally; Manage identical to current but rendered via shared component; assign, save details, issue matrix, technician advice, checklists, close, and create submit all work; read-only fields stay read-only; responsive stacking intact.

## Risks
- Large extraction; move whole blocks and keep JSX balanced.
- Preserve `disabled`/fieldset semantics and all handler wiring.
- Do not change Create behavior (reference only).

---

# Change Set: Work Order “Components” tab + store mark-done (Parts Issues)

Goal: add a **Components** tab (Manage only, after Technician Advice) to raise a component indent to inventory as a line-by-line request (item, qty, read-only cost, total). The request appears in **Inventory Transactions → Parts Issues**, where a store in-charge selects store/location/bin and **marks all or selected lines done**, posting stock + job cost per line.

## Resolved decisions
- Store/location/bin chosen by store in-charge at mark-done; request lines are store-agnostic.
- Mark-done posts stock (ISSUE) + writes `VSServiceCost` per selected line; only those lines become done; header APPROVED when all lines done.
- Price auto-filled from `inv_items.purchase_price`, read-only; line/grand totals shown.
- Components tab functional in Manage only; disabled in Create.

## Data model (`server/app/models/inventory.py`)
- `InvIssueLine`: make `store_id`, `location_id`, `bin_id` **nullable**; add `is_done: bool default False`, `done_at: datetime|null`, `done_by_id: FK users|null`.
- `InvIssue`: no new column required; use `status=PENDING_APPROVAL` as “requested/indented”, `APPROVED` when all lines done.
- Migration `20261130_inv_issue_line_done` (down_revision `20261128_expand_inv_items`): batch alter `inv_issue_lines` to drop NOT NULL on store/location/bin and add the 3 columns (defensive/idempotent).

## Schemas (`server/app/schemas/inventory.py`)
- `InvIssueLineCreate`: `store_id/location_id/bin_id` optional.
- `InvIssueLineOut`: add `is_done`, `done_at`, `done_by_id`.
- Add `InvIssueMarkDoneRequest { line_ids?: number[]; store_id: number; location_id: number; bin_id: number }`.

## Service (`server/app/services/inventory_service.py`)
- Refactor `post_issue` → `post_issue_lines(db, issue, line_ids, user_id, store_id, location_id, bin_id)`:
  - For each selected line not `is_done`: default its store/location/bin from args if null; `apply_delta(... ISSUE ...)`; set `unit_cost` to actual; `is_done=True`, `done_at`, `done_by_id`; append `VSServiceCost` line.
  - After loop: if all lines `is_done` → `issue.status=APPROVED`, set approved_by/at.
- Keep `post_issue` as a thin wrapper calling `post_issue_lines` with all line ids (for existing approve).

## API (`server/app/api/v1/inventory.py`)
- `POST /issues/{id}/mark-done` (`require_permission("approve","inv_transactions")`): body `InvIssueMarkDoneRequest`; 400 if no pending lines; call service; commit; return issue.
- `POST /issues` (create): accept optional store/bin (already optional in schema) and create lines with `is_done=False`; status as provided (Components tab sends PENDING_APPROVAL).
- Existing `approve` delegates to mark-done (all).
- Components tab uses `GET /issues?complaint_id=` (already supported) and `PATCH /issues/{id}` for line edits (draft/pending).

## Shared form (`client/src/components/vehicleService/WorkOrderForm.tsx`)
- Add prop `componentsPanel?: React.ReactNode`; render when `tabValue === 3`.
- Tabs are data-driven; no other change.

## Manage wiring (`VSWorkOrdersTab.tsx`)
- `tabs` add `{ label: 'Components' }` (4th); `selectedWorkOrderTab` already supports 0–3.
- `componentsPanel={<ComponentsPanel complaintId={selectedComplaint.id} />}`.
- Create `client/src/components/vehicleService/ComponentsPanel.tsx`:
  - List all `InvIssue` for the complaint (use `useListIssuesQuery({ complaint_id })`), each with lines (item name, qty, cost, line total, status/done).
  - Add-line editor: item select (from `useListItemsQuery`), qty, auto price (read-only), remove.
  - “Indent to Inventory” → `createIssue({ complaint_id, issue_date: today, lines: [{item_id, qty, unit_cost, batch_no:'', serial_no:''}] })` (status PENDING_APPROVAL).
  - Grand total; empty state; no demo data.
- Create form tabs add `{ label: 'Components', disabled: true }`.

## Parts Issues UI (`client/src/features/inventory/InventoryTransactionsPage.tsx`)
- For `tab === 'issue'`, render an expandable row: header (number, complaint, status) + line table with checkboxes, item, qty, cost, done state.
- Store/location/bin selectors (header-level) + buttons **Mark Done (selected)** and **Mark Done (all)** → `markDoneIssue({ id, body: { line_ids?, store_id, location_id, bin_id } })`.
- Disable done lines; show “Approved” when all done.

## API slice (`client/src/api/inventoryApi.ts`)
- Add `markDoneIssue` mutation; export hook; invalidate `InvTransactions`/`InvStock`.

## Validation
- Backend compile; `alembic upgrade head`; TestClient: create indent (store null) → mark-done subset → stock/cost posted for subset, others pending → mark-done rest → APPROVED; DB count checks.
- Frontend `npx tsc --noEmit` clean.
- Manual: Components tab add/indent; Parts Issues select all/selected + mark done; job cost reflects.

## Risks
- Nullable store/bin requires service guards (400 if still null at mark-done).
- Partial posting must be idempotent (skip `is_done` lines).
- Keep existing approve behavior working.