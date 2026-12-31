import { useMemo, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Paper,
  Switch,
  Tab,
  TablePagination,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import { Eye, FileText, Plus, Printer, Upload } from 'lucide-react';
import StandardDateInput from '@/components/common/StandardDateInput';
import { printGoodsReceipt } from '@/components/print/PrintService';
import { formatDate, formatDateTime as formatSharedDateTime } from '@/utils/format';

import EmptyState from '@/components/ui/EmptyState';
import { ErrorState, PageLoader } from '@/components/ui/PageState';
import SearchableSelect from '@/components/ui/SearchableSelect';
import { useToast } from '@/components/ui/ToastHost';
import UniversalImportModal, { type ERPFieldOption } from '@/components/ui/UniversalImportModal';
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
  useImportAdjustmentsMutation,
  useImportGoodsReceiptsMutation,
  usePreviewGrPdfImportMutation,
  useConfirmGrPdfImportMutation,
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
  useLazyGetItemBomQuery,
  useSubmitAdjustmentMutation,
  useSubmitGoodsReceiptMutation,
  useSubmitIssueMutation,
  useSubmitPurchaseOrderMutation,
  useSubmitPurchaseRequestMutation,
  useSubmitReturnMutation,
  useSubmitTransferMutation,
  useUpdateGoodsReceiptMutation,
  useUpdatePurchaseOrderMutation,
  useUpdatePurchaseRequestMutation,
} from '@/api/inventoryApi';
import type { InvBomSerial, InvDocStatus, InvIssue } from '@/types/inventory';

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

const GR_IMPORT_FIELDS: ERPFieldOption[] = [
  { key: 'doc_ref', label: 'Document Ref (groups lines into 1 GR)', required: false },
  { key: 'supplier', label: 'Supplier (Name or Code)', required: true },
  { key: 'receipt_date', label: 'Receipt Date (YYYY-MM-DD)', required: false },
  { key: 'item', label: 'Item (ID / SKU / Name)', required: true },
  { key: 'qty', label: 'Qty', required: true },
  { key: 'serial_numbers', label: 'Serial Numbers (comma-separated)', required: false },
  { key: 'component_serials', label: 'Component Serials (PART:SN or comma-separated)', required: false },
  { key: 'unit_cost', label: 'Unit Cost', required: false },
  { key: 'notes', label: 'Notes', required: false },
];

const ADJ_IMPORT_FIELDS: ERPFieldOption[] = [
  { key: 'doc_ref', label: 'Document Ref (groups lines into 1 Adjustment)', required: false },
  { key: 'adjustment_type', label: 'Adjustment Type (COUNT / DAMAGE / WRITE_OFF / OTHER)', required: false },
  { key: 'adj_date', label: 'Date (YYYY-MM-DD)', required: false },
  { key: 'store', label: 'Store (Name or Code)', required: false },
  { key: 'location', label: 'Location (Name or Code)', required: false },
  { key: 'item', label: 'Item (ID / SKU / Name)', required: true },
  { key: 'qty', label: 'Qty', required: true },
  { key: 'serial_numbers', label: 'Serial Numbers (comma-separated)', required: false },
  { key: 'unit_cost', label: 'Unit Cost', required: false },
  { key: 'reason', label: 'Reason', required: false },
];

export default function InventoryTransactionsPage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<TabKey>('gr');
  const [createOpen, setCreateOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState<any | null>(null);
  const [grFromPo, setGrFromPo] = useState<any | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [pdfImportOpen, setPdfImportOpen] = useState(false);
  const [autoApproveImport, setAutoApproveImport] = useState(false);

  const [importGoodsReceipts] = useImportGoodsReceiptsMutation();
  const [importAdjustments] = useImportAdjustmentsMutation();

  const pr = useListPurchaseRequestsQuery();
  const po = useListPurchaseOrdersQuery();
  const gr = useListGoodsReceiptsQuery();
  const issue = useListIssuesQuery();
  const ret = useListReturnsQuery();
  const transfer = useListTransfersQuery();
  const adj = useListAdjustmentsQuery();

  const current = { pr, po, gr, issue, return: ret, transfer, adjustment: adj }[tab];

  const handleBulkImport = async (mappedRows: Record<string, string>[]) => {
    try {
      const res =
        tab === 'gr'
          ? await importGoodsReceipts({ rows: mappedRows, auto_approve: autoApproveImport }).unwrap()
          : await importAdjustments({ rows: mappedRows, auto_approve: autoApproveImport }).unwrap();

      if (res.errors?.length) {
        showToast(
          `Created ${res.documents_created} document(s) (${res.lines_created} line(s)). ${res.errors.length} error(s): ${res.errors[0]}`,
          'warning',
        );
      } else {
        showToast(
          `Imported ${res.documents_created} document(s) with ${res.lines_created} line(s)${autoApproveImport ? ' (Approved)' : ' (Draft)'}.`,
          'success',
        );
      }
      return res.documents_created;
    } catch (err: any) {
      showToast(err?.data?.detail || 'Bulk import failed.', 'error');
      throw err;
    }
  };

  return (
    <Box sx={{ pb: 6, width: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2, flexWrap: 'wrap', gap: 8 }}>
        <Typography sx={{ fontSize: 22, fontWeight: 800, color: '#023020' }}>Inventory Transactions</Typography>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {(tab === 'gr' || tab === 'adjustment') && (
            <>
              <FormControlLabel
                control={
                  <Checkbox
                    size="small"
                    checked={autoApproveImport}
                    onChange={(e) => setAutoApproveImport(e.target.checked)}
                  />
                }
                label={<Typography variant="caption">Auto-Approve Import</Typography>}
                sx={{ mr: 0.5 }}
              />
              <Button
                variant="outlined"
                size="small"
                startIcon={<Upload size={15} />}
                onClick={() => setImportOpen(true)}
              >
                Import
              </Button>
              {tab === 'gr' && (
                <Button
                  variant="outlined"
                  size="small"
                  startIcon={<FileText size={15} />}
                  onClick={() => setPdfImportOpen(true)}
                >
                  PDF Import
                </Button>
              )}
            </>
          )}
          <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => setCreateOpen(true)}>
            New {TABS.find((t) => t.key === tab)?.label.replace(/s$/, '')}
          </Button>
        </div>
      </div>
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }} variant="scrollable" scrollButtons="auto">
        {TABS.map((t) => <Tab key={t.key} value={t.key} label={t.label} />)}
      </Tabs>

      {current.isLoading ? <PageLoader /> : current.isError ? <ErrorState onRetry={current.refetch} /> : tab === 'issue' ? (
        <PartsIssuesPanel data={current.data as any[]} />
      ) : (
        <DocList
          tab={tab}
          data={current.data as any[]}
          onEdit={(doc) => { setEditingDoc(doc); setCreateOpen(true); }}
          onCreateGrn={(poDoc) => setGrFromPo(poDoc)}
        />
      )}

      {createOpen && (
        <CreateDocDialog
          tab={tab}
          initialDoc={editingDoc}
          onClose={() => { setCreateOpen(false); setEditingDoc(null); }}
        />
      )}

      {grFromPo && (
        <CreateDocDialog
          tab="gr"
          fromPo={grFromPo}
          onClose={(created) => {
            setGrFromPo(null);
            if (created) setTab('gr');
          }}
        />
      )}

      {(tab === 'gr' || tab === 'adjustment') && (
        <UniversalImportModal
          open={importOpen}
          onClose={() => setImportOpen(false)}
          title={tab === 'gr' ? 'Import Goods Receipts' : 'Import Stock Adjustments'}
          entityName={tab === 'gr' ? 'goods receipts' : 'adjustments'}
          erpFields={tab === 'gr' ? GR_IMPORT_FIELDS : ADJ_IMPORT_FIELDS}
          onImport={handleBulkImport}
          showDuplicateOptions={false}
        />
      )}

      {tab === 'gr' && pdfImportOpen && (
        <GrPdfImportModal
          open={pdfImportOpen}
          onClose={() => setPdfImportOpen(false)}
          defaultAutoApprove={autoApproveImport}
        />
      )}
    </Box>
  );
}

function GrPdfImportModal({
  open,
  onClose,
  defaultAutoApprove,
}: {
  open: boolean;
  onClose: () => void;
  defaultAutoApprove: boolean;
}) {
  const { showToast } = useToast();
  const suppliers = useListSuppliersQuery();
  const [previewPdf, { isLoading: isParsing }] = usePreviewGrPdfImportMutation();
  const [confirmPdf, { isLoading: isConfirming }] = useConfirmGrPdfImportMutation();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Awaited<ReturnType<ReturnType<typeof usePreviewGrPdfImportMutation>[0]>> | null>(null);
  const [supplierId, setSupplierId] = useState<number>(0);
  const [autoApprove, setAutoApprove] = useState<boolean>(defaultAutoApprove);

  const runPreview = async (file: File) => {
    setSelectedFile(file);
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await previewPdf(fd).unwrap();
      setPreview(res as any);
    } catch (err: any) {
      setPreview(null);
      showToast(err?.data?.detail || 'Failed to parse PDF.', 'error');
    }
  };

  const missingProducts = useMemo(() => {
    if (!preview) return [];
    const seen = new Map<string, string>();
    for (const r of preview.rows) {
      if (r.status === 'NEW_PRODUCT' && !seen.has(r.part_number)) {
        seen.set(r.part_number, r.product_name);
      }
    }
    return Array.from(seen.entries()).map(([part_number, product_name]) => ({ part_number, product_name }));
  }, [preview]);

  const canConfirm =
    !!preview &&
    supplierId > 0 &&
    preview.ready_count > 0 &&
    preview.new_items_count === 0 &&
    preview.error_count === 0;

  const handleConfirm = async () => {
    if (!preview || !canConfirm) return;
    try {
      const readyRows = preview.rows
        .filter((r) => r.status === 'READY' && r.item_id)
        .map((r) => ({
          reference: r.reference,
          item_id: r.item_id as number,
          receipt_date: r.receipt_date,
          serial_no: r.serial_no || '',
          qty: r.qty,
        }));
      const res = await confirmPdf({
        supplier_id: supplierId,
        auto_approve: autoApprove,
        rows: readyRows,
      }).unwrap();
      if (res.errors?.length) {
        showToast(`Created ${res.documents_created} GRN(s) with errors: ${res.errors[0]}`, 'warning');
      } else {
        showToast(
          `Imported ${res.documents_created} Goods Receipt(s) with ${res.lines_created} line(s) (Ref: ${preview.reference}).`,
          'success',
        );
        onClose();
      }
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to confirm PDF import.', 'error');
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="lg" fullWidth>
      <DialogTitle sx={{ fontWeight: 700, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>Import Goods Receipt from PDF (Traceability Report)</span>
        {preview?.reference && <Chip label={`Ref: ${preview.reference}`} size="small" color="primary" variant="outlined" />}
      </DialogTitle>
      <DialogContent dividers>
        <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap', mb: 2 }}>
          <Button variant="outlined" component="label" startIcon={<FileText size={16} />} disabled={isParsing}>
            {selectedFile ? `Change PDF (${selectedFile.name})` : 'Select Traceability PDF'}
            <input
              type="file"
              accept=".pdf,application/pdf"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) runPreview(f);
              }}
            />
          </Button>
          {selectedFile && (
            <Button variant="text" size="small" onClick={() => runPreview(selectedFile)} disabled={isParsing}>
              Re-check Products
            </Button>
          )}
          <TextField
            select
            size="small"
            label="Supplier *"
            value={supplierId || ''}
            onChange={(e) => setSupplierId(Number(e.target.value))}
            sx={{ minWidth: 240 }}
          >
            {(suppliers.data || []).map((s) => (
              <MenuItem key={s.id} value={s.id}>
                {s.name} ({s.code})
              </MenuItem>
            ))}
          </TextField>
          <FormControlLabel
            control={<Checkbox size="small" checked={autoApprove} onChange={(e) => setAutoApprove(e.target.checked)} />}
            label={<Typography variant="caption">Auto-Approve GRN</Typography>}
          />
        </Box>

        {isParsing && <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>Parsing PDF...</Typography>}

        {preview && (
          <>
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 2 }}>
              <Chip label={`Total Lines: ${preview.total_rows}`} size="small" />
              <Chip label={`Ready: ${preview.ready_count}`} size="small" color="success" />
              {preview.new_items_count > 0 && (
                <Chip label={`New / Missing Products: ${preview.new_items_count}`} size="small" color="warning" />
              )}
              {preview.error_count > 0 && (
                <Chip label={`Errors: ${preview.error_count}`} size="small" color="error" />
              )}
            </Box>

            {missingProducts.length > 0 && (
              <Alert severity="warning" sx={{ mb: 2 }}>
                <strong>New Part Number(s) detected — please create these in Inventory → Stock → Catalogue, then click "Re-check Products":</strong>
                <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2.5 }}>
                  {missingProducts.map((m) => (
                    <li key={m.part_number}>
                      <strong>[{m.part_number}]</strong> {m.product_name}
                    </li>
                  ))}
                </Box>
              </Alert>
            )}

            <Paper variant="outlined" sx={{ maxHeight: 360, overflow: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ background: '#f8fafc', textAlign: 'left', borderBottom: '1px solid #e2e8f0' }}>
                    <th style={{ padding: '8px 10px' }}>#</th>
                    <th style={{ padding: '8px 10px' }}>Reference</th>
                    <th style={{ padding: '8px 10px' }}>Part #</th>
                    <th style={{ padding: '8px 10px' }}>Product</th>
                    <th style={{ padding: '8px 10px' }}>Serial #</th>
                    <th style={{ padding: '8px 10px' }}>Qty</th>
                    <th style={{ padding: '8px 10px' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((r) => (
                    <tr key={r.row_index} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '6px 10px' }}>{r.row_index}</td>
                      <td style={{ padding: '6px 10px' }}>{r.reference}</td>
                      <td style={{ padding: '6px 10px', fontWeight: 600 }}>{r.part_number}</td>
                      <td style={{ padding: '6px 10px' }}>
                        {r.matched_item_name || r.product_name}
                        {r.message && (
                          <div style={{ color: r.status === 'NEW_PRODUCT' ? '#b45309' : '#b91c1c', fontSize: 11 }}>
                            {r.message}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '6px 10px', fontFamily: 'monospace' }}>{r.serial_no || '-'}</td>
                      <td style={{ padding: '6px 10px' }}>{r.qty}</td>
                      <td style={{ padding: '6px 10px' }}>
                        <Chip
                          size="small"
                          label={r.status === 'NEW_PRODUCT' ? 'New Product' : r.status}
                          color={r.status === 'READY' ? 'success' : r.status === 'NEW_PRODUCT' ? 'warning' : 'error'}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Paper>
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => onClose(false)}>Cancel</Button>
        <Button variant="contained" disabled={!canConfirm || isConfirming} onClick={handleConfirm}>
          {isConfirming ? 'Importing...' : 'Confirm Import'}
        </Button>
      </DialogActions>
    </Dialog>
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

function DocList({
  tab,
  data,
  onEdit,
  onCreateGrn,
}: {
  tab: TabKey;
  data: any[];
  onEdit?: (doc: any) => void;
  onCreateGrn?: (poDoc: any) => void;
}) {
  const { showToast } = useToast();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [viewingGr, setViewingGr] = useState<any | null>(null);
  const { data: suppliers = [] } = useListSuppliersQuery();
  const { data: locations = [] } = useListLocationsQuery();
  const { data: items = [] } = useListItemsQuery();
  const [createPoFromPr] = useCreatePoFromPrMutation();

  const supplierMap = useMemo(() => Object.fromEntries(suppliers.map((s) => [s.id, s.name])), [suppliers]);
  const locationMap = useMemo(() => Object.fromEntries(locations.map((l) => [l.id, l.name])), [locations]);
  const itemMap = useMemo(
    () =>
      Object.fromEntries(
        items.map((i) => [i.id, { name: i.name, sku: i.sku, internal_reference: i.internal_reference }]),
      ),
    [items],
  );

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
  const isGrTab = tab === 'gr';
  const headers = isPurchaseTab
    ? ['Number', 'Supplier', 'Ship To', 'Vendor Ref', 'Date', 'Expected Arrival', 'Total', 'Status', 'Actions']
    : isGrTab
      ? ['Number', 'Ref Number', 'Date', 'Total Qty', 'Status', 'Actions']
      : ['Number', 'Date', 'Status', 'Actions'];

  return (
    <>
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
              const totalQty = (d.lines || []).reduce((sum: number, ln: any) => sum + Number(ln.qty || 0), 0);
              return (
                <tr
                  key={d.id}
                  onClick={isGrTab ? () => setViewingGr(d) : undefined}
                  style={{
                    borderTop: '1px solid #F0F4EE',
                    cursor: isGrTab ? 'pointer' : 'default',
                  }}
                >
                  <td style={{ padding: '10px 16px', fontSize: 13, fontWeight: 600 }}>{numberField(tab, d)}</td>
                  {isPurchaseTab && (
                    <>
                      <td style={{ padding: '10px 16px', fontSize: 12 }}>{d.supplier_id ? (supplierMap[d.supplier_id] || '-') : '-'}</td>
                      <td style={{ padding: '10px 16px', fontSize: 12 }}>{d.ship_to_location_id ? (locationMap[d.ship_to_location_id] || '-') : '-'}</td>
                      <td style={{ padding: '10px 16px', fontSize: 12, color: '#7A8B80' }}>{d.vendor_reference || '-'}</td>
                    </>
                  )}
                  {isGrTab && (
                    <td style={{ padding: '10px 16px', fontSize: 12, color: '#374151', fontWeight: 500 }}>
                      {d.notes || '-'}
                    </td>
                  )}
                  <td style={{ padding: '10px 16px', fontSize: 12, color: '#7A8B80' }}>{dateField(tab, d) || '-'}</td>
                  {isGrTab && (
                    <td style={{ padding: '10px 16px', fontSize: 12, fontWeight: 700 }}>{totalQty}</td>
                  )}
                  {isPurchaseTab && (
                    <>
                      <td style={{ padding: '10px 16px', fontSize: 12, color: '#7A8B80' }}>{d.expected_date || '-'}</td>
                      <td style={{ padding: '10px 16px', fontSize: 12, fontWeight: 600 }}>{money(Number(d.total_amount ?? 0))}</td>
                    </>
                  )}
                  <td style={{ padding: '10px 16px' }}><StatusChip status={d.status} /></td>
                  <td style={{ padding: '10px 16px' }} onClick={(e) => e.stopPropagation()}>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {isGrTab && (
                        <>
                          <Button size="small" startIcon={<Eye size={14} />} onClick={() => setViewingGr(d)}>View</Button>
                          <Button
                            size="small"
                            startIcon={<Printer size={14} />}
                            onClick={() => printGoodsReceipt(d, supplierMap[d.supplier_id] || '-', itemMap)}
                          >
                            Print
                          </Button>
                        </>
                      )}
                      {isPurchaseTab && d.status === 'DRAFT' && onEdit && (
                        <Button size="small" onClick={() => onEdit(d)}>Edit</Button>
                      )}
                      {d.status === 'DRAFT' && <Button size="small" disabled={busyId === d.id} onClick={() => run(submit[0], d.id, 'Submitted')}>Submit</Button>}
                      {editable && <Button size="small" variant="contained" disabled={busyId === d.id} onClick={() => run(approve[0], d.id, 'Approved')}>Approve</Button>}
                      {editable && <Button size="small" color="error" disabled={busyId === d.id} onClick={() => run(cancel[0], d.id, 'Cancelled')}>Cancel</Button>}
                      {tab === 'pr' && d.status === 'APPROVED' && d.supplier_id && (
                        <Button size="small" variant="outlined" disabled={busyId === d.id} onClick={() => run(createPoFromPr, d.id, 'PO created')}>Create PO</Button>
                      )}
                      {tab === 'po' && d.status === 'APPROVED' && (() => {
                        const hasRemaining = (d.lines || []).some(
                          (l: any) => Number(l.qty || 0) - Number(l.received_qty || 0) > 1e-6,
                        );
                        if (hasRemaining && onCreateGrn) {
                          return (
                            <Button size="small" variant="outlined" onClick={() => onCreateGrn(d)}>
                              Create GRN
                            </Button>
                          );
                        }
                        return (
                          <span style={{ fontSize: 11, fontWeight: 700, color: '#067647', alignSelf: 'center', padding: '0 6px' }}>
                            Received
                          </span>
                        );
                      })()}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Paper>

      {viewingGr && (
        <Dialog open={Boolean(viewingGr)} onClose={() => setViewingGr(null)} maxWidth="md" fullWidth>
          <DialogTitle sx={{ fontWeight: 700, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>Goods Receipt · {viewingGr.gr_number}</span>
            <StatusChip status={viewingGr.status} />
          </DialogTitle>
          <DialogContent dividers>
            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5, mb: 2, p: 1.5, bgcolor: '#F8FAFC', borderRadius: 1, border: '1px solid #E2E8F0' }}>
              <Typography variant="body2"><strong>Ref Number:</strong> {viewingGr.notes || '-'}</Typography>
              <Typography variant="body2"><strong>Receipt Date:</strong> {viewingGr.receipt_date || '-'}</Typography>
              <Typography variant="body2"><strong>Supplier:</strong> {supplierMap[viewingGr.supplier_id] || '-'}</Typography>
              <Typography variant="body2">
                <strong>Total Qty:</strong>{' '}
                {(viewingGr.lines || []).reduce((s: number, l: any) => s + Number(l.qty || 0), 0)}
              </Typography>
            </Box>
            <Paper variant="outlined" sx={{ maxHeight: 380, overflow: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ background: '#F7FAF6', textAlign: 'left', borderBottom: '1px solid #E4EBE1' }}>
                    <th style={{ padding: '8px 10px' }}>#</th>
                    <th style={{ padding: '8px 10px' }}>Part # / SKU</th>
                    <th style={{ padding: '8px 10px' }}>Product</th>
                    <th style={{ padding: '8px 10px' }}>Serial #</th>
                    <th style={{ padding: '8px 10px', textAlign: 'right' }}>Qty</th>
                    <th style={{ padding: '8px 10px', textAlign: 'right' }}>Unit Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {(viewingGr.lines || []).map((ln: any, idx: number) => {
                    const it = itemMap[ln.item_id];
                    return (
                      <tr key={ln.id || idx} style={{ borderBottom: '1px solid #F0F4EE' }}>
                        <td style={{ padding: '7px 10px' }}>{idx + 1}</td>
                        <td style={{ padding: '7px 10px', fontWeight: 600 }}>{it?.internal_reference || it?.sku || '-'}</td>
                        <td style={{ padding: '7px 10px' }}>{it?.name || `Item #${ln.item_id}`}</td>
                        <td style={{ padding: '7px 10px', fontFamily: 'monospace' }}>{ln.serial_no || '-'}</td>
                        <td style={{ padding: '7px 10px', textAlign: 'right', fontWeight: 600 }}>{ln.qty}</td>
                        <td style={{ padding: '7px 10px', textAlign: 'right' }}>{money(Number(ln.unit_cost || 0))}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Paper>
          </DialogContent>
          <DialogActions>
            <Button
              variant="outlined"
              startIcon={<Printer size={15} />}
              onClick={() => printGoodsReceipt(viewingGr, supplierMap[viewingGr.supplier_id] || '-', itemMap)}
            >
              Print Report
            </Button>
            <Button variant="contained" onClick={() => setViewingGr(null)}>Close</Button>
          </DialogActions>
        </Dialog>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Create / Edit dialog
// ---------------------------------------------------------------------------
function CreateDocDialog({
  tab,
  initialDoc,
  fromPo,
  onClose,
}: {
  tab: TabKey;
  initialDoc?: any;
  fromPo?: any;
  onClose: (created?: boolean) => void;
}) {
  const { showToast } = useToast();
  const { data: items = [] } = useListItemsQuery({ is_active: true });
  const { data: suppliers = [] } = useListSuppliersQuery();
  const { data: stores = [] } = useListStoresQuery();
  const { data: locations = [] } = useListLocationsQuery();
  const { data: units = [] } = useListUnitsQuery();
  const { data: taxRates = [] } = useListTaxRatesQuery();
  const { data: inStockSerials = [] } = useListSerialsQuery({ status: 'IN_STOCK' });
  const { data: approvedPos = [] } = useListPurchaseOrdersQuery({ status: 'APPROVED' }, { skip: tab !== 'gr' });

  const createMut = {
    pr: useCreatePurchaseRequestMutation(), po: useCreatePurchaseOrderMutation(), gr: useCreateGoodsReceiptMutation(),
    issue: useCreateIssueMutation(), return: useCreateReturnMutation(), transfer: useCreateTransferMutation(), adjustment: useCreateAdjustmentMutation(),
  }[tab];
  const updatePr = useUpdatePurchaseRequestMutation();
  const updatePo = useUpdatePurchaseOrderMutation();
  const updateGr = useUpdateGoodsReceiptMutation();
  const [fetchItemBom] = useLazyGetItemBomQuery();

  const isPurchaseTab = tab === 'pr' || tab === 'po';
  const isEditing = Boolean(initialDoc && (isPurchaseTab || tab === 'gr'));

  const today = new Date().toISOString().slice(0, 10);
  const defaultLoc = locations.find((loc) => loc.is_default);
  const storeMap = useMemo(() => Object.fromEntries(stores.map((s) => [s.id, s.name])), [stores]);
  const itemMap = useMemo(() => Object.fromEntries(items.map((i) => [i.id, i])), [items]);
  const taxMap = useMemo(() => Object.fromEntries(taxRates.map((t) => [t.id, Number(t.rate)])), [taxRates]);

  const [header, setHeader] = useState<any>(() => {
    if (isEditing && tab === 'gr') {
      return {
        date: initialDoc.receipt_date || today,
        po_id: initialDoc.po_id ?? '',
        supplier_id: initialDoc.supplier_id ?? '',
        notes: initialDoc.notes || '',
        store_id: initialDoc.lines?.[0]?.store_id ?? (defaultLoc ? defaultLoc.store_id : ''),
        location_id: initialDoc.lines?.[0]?.location_id ?? (defaultLoc ? defaultLoc.id : ''),
      };
    }
    if (tab === 'gr' && fromPo) {
      return {
        date: today,
        po_id: fromPo.id,
        supplier_id: fromPo.supplier_id ?? '',
        notes: fromPo.vendor_reference || fromPo.po_number || '',
        store_id: defaultLoc ? defaultLoc.store_id : '',
        location_id: defaultLoc ? defaultLoc.id : '',
      };
    }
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
      po_id: '',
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
      po_line_id: null as number | null,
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
      bom_serials: [] as InvBomSerial[],
      bom_meta: null as { bom_code?: string | null; bom_name?: string | null; bom_version?: string | null } | null,
    };
  }

  const buildLinesFromPo = (poDoc: any) => {
    const out: any[] = [];
    for (const l of poDoc?.lines || []) {
      const remaining = Math.max(0, Number(l.qty || 0) - Number(l.received_qty || 0));
      if (remaining <= 1e-6) continue;
      const it = itemMap[Number(l.item_id)];
      if (it?.tracking_mode === 'BY_SERIAL_NUMBER' && Number.isInteger(remaining) && remaining > 1 && remaining <= 50) {
        for (let k = 0; k < remaining; k++) {
          out.push({
            ...emptyLine(),
            po_line_id: l.id,
            item_id: l.item_id,
            qty: 1,
            unit_cost: Number(l.unit_price ?? 0),
          });
        }
      } else {
        out.push({
          ...emptyLine(),
          po_line_id: l.id,
          item_id: l.item_id,
          qty: remaining,
          unit_cost: Number(l.unit_price ?? 0),
        });
      }
    }
    return out.length > 0 ? out : [emptyLine()];
  };

  const [lines, setLines] = useState<any[]>(() => {
    if (tab === 'gr' && fromPo) {
      return buildLinesFromPo(fromPo);
    }
    if (isEditing && tab === 'gr' && Array.isArray(initialDoc.lines) && initialDoc.lines.length > 0) {
      return initialDoc.lines.map((l: any) => {
        const bomSerials: InvBomSerial[] = Array.isArray(l.bom_serials) ? l.bom_serials : [];
        const firstBs = bomSerials[0];
        return {
          ...emptyLine(),
          item_id: l.item_id,
          qty: l.qty,
          batch_no: l.batch_no || '',
          serial_no: l.serial_no || '',
          unit_cost: l.unit_cost ?? 0,
          store_id: l.store_id ?? (defaultLoc ? defaultLoc.store_id : ''),
          location_id: l.location_id ?? (defaultLoc ? defaultLoc.id : ''),
          bom_serials: bomSerials.map((bs) => ({ ...bs })),
          bom_meta: firstBs
            ? { bom_code: firstBs.bom_code, bom_name: firstBs.bom_name, bom_version: firstBs.bom_version }
            : null,
        };
      });
    }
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

  const onSelectGrOrStockItem = async (idx: number, val: any) => {
    const it = itemMap[Number(val)];
    setLine(idx, {
      item_id: val,
      qty: it?.tracking_mode === 'BY_SERIAL_NUMBER' ? 1 : lines[idx]?.qty || 1,
      serial_no: '',
      bom_serials: [],
      bom_meta: null,
    });
    if (tab === 'gr' && val) {
      try {
        const res = await fetchItemBom(Number(val), false).unwrap();
        if (res.has_bom && res.slots.length > 0) {
          setLine(idx, {
            bom_serials: res.slots.map((s) => ({ ...s, serial_no: '' })),
            bom_meta: {
              bom_code: res.bom_code,
              bom_name: res.bom_name,
              bom_version: res.bom_version,
            },
          });
        }
      } catch {
        // Non-blocking fallback if item has no BOM
      }
    }
  };

  const setBomSerial = (lineIdx: number, slotIdx: number, serialVal: string) => {
    setLines((prev) =>
      prev.map((l, i) => {
        if (i !== lineIdx) return l;
        const nextBomSerials = (l.bom_serials || []).map((bs: InvBomSerial, sIdx: number) =>
          sIdx === slotIdx ? { ...bs, serial_no: serialVal } : bs,
        );
        return { ...l, bom_serials: nextBomSerials };
      }),
    );
  };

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
      if (tab === 'gr') {
        o.expiry_date = null;
        if (l.po_line_id) o.po_line_id = Number(l.po_line_id);
        o.bom_serials = (l.bom_serials || []).map((bs: InvBomSerial) => ({
          bom_id: bs.bom_id ?? null,
          bom_line_id: bs.bom_line_id ?? null,
          bom_code: bs.bom_code ?? null,
          bom_name: bs.bom_name ?? null,
          bom_version: bs.bom_version ?? null,
          part_number: bs.part_number,
          product_name: bs.product_name,
          uom: bs.uom || 'PCS',
          unit_index: bs.unit_index || 1,
          serial_no: (bs.serial_no || '').trim() || null,
          is_serial_mandatory: Boolean(bs.is_serial_mandatory),
        }));
      }
      if (tab === 'issue' || tab === 'return') { o.store_id = Number(header.store_id); o.location_id = Number(header.location_id); }
      if (tab === 'transfer') { o.from_location_id = Number(l.from_location_id); o.to_location_id = Number(l.to_location_id); }
      return o;
    });
    if (tab === 'gr') return { po_id: header.po_id ? Number(header.po_id) : null, supplier_id: Number(header.supplier_id), receipt_date: header.date, notes: header.notes?.trim() || null, lines: baseLines };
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
    if (tab === 'transfer') {
      if (!header.from_store_id || !header.to_store_id) {
        showToast('Select From Store and To Store.', 'error');
        return;
      }
      if (lines.some((l) => !l.item_id || !l.from_location_id || !l.to_location_id)) {
        showToast('Select Item, From Location, and To Location on every line.', 'error');
        return;
      }
      if (lines.some((l) => String(l.from_location_id) === String(l.to_location_id))) {
        showToast('From Location and To Location cannot be the same.', 'error');
        return;
      }
    }
    if (!isPurchaseTab) {
      const seenBomCompSerials = new Set<string>();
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
        if (tab === 'gr' && Array.isArray(l.bom_serials) && l.bom_serials.length > 0) {
          for (const bs of l.bom_serials as InvBomSerial[]) {
            const compSn = String(bs.serial_no || '').trim();
            if (bs.is_serial_mandatory && !compSn) {
              showToast(`BOM component serial number is required for "${bs.product_name}" (${bs.part_number}).`, 'error');
              return;
            }
            if (compSn) {
              const key = `${bs.part_number.trim().toLowerCase()}::${compSn.toLowerCase()}`;
              if (seenBomCompSerials.has(key)) {
                showToast(`Duplicate component serial "${compSn}" for "${bs.product_name}" in this Goods Receipt.`, 'error');
                return;
              }
              seenBomCompSerials.add(key);
            }
          }
        }
      }
    }
    try {
      if (isEditing) {
        const mut = tab === 'pr' ? updatePr[0] : tab === 'po' ? updatePo[0] : updateGr[0];
        await mut({ id: initialDoc.id, body: buildBody() }).unwrap();
        showToast('Transaction updated.', 'success');
        onClose(false);
      } else {
        await createMut[0](buildBody()).unwrap();
        showToast('Transaction created.', 'success');
        onClose(true);
      }
    } catch (e: any) {
      showToast(e?.data?.detail || 'Failed to save transaction.', 'error');
    }
  };

  const needsSupplier = tab === 'po' || tab === 'gr' || tab === 'pr';
  const storeLoc = tab === 'gr' || tab === 'issue' || tab === 'return' || tab === 'adjustment';
  const showCost = tab === 'gr' || tab === 'adjustment';
  const isSaving = createMut[1].isLoading || updatePr[1].isLoading || updatePo[1].isLoading || updateGr[1].isLoading;

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="lg">
      <DialogTitle>
        {isEditing
          ? `Edit ${numberField(tab, initialDoc)}`
          : fromPo
            ? `New Goods Receipt from ${fromPo.po_number}`
            : `New ${TABS.find((t) => t.key === tab)?.label.replace(/s$/, '')}`}
      </DialogTitle>
      <DialogContent dividers>
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 2, pt: 1 }}>
          {tab === 'gr' && !isEditing && (
            <TextField
              select
              label="From Purchase Order (Optional)"
              value={header.po_id || ''}
              onChange={(e) => {
                const poId = e.target.value;
                if (!poId) {
                  setHeader({ ...header, po_id: '' });
                  return;
                }
                const poDoc = approvedPos.find((p) => p.id === Number(poId));
                if (poDoc) {
                  setHeader({
                    ...header,
                    po_id: poDoc.id,
                    supplier_id: poDoc.supplier_id,
                    notes: poDoc.vendor_reference || poDoc.po_number || header.notes,
                  });
                  setLines(buildLinesFromPo(poDoc));
                }
              }}
            >
              <MenuItem value="">— Direct Receipt (No PO) —</MenuItem>
              {approvedPos
                .filter((p) => (p.lines || []).some((l) => Number(l.qty) - Number(l.received_qty || 0) > 1e-6))
                .map((p) => (
                  <MenuItem key={p.id} value={p.id}>
                    {p.po_number} ({suppliers.find((s) => s.id === p.supplier_id)?.name || `Supplier #${p.supplier_id}`})
                  </MenuItem>
                ))}
            </TextField>
          )}
          {needsSupplier && (
            <SearchableSelect
              required={tab === 'po'}
              label="Supplier Name"
              options={suppliers.filter((s) => s.is_active !== false).map((s) => ({ value: s.id, label: s.name }))}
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
              <StandardDateInput
                label="Date"
                value={header.date}
                onChange={(val) => setHeader({ ...header, date: val })}
              />
              <StandardDateInput
                label="Expected Arrival Date"
                value={header.expected_date}
                onChange={(val) => setHeader({ ...header, expected_date: val })}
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
                options={stores.filter((s) => s.is_active !== false).map((s) => ({ value: s.id, label: s.name }))}
                value={header.from_store_id}
                onChange={(val) => {
                  setHeader({ ...header, from_store_id: val });
                  setLines((prev) => prev.map((r) => ({ ...r, from_location_id: '', serial_no: '' })));
                }}
              />
              <SearchableSelect
                label="To Store"
                options={stores.filter((s) => s.is_active !== false).map((s) => ({ value: s.id, label: s.name }))}
                value={header.to_store_id}
                onChange={(val) => {
                  setHeader({ ...header, to_store_id: val });
                  setLines((prev) => prev.map((r) => ({ ...r, to_location_id: '' })));
                }}
              />
            </>
          ) : !isPurchaseTab ? (
            <StandardDateInput label={tab === 'gr' ? 'Receipt Date' : tab === 'issue' ? 'Issue Date' : tab === 'return' ? 'Return Date' : 'Date'} value={header.date} onChange={(val) => setHeader({ ...header, date: val })} />
          ) : null}
          {tab === 'adjustment' && (
            <TextField label="Reason" value={header.reason} onChange={(e) => setHeader({ ...header, reason: e.target.value })} />
          )}
          {storeLoc && (
            <>
              <SearchableSelect
                label="Store"
                disabled={tab === 'gr'}
                options={stores.filter((s) => s.is_active !== false).map((s) => ({ value: s.id, label: s.name }))}
                value={tab === 'gr' && defaultLoc ? defaultLoc.store_id : header.store_id}
                onChange={(val) => setHeader({ ...header, store_id: val, location_id: '' })}
              />
              <SearchableSelect
                label="Location"
                disabled={tab === 'gr'}
                options={locations
                  .filter((loc) => loc.is_active !== false && (!header.store_id || String(loc.store_id) === String(header.store_id)))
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
          (() => {
            const anySerialized = lines.some((ln) => itemMap[Number(ln.item_id)]?.tracking_mode === 'BY_SERIAL_NUMBER');
            const rowGridCols =
              tab === 'transfer'
                ? anySerialized ? '2fr 0.7fr 1.3fr 1.3fr 1.3fr auto' : '2.5fr 1fr 1.5fr 1.5fr auto'
                : anySerialized
                  ? showCost ? '2.2fr 0.7fr 1.5fr 1fr auto' : '2.5fr 0.7fr 1.5fr auto'
                  : showCost ? '3fr 1fr 1fr auto' : '3fr 1fr auto';
            return (
          <>
            {lines.map((l, idx) => {
              const lineItem = itemMap[Number(l.item_id)];
              const isSerialized = lineItem?.tracking_mode === 'BY_SERIAL_NUMBER';
              const isOutwardSerial =
                tab === 'transfer' ||
                (tab === 'return' && header.return_type === 'TO_SUPPLIER') ||
                (tab === 'adjustment' && (header.adjustment_type === 'DAMAGE' || header.adjustment_type === 'WRITE_OFF'));
              const srcLocId = tab === 'transfer' ? l.from_location_id : header.location_id;
              const availSerialOpts = inStockSerials
                .filter((s) => String(s.item_id) === String(l.item_id) && (!srcLocId || String(s.location_id) === String(srcLocId)))
                .map((s) => ({ value: s.serial_no, label: s.serial_no }));
              const hasBomSerials = tab === 'gr' && Array.isArray(l.bom_serials) && l.bom_serials.length > 0;
              return (
                <Box key={idx} sx={{ mb: hasBomSerials ? 2 : 1.5 }}>
                  <Box
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: rowGridCols,
                      gap: 1.5,
                      alignItems: 'center',
                    }}
                  >
                    <SearchableSelect
                      size="small"
                      label="Item"
                      options={items.map((i) => ({ value: i.id, label: i.sku ? `${i.name} (${i.sku})` : i.name }))}
                      value={l.item_id}
                      onChange={(val) => onSelectGrOrStockItem(idx, val)}
                    />
                    <TextField
                      size="small"
                      label="Qty"
                      type="number"
                      disabled={isSerialized}
                      value={isSerialized ? 1 : l.qty}
                      onChange={(e) => setLine(idx, { qty: e.target.value })}
                    />
                    {anySerialized && (
                      isSerialized ? (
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
                            label={tab === 'gr' ? 'Product Serial #' : 'Serial #'}
                            value={l.serial_no}
                            onChange={(e) => setLine(idx, { serial_no: e.target.value })}
                          />
                        )
                      ) : (
                        <TextField
                          size="small"
                          disabled
                          label={tab === 'gr' ? 'Product Serial #' : 'Serial #'}
                          placeholder="N/A"
                          value=""
                        />
                      )
                    )}
                    {showCost && <TextField size="small" label="Unit Cost" type="number" value={l.unit_cost} onChange={(e) => setLine(idx, { unit_cost: e.target.value })} />}
                    {tab === 'transfer' && (
                      <>
                        <SearchableSelect
                          size="small"
                          label="From Loc"
                          options={locations
                            .filter((loc) => loc.is_active !== false && (!header.from_store_id || String(loc.store_id) === String(header.from_store_id)))
                            .map((loc) => ({ value: loc.id, label: header.from_store_id ? loc.name : `${storeMap[loc.store_id] || ''} — ${loc.name}` }))}
                          value={l.from_location_id}
                          onChange={(val) => setLine(idx, { from_location_id: val, serial_no: '', ...(String(l.to_location_id) === String(val) ? { to_location_id: '' } : {}) })}
                        />
                        <SearchableSelect
                          size="small"
                          label="To Loc"
                          options={locations
                            .filter((loc) => loc.is_active !== false && (!header.to_store_id || String(loc.store_id) === String(header.to_store_id)) && String(loc.id) !== String(l.from_location_id))
                            .map((loc) => ({ value: loc.id, label: header.to_store_id ? loc.name : `${storeMap[loc.store_id] || ''} — ${loc.name}` }))}
                          value={l.to_location_id}
                          onChange={(val) => setLine(idx, { to_location_id: val })}
                        />
                      </>
                    )}
                    <Button size="small" color="error" disabled={lines.length === 1} onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}>Remove</Button>
                  </Box>
                  {hasBomSerials && (
                    <Box
                      sx={{
                        mt: 1,
                        ml: 2,
                        p: 1.5,
                        border: '1px solid #C6DFD1',
                        borderRadius: 1.5,
                        bgcolor: '#F8FCF9',
                      }}
                    >
                      <Alert severity="info" sx={{ py: 0.25, mb: 1.25 }}>
                        <Typography variant="caption" sx={{ fontWeight: 700 }}>
                          BOM Serial Numbers Required
                        </Typography>{' '}
                        <Typography variant="caption">
                          — BOM {l.bom_meta?.bom_code ? `${l.bom_meta.bom_code} (${l.bom_meta.bom_name || ''}${l.bom_meta.bom_version ? ` v${l.bom_meta.bom_version}` : ''})` : ''} requires {(l.bom_serials as InvBomSerial[]).filter((b) => b.is_serial_mandatory).length} mandatory / {l.bom_serials.length} total component serial(s) for Product Serial {l.serial_no ? `"${l.serial_no}"` : '(pending)'}.
                        </Typography>
                      </Alert>
                      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                        <thead>
                          <tr style={{ borderBottom: '1px solid #DDEAE2' }}>
                            <th style={{ textAlign: 'left', padding: '4px 8px', fontSize: 11, color: '#5A6D62' }}>Part #</th>
                            <th style={{ textAlign: 'left', padding: '4px 8px', fontSize: 11, color: '#5A6D62' }}>Component</th>
                            <th style={{ textAlign: 'left', padding: '4px 8px', fontSize: 11, color: '#5A6D62' }}>UoM</th>
                            <th style={{ textAlign: 'left', padding: '4px 8px', fontSize: 11, color: '#5A6D62' }}>Component Serial #</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(l.bom_serials as InvBomSerial[]).map((bs, sIdx) => {
                            const hasMultiple = (l.bom_serials as InvBomSerial[]).filter(
                              (other) => other.part_number === bs.part_number,
                            ).length > 1;
                            return (
                              <tr key={`${bs.part_number}-${bs.unit_index}-${sIdx}`} style={{ borderTop: '1px solid #EDF4EF' }}>
                                <td style={{ padding: '6px 8px', fontSize: 12, fontWeight: 600 }}>
                                  {bs.part_number}
                                </td>
                                <td style={{ padding: '6px 8px', fontSize: 12 }}>
                                  {bs.product_name}
                                  {hasMultiple ? ` #${bs.unit_index}` : ''}
                                  {bs.is_serial_mandatory && (
                                    <Chip
                                      label="Required"
                                      size="small"
                                      color="warning"
                                      variant="outlined"
                                      sx={{ ml: 1, height: 18, fontSize: 10 }}
                                    />
                                  )}
                                </td>
                                <td style={{ padding: '6px 8px', fontSize: 12, color: '#5A6D62' }}>{bs.uom}</td>
                                <td style={{ padding: '4px 8px', minWidth: 200 }}>
                                  <TextField
                                    size="small"
                                    fullWidth
                                    required={bs.is_serial_mandatory}
                                    placeholder={bs.is_serial_mandatory ? 'Scan or enter serial #' : 'Optional serial #'}
                                    value={bs.serial_no || ''}
                                    onChange={(e) => setBomSerial(idx, sIdx, e.target.value)}
                                  />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </Box>
                  )}
                </Box>
              );
            })}
            <Button size="small" startIcon={<Plus size={14} />} onClick={() => setLines((prev) => [...prev, emptyLine()])}>Add Line</Button>
          </>
            );
          })()
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => onClose(false)}>Cancel</Button>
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
  const [requestTypeFilter, setRequestTypeFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [page, setPage] = useState(0);
  const [selectedIssueId, setSelectedIssueId] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [lineSerials, setLineSerials] = useState<Record<number, string[]>>({});
  const [manualAck, setManualAck] = useState<Record<number, boolean>>({});

  if (data.length === 0) {
    return <EmptyState title="No parts issues yet" hint="Component indents from work orders appear here." />;
  }

  const defaultLoc = locations.find((l) => l.is_default) || locations[0];
  const selectedIssue = selectedIssueId != null ? data.find((d) => d.id === selectedIssueId) || null : null;

  const isLineAcknowledged = (line: any) => {
    if (line.is_done) return false;
    const item = itemMap[line.item_id];
    if (item?.tracking_mode === 'BY_SERIAL_NUMBER') {
      const needed = Math.round(Number(line.qty || 1));
      const entered = (lineSerials[line.id] || []).map((s) => s.trim()).filter(Boolean);
      return entered.length === needed && new Set(entered).size === needed;
    }
    return Boolean(manualAck[line.id]);
  };

  const submitAcknowledged = async (issue: InvIssue) => {
    const ackLines = issue.lines.filter((l) => !l.is_done && isLineAcknowledged(l));
    if (ackLines.length === 0) {
      showToast('Acknowledge at least one item before submitting.', 'error');
      return;
    }
    const firstLine = ackLines[0];
    const storeId = firstLine.store_id || defaultLoc?.store_id || stores[0]?.id;
    const locId = firstLine.location_id || defaultLoc?.id;
    if (!storeId || !locId) {
      showToast('Configure at least one Store and Location first.', 'error');
      return;
    }
    const serialNumbers: Record<number, string[]> = {};
    for (const ln of ackLines) {
      const item = itemMap[ln.item_id];
      if (item?.tracking_mode === 'BY_SERIAL_NUMBER') {
        serialNumbers[ln.id] = (lineSerials[ln.id] || []).map((s) => s.trim()).filter(Boolean);
      }
    }
    setSubmitting(true);
    try {
      await markDone({
        id: issue.id,
        body: {
          line_ids: ackLines.map((l) => l.id),
          store_id: Number(storeId),
          location_id: Number(locId),
          ...(Object.keys(serialNumbers).length > 0 ? { serial_numbers: serialNumbers } : {}),
        },
      }).unwrap();
      showToast(`Issued ${ackLines.length} item(s).`, 'success');
      setLineSerials((prev) => {
        const next = { ...prev };
        ackLines.forEach((l) => delete next[l.id]);
        return next;
      });
      setManualAck((prev) => {
        const next = { ...prev };
        ackLines.forEach((l) => delete next[l.id]);
        return next;
      });
      if (ackLines.length === issue.lines.filter((l) => !l.is_done).length) {
        setSelectedIssueId(null);
      }
    } catch (e: any) {
      showToast(e?.data?.detail || 'Failed to issue items.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const issueStatusLabel = (issue: InvIssue) => {
    if (issue.status === 'APPROVED') return 'Issued';
    if (issue.status === 'CANCELLED') return 'Cancelled';
    if (issue.lines.some((l) => l.is_done) && issue.lines.some((l) => !l.is_done)) {
      return 'Partial Pending';
    }
    return 'Pending';
  };

  const issueStatusStyle = (issue: InvIssue) => {
    if (issue.status === 'APPROVED') return { background: '#E7F7EF', color: '#067647' };
    if (issue.status === 'CANCELLED') return { background: '#FDECEC', color: '#B42318' };
    if (issue.lines.some((l) => l.is_done) && issue.lines.some((l) => !l.is_done)) {
      return { background: '#EFF8FF', color: '#175CD3' };
    }
    return { background: '#FEF3E7', color: '#B54708' };
  };

  const formatDateTime = (iso?: string | null, fallbackDate?: string) => {
    if (!iso) return fallbackDate ? formatDate(fallbackDate) : '-';
    return formatSharedDateTime(iso) || (fallbackDate ? formatDate(fallbackDate) : '-');
  };

  const lineSalesAmount = (line: any) => {
    const item = itemMap[line.item_id];
    const unitPrice = item && Number(item.sales_price) > 0 ? Number(item.sales_price) : Number(line.unit_cost || 0);
    return unitPrice * Number(line.qty || 0);
  };

  const q = search.trim().toLowerCase();
  const filtered = data.filter((issue) => {
    if (requestTypeFilter === 'SERVICE' && !issue.complaint_id) return false;
    if (requestTypeFilter === 'SALES' && !issue.sales_quotation_id) return false;
    if (statusFilter !== 'ALL' && issueStatusLabel(issue) !== statusFilter) return false;
    if (!q) return true;
    const wo = (issue.work_order_number || issue.sales_order_number || (issue.complaint_id ? `Job #${issue.complaint_id}` : '')).toLowerCase();
    const raisedBy = (issue.raised_by_name || '').toLowerCase();
    const issuedBy = (issue.issued_by_name || '').toLowerCase();
    return (
      issue.issue_number.toLowerCase().includes(q) ||
      wo.includes(q) ||
      (issue.complaint_id ? String(issue.complaint_id).includes(q) : false) ||
      raisedBy.includes(q) ||
      issuedBy.includes(q)
    );
  });

  const rowsPerPage = 25;
  const paged = filtered.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage);

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center' }}>
        <TextField
          size="small"
          placeholder="Search by Issue Ref, Work Order #, Requested by, or Issued by..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
          sx={{ minWidth: 320, maxWidth: 380, flex: '1 1 320px', background: '#fff' }}
        />
        <TextField
          select
          size="small"
          label="Request Type"
          value={requestTypeFilter}
          onChange={(e) => {
            setRequestTypeFilter(e.target.value);
            setPage(0);
          }}
          sx={{ minWidth: 160, background: '#fff' }}
        >
          <MenuItem value="ALL">All Types</MenuItem>
          <MenuItem value="SERVICE">Service</MenuItem>
          <MenuItem value="SALES">Sales</MenuItem>
        </TextField>
        <TextField
          select
          size="small"
          label="Status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(0);
          }}
          sx={{ minWidth: 180, background: '#fff' }}
        >
          <MenuItem value="ALL">All Statuses</MenuItem>
          <MenuItem value="Pending">Pending</MenuItem>
          <MenuItem value="Partial Pending">Partial Pending</MenuItem>
          <MenuItem value="Issued">Issued</MenuItem>
          <MenuItem value="Cancelled">Cancelled</MenuItem>
        </TextField>
      </Box>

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
                const st = issueStatusStyle(issue);
                return (
                  <tr
                    key={issue.id}
                    onClick={() => {
                      setSelectedIssueId(issue.id);
                      setLineSerials({});
                      setManualAck({});
                    }}
                    style={{ borderTop: '1px solid #F0F4EE', cursor: 'pointer' }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = '#F7FAF6'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                  >
                    <td style={{ padding: '10px 16px', fontSize: 13, fontWeight: 700, color: '#023020' }}>{issue.issue_number}</td>
                    <td style={{ padding: '10px 16px', fontSize: 13 }}>{issue.work_order_number || issue.sales_order_number || (issue.complaint_id ? `Job #${issue.complaint_id}` : '-')}</td>
                    <td style={{ padding: '10px 16px', fontSize: 13 }}>{formatDateTime(issue.created_at, issue.issue_date)}</td>
                    <td style={{ padding: '10px 16px', fontSize: 13 }}>{issue.raised_by_name || '-'}</td>
                    <td style={{ padding: '10px 16px', fontSize: 13 }}>{issue.issued_by_name || '-'}</td>
                    <td style={{ padding: '10px 16px', fontSize: 13 }}>{totalQty}</td>
                    <td style={{ padding: '10px 16px', fontSize: 13 }}>{money(totalAmount)}</td>
                    <td style={{ padding: '10px 16px', fontSize: 13 }}>
                      <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 10, ...st }}>
                        {issueStatusLabel(issue)}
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

      <Dialog open={Boolean(selectedIssue)} onClose={() => setSelectedIssueId(null)} fullWidth maxWidth="lg">
        {selectedIssue && (() => {
          const pendingCount = selectedIssue.lines.filter((l) => !l.is_done).length;
          const ackCount = selectedIssue.lines.filter((l) => !l.is_done && isLineAcknowledged(l)).length;
          return (
          <>
            <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Parts Issue · {selectedIssue.issue_number}</span>
              <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 10, ...issueStatusStyle(selectedIssue) }}>
                {issueStatusLabel(selectedIssue)}
              </span>
            </DialogTitle>
            <DialogContent dividers>
              <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 2, mb: 2, p: 1.5, bgcolor: '#F7FAF6', borderRadius: 1.5 }}>
                <div>
                  <Typography variant="caption" color="text.secondary">Work Order / Sales Order #</Typography>
                  <Typography variant="body2" fontWeight={700}>{selectedIssue.work_order_number || selectedIssue.sales_order_number || (selectedIssue.complaint_id ? `Job #${selectedIssue.complaint_id}` : '-')}</Typography>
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
                      {['Item', 'Requested Qty', 'Available Stock', 'Sales Value', 'Serial # / Acknowledge', 'Status'].map((h) => (
                        <th key={h} style={{ textAlign: 'left', padding: '8px 12px', fontSize: 11, color: '#7A8B80', textTransform: 'uppercase' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {selectedIssue.lines.map((line) => {
                      const item = itemMap[line.item_id];
                      const isSerialized = item?.tracking_mode === 'BY_SERIAL_NUMBER';
                      const needed = Math.round(Number(line.qty || 1));
                      const avail = stockMap[line.item_id] ?? 0;
                      const sufficient = avail >= Number(line.qty || 0);
                      const locId = line.location_id || defaultLoc?.id;
                      const availSerialOpts = inStockSerials
                        .filter((s) => s.item_id === line.item_id && (!locId || s.location_id === locId))
                        .map((s) => s.serial_no);
                      const acked = isLineAcknowledged(line);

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
                          <td style={{ padding: '8px 12px', fontSize: 13, minWidth: 260 }}>
                            {line.is_done ? (
                              <Typography variant="body2" sx={{ fontSize: 12.5, color: '#067647', fontWeight: 600 }}>
                                {line.serial_no ? `Serial: ${line.serial_no}` : 'Acknowledged'}
                              </Typography>
                            ) : isSerialized ? (
                              needed === 1 ? (
                                <Autocomplete
                                  freeSolo
                                  size="small"
                                  options={availSerialOpts}
                                  value={(lineSerials[line.id] || [])[0] || ''}
                                  onChange={(_, val) => {
                                    const s = typeof val === 'string' ? val.trim() : '';
                                    setLineSerials((prev) => ({ ...prev, [line.id]: s ? [s] : [] }));
                                  }}
                                  onInputChange={(_, val) => {
                                    const s = val.trim();
                                    setLineSerials((prev) => ({ ...prev, [line.id]: s ? [s] : [] }));
                                  }}
                                  renderInput={(params) => (
                                    <TextField
                                      {...params}
                                      placeholder="Select or scan Serial #"
                                      size="small"
                                    />
                                  )}
                                />
                              ) : (
                                <Autocomplete
                                  multiple
                                  freeSolo
                                  size="small"
                                  options={availSerialOpts}
                                  value={lineSerials[line.id] || []}
                                  onChange={(_, vals) => {
                                    const cleaned = vals
                                      .map((v) => String(v).trim())
                                      .filter(Boolean)
                                      .slice(0, needed);
                                    setLineSerials((prev) => ({ ...prev, [line.id]: cleaned }));
                                  }}
                                  renderInput={(params) => (
                                    <TextField
                                      {...params}
                                      placeholder={`Scan/select ${needed} serials (${(lineSerials[line.id] || []).length}/${needed})`}
                                      size="small"
                                    />
                                  )}
                                />
                              )
                            ) : (
                              <Box
                                sx={{ display: 'flex', alignItems: 'center', gap: 1, cursor: sufficient ? 'default' : 'not-allowed' }}
                                onClick={() => {
                                  if (!sufficient) {
                                    showToast(
                                      `Insufficient stock for ${item?.name || 'item'}: available ${avail}, requested ${line.qty}.`,
                                      'error',
                                    );
                                  }
                                }}
                              >
                                <Switch
                                  size="small"
                                  disabled={!sufficient}
                                  checked={sufficient && Boolean(manualAck[line.id])}
                                  onChange={(e) => {
                                    if (!sufficient) {
                                      showToast(
                                        `Insufficient stock for ${item?.name || 'item'}: available ${avail}, requested ${line.qty}.`,
                                        'error',
                                      );
                                      return;
                                    }
                                    setManualAck((prev) => ({ ...prev, [line.id]: e.target.checked }));
                                  }}
                                />
                                <Typography
                                  variant="caption"
                                  color={!sufficient ? 'error.main' : acked ? 'success.main' : 'text.secondary'}
                                  fontWeight={600}
                                >
                                  {!sufficient ? 'Insufficient stock' : acked ? 'Acknowledged' : 'Toggle to acknowledge'}
                                </Typography>
                              </Box>
                            )}
                          </td>
                          <td style={{ padding: '8px 12px', fontSize: 13 }}>
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 700,
                                padding: '2px 8px',
                                borderRadius: 10,
                                background: line.is_done ? '#E7F7EF' : acked ? '#EFF8FF' : '#FEF3E7',
                                color: line.is_done ? '#067647' : acked ? '#175CD3' : '#B54708',
                              }}
                            >
                              {line.is_done ? 'Issued' : acked ? 'Ready' : 'Pending'}
                            </span>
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
              {pendingCount > 0 && (
                <Button
                  variant="contained"
                  disabled={ackCount === 0 || submitting}
                  onClick={() => submitAcknowledged(selectedIssue)}
                >
                  {submitting ? 'Submitting...' : `Submit (${ackCount}/${pendingCount})`}
                </Button>
              )}
            </DialogActions>
          </>
          );
        })()}
      </Dialog>
    </Box>
  );
}