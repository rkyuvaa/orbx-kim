import { useEffect, useMemo, useState } from 'react';
import { formatDate, formatDateTime } from '@/utils/format';
import {
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Menu,
  IconButton,
  Paper,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import { Package, MoreVertical, Upload, Download, Trash2, FileText } from 'lucide-react';
import * as XLSX from 'xlsx';

import EmptyState from '@/components/ui/EmptyState';
import { ErrorState, PageLoader } from '@/components/ui/PageState';
import { useToast } from '@/components/ui/ToastHost';
import UniversalImportModal, { type ERPFieldOption } from '@/components/ui/UniversalImportModal';
import {
  useBulkDeleteItemsMutation,
  useCreateItemMutation,
  useListUnitsQuery,
  useDeleteItemMutation,
  useGetItemBomQuery,
  useImportItemsMutation,
  useListBalancesQuery,
  useListCategoriesQuery,
  useListItemsQuery,
  useListLocationsQuery,
  useListMovesQuery,
  useListSerialsQuery,
  useUpdateSerialBomComponentsMutation,
  useParseBomPdfMutation,
  useListStoresQuery,
  useUpdateItemMutation,
} from '@/api/inventoryApi';
import type { InvItem } from '@/types/inventory';

const money = (v: number) => `₹${v.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const ITEM_IMPORT_FIELDS: ERPFieldOption[] = [
  { key: 'item_id', label: 'Item ID' },
  { key: 'name', label: 'Product Name', required: true },
  { key: 'category', label: 'Category', required: true },
  { key: 'unit', label: 'Unit', required: true },
  { key: 'item_type', label: 'Type (Goods/Service)', required: true },
  { key: 'tracking_mode', label: 'Inventory Tracking (By Quantity/By Serial Number)', required: true },
  { key: 'current_stock_qty', label: 'Current Stock Qty' },
  { key: 'serial_numbers', label: 'Serial Numbers' },
  { key: 'sales_price', label: 'Sales Price', required: true },
  { key: 'sales_tax_pct', label: 'Sales Tax %' },
  { key: 'purchase_price', label: 'Purchase Cost' },
  { key: 'purchase_tax_pct', label: 'Purchase Tax %' },
  { key: 'internal_reference', label: 'Internal Reference' },
  { key: 'barcode', label: 'Barcode' },
  { key: 'hsn_sac_code', label: 'HSN/SAC Code', required: true },
];

export default function InventoryStockPage() {
  const [tab, setTab] = useState(0);
  return (
    <Box sx={{ pb: 6, width: '100%' }}>
      <Typography sx={{ fontSize: 22, fontWeight: 800, color: '#023020', mb: 0.5 }}>Inventory Stock</Typography>
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }}>
        <Tab label="Catalogue" />
        <Tab label="Stock by Location" />
        <Tab label="Movement History" />
        <Tab label="KIT and Components" />
      </Tabs>
      {tab === 0 && <CatalogueTab />}
      {tab === 1 && <BalancesTab />}
      {tab === 2 && <MovesTab />}
      {tab === 3 && <KitComponentsTab />}
    </Box>
  );
}

function CatalogueTab() {
  const { showToast } = useToast();
  const { data: items = [], isLoading, isError, refetch } = useListItemsQuery({ is_active: true });
  const { data: categories = [] } = useListCategoriesQuery();
  const { data: units = [] } = useListUnitsQuery();
  const { data: inStockSerials = [] } = useListSerialsQuery({ status: 'IN_STOCK' });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<InvItem | null>(null);
  const [createItem, { isLoading: saving }] = useCreateItemMutation();
  const [updateItem] = useUpdateItemMutation();
  const [deleteItem] = useDeleteItemMutation();
  const [bulkDeleteItems, { isLoading: bulkDeleting }] = useBulkDeleteItemsMutation();
  const [importItems] = useImportItemsMutation();
  const [importOpen, setImportOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [serialDrillItem, setSerialDrillItem] = useState<InvItem | null>(null);
  const [menuAnchor, setMenuAnchor] = useState<null | HTMLElement>(null);
  const [menuItem, setMenuItem] = useState<InvItem | null>(null);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [trackFilter, setTrackFilter] = useState('');
  const categoryMap = useMemo(
    () => Object.fromEntries(categories.map((c) => [c.id, c.name])),
    [categories],
  );
  const unitMap = useMemo(
    () => Object.fromEntries(units.map((u) => [u.id, u.name])),
    [units],
  );

  const emptyForm = {
    name: '',
    category_id: null as number | null,
    unit_id: null as number | null,
    item_type: 'GOODS',
    tracking_mode: 'BY_QUANTITY',
    sales_price: 0,
    sales_tax_pct: 0,
    purchase_price: 0,
    purchase_tax_pct: 0,
    internal_reference: '',
    barcode: '',
    hsn_sac_code: '',
  };
  const [form, setForm] = useState<any>(emptyForm);

  if (isLoading) return <PageLoader />;
  if (isError) return <ErrorState onRetry={refetch} />;

  const openAdd = () => {
    setEditing(null);
    setForm(emptyForm);
    setOpen(true);
  };

  const openEdit = (it: InvItem) => {
    setEditing(it);
    setForm({
      name: it.name,
      category_id: it.category_id,
      unit_id: it.unit_id ?? null,
      item_type: it.item_type || 'GOODS',
      tracking_mode: it.tracking_mode || 'BY_QUANTITY',
      sales_price: it.sales_price ?? 0,
      sales_tax_pct: it.sales_tax_pct ?? 0,
      purchase_price: it.purchase_price ?? 0,
      purchase_tax_pct: it.purchase_tax_pct ?? 0,
      internal_reference: it.internal_reference || '',
      barcode: it.barcode || '',
      hsn_sac_code: it.hsn_sac_code || '',
    });
    setOpen(true);
  };

  const save = async () => {
    try {
      if (editing) {
        await updateItem({ id: editing.id, body: form }).unwrap();
        showToast('Item updated.', 'success');
      } else {
        await createItem(form).unwrap();
        showToast('Item created.', 'success');
      }
      setOpen(false);
    } catch (e: any) {
      showToast(e?.data?.detail || 'Failed to save item.', 'error');
    }
  };

  const remove = async (it: InvItem) => {
    if (!window.confirm(`Delete item ${it.name}?`)) return;
    try {
      await deleteItem(it.id).unwrap();
      showToast('Item deleted.', 'success');
    } catch (e: any) {
      showToast(e?.data?.detail || 'Failed to delete item.', 'error');
    }
  };

  const handleExport = () => {
    const serialsByItem: Record<number, string[]> = {};
    inStockSerials.forEach((s) => {
      if (!serialsByItem[s.item_id]) serialsByItem[s.item_id] = [];
      serialsByItem[s.item_id].push(s.serial_no);
    });
    const rows =
      items.length > 0
        ? items.map((i) => ({
            'Item ID': i.id,
            SKU: i.sku,
            'Product Name': i.name,
            Category: i.category_id ? categoryMap[i.category_id as number] || '' : '',
            Unit: i.unit_id ? unitMap[i.unit_id as number] || '' : '',
            'Type (Goods/Service)': i.item_type === 'SERVICE' ? 'Service' : 'Goods',
            'Inventory Tracking (By Quantity/By Serial Number)':
              i.tracking_mode === 'BY_SERIAL_NUMBER' ? 'By Serial Number' : 'By Quantity',
            'Current Stock Qty': i.current_stock_qty ?? 0,
            'Serial Numbers': (serialsByItem[i.id] || []).join(', '),
            'Sales Price': i.sales_price ?? 0,
            'Sales Tax %': i.sales_tax_pct ?? 0,
            'Purchase Cost': i.purchase_price ?? 0,
            'Purchase Tax %': i.purchase_tax_pct ?? 0,
            'Internal Reference': i.internal_reference || '',
            Barcode: i.barcode || '',
            'HSN/SAC Code': i.hsn_sac_code || '',
          }))
        : [
            {
              'Item ID': '',
              SKU: '',
              'Product Name': '',
              Category: '',
              Unit: '',
              'Type (Goods/Service)': 'Goods',
              'Inventory Tracking (By Quantity/By Serial Number)': 'By Quantity',
              'Current Stock Qty': 0,
              'Serial Numbers': '',
              'Sales Price': 0,
              'Sales Tax %': 0,
              'Purchase Cost': 0,
              'Purchase Tax %': 0,
              'Internal Reference': '',
              Barcode: '',
              'HSN/SAC Code': '',
            },
          ];
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Items');
    XLSX.writeFile(wb, 'inventory_items_export.xlsx');
  };

  const handleBulkDelete = async () => {
    try {
      const res = await bulkDeleteItems({ item_ids: selectedIds }).unwrap();
      showToast(`${res.deleted} item(s) deleted.`, 'success');
      setSelectedIds([]);
      setConfirmBulkDelete(false);
    } catch (e: any) {
      showToast(e?.data?.detail || 'Failed to delete selected items.', 'error');
    }
  };

  const handleImport = async (mappedRows: Record<string, string>[]) => {
    try {
      const result = await importItems({ rows: mappedRows }).unwrap();
      const parts = [
        result.created ? `${result.created} created` : '',
        result.updated ? `${result.updated} updated` : '',
        result.stock_adjusted ? `${result.stock_adjusted} stock adjusted` : '',
        result.skipped ? `${result.skipped} skipped` : '',
      ].filter(Boolean);
      if (parts.length > 0) {
        showToast(parts.join(', ') + '.', 'success');
      }
      return (result.created || 0) + (result.updated || 0);
    } catch (e: any) {
      const detail = e?.data?.detail;
      const message = Array.isArray(detail)
        ? detail.map((d: any) => (typeof d === 'string' ? d : d?.msg || JSON.stringify(d))).join('\n')
        : typeof detail === 'string'
          ? detail
          : 'Import failed.';
      throw new Error(message);
    }
  };

  return (
    <Paper variant="outlined" sx={{ borderColor: '#E4EBE1', borderRadius: 2 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', borderBottom: '1px solid #E4EBE1' }}>
        <span style={{ fontSize: 13.5, fontWeight: 700, color: '#7A8B80', textTransform: 'uppercase', letterSpacing: 0.6 }}>Parts Catalogue</span>
        <div style={{ display: 'flex', gap: 8 }}>
          {selectedIds.length > 0 && (
            <Button
              size="small"
              color="error"
              variant="outlined"
              startIcon={<Trash2 size={14} />}
              onClick={() => setConfirmBulkDelete(true)}
            >
              Delete Selected ({selectedIds.length})
            </Button>
          )}
          <Button size="small" variant="outlined" startIcon={<Download size={14} />} onClick={handleExport}>
            Export
          </Button>
          <Button size="small" variant="outlined" startIcon={<Upload size={14} />} onClick={() => setImportOpen(true)}>
            Import
          </Button>
          <Button size="small" variant="contained" onClick={openAdd}>Add Item</Button>
        </div>
      </div>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, p: 2, borderBottom: '1px solid #F0F4EE' }}>
        <TextField
          size="small"
          placeholder="Search name, ref, barcode..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={{ minWidth: 240 }}
        />
        <TextField
          select
          size="small"
          label="Category"
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          sx={{ minWidth: 160 }}
        >
          <MenuItem value="">All Categories</MenuItem>
          {categories.map((c) => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}
        </TextField>
        <TextField
          select
          size="small"
          label="Type"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          sx={{ minWidth: 130 }}
        >
          <MenuItem value="">All Types</MenuItem>
          <MenuItem value="GOODS">Goods</MenuItem>
          <MenuItem value="SERVICE">Service</MenuItem>
        </TextField>
        <TextField
          select
          size="small"
          label="Tracking"
          value={trackFilter}
          onChange={(e) => setTrackFilter(e.target.value)}
          sx={{ minWidth: 160 }}
        >
          <MenuItem value="">All Tracking</MenuItem>
          <MenuItem value="BY_QUANTITY">By Quantity</MenuItem>
          <MenuItem value="BY_SERIAL_NUMBER">By Serial Number</MenuItem>
        </TextField>
      </Box>
      {items.length === 0 ? (
        <EmptyState title="No items yet" hint="Add parts and consumables to start tracking stock." />
      ) : (() => {
        const filteredItems = items.filter((i) => {
          const q = search.trim().toLowerCase();
          if (q && !(i.name.toLowerCase().includes(q) || (i.internal_reference || '').toLowerCase().includes(q) || (i.barcode || '').toLowerCase().includes(q))) {
            return false;
          }
          if (catFilter && String(i.category_id) !== String(catFilter)) return false;
          if (typeFilter && i.item_type !== typeFilter) return false;
          if (trackFilter && i.tracking_mode !== trackFilter) return false;
          return true;
        });
        const allVisibleSelected = filteredItems.length > 0 && filteredItems.every((i) => selectedIds.includes(i.id));
        return (
        <Box sx={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: '#F7FAF6' }}>
                <th style={{ padding: '10px 8px 10px 16px', width: 36 }}>
                  <Checkbox
                    size="small"
                    checked={allVisibleSelected}
                    indeterminate={selectedIds.length > 0 && !allVisibleSelected}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedIds(filteredItems.map((i) => i.id));
                      } else {
                        setSelectedIds([]);
                      }
                    }}
                  />
                </th>
                {['Internal Reference', 'Name', 'Type', 'Category', 'Tracking', 'Stock Qty', 'Barcode', 'Sales Price', 'Created', 'Actions'].map((h) => (
                  <th key={h} style={{ textAlign: 'left', padding: '10px 16px', fontSize: 12.5, color: '#7A8B80', textTransform: 'uppercase' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredItems.map((i) => (
                <tr key={i.id} style={{ borderTop: '1px solid #F0F4EE' }}>
                  <td style={{ padding: '10px 8px 10px 16px' }}>
                    <Checkbox
                      size="small"
                      checked={selectedIds.includes(i.id)}
                      onChange={(e) => {
                        setSelectedIds((prev) =>
                          e.target.checked ? [...prev, i.id] : prev.filter((x) => x !== i.id),
                        );
                      }}
                    />
                  </td>
                  <td style={{ padding: '10px 16px', fontSize: 14 }}>{i.internal_reference || '-'}</td>
                  <td style={{ padding: '10px 16px', fontSize: 14, fontWeight: 600 }}>{i.name}</td>
                  <td style={{ padding: '10px 16px', fontSize: 14 }}>{i.item_type === 'SERVICE' ? 'Service' : 'Goods'}</td>
                  <td style={{ padding: '10px 16px', fontSize: 14 }}>{i.category_id ? categoryMap[i.category_id as number] || '-' : '-'}</td>
                  <td style={{ padding: '10px 16px', fontSize: 13.5 }}>{i.tracking_mode === 'BY_SERIAL_NUMBER' ? 'Serial' : 'Qty'}</td>
                  <td style={{ padding: '10px 16px', fontSize: 14, fontWeight: 600 }}>
                    {i.tracking_mode === 'BY_SERIAL_NUMBER' && Number(i.current_stock_qty) > 0 ? (
                      <Button
                        size="small"
                        variant="text"
                        onClick={() => setSerialDrillItem(i)}
                        title="Click to view serial numbers & installation BOM"
                        sx={{
                          minWidth: 0,
                          px: 1,
                          py: 0.25,
                          fontWeight: 700,
                          textDecoration: 'underline',
                          color: '#023020',
                        }}
                      >
                        {i.current_stock_qty}
                      </Button>
                    ) : (
                      i.current_stock_qty
                    )}
                  </td>
                  <td style={{ padding: '10px 16px', fontSize: 14 }}>{i.barcode || '-'}</td>
                  <td style={{ padding: '10px 16px', fontSize: 14 }}>{money(i.sales_price)}</td>
                  <td style={{ padding: '10px 16px', fontSize: 13.5, color: '#7A8B80' }}>{formatDate(i.created_at)}</td>
                  <td style={{ padding: '10px 16px' }}>
                    <IconButton
                      size="small"
                      onClick={(e) => {
                        setMenuAnchor(e.currentTarget);
                        setMenuItem(i);
                      }}
                    >
                      <MoreVertical size={16} />
                    </IconButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Box>
        );
      })()}

      <Menu anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={() => setMenuAnchor(null)}>
        <MenuItem
          onClick={() => {
            if (menuItem) openEdit(menuItem);
            setMenuAnchor(null);
          }}
        >
          Edit
        </MenuItem>
        <MenuItem
          sx={{ color: '#F04438' }}
          onClick={() => {
            if (menuItem) remove(menuItem);
            setMenuAnchor(null);
          }}
        >
          Delete
        </MenuItem>
      </Menu>

      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="md">
        <DialogTitle>{editing ? 'Edit Item' : 'Add Item'}</DialogTitle>
        <DialogContent dividers>
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2, pt: 1 }}>
            <TextField required label="Product Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <TextField required select label="Category" value={form.category_id ?? ''} onChange={(e) => setForm({ ...form, category_id: e.target.value ? Number(e.target.value) : null })}>
              <MenuItem value="">Select Category...</MenuItem>
              {categories.map((c) => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}
            </TextField>
            <TextField required select label="Unit" value={form.unit_id ?? ''} onChange={(e) => setForm({ ...form, unit_id: e.target.value ? Number(e.target.value) : null })}>
              <MenuItem value="">Select Unit...</MenuItem>
              {units.map((u) => <MenuItem key={u.id} value={u.id}>{u.name} ({u.code})</MenuItem>)}
            </TextField>
            <TextField required select label="Type" value={form.item_type} onChange={(e) => setForm({ ...form, item_type: e.target.value })}>
              <MenuItem value="GOODS">Goods</MenuItem>
              <MenuItem value="SERVICE">Service</MenuItem>
            </TextField>
            <TextField required select label="Inventory Tracking" value={form.tracking_mode} onChange={(e) => setForm({ ...form, tracking_mode: e.target.value })}>
              <MenuItem value="BY_QUANTITY">By Quantity</MenuItem>
              <MenuItem value="BY_SERIAL_NUMBER">By Serial Number</MenuItem>
            </TextField>
            <TextField label="Current Stock Qty" value={editing ? editing.current_stock_qty : 0} disabled />
            <TextField required label="Sales Price" type="number" inputProps={{ step: '0.01' }} value={form.sales_price} onChange={(e) => setForm({ ...form, sales_price: e.target.value === '' ? '' : Number(e.target.value) })} />
            <TextField label="Sales Tax %" type="number" inputProps={{ step: '0.01' }} value={form.sales_tax_pct} onChange={(e) => setForm({ ...form, sales_tax_pct: Number(e.target.value) })} />
            <TextField label="Purchase Cost" type="number" inputProps={{ step: '0.01' }} value={form.purchase_price} onChange={(e) => setForm({ ...form, purchase_price: Number(e.target.value) })} />
            <TextField label="Purchase Tax %" type="number" inputProps={{ step: '0.01' }} value={form.purchase_tax_pct} onChange={(e) => setForm({ ...form, purchase_tax_pct: Number(e.target.value) })} />
            <TextField label="Internal Reference" value={form.internal_reference} onChange={(e) => setForm({ ...form, internal_reference: e.target.value })} />
            <TextField label="Barcode" value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} />
            <TextField required label="HSN/SAC Code" value={form.hsn_sac_code} onChange={(e) => setForm({ ...form, hsn_sac_code: e.target.value })} />
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={
              saving ||
              !form.name?.trim() ||
              !form.category_id ||
              !form.unit_id ||
              !form.item_type ||
              !form.tracking_mode ||
              String(form.sales_price ?? '').trim() === '' ||
              !form.hsn_sac_code?.trim()
            }
            onClick={save}
          >
            Save
          </Button>
        </DialogActions>
      </Dialog>

      <UniversalImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import Item Master"
        entityName="items"
        erpFields={ITEM_IMPORT_FIELDS}
        onImport={handleImport}
        showDuplicateOptions={false}
      />

      <Dialog open={confirmBulkDelete} onClose={() => setConfirmBulkDelete(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Delete Selected Items</DialogTitle>
        <DialogContent>
          <Typography variant="body2">
            Are you sure you want to delete <strong>{selectedIds.length}</strong> selected item(s)? Items already used in transactions will be archived automatically.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmBulkDelete(false)}>Cancel</Button>
          <Button color="error" variant="contained" disabled={bulkDeleting} onClick={handleBulkDelete}>
            {bulkDeleting ? 'Deleting...' : 'Delete'}
          </Button>
        </DialogActions>
      </Dialog>

      {serialDrillItem && (
        <SerialStockDrillModal
          item={serialDrillItem}
          onClose={() => setSerialDrillItem(null)}
        />
      )}
    </Paper>
  );
}

function SerialStockDrillModal({ item, onClose }: { item: InvItem; onClose: () => void }) {
  const { data: serials = [], isLoading } = useListSerialsQuery({ item_id: item.id, status: 'IN_STOCK' });
  const { data: bomData } = useGetItemBomQuery(item.id);
  const { data: stores = [] } = useListStoresQuery();
  const { data: locations = [] } = useListLocationsQuery();
  const [selectedSerialId, setSelectedSerialId] = useState<number | null>(null);

  const storeMap = useMemo(() => Object.fromEntries(stores.map((s) => [s.id, s.name])), [stores]);
  const locationMap = useMemo(() => Object.fromEntries(locations.map((l) => [l.id, l.name])), [locations]);

  const selectedSerial = useMemo(
    () => serials.find((s) => s.id === selectedSerialId) || null,
    [serials, selectedSerialId],
  );

  const bomRows = useMemo(() => {
    if (!selectedSerial) return [];
    const recorded = selectedSerial.bom_components || [];
    if (recorded.length > 0) {
      return recorded.map((c, idx) => ({
        key: `${c.part_number}-${idx}`,
        part_number: c.part_number,
        product_name: c.product_name,
        uom: c.uom,
        serial_no: c.serial_no || '-',
        bom_label: c.bom_code ? `${c.bom_code}${c.bom_name ? ` — ${c.bom_name}` : ''}` : null,
      }));
    }
    if (bomData?.has_bom && bomData.slots?.length) {
      return bomData.slots.map((s, idx) => ({
        key: `${s.part_number}-${idx}`,
        part_number: s.part_number,
        product_name: s.product_name,
        uom: s.uom,
        serial_no: '-',
        bom_label: bomData.bom_code ? `${bomData.bom_code}${bomData.bom_name ? ` — ${bomData.bom_name}` : ''}` : null,
      }));
    }
    return [];
  }, [selectedSerial, bomData]);

  return (
    <Dialog open onClose={onClose} maxWidth="xl" fullWidth PaperProps={{ sx: { display: 'flex', flexDirection: 'column' } }}>
      <DialogTitle sx={{ fontWeight: 600, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>In-Stock Serial Numbers · {item.name}</span>
        <Chip label={`${serials.length} In Stock`} size="small" color="success" />
      </DialogTitle>
      <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        {isLoading ? (
          <PageLoader />
        ) : serials.length === 0 ? (
          <EmptyState title="No IN_STOCK serial numbers found" hint="Receive or adjust serial numbers into stock to see them here." />
        ) : (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5, flex: 1, minHeight: 0 }}>
            <Paper variant="outlined" sx={{ flex: 1, minHeight: 220, overflow: 'auto', borderColor: '#E4EBE1' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead style={{ position: 'sticky', top: 0, zIndex: 1 }}>
                  <tr style={{ background: '#F7FAF6', textAlign: 'left', borderBottom: '1px solid #E4EBE1' }}>
                    <th style={{ padding: '8px 12px' }}>#</th>
                    <th style={{ padding: '8px 12px' }}>Serial Number</th>
                    <th style={{ padding: '8px 12px' }}>Store</th>
                    <th style={{ padding: '8px 12px' }}>Location</th>
                    <th style={{ padding: '8px 12px' }}>BOM Components</th>
                    <th style={{ padding: '8px 12px' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {serials.map((s, idx) => {
                    const isSelected = s.id === selectedSerialId;
                    const compCount = (s.bom_components || []).length || (bomData?.has_bom ? bomData.slots.length : 0);
                    return (
                      <tr
                        key={s.id}
                        onClick={() => setSelectedSerialId(s.id)}
                        style={{
                          borderBottom: '1px solid #F0F4EE',
                          cursor: 'pointer',
                          background: isSelected ? '#ECFDF5' : undefined,
                        }}
                      >
                        <td style={{ padding: '8px 12px' }}>{idx + 1}</td>
                        <td style={{ padding: '8px 12px', fontFamily: 'monospace', fontWeight: 700, color: '#023020' }}>
                          {s.serial_no}
                        </td>
                        <td style={{ padding: '8px 12px' }}>{s.store_id ? storeMap[s.store_id] || '-' : '-'}</td>
                        <td style={{ padding: '8px 12px' }}>{s.location_id ? locationMap[s.location_id] || '-' : '-'}</td>
                        <td style={{ padding: '8px 12px' }}>
                          {compCount > 0 ? `${compCount} component(s)` : 'No BOM'}
                        </td>
                        <td style={{ padding: '8px 12px' }}>
                          <Chip size="small" label={s.status} color="success" variant="outlined" />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Paper>

            {selectedSerial && (
              <Box>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#023020' }}>
                    Installation BOM Components for Serial: <span style={{ fontFamily: 'monospace' }}>{selectedSerial.serial_no}</span>
                  </Typography>
                  {bomRows[0]?.bom_label && (
                    <Chip size="small" label={`BOM: ${bomRows[0].bom_label}`} variant="outlined" />
                  )}
                </Box>
                {bomRows.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    No Installation BOM components linked to this item.
                  </Typography>
                ) : (
                  <Paper variant="outlined" sx={{ maxHeight: 240, overflow: 'auto', borderColor: '#E4EBE1' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                      <thead>
                        <tr style={{ background: '#F7FAF6', textAlign: 'left', borderBottom: '1px solid #E4EBE1' }}>
                          <th style={{ padding: '8px 12px' }}>#</th>
                          <th style={{ padding: '8px 12px' }}>Part #</th>
                          <th style={{ padding: '8px 12px' }}>Component Name</th>
                          <th style={{ padding: '8px 12px' }}>UoM</th>
                          <th style={{ padding: '8px 12px' }}>Serial #</th>
                        </tr>
                      </thead>
                      <tbody>
                        {bomRows.map((c, idx) => (
                          <tr key={c.key} style={{ borderBottom: '1px solid #F0F4EE' }}>
                            <td style={{ padding: '7px 12px' }}>{idx + 1}</td>
                            <td style={{ padding: '7px 12px', fontWeight: 600 }}>{c.part_number}</td>
                            <td style={{ padding: '7px 12px' }}>{c.product_name}</td>
                            <td style={{ padding: '7px 12px' }}>{c.uom}</td>
                            <td style={{ padding: '7px 12px', fontFamily: 'monospace', fontWeight: 600, color: c.serial_no !== '-' ? '#023020' : '#94A3B8' }}>
                              {c.serial_no}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </Paper>
                )}
              </Box>
            )}
            {!selectedSerial && (
              <Typography variant="caption" color="text.secondary">
                Click any serial number row above to view its Installation BOM components &amp; serial numbers.
              </Typography>
            )}
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button variant="contained" onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}

function BalancesTab() {
  const { data: balances = [], isLoading, isError, refetch } = useListBalancesQuery();
  const { data: items = [] } = useListItemsQuery({ is_active: true });
  const { data: stores = [] } = useListStoresQuery();
  const { data: locations = [] } = useListLocationsQuery();
  const itemMap = useMemo(() => Object.fromEntries(items.map((i) => [i.id, i])), [items]);
  const storeMap = useMemo(() => Object.fromEntries(stores.map((s) => [s.id, s.name])), [stores]);
  const locMap = useMemo(() => Object.fromEntries(locations.map((l) => [l.id, l.name])), [locations]);
  const [search, setSearch] = useState('');
  const [storeFilter, setStoreFilter] = useState('');
  const [locFilter, setLocFilter] = useState('');

  if (isLoading) return <PageLoader />;
  if (isError) return <ErrorState onRetry={refetch} />;

  const q = search.trim().toLowerCase();
  const rows = balances
    .filter((b) => b.qty !== 0)
    .filter((b) => {
      if (storeFilter && String(b.store_id) !== String(storeFilter)) return false;
      if (locFilter && String(b.location_id) !== String(locFilter)) return false;
      if (!q) return true;
      const it = itemMap[b.item_id];
      return (
        (it?.name || '').toLowerCase().includes(q) ||
        (it?.barcode || '').toLowerCase().includes(q) ||
        (b.serial_no || '').toLowerCase().includes(q)
      );
    });

  return (
    <Paper variant="outlined" sx={{ borderColor: '#E4EBE1', borderRadius: 2 }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, p: 2, borderBottom: '1px solid #F0F4EE' }}>
        <TextField
          size="small"
          placeholder="Search item, barcode, or serial..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={{ minWidth: 240 }}
        />
        <TextField
          select
          size="small"
          label="Store"
          value={storeFilter}
          onChange={(e) => { setStoreFilter(e.target.value); setLocFilter(''); }}
          sx={{ minWidth: 160 }}
        >
          <MenuItem value="">All Stores</MenuItem>
          {stores.filter((s) => s.is_active !== false).map((s) => <MenuItem key={s.id} value={s.id}>{s.name}</MenuItem>)}
        </TextField>
        <TextField
          select
          size="small"
          label="Location"
          value={locFilter}
          onChange={(e) => setLocFilter(e.target.value)}
          sx={{ minWidth: 160 }}
        >
          <MenuItem value="">All Locations</MenuItem>
          {locations
            .filter((l) => l.is_active !== false && (!storeFilter || String(l.store_id) === String(storeFilter)))
            .map((l) => <MenuItem key={l.id} value={l.id}>{l.name}</MenuItem>)}
        </TextField>
      </Box>
      {rows.length === 0 ? (
        <EmptyState title="No stock on hand" hint="Approved receipts will populate stock balances." />
      ) : (
        <Box sx={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: '#F7FAF6' }}>
                {['Item', 'Barcode', 'Store', 'Location', 'Serial', 'Qty', 'Avg Cost', 'Date'].map((h) => (
                  <th key={h} style={{ textAlign: 'left', padding: '10px 16px', fontSize: 12.5, color: '#7A8B80', textTransform: 'uppercase' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((b) => (
                <tr key={b.id} style={{ borderTop: '1px solid #F0F4EE' }}>
                  <td style={{ padding: '10px 16px', fontSize: 14 }}>{itemMap[b.item_id]?.name ?? b.item_id}</td>
                  <td style={{ padding: '10px 16px', fontSize: 14 }}>{itemMap[b.item_id]?.barcode || '-'}</td>
                  <td style={{ padding: '10px 16px', fontSize: 14 }}>{storeMap[b.store_id] ?? b.store_id}</td>
                  <td style={{ padding: '10px 16px', fontSize: 14 }}>{locMap[b.location_id] ?? b.location_id}</td>
                  <td style={{ padding: '10px 16px', fontSize: 14 }}>{b.serial_no || '-'}</td>
                  <td style={{ padding: '10px 16px', fontSize: 14, fontWeight: 600 }}>{b.qty}</td>
                  <td style={{ padding: '10px 16px', fontSize: 14 }}>{money(b.avg_cost)}</td>
                  <td style={{ padding: '10px 16px', fontSize: 13.5, color: '#7A8B80' }}>{formatDate(b.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Box>
      )}
    </Paper>
  );
}

function MovesTab() {
  const { data: moves = [], isLoading, isError, refetch } = useListMovesQuery({ limit: 200 });
  const { data: items = [] } = useListItemsQuery({ is_active: true });
  const itemMap = useMemo(() => Object.fromEntries(items.map((i) => [i.id, i])), [items]);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');

  if (isLoading) return <PageLoader />;
  if (isError) return <ErrorState onRetry={refetch} />;

  const q = search.trim().toLowerCase();
  const filteredMoves = moves.filter((m) => {
    if (typeFilter && m.move_type !== typeFilter) return false;
    if (!q) return true;
    const it = itemMap[m.item_id];
    return (
      (it?.name || '').toLowerCase().includes(q) ||
      (it?.barcode || '').toLowerCase().includes(q) ||
      (m.serial_no || '').toLowerCase().includes(q) ||
      (m.document_no || '').toLowerCase().includes(q)
    );
  });

  return (
    <Paper variant="outlined" sx={{ borderColor: '#E4EBE1', borderRadius: 2 }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, p: 2, borderBottom: '1px solid #F0F4EE' }}>
        <TextField
          size="small"
          placeholder="Search item, barcode, serial, or doc #..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={{ minWidth: 260 }}
        />
        <TextField
          select
          size="small"
          label="Move Type"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          sx={{ minWidth: 180 }}
        >
          <MenuItem value="">All Types</MenuItem>
          {['RECEIPT', 'ISSUE', 'TRANSFER_IN', 'TRANSFER_OUT', 'RETURN_IN', 'RETURN_OUT', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT'].map((t) => (
            <MenuItem key={t} value={t}>{t.replace('_', ' ')}</MenuItem>
          ))}
        </TextField>
      </Box>
      {filteredMoves.length === 0 ? (
        <EmptyState title="No stock movements" hint="Every receipt, issue, transfer and adjustment is recorded here." />
      ) : (
        <Box sx={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: '#F7FAF6' }}>
                {['Date', 'Item', 'Barcode', 'Serial', 'Type', 'Qty', 'Unit Cost', 'Document'].map((h) => (
                  <th key={h} style={{ textAlign: 'left', padding: '10px 16px', fontSize: 12.5, color: '#7A8B80', textTransform: 'uppercase' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredMoves.map((m) => (
                <tr key={m.id} style={{ borderTop: '1px solid #F0F4EE' }}>
                  <td style={{ padding: '10px 16px', fontSize: 13.5, color: '#7A8B80' }}>{formatDateTime(m.created_at)}</td>
                  <td style={{ padding: '10px 16px', fontSize: 14 }}>{itemMap[m.item_id]?.name ?? m.item_id}</td>
                  <td style={{ padding: '10px 16px', fontSize: 14 }}>{itemMap[m.item_id]?.barcode || '-'}</td>
                  <td style={{ padding: '10px 16px', fontSize: 14 }}>{m.serial_no || '-'}</td>
                  <td style={{ padding: '10px 16px', fontSize: 13.5 }}>{m.move_type}</td>
                  <td style={{ padding: '10px 16px', fontSize: 14, fontWeight: 600, color: m.qty >= 0 ? '#16C47F' : '#F04438' }}>{m.qty >= 0 ? '+' : ''}{m.qty}</td>
                  <td style={{ padding: '10px 16px', fontSize: 14 }}>{money(m.unit_cost)}</td>
                  <td style={{ padding: '10px 16px', fontSize: 13.5 }}>{m.document_no || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Box>
      )}
    </Paper>
  );
}


function KitComponentsTab() {
  const { data: items = [], isLoading, isError, refetch } = useListItemsQuery({ is_active: true });
  const { data: categories = [] } = useListCategoriesQuery();
  const [search, setSearch] = useState('');
  const [activeItem, setActiveItem] = useState<InvItem | null>(null);

  const categoryMap = useMemo(
    () => Object.fromEntries(categories.map((c) => [c.id, c.name])),
    [categories],
  );

  const finishedGoods = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) => {
      const catName = i.category_id ? (categoryMap[i.category_id as number] || '').trim().toLowerCase() : '';
      if (catName !== 'finished goods') return false;
      if (!q) return true;
      return (
        i.name.toLowerCase().includes(q) ||
        (i.internal_reference || '').toLowerCase().includes(q) ||
        (i.sku || '').toLowerCase().includes(q)
      );
    });
  }, [items, categoryMap, search]);

  if (isLoading) return <PageLoader />;
  if (isError) return <ErrorState onRetry={refetch} />;

  return (
    <Paper variant="outlined" sx={{ borderColor: '#E4EBE1', borderRadius: 2, overflow: 'hidden' }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', p: 2, borderBottom: '1px solid #E4EBE1', gap: 2, flexWrap: 'wrap' }}>
        <Typography sx={{ fontWeight: 700, fontSize: 13.5 }}>
          Finished Goods — KIT &amp; Component Serials ({finishedGoods.length})
        </Typography>
        <TextField
          size="small"
          placeholder="Search Finished Goods..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={{ minWidth: 240 }}
        />
      </Box>

      {finishedGoods.length === 0 ? (
        <EmptyState
          title="No Finished Goods items found"
          hint="Items under the 'Finished Goods' category will appear here."
        />
      ) : (
        <Box sx={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: '#F7FAF6' }}>
                {['Internal Reference', 'Product Name', 'Tracking', 'Stock Qty', 'Actions'].map((h) => (
                  <th key={h} style={{ textAlign: 'left', padding: '10px 16px', fontSize: 12, color: '#7A8B80', textTransform: 'uppercase' }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {finishedGoods.map((it) => (
                <tr key={it.id} style={{ borderTop: '1px solid #F0F4EE' }}>
                  <td style={{ padding: '10px 16px', fontSize: 14 }}>{it.internal_reference || '-'}</td>
                  <td style={{ padding: '10px 16px', fontSize: 14, fontWeight: 600 }}>{it.name}</td>
                  <td style={{ padding: '10px 16px', fontSize: 13.5 }}>
                    {it.tracking_mode === 'BY_SERIAL_NUMBER' ? 'Serial' : 'Qty'}
                  </td>
                  <td style={{ padding: '10px 16px', fontSize: 14, fontWeight: 700 }}>{it.current_stock_qty}</td>
                  <td style={{ padding: '10px 16px' }}>
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={() => setActiveItem(it)}
                    >
                      Manage Components
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Box>
      )}

      {activeItem && (
        <KitComponentsDialog
          item={activeItem}
          onClose={() => setActiveItem(null)}
        />
      )}
    </Paper>
  );
}

function KitComponentsDialog({ item, onClose }: { item: InvItem; onClose: () => void }) {
  const { showToast } = useToast();
  const { data: serials = [], isLoading: loadingSerials } = useListSerialsQuery({
    item_id: item.id,
    status: 'IN_STOCK',
  });
  const { data: bomData, isLoading: loadingBom } = useGetItemBomQuery(item.id);
  const [updateBomComponents, { isLoading: saving }] = useUpdateSerialBomComponentsMutation();
  const [parseBomPdf, { isLoading: parsingPdf }] = useParseBomPdfMutation();

  const [selectedSerialId, setSelectedSerialId] = useState<number | null>(null);
  const [serialInputs, setSerialInputs] = useState<Record<string, string>>({});

  useEffect(() => {
    if (serials.length > 0 && !serials.some((s) => s.id === selectedSerialId)) {
      setSelectedSerialId(serials[0].id);
    }
  }, [serials, selectedSerialId]);

  const selectedSerial = useMemo(
    () => serials.find((s) => s.id === selectedSerialId) || null,
    [serials, selectedSerialId],
  );

  useEffect(() => {
    if (!selectedSerial || !bomData?.slots) {
      setSerialInputs({});
      return;
    }
    const existing = selectedSerial.bom_components || [];
    const next: Record<string, string> = {};
    for (const slot of bomData.slots) {
      const k = `${slot.part_number}__${slot.unit_index}`;
      const match = existing.find(
        (c) =>
          c.part_number.toLowerCase() === slot.part_number.toLowerCase() &&
          c.unit_index === slot.unit_index,
      );
      next[k] = match?.serial_no || '';
    }
    setSerialInputs(next);
  }, [selectedSerial, bomData]);

  const handleSave = async () => {
    if (!selectedSerial || !bomData?.slots) return;
    const payload = bomData.slots.map((slot) => {
      const k = `${slot.part_number}__${slot.unit_index}`;
      return {
        bom_id: slot.bom_id,
        bom_line_id: slot.bom_line_id ?? null,
        bom_code: slot.bom_code,
        bom_name: slot.bom_name,
        bom_version: slot.bom_version,
        part_number: slot.part_number,
        product_name: slot.product_name,
        uom: slot.uom,
        unit_index: slot.unit_index,
        serial_no: (serialInputs[k] || '').trim() || null,
        is_serial_mandatory: slot.is_serial_mandatory,
      };
    });
    try {
      await updateBomComponents({ serialId: selectedSerial.id, bom_components: payload }).unwrap();
      showToast(`Saved component serials for '${selectedSerial.serial_no}'.`, 'success');
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to save component serials.', 'error');
    }
  };

  const handlePdfImport = async (file: File) => {
    if (!bomData?.slots) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await parseBomPdf(fd).unwrap();
      // If PDF Reference matches an in-stock serial, auto-select it
      if (res.reference) {
        const refMatch = serials.find(
          (s) => s.serial_no.trim().toLowerCase() === res.reference.trim().toLowerCase(),
        );
        if (refMatch) setSelectedSerialId(refMatch.id);
      }

      const nextInputs: Record<string, string> = { ...serialInputs };
      const usedSlotKeys = new Set<string>();
      let matched = 0;
      let unmatched = 0;

      for (const parsed of res.items) {
        const sn = (parsed.serial_no || '').trim();
        if (!sn) continue;
        const pnoLower = parsed.part_number.trim().toLowerCase();
        const slot = bomData.slots.find((sl) => {
          const k = `${sl.part_number}__${sl.unit_index}`;
          return !usedSlotKeys.has(k) && sl.part_number.trim().toLowerCase() === pnoLower;
        });
        if (slot) {
          const k = `${slot.part_number}__${slot.unit_index}`;
          usedSlotKeys.add(k);
          nextInputs[k] = sn;
          matched += 1;
        } else {
          unmatched += 1;
        }
      }

      setSerialInputs(nextInputs);
      if (matched === 0) {
        showToast('No matching [Part #] serials found in PDF for this BOM.', 'warning');
      } else if (unmatched > 0) {
        showToast(
          `Matched ${matched} component serial(s) (${unmatched} part(s) in PDF not in this BOM). Click Save Component Serials.`,
          'info',
        );
      } else {
        showToast(
          `Matched ${matched} component serial(s) from PDF. Review and click Save Component Serials.`,
          'success',
        );
      }
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to parse PDF.', 'error');
    }
  };

  const loading = loadingSerials || loadingBom;

  return (
    <Dialog open onClose={onClose} maxWidth="xl" fullWidth PaperProps={{ sx: { display: 'flex', flexDirection: 'column' } }}>
      <DialogTitle sx={{ fontWeight: 600, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>KIT &amp; Components · {item.name}</span>
        {bomData?.has_bom && bomData.bom_code && (
          <Chip size="small" label={`BOM: ${bomData.bom_code}`} color="primary" variant="outlined" />
        )}
      </DialogTitle>
      <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        {loading ? (
          <PageLoader />
        ) : !bomData?.has_bom || !bomData.slots.length ? (
          <EmptyState
            title="No Installation BOM configured"
            hint="Configure a BOM for this item in KIT Installation → Configuration to enter component serials."
          />
        ) : serials.length === 0 ? (
          <EmptyState
            title="No IN_STOCK serial numbers"
            hint="Receive or add an in-stock serial number for this Finished Goods item first."
          />
        ) : (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 1, minHeight: 0 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap', flexShrink: 0 }}>
              <TextField
                select
                size="small"
                label="Select In-Stock Serial #"
                value={selectedSerialId ?? ''}
                onChange={(e) => setSelectedSerialId(Number(e.target.value))}
                sx={{ minWidth: 320 }}
              >
                {serials.map((s) => (
                  <MenuItem key={s.id} value={s.id}>
                    {s.serial_no} ({(s.bom_components || []).filter((c) => c.serial_no).length} component serials)
                  </MenuItem>
                ))}
              </TextField>
              <Button
                variant="outlined"
                size="small"
                component="label"
                startIcon={<FileText size={15} />}
                disabled={parsingPdf}
              >
                {parsingPdf ? 'Importing PDF...' : 'Import PDF Serials'}
                <input
                  type="file"
                  accept=".pdf,application/pdf"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handlePdfImport(f);
                    e.target.value = '';
                  }}
                />
              </Button>
              <Typography variant="caption" color="text.secondary">
                {bomData.slots.length} component slot(s) from Installation BOM
              </Typography>
            </Box>

            <Paper variant="outlined" sx={{ flex: 1, minHeight: 0, overflow: 'auto', borderColor: '#E4EBE1' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead style={{ position: 'sticky', top: 0, zIndex: 1 }}>
                  <tr style={{ background: '#F7FAF6', textAlign: 'left', borderBottom: '1px solid #E4EBE1' }}>
                    <th style={{ padding: '8px 10px' }}>#</th>
                    <th style={{ padding: '8px 10px' }}>Part #</th>
                    <th style={{ padding: '8px 10px' }}>Component Name</th>
                    <th style={{ padding: '8px 10px' }}>UoM</th>
                    <th style={{ padding: '8px 10px' }}>Component Serial #</th>
                  </tr>
                </thead>
                <tbody>
                  {bomData.slots.map((slot, idx) => {
                    const k = `${slot.part_number}__${slot.unit_index}`;
                    return (
                      <tr key={k} style={{ borderBottom: '1px solid #F0F4EE' }}>
                        <td style={{ padding: '7px 10px' }}>{idx + 1}</td>
                        <td style={{ padding: '7px 10px', fontWeight: 600 }}>{slot.part_number}</td>
                        <td style={{ padding: '7px 10px' }}>
                          {slot.product_name}
                          {slot.is_serial_mandatory && (
                            <Chip size="small" label="Required" color="warning" sx={{ ml: 1, height: 18, fontSize: 10 }} />
                          )}
                        </td>
                        <td style={{ padding: '7px 10px' }}>{slot.uom}</td>
                        <td style={{ padding: '6px 10px', minWidth: 210 }}>
                          <TextField
                            size="small"
                            fullWidth
                            placeholder={slot.is_serial_mandatory ? 'Enter required serial #' : 'Optional serial #'}
                            value={serialInputs[k] ?? ''}
                            onChange={(e) =>
                              setSerialInputs((prev) => ({ ...prev, [k]: e.target.value }))
                            }
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Paper>
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
        {bomData?.has_bom && serials.length > 0 && selectedSerial && (
          <Button variant="contained" disabled={saving} onClick={handleSave}>
            {saving ? 'Saving...' : 'Save Component Serials'}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
