import { useMemo, useState } from 'react';
import {
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Paper,
  Tab,
  TablePagination,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import { Plus } from 'lucide-react';

import EmptyState from '@/components/ui/EmptyState';
import { ErrorState, PageLoader } from '@/components/ui/PageState';
import SearchableSelect from '@/components/ui/SearchableSelect';
import { useToast } from '@/components/ui/ToastHost';
import {
  useApproveAdjustmentMutation,
  useApproveGoodsReceiptMutation,
  useApproveIssueMutation,
  useApprovePurchaseOrderMutation,
  useApprovePurchaseRequestMutation,
  useApproveReturnMutation,
  useApproveTransferMutation,
  useCancelAdjustmentMutation,
  useCancelGoodsReceiptMutation,
  useCancelIssueMutation,
  useCancelPurchaseOrderMutation,
  useCancelPurchaseRequestMutation,
  useCancelReturnMutation,
  useCancelTransferMutation,
  useCreateAdjustmentMutation,
  useCreateGoodsReceiptMutation,
  useCreateIssueMutation,
  useCreatePoFromPrMutation,
  useCreatePurchaseOrderMutation,
  useCreatePurchaseRequestMutation,
  useCreateReturnMutation,
  useCreateTransferMutation,
  useListAdjustmentsQuery,
  useListBalancesQuery,
  useListGoodsReceiptsQuery,
  useListIssuesQuery,
  useListItemsQuery,
  useMarkDoneIssueMutation,
  useListLocationsQuery,
  useListPurchaseOrdersQuery,
  useListPurchaseRequestsQuery,
  useListReturnsQuery,
  useListSerialsQuery,
  useListStoresQuery,
  useListSuppliersQuery,
  useListTaxRatesQuery,
  useListTransfersQuery,
  useListUnitsQuery,
  useSubmitAdjustmentMutation,
  useSubmitGoodsReceiptMutation,
  useSubmitIssueMutation,
  useSubmitPurchaseOrderMutation,
  useSubmitPurchaseRequestMutation,
  useSubmitReturnMutation,
  useSubmitTransferMutation,
  useUpdatePurchaseOrderMutation,
  useUpdatePurchaseRequestMutation,
} from '@/api/inventoryApi';
import type { InvDocStatus, InvIssue } from '@/types/inventory';

const money = (v: number) => `₹${v.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const TABS = [
  { key: 'pr', label: 'Purchase Requests' },
  { key: 'po', label: 'Purchase Orders' },
  { key: 'gr', label: 'Goods Receipts' },
  { key: 'issue', label: 'Parts Issues' },
  { key: 'return', label: 'Returns' },
  { key: 'transfer', label: 'Transfers' },
  { key: 'adjustment', label: 'Adjustments' },
] as const;

type TabKey = (typeof TABS)[number]['key'];

export default function InventoryTransactionsPage() {
  const [tab, setTab] = useState<TabKey>('gr');
  const [createOpen, setCreateOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState<any | null>(null);

  const pr = useListPurchaseRequestsQuery();
  const po = useListPurchaseOrdersQuery();
  const gr = useListGoodsReceiptsQuery();
  const issue = useListIssuesQuery();
  const ret = useListReturnsQuery();
  const transfer = useListTransfersQuery();
  const adj = useListAdjustmentsQuery();

  const current = { pr, po, gr, issue, return: ret, transfer, adjustment: adj }[tab];

  return (
    <Box sx={{ pb: 6, width: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
        <Typography sx={{ fontSize: 22, fontWeight: 800, color: '#023020' }}>Inventory Transactions</Typography>
        <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => setCreateOpen(true)}>
          New {TABS.find((t) => t.key === tab)?.label.replace(/s$/, '')}
        </Button>
      </div>
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }} variant="scrollable" scrollButtons="auto">
        {TABS.map((t) => <Tab key={t.key} value={t.key} label={t.label} />)}
      </Tabs>

      {current.isLoading ? <PageLoader /> : current.isError ? <ErrorState onRetry={current.refetch} /> : tab === 'issue' ? (
        <PartsIssuesPanel data={current.data as any[]} />
      ) : (
        <DocList tab={tab} data={current.data as any[]} onEdit={(doc) => { setEditingDoc(doc); setCreateOpen(true); }} />
      )}

      {createOpen && (
        <CreateDocDialog
          tab={tab}
          initialDoc={editingDoc}
          onClose={() => { setCreateOpen(false); setEditingDoc(null); }}
        />
      )}
    </Box>
  );
}

function StatusChip({ status }: { status: InvDocStatus }) {
  const color: any = { DRAFT: 'default', PENDING_APPROVAL: 'warning', APPROVED: 'success', CANCELLED: 'error' }[status] || 'default';
  return <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 10, background: { DRAFT: '#EEF2F0', PENDING_APPROVAL: '#FEF3E7', APPROVED: '#E7F7EF', CANCELLED: '#FDECEC' }[status], color: { DRAFT: '#667085', PENDING_APPROVAL: '#B54708', APPROVED: '#067647', CANCELLED: '#B42318' }[status] }}>{status.replace('_', ' ')}</span>;
}

function numberField(tab: TabKey, d: any): string {
  return ({ pr: d.pr_number, po: d.po_number, gr: d.gr_number, issue: d.issue_number, return: d.return_number, transfer: d.transfer_number, adjustment: d.adj_number } as any)[tab];
}
function dateField(tab: TabKey, d: any): string | null {
  return ({
    pr: d.request_date || d.created_at?.slice(0, 10),
    po: d.order_date || d.created_at?.slice(0, 10),
    gr: d.receipt_date,
    issue: d.issue_date,
    return: d.return_date,
    transfer: d.transfer_date,
    adjustment: d.adj_date,
  } as any)[tab];
}

function DocList({ tab, data, onEdit }: { tab: TabKey; data: any[]; onEdit?: (doc: any) => void }) {
  const { showToast } = useToast();
  const [busyId, setBusyId] = useState<number | null>(null);
  const { data: suppliers = [] } = useListSuppliersQuery();
  const { data: locations = [] } = useListLocationsQuery();
  const [createPoFromPr] = useCreatePoFromPrMutation();

  const supplierMap = useMemo(() => Object.fromEntries(suppliers.map((s) => [s.id, s.name])), [suppliers]);
  const locationMap = useMemo(() => Object.fromEntries(locations.map((l) => [l.id, l.name])), [locations]);

  const submit = {
    pr: useSubmitPurchaseRequestMutation(), po: useSubmitPurchaseOrderMutation(), gr: useSubmitGoodsReceiptMutation(),
    issue: useSubmitIssueMutation(), return: useSubmitReturnMutation(), transfer: useSubmitTransferMutation(), adjustment: useSubmitAdjustmentMutation(),
  }[tab];
  const approve = {
    pr: useApprovePurchaseRequestMutation(), po: useApprovePurchaseOrderMutation(), gr: useApproveGoodsReceiptMutation(),
    issue: useApproveIssueMutation(), return: useApproveReturnMutation(), transfer: useApproveTransferMutation(), adjustment: useApproveAdjustmentMutation(),
  }[tab];
  const cancel = {
    pr: useCancelPurchaseRequestMutation(), po: useCancelPurchaseOrderMutation(), gr: useCancelGoodsReceiptMutation(),
    issue: useCancelIssueMutation(), return: useCancelReturnMutation(), transfer: useCancelTransferMutation(), adjustment: useCancelAdjustmentMutation(),
  }[tab];

  if (data.length === 0) {
    return <EmptyState title="No transactions yet" hint="Create a transaction to get started." />;
  }

  const run = async (fn: any, id: number, label: string) => {
    setBusyId(id);
    try {
      await fn(id).unwrap();
      showToast(`${label} successful.`, 'success');
    } catch (e: any) {
      showToast(e?.data?.detail || `${label} failed.`, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const isPurchaseTab = tab === 'pr' || tab === 'po';
  const headers = isPurchaseTab
    ? ['Number', 'Supplier', 'Ship To', 'Vendor Ref', 'Date', 'Expected Arrival', 'Total', 'Status', 'Actions']
    : ['Number', 'Date', 'Status', 'Actions'];

  return (
    <Paper variant="outlined" sx={{ borderColor: '#E4EBE1', borderRadius: 2, overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ background: '#F7FAF6' }}>
            {headers.map((h) => (
              <th key={h} style={{ textAlign: 'left', padding: '10px 16px', fontSize: 11, color: '#7A8B80', textTransform: 'uppercase' }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((d) => {
            const editable = d.status === 'DRAFT' || d.status === 'PENDING_APPROVAL';
            return (
              <tr key={d.id} style={{ borderTop: '1px solid #F0F4EE' }}>
                <td style={{ padding: '10px 16px', fontSize: 13, fontWeight: 600 }}>{numberField(tab, d)}</td>
                {isPurchaseTab && (
                  <>
                    <td style={{ padding: '10px 16px', fontSize: 12 }}>{d.supplier_id ? (supplierMap[d.supplier_id] || '-') : '-'}</td>
                    <td style={{ padding: '10px 16px', fontSize: 12 }}>{d.ship_to_location_id ? (locationMap[d.ship_to_location_id] || '-') : '-'}</td>
                    <td style={{ padding: '10px 16px', fontSize: 12, color: '#7A8B80' }}>{d.vendor_reference || '-'}</td>
                  </>
                )}
                <td style={{ padding: '10px 16px', fontSize: 12, color: '#7A8B80' }}>{dateField(tab, d) || '-'}</td>
                {isPurchaseTab && (
                  <>
                    <td style={{ padding: '10px 16px', fontSize: 12, color: '#7A8B80' }}>{d.expected_date || '-'}</td>
                    <td style={{ padding: '10px 16px', fontSize: 12, fontWeight: 600 }}>{money(Number(d.total_amount ?? 0))}</td>
                  </>
                )}
                <td style={{ padding: '10px 16px' }}><StatusChip status={d.status} /></td>
                <td style={{ padding: '10px 16px' }}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {isPurchaseTab && d.status === 'DRAFT' && onEdit && (
                      <Button size="small" onClick={() => onEdit(d)}>Edit</Button>
                    )}
                    {d.status === 'DRAFT' && <Button size="small" disabled={busyId === d.id} onClick={() => run(submit[0], d.id, 'Submitted')}>Submit</Button>}
                    {editable && <Button size="small" variant="contained" disabled={busyId === d.id} onClick={() => run(approve[0], d.id, 'Approved')}>Approve</Button>}
                    {editable && <Button size="small" color="error" disabled={busyId === d.id} onClick={() => run(cancel[0], d.id, 'Cancelled')}>Cancel</Button>}
                    {tab === 'pr' && d.status === 'APPROVED' && d.supplier_id && (
                      <Button size="small" variant="outlined" disabled={busyId === d.id} onClick={() => run(createPoFromPr, d.id, 'PO created')}>Create PO</Button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Paper>
  );
}

// ---------------------------------------------------------------------------
// Create / Edit dialog
// ---------------------------------------------------------------------------
function CreateDocDialog({ tab, initialDoc, onClose }: { tab: TabKey; initialDoc?: any; onClose: () => void }) {
  const { showToast } = useToast();
  const { data: items = [] } = useListItemsQuery({ is_active: true });
  const { data: suppliers = [] } = useListSuppliersQuery();
  const { data: stores = [] } = useListStoresQuery();
  const { data: locations = [] } = useListLocationsQuery();
  const { data: units = [] } = useListUnitsQuery();
  const { data: taxRates = [] } = useListTaxRatesQuery();
  const { data: inStockSerials = [] } = useListSerialsQuery({ status: 'IN_STOCK' });
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkItemId, setBulkItemId] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [bulkCost, setBulkCost] = useState(0);

  const createMut = {
    pr: useCreatePurchaseRequestMutation(), po: useCreatePurchaseOrderMutation(), gr: useCreateGoodsReceiptMutation(),
    issue: useCreateIssueMutation(), return: useCreateReturnMutation(), transfer: useCreateTransferMutation(), adjustment: useCreateAdjustmentMutation(),
  }[tab];
  const updatePr = useUpdatePurchaseRequestMutation();
  const updatePo = useUpdatePurchaseOrderMutation();

  const isPurchaseTab = tab === 'pr' || tab === 'po';
  const isEditing = Boolean(initialDoc && isPurchaseTab);

  const today = new Date().toISOString().slice(0, 10);
  const defaultLoc = locations.find((loc) => loc.is_default);
  const storeMap = useMemo(() => Object.fromEntries(stores.map((s) => [s.id, s.name])), [stores]);
  const itemMap = useMemo(() => Object.fromEntries(items.map((i) => [i.id, i])), [items]);
  const taxMap = useMemo(() => Object.fromEntries(taxRates.map((t) => [t.id, Number(t.rate)])), [taxRates]);

  const [header, setHeader] = useState<any>(() => {
    if (isEditing) {
      return {
        date: (tab === 'pr' ? initialDoc.request_date : initialDoc.order_date) || initialDoc.created_at?.slice(0, 10) || today,
        expected_date: initialDoc.expected_date || '',
        supplier_id: initialDoc.supplier_id ?? '',
        ship_to_location_id: initialDoc.ship_to_location_id ?? (defaultLoc?.id || ''),
        vendor_reference: initialDoc.vendor_reference || '',
        notes: initialDoc.notes || '',
      };
    }
    return {
      date: today,
      expected_date: '',
      supplier_id: '',
      ship_to_location_id: isPurchaseTab && defaultLoc ? defaultLoc.id : '',
      vendor_reference: '',
      notes: '',
      complaint_id: '',
      store_id: tab === 'gr' && defaultLoc ? defaultLoc.store_id : '',
      location_id: tab === 'gr' && defaultLoc ? defaultLoc.id : '',
      from_store_id: '',
      to_store_id: '',
      return_type: 'FROM_JOB',
      adjustment_type: 'DAMAGE',
      reason: '',
    };
  });

  function emptyLine() {
    return {
      item_id: '',
      qty: 1,
      unit_id: '',
      unit_price: 0,
      tax_rate_id: '',
      batch_no: '',
      serial_no: '',
      unit_cost: 0,
      store_id: tab === 'gr' && defaultLoc ? defaultLoc.store_id : '',
      location_id: tab === 'gr' && defaultLoc ? defaultLoc.id : '',
      from_location_id: '',
      to_location_id: '',
    };
  }

  const [lines, setLines] = useState<any[]>(() => {
    if (isEditing && Array.isArray(initialDoc.lines) && initialDoc.lines.length > 0) {
      return initialDoc.lines.map((l: any) => ({
        ...emptyLine(),
        item_id: l.item_id,
        qty: l.qty,
        unit_id: l.unit_id ?? '',
        unit_price: tab === 'pr' ? l.est_unit_price : l.unit_price,
        tax_rate_id: l.tax_rate_id ?? '',
      }));
    }
    return [emptyLine()];
  });

  const setLine = (idx: number, patch: any) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));

  const onSelectPurchaseProduct = (idx: number, itemIdRaw: string) => {
    const item = itemMap[Number(itemIdRaw)];
    setLine(idx, {
      item_id: itemIdRaw,
      unit_id: item?.unit_id ?? '',
      unit_price: item?.purchase_price ?? 0,
      tax_rate_id: item?.tax_rate_id ?? '',
    });
  };

  const purchaseTotals = useMemo(() => {
    let untaxed = 0;
    let tax = 0;
    for (const l of lines) {
      const sub = Number(l.qty || 0) * Number(l.unit_price || 0);
      const pct = l.tax_rate_id ? Number(taxMap[Number(l.tax_rate_id)] || 0) : 0;
      untaxed += sub;
      tax += sub * (pct / 100);
    }
    return { untaxed, tax, total: untaxed + tax };
  }, [lines, taxMap]);

  const buildBody = () => {
    if (tab === 'pr') {
      return {
        supplier_id: header.supplier_id ? Number(header.supplier_id) : null,
        ship_to_location_id: header.ship_to_location_id ? Number(header.ship_to_location_id) : null,
        vendor_reference: header.vendor_reference?.trim() || null,
        request_date: header.date || today,
        expected_date: header.expected_date || null,
        notes: header.notes?.trim() || null,
        lines: lines.map((l) => ({
          item_id: Number(l.item_id),
          qty: Number(l.qty),
          unit_id: l.unit_id ? Number(l.unit_id) : null,
          est_unit_price: Number(l.unit_price || 0),
          tax_rate_id: l.tax_rate_id ? Number(l.tax_rate_id) : null,
        })),
      };
    }
    if (tab === 'po') {
      return {
        supplier_id: Number(header.supplier_id),
        ship_to_location_id: header.ship_to_location_id ? Number(header.ship_to_location_id) : null,
        vendor_reference: header.vendor_reference?.trim() || null,
        order_date: header.date || today,
        expected_date: header.expected_date || null,
        notes: header.notes?.trim() || null,
        lines: lines.map((l) => ({
          item_id: Number(l.item_id),
          qty: Number(l.qty),
          unit_id: l.unit_id ? Number(l.unit_id) : null,
          unit_price: Number(l.unit_price || 0),
          tax_rate_id: l.tax_rate_id ? Number(l.tax_rate_id) : null,
        })),
      };
    }
    const baseLines = lines.map((l) => {
      const o: any = { item_id: Number(l.item_id), qty: Number(l.qty), batch_no: l.batch_no || '', serial_no: l.serial_no || '' };
      if (tab === 'gr' || tab === 'adjustment') { o.unit_cost = Number(l.unit_cost); o.store_id = Number(header.store_id); o.location_id = Number(header.location_id); }
      if (tab === 'gr') o.expiry_date = null;
      if (tab === 'issue' || tab === 'return') { o.store_id = Number(header.store_id); o.location_id = Number(header.location_id); }
      if (tab === 'transfer') { o.from_location_id = Number(l.from_location_id); o.to_location_id = Number(l.to_location_id); }
      return o;
    });
    if (tab === 'gr') return { supplier_id: Number(header.supplier_id), receipt_date: header.date, lines: baseLines };
    if (tab === 'issue') return { complaint_id: Number(header.complaint_id), issue_date: header.date, lines: baseLines };
    if (tab === 'return') return { return_type: header.return_type, return_date: header.date, lines: baseLines };
    if (tab === 'transfer') return { from_store_id: Number(header.from_store_id), to_store_id: Number(header.to_store_id), transfer_date: header.date, lines: baseLines };
    return { adjustment_type: header.adjustment_type, reason: header.reason || null, adj_date: header.date, lines: baseLines };
  };

  const save = async () => {
    if (tab === 'po' && !header.supplier_id) {
      showToast('Select a Supplier.', 'error');
      return;
    }
    if (isPurchaseTab && (lines.length === 0 || lines.some((l) => !l.item_id || Number(l.qty) <= 0))) {
      showToast('Select a Product and valid Qty on every line.', 'error');
      return;
    }
    if (storeLoc && (!header.store_id || !header.location_id)) {
      showToast('Select Store and Location in the header.', 'error');
      return;
    }
    if (storeLoc && lines.some((l) => !l.item_id)) {
      showToast('Select Item on every line.', 'error');
      return;
    }
    if (!isPurchaseTab) {
      for (const l of lines) {
        const it = itemMap[Number(l.item_id)];
        if (it?.tracking_mode === 'BY_SERIAL_NUMBER') {
          if (!String(l.serial_no || '').trim()) {
            showToast(`Serial number is required for ${it.name}.`, 'error');
            return;
          }
          if (Math.abs(Math.abs(Number(l.qty || 0)) - 1) > 1e-6) {
            showToast(`${it.name} must have Qty = 1 per serial number.`, 'error');
            return;
          }
        }
      }
    }
    try {
      if (isEditing) {
        const mut = tab === 'pr' ? updatePr[0] : updatePo[0];
        await mut({ id: initialDoc.id, body: buildBody() }).unwrap();
        showToast('Transaction updated.', 'success');
      } else {
        await createMut[0](buildBody()).unwrap();
        showToast('Transaction created.', 'success');
      }
      onClose();
    } catch (e: any) {
      showToast(e?.data?.detail || 'Failed to save transaction.', 'error');
    }
  };

  const needsSupplier = tab === 'po' || tab === 'gr' || tab === 'pr';
  const storeLoc = tab === 'gr' || tab === 'issue' || tab === 'return' || tab === 'adjustment';
  const showCost = tab === 'gr' || tab === 'adjustment';
  const isSaving = createMut[1].isLoading || updatePr[1].isLoading || updatePo[1].isLoading;

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="lg">
      <DialogTitle>
        {isEditing ? `Edit ${numberField(tab, initialDoc)}` : `New ${TABS.find((t) => t.key === tab)?.label.replace(/s$/, '')}`}
      </DialogTitle>
      <DialogContent dividers>
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 2, pt: 1 }}>
          {needsSupplier && (
            <SearchableSelect
              required={tab === 'po'}
              label="Supplier Name"
              options={suppliers.map((s) => ({ value: s.id, label: s.name }))}
              value={header.supplier_id}
              onChange={(val) => setHeader({ ...header, supplier_id: val })}
            />
          )}
          {isPurchaseTab && (
            <>
              <TextField
                select
                label="Ship To"
                value={header.ship_to_location_id}
                onChange={(e) => setHeader({ ...header, ship_to_location_id: e.target.value })}
              >
                <MenuItem value="">— Select Location —</MenuItem>
                {locations.filter((l) => l.is_active).map((loc) => (
                  <MenuItem key={loc.id} value={loc.id}>
                    {storeMap[loc.store_id] ? `${storeMap[loc.store_id]} — ` : ''}{loc.name}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                label="Vendor Reference"
                value={header.vendor_reference}
                onChange={(e) => setHeader({ ...header, vendor_reference: e.target.value })}
              />
              <TextField
                label="Date"
                type="date"
                value={header.date}
                onChange={(e) => setHeader({ ...header, date: e.target.value })}
                InputLabelProps={{ shrink: true }}
              />
              <TextField
                label="Expected Arrival Date"
                type="date"
                value={header.expected_date}
                onChange={(e) => setHeader({ ...header, expected_date: e.target.value })}
                InputLabelProps={{ shrink: true }}
              />
              <TextField
                label="Notes"
                value={header.notes}
                onChange={(e) => setHeader({ ...header, notes: e.target.value })}
              />
            </>
          )}
          {tab === 'issue' && (
            <TextField label="Service Job (Complaint ID)" value={header.complaint_id} onChange={(e) => setHeader({ ...header, complaint_id: e.target.value })} />
          )}
          {tab === 'return' && (
            <TextField select label="Return Type" value={header.return_type} onChange={(e) => setHeader({ ...header, return_type: e.target.value })}>
              <MenuItem value="FROM_JOB">From Job</MenuItem>
              <MenuItem value="TO_SUPPLIER">To Supplier</MenuItem>
            </TextField>
          )}
          {tab === 'adjustment' && (
            <TextField select label="Adjustment Type" value={header.adjustment_type} onChange={(e) => setHeader({ ...header, adjustment_type: e.target.value })}>
              <MenuItem value="DAMAGE">Damage</MenuItem>
              <MenuItem value="WRITE_OFF">Write Off</MenuItem>
              <MenuItem value="COUNT">Count</MenuItem>
              <MenuItem value="OTHER">Other</MenuItem>
            </TextField>
          )}
          {tab === 'transfer' ? (
            <>
              <SearchableSelect
                label="From Store"
                options={stores.map((s) => ({ value: s.id, label: s.name }))}
                value={header.from_store_id}
                onChange={(val) => setHeader({ ...header, from_store_id: val })}
              />
              <SearchableSelect
                label="To Store"
                options={stores.map((s) => ({ value: s.id, label: s.name }))}
                value={header.to_store_id}
                onChange={(val) => setHeader({ ...header, to_store_id: val })}
              />
            </>
          ) : !isPurchaseTab ? (
            <TextField label={tab === 'gr' ? 'Receipt Date' : tab === 'issue' ? 'Issue Date' : tab === 'return' ? 'Return Date' : 'Date'} type="date" value={header.date} onChange={(e) => setHeader({ ...header, date: e.target.value })} InputLabelProps={{ shrink: true }} />
          ) : null}
          {tab === 'adjustment' && (
            <TextField label="Reason" value={header.reason} onChange={(e) => setHeader({ ...header, reason: e.target.value })} />
          )}
          {storeLoc && (
            <>
              <SearchableSelect
                label="Store"
                disabled={tab === 'gr'}
                options={stores.map((s) => ({ value: s.id, label: s.name }))}
                value={tab === 'gr' && defaultLoc ? defaultLoc.store_id : header.store_id}
                onChange={(val) => setHeader({ ...header, store_id: val, location_id: '' })}
              />
              <SearchableSelect
                label="Location"
                disabled={tab === 'gr'}
                options={locations
                  .filter((loc) => !header.store_id || String(loc.store_id) === String(header.store_id))
                  .map((loc) => ({ value: loc.id, label: loc.name }))}
                value={tab === 'gr' && defaultLoc ? defaultLoc.id : header.location_id}
                onChange={(val) => setHeader({ ...header, location_id: val })}
              />
            </>
          )}
        </Box>

        <Typography sx={{ fontSize: 12, fontWeight: 700, color: '#7A8B80', textTransform: 'uppercase', mt: 2.5, mb: 1 }}>
          {isPurchaseTab ? 'Item Details' : 'Lines'}
        </Typography>

        {isPurchaseTab ? (
          <>
            <Box sx={{ display: 'grid', gridTemplateColumns: '2.5fr 0.8fr 1fr 1fr 1.3fr 1fr auto', gap: 1, mb: 1, px: 0.5 }}>
              {['Product', 'Qty', 'Unit', 'Unit Price', 'Taxes', 'Amount', ''].map((h) => (
                <Typography key={h} sx={{ fontSize: 11, fontWeight: 700, color: '#7A8B80', textTransform: 'uppercase' }}>{h}</Typography>
              ))}
            </Box>
            {lines.map((l, idx) => {
              const lineAmount = Number(l.qty || 0) * Number(l.unit_price || 0);
              return (
                <Box key={idx} sx={{ display: 'grid', gridTemplateColumns: '2.5fr 0.8fr 1fr 1fr 1.3fr 1fr auto', gap: 1, mb: 1, alignItems: 'center' }}>
                  <SearchableSelect
                    size="small"
                    label="Product"
                    options={items.map((i) => ({ value: i.id, label: i.sku ? `${i.name} (${i.sku})` : i.name }))}
                    value={l.item_id}
                    onChange={(val) => onSelectPurchaseProduct(idx, val)}
                  />
                  <TextField
                    size="small"
                    type="number"
                    inputProps={{ min: 0.01, step: 'any' }}
                    value={l.qty}
                    onChange={(e) => setLine(idx, { qty: e.target.value })}
                  />
                  <TextField
                    select
                    size="small"
                    value={l.unit_id}
                    onChange={(e) => setLine(idx, { unit_id: e.target.value })}
                  >
                    <MenuItem value="">—</MenuItem>
                    {units.filter((u) => u.is_active).map((u) => <MenuItem key={u.id} value={u.id}>{u.name}</MenuItem>)}
                  </TextField>
                  <TextField
                    size="small"
                    type="number"
                    inputProps={{ min: 0, step: 'any' }}
                    value={l.unit_price}
                    onChange={(e) => setLine(idx, { unit_price: e.target.value })}
                  />
                  <TextField
                    select
                    size="small"
                    value={l.tax_rate_id}
                    onChange={(e) => setLine(idx, { tax_rate_id: e.target.value })}
                  >
                    <MenuItem value="">0% (No Tax)</MenuItem>
                    {taxRates.filter((t) => t.is_active).map((t) => (
                      <MenuItem key={t.id} value={t.id}>{t.name} ({t.rate}%)</MenuItem>
                    ))}
                  </TextField>
                  <Typography sx={{ fontSize: 13, fontWeight: 600, px: 1 }}>
                    {money(lineAmount)}
                  </Typography>
                  <Button size="small" color="error" disabled={lines.length === 1} onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}>
                    Remove
                  </Button>
                </Box>
              );
            })}
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mt: 1.5 }}>
              <Button size="small" startIcon={<Plus size={14} />} onClick={() => setLines((prev) => [...prev, emptyLine()])}>Add Line</Button>
              <Box sx={{ minWidth: 240, display: 'flex', flexDirection: 'column', gap: 0.5, bgcolor: '#F7FAF6', p: 1.5, borderRadius: 1.5, border: '1px solid #E4EBE1' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#475467' }}>
                  <span>Untaxed Amount</span>
                  <span>{money(purchaseTotals.untaxed)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#475467' }}>
                  <span>Taxes</span>
                  <span>{money(purchaseTotals.tax)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, fontWeight: 800, color: '#023020', borderTop: '1px solid #E4EBE1', paddingTop: 4, marginTop: 2 }}>
                  <span>Total</span>
                  <span>{money(purchaseTotals.total)}</span>
                </div>
              </Box>
            </Box>
          </>
        ) : (
          <>
            {lines.map((l, idx) => {
              const lineItem = itemMap[Number(l.item_id)];
              const isSerialized = lineItem?.tracking_mode === 'BY_SERIAL_NUMBER';
              const isOutwardSerial = tab === 'transfer' || (tab === 'return' && header.return_type === 'TO_SUPPLIER');
              const srcLocId = tab === 'transfer' ? l.from_location_id : header.location_id;
              const availSerialOpts = inStockSerials
                .filter((s) => String(s.item_id) === String(l.item_id) && (!srcLocId || String(s.location_id) === String(srcLocId)))
                .map((s) => ({ value: s.serial_no, label: s.serial_no }));
              return (
                <Box
                  key={idx}
                  sx={{
                    display: 'grid',
                    gridTemplateColumns:
                      tab === 'transfer'
                        ? isSerialized ? '2fr 0.7fr 1.3fr 1.3fr 1.3fr auto' : '2.5fr 1fr 1.5fr 1.5fr auto'
                        : isSerialized
                          ? showCost ? '2.2fr 0.7fr 1.5fr 1fr auto' : '2.5fr 0.7fr 1.5fr auto'
                          : showCost ? '3fr 1fr 1fr auto' : '3fr 1fr auto',
                    gap: 1.5,
                    mb: 1.5,
                    alignItems: 'center',
                  }}
                >
                  <SearchableSelect
                    size="small"
                    label="Item"
                    options={items.map((i) => ({ value: i.id, label: i.sku ? `${i.name} (${i.sku})` : i.name }))}
                    value={l.item_id}
                    onChange={(val) => {
                      const it = itemMap[Number(val)];
                      setLine(idx, {
                        item_id: val,
                        qty: it?.tracking_mode === 'BY_SERIAL_NUMBER' ? 1 : l.qty,
                        serial_no: '',
                      });
                    }}
                  />
                  <TextField
                    size="small"
                    label="Qty"
                    type="number"
                    disabled={isSerialized}
                    value={isSerialized ? 1 : l.qty}
                    onChange={(e) => setLine(idx, { qty: e.target.value })}
                  />
                  {isSerialized && (
                    isOutwardSerial ? (
                      <SearchableSelect
                        size="small"
                        label="Serial #"
                        options={availSerialOpts}
                        value={l.serial_no}
                        onChange={(val) => setLine(idx, { serial_no: val })}
                      />
                    ) : (
                      <TextField
                        size="small"
                        label="Serial #"
                        value={l.serial_no}
                        onChange={(e) => setLine(idx, { serial_no: e.target.value })}
                      />
                    )
                  )}
                  {showCost && <TextField size="small" label="Unit Cost" type="number" value={l.unit_cost} onChange={(e) => setLine(idx, { unit_cost: e.target.value })} />}
                  {tab === 'transfer' && (
                    <>
                      <SearchableSelect
                        size="small"
                        label="From Loc"
                        options={locations.map((loc) => ({ value: loc.id, label: loc.name }))}
                        value={l.from_location_id}
                        onChange={(val) => setLine(idx, { from_location_id: val, serial_no: '' })}
                      />
                      <SearchableSelect
                        size="small"
                        label="To Loc"
                        options={locations.map((loc) => ({ value: loc.id, label: loc.name }))}
                        value={l.to_location_id}
                        onChange={(val) => setLine(idx, { to_location_id: val })}
                      />
                    </>
                  )}
                  <Button size="small" color="error" disabled={lines.length === 1} onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}>Remove</Button>
                </Box>
              );
            })}
            <Box sx={{ display: 'flex', gap: 1 }}>
              <Button size="small" startIcon={<Plus size={14} />} onClick={() => setLines((prev) => [...prev, emptyLine()])}>Add Line</Button>
              {(tab === 'gr' || tab === 'adjustment') && (
                <Button size="small" variant="outlined" onClick={() => setBulkOpen(true)}>Bulk Add Serials</Button>
              )}
            </Box>
            <Dialog open={bulkOpen} onClose={() => setBulkOpen(false)} fullWidth maxWidth="xs">
              <DialogTitle>Bulk Add Serial Numbers</DialogTitle>
              <DialogContent dividers>
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
                  <SearchableSelect
                    size="small"
                    label="Serialized Item"
                    options={items.filter((i) => i.tracking_mode === 'BY_SERIAL_NUMBER').map((i) => ({ value: i.id, label: `${i.name} (${i.sku})` }))}
                    value={bulkItemId}
                    onChange={(val) => {
                      setBulkItemId(val);
                      const it = itemMap[Number(val)];
                      if (it) setBulkCost(Number(it.purchase_price || 0));
                    }}
                  />
                  <TextField
                    size="small"
                    label="Unit Cost"
                    type="number"
                    value={bulkCost}
                    onChange={(e) => setBulkCost(Number(e.target.value))}
                  />
                  <TextField
                    multiline
                    rows={5}
                    label="Serial Numbers (one per line or comma-separated)"
                    value={bulkText}
                    onChange={(e) => setBulkText(e.target.value)}
                  />
                </Box>
              </DialogContent>
              <DialogActions>
                <Button onClick={() => setBulkOpen(false)}>Cancel</Button>
                <Button
                  variant="contained"
                  onClick={() => {
                    const serials = bulkText
                      .split(/[\n,]+/)
                      .map((s) => s.trim())
                      .filter(Boolean);
                    if (!bulkItemId || serials.length === 0) {
                      showToast('Select a serialized item and enter at least one serial number.', 'error');
                      return;
                    }
                    const newRows = serials.map((sn) => ({
                      ...emptyLine(),
                      item_id: bulkItemId,
                      qty: 1,
                      serial_no: sn,
                      unit_cost: bulkCost,
                    }));
                    setLines((prev) => {
                      const nonEmpty = prev.filter((r) => r.item_id);
                      return [...nonEmpty, ...newRows];
                    });
                    setBulkText('');
                    setBulkOpen(false);
                  }}
                >
                  Add {bulkText.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean).length} Lines
                </Button>
              </DialogActions>
            </Dialog>
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={isSaving} onClick={save}>{isEditing ? 'Save Changes' : 'Create'}</Button>
      </DialogActions>
    </Dialog>
  );
}

function PartsIssuesPanel({ data }: { data: InvIssue[] }) {
  const { showToast } = useToast();
  const { data: items = [] } = useListItemsQuery({ is_active: true });
  const { data: balances = [] } = useListBalancesQuery();
  const { data: inStockSerials = [] } = useListSerialsQuery({ status: 'IN_STOCK' });
  const { data: stores = [] } = useListStoresQuery();
  const { data: locations = [] } = useListLocationsQuery();
  const [markDone] = useMarkDoneIssueMutation();

  const itemMap = useMemo(() => Object.fromEntries(items.map((i) => [i.id, i])), [items]);
  const stockMap = useMemo(() => {
    const m: Record<number, number> = {};
    balances.forEach((b) => {
      m[b.item_id] = (m[b.item_id] || 0) + Number(b.qty || 0);
    });
    return m;
  }, [balances]);

  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [selectedIssueId, setSelectedIssueId] = useState<number | null>(null);
  const [busyLine, setBusyLine] = useState<number | null>(null);
  const [serialPicker, setSerialPicker] = useState<{ issue: InvIssue; line: any } | null>(null);
  const [pickedSerials, setPickedSerials] = useState<string[]>([]);

  if (data.length === 0) {
    return <EmptyState title="No parts issues yet" hint="Component indents from work orders appear here." />;
  }

  const defaultLoc = locations.find((l) => l.is_default) || locations[0];
  const selectedIssue = selectedIssueId != null ? data.find((d) => d.id === selectedIssueId) || null : null;

  const markLineDone = async (issue: InvIssue, line: any, serials?: string[]) => {
    const item = itemMap[line.item_id];
    if (item?.tracking_mode === 'BY_SERIAL_NUMBER' && !serials) {
      setPickedSerials(line.serial_no ? [line.serial_no] : []);
      setSerialPicker({ issue, line });
      return;
    }
    const storeId = line.store_id || defaultLoc?.store_id || stores[0]?.id;
    const locId = line.location_id || defaultLoc?.id;
    if (!storeId || !locId) {
      showToast('Configure at least one Store and Location first.', 'error');
      return;
    }
    setBusyLine(line.id);
    try {
      await markDone({
        id: issue.id,
        body: {
          line_ids: [line.id],
          store_id: Number(storeId),
          location_id: Number(locId),
          ...(serials ? { serial_numbers: { [line.id]: serials } } : {}),
        },
      }).unwrap();
      showToast('Marked done.', 'success');
      setSerialPicker(null);
      setPickedSerials([]);
    } catch (e: any) {
      showToast(e?.data?.detail || 'Failed to mark done.', 'error');
    } finally {
      setBusyLine(null);
    }
  };

  const issueStatusLabel = (status: InvDocStatus) => {
    if (status === 'APPROVED') return 'Issued';
    if (status === 'CANCELLED') return 'Cancelled';
    return 'Pending';
  };

  const issueStatusStyle = (status: InvDocStatus) => {
    if (status === 'APPROVED') return { background: '#E7F7EF', color: '#067647' };
    if (status === 'CANCELLED') return { background: '#FDECEC', color: '#B42318' };
    return { background: '#FEF3E7', color: '#B54708' };
  };

  const formatDateTime = (iso?: string | null, fallbackDate?: string) => {
    if (!iso) return fallbackDate || '-';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return fallbackDate || iso;
    return d.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const lineSalesAmount = (line: any) => {
    const item = itemMap[line.item_id];
    const unitPrice = item && Number(item.sales_price) > 0 ? Number(item.sales_price) : Number(line.unit_cost || 0);
    return unitPrice * Number(line.qty || 0);
  };

  const q = search.trim().toLowerCase();
  const filtered = data.filter((issue) => {
    if (!q) return true;
    const wo = (issue.work_order_number || `Job #${issue.complaint_id}`).toLowerCase();
    const raisedBy = (issue.raised_by_name || '').toLowerCase();
    const issuedBy = (issue.issued_by_name || '').toLowerCase();
    return (
      issue.issue_number.toLowerCase().includes(q) ||
      wo.includes(q) ||
      String(issue.complaint_id).includes(q) ||
      raisedBy.includes(q) ||
      issuedBy.includes(q)
    );
  });

  const rowsPerPage = 25;
  const paged = filtered.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage);

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <TextField
        size="small"
        placeholder="Search by Issue Ref, Work Order #, Requested by, or Issued by..."
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setPage(0);
        }}
        sx={{ maxWidth: 380, background: '#fff' }}
      />

      <Paper variant="outlined" sx={{ borderColor: '#E4EBE1', borderRadius: 2, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#F7FAF6' }}>
              {['Issue Ref', 'Work Order Number', 'Indent Date (Time)', 'Requested by', 'Issued by', 'Item Qty', 'Amount (Sales Value)', 'Status'].map((h) => (
                <th key={h} style={{ textAlign: 'left', padding: '10px 16px', fontSize: 11, color: '#7A8B80', textTransform: 'uppercase' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {paged.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ padding: '24px 16px', textAlign: 'center', fontSize: 13, color: '#7A8B80' }}>
                  No matching parts issues found.
                </td>
              </tr>
            ) : (
              paged.map((issue) => {
                const totalQty = issue.lines.reduce((s, l) => s + Number(l.qty || 0), 0);
                const totalAmount = issue.lines.reduce((s, l) => s + lineSalesAmount(l), 0);
                const st = issueStatusStyle(issue.status);
                return (
                  <tr
                    key={issue.id}
                    onClick={() => setSelectedIssueId(issue.id)}
                    style={{ borderTop: '1px solid #F0F4EE', cursor: 'pointer' }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = '#F7FAF6'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                  >
                    <td style={{ padding: '10px 16px', fontSize: 13, fontWeight: 700, color: '#023020' }}>{issue.issue_number}</td>
                    <td style={{ padding: '10px 16px', fontSize: 13 }}>{issue.work_order_number || `Job #${issue.complaint_id}`}</td>
                    <td style={{ padding: '10px 16px', fontSize: 13 }}>{formatDateTime(issue.created_at, issue.issue_date)}</td>
                    <td style={{ padding: '10px 16px', fontSize: 13 }}>{issue.raised_by_name || '-'}</td>
                    <td style={{ padding: '10px 16px', fontSize: 13 }}>{issue.issued_by_name || '-'}</td>
                    <td style={{ padding: '10px 16px', fontSize: 13 }}>{totalQty}</td>
                    <td style={{ padding: '10px 16px', fontSize: 13 }}>{money(totalAmount)}</td>
                    <td style={{ padding: '10px 16px', fontSize: 13 }}>
                      <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 10, ...st }}>
                        {issueStatusLabel(issue.status)}
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        <TablePagination
          component="div"
          count={filtered.length}
          page={page}
          onPageChange={(_, newPage) => setPage(newPage)}
          rowsPerPage={rowsPerPage}
          rowsPerPageOptions={[25]}
        />
      </Paper>

      <Dialog open={Boolean(selectedIssue)} onClose={() => setSelectedIssueId(null)} fullWidth maxWidth="md">
        {selectedIssue && (
          <>
            <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Parts Issue · {selectedIssue.issue_number}</span>
              <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 10, ...issueStatusStyle(selectedIssue.status) }}>
                {issueStatusLabel(selectedIssue.status)}
              </span>
            </DialogTitle>
            <DialogContent dividers>
              <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 2, mb: 2, p: 1.5, bgcolor: '#F7FAF6', borderRadius: 1.5 }}>
                <div>
                  <Typography variant="caption" color="text.secondary">Work Order Number</Typography>
                  <Typography variant="body2" fontWeight={700}>{selectedIssue.work_order_number || `Job #${selectedIssue.complaint_id}`}</Typography>
                </div>
                <div>
                  <Typography variant="caption" color="text.secondary">Indent Date (Time)</Typography>
                  <Typography variant="body2" fontWeight={700}>{formatDateTime(selectedIssue.created_at, selectedIssue.issue_date)}</Typography>
                </div>
                <div>
                  <Typography variant="caption" color="text.secondary">Requested by</Typography>
                  <Typography variant="body2" fontWeight={700}>{selectedIssue.raised_by_name || '-'}</Typography>
                </div>
                <div>
                  <Typography variant="caption" color="text.secondary">Issued by</Typography>
                  <Typography variant="body2" fontWeight={700}>{selectedIssue.issued_by_name || '-'}</Typography>
                </div>
              </Box>

              <Box sx={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ background: '#F7FAF6' }}>
                      {['Item', 'Requested Qty', 'Available Stock', 'Sales Value', 'Status', 'Action'].map((h) => (
                        <th key={h} style={{ textAlign: h === 'Action' ? 'right' : 'left', padding: '8px 12px', fontSize: 11, color: '#7A8B80', textTransform: 'uppercase' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {selectedIssue.lines.map((line) => {
                      const item = itemMap[line.item_id];
                      const avail = stockMap[line.item_id] ?? 0;
                      const sufficient = avail >= Number(line.qty || 0);
                      return (
                        <tr key={line.id} style={{ borderTop: '1px solid #F0F4EE' }}>
                          <td style={{ padding: '8px 12px', fontSize: 13 }}>
                            {item ? `${item.name} (${item.sku})` : `Item #${line.item_id}`}
                          </td>
                          <td style={{ padding: '8px 12px', fontSize: 13 }}>{line.qty}</td>
                          <td style={{ padding: '8px 12px', fontSize: 13, fontWeight: 700, color: sufficient ? '#067647' : '#B42318' }}>
                            {avail} {sufficient ? '(In Stock)' : '(Low Stock)'}
                          </td>
                          <td style={{ padding: '8px 12px', fontSize: 13 }}>{money(lineSalesAmount(line))}</td>
                          <td style={{ padding: '8px 12px', fontSize: 13 }}>
                            <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 10, background: line.is_done ? '#E7F7EF' : '#FEF3E7', color: line.is_done ? '#067647' : '#B54708' }}>
                              {line.is_done ? 'Issued' : 'Pending'}
                            </span>
                          </td>
                          <td style={{ padding: '8px 12px', textAlign: 'right' }}>
                            {!line.is_done && (
                              <Button
                                size="small"
                                variant="contained"
                                disabled={busyLine === line.id}
                                onClick={() => markLineDone(selectedIssue, line)}
                              >
                                Mark Done
                              </Button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </Box>
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setSelectedIssueId(null)}>Close</Button>
            </DialogActions>
          </>
        )}
      </Dialog>

      <Dialog open={Boolean(serialPicker)} onClose={() => setSerialPicker(null)} fullWidth maxWidth="xs">
        {serialPicker && (() => {
          const { issue, line } = serialPicker;
          const item = itemMap[line.item_id];
          const needed = Math.round(Number(line.qty || 1));
          const locId = line.location_id || defaultLoc?.id;
          const candidates = inStockSerials.filter(
            (s) => s.item_id === line.item_id && (!locId || s.location_id === locId)
          );
          return (
            <>
              <DialogTitle>Select {needed} Serial Number(s) · {item?.name}</DialogTitle>
              <DialogContent dividers>
                {candidates.length === 0 ? (
                  <Typography variant="body2" color="error">
                    No in-stock serial numbers available at this location.
                  </Typography>
                ) : (
                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                    {candidates.map((s) => {
                      const checked = pickedSerials.includes(s.serial_no);
                      return (
                        <Box
                          key={s.id}
                          onClick={() => {
                            setPickedSerials((prev) =>
                              prev.includes(s.serial_no)
                                ? prev.filter((x) => x !== s.serial_no)
                                : prev.length < needed
                                  ? [...prev, s.serial_no]
                                  : prev
                            );
                          }}
                          sx={{ display: 'flex', alignItems: 'center', gap: 1, cursor: 'pointer', py: 0.5 }}
                        >
                          <Checkbox size="small" checked={checked} />
                          <Typography variant="body2">{s.serial_no}</Typography>
                        </Box>
                      );
                    })}
                  </Box>
                )}
              </DialogContent>
              <DialogActions>
                <Button onClick={() => setSerialPicker(null)}>Cancel</Button>
                <Button
                  variant="contained"
                  disabled={pickedSerials.length !== needed || busyLine === line.id}
                  onClick={() => markLineDone(issue, line, pickedSerials)}
                >
                  Issue ({pickedSerials.length}/{needed})
                </Button>
              </DialogActions>
            </>
          );
        })()}
      </Dialog>
    </Box>
  );
}