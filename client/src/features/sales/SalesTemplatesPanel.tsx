import { useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Paper,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { Pencil, Plus, Trash2 } from 'lucide-react';

import {
  useCreateSalesTemplateMutation,
  useDeleteSalesTemplateMutation,
  useListSalesTemplatesQuery,
  useUpdateSalesTemplateMutation,
} from '@/api/salesApi';
import { useListItemsQuery, useListTaxRatesQuery, useListUnitsQuery } from '@/api/inventoryApi';
import EmptyState from '@/components/ui/EmptyState';
import { ErrorState, PageLoader } from '@/components/ui/PageState';
import { useToast } from '@/components/ui/ToastHost';
import type { SalesTemplate, SalesTemplateLine } from '@/types/sales';

const emptyLine = (): SalesTemplateLine => ({
  item_id: null,
  product_name: '',
  qty: 1,
  unit_id: null,
  unit_name: '',
  unit_price: 0,
  tax_rate_id: null,
  tax_pct: 0,
});

export default function SalesTemplatesPanel() {
  const toast = useToast();
  const { data: templates = [], isLoading, error, refetch } = useListSalesTemplatesQuery();
  const { data: items = [] } = useListItemsQuery();
  const activeItems = items.filter((it: any) => it.is_active !== false);
  const { data: units = [] } = useListUnitsQuery();
  const { data: taxRates = [] } = useListTaxRatesQuery();

  const [createTemplate, { isLoading: isCreating }] = useCreateSalesTemplateMutation();
  const [updateTemplate, { isLoading: isUpdating }] = useUpdateSalesTemplateMutation();
  const [deleteTemplate] = useDeleteSalesTemplateMutation();

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<SalesTemplate | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [lines, setLines] = useState<SalesTemplateLine[]>([emptyLine()]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setIsActive(true);
    setLines([emptyLine()]);
    setOpen(true);
  };

  const openEdit = (tmpl: SalesTemplate) => {
    setEditing(tmpl);
    setName(tmpl.name);
    setDescription(tmpl.description || '');
    setIsActive(tmpl.is_active);
    setLines(
      tmpl.lines.length > 0
        ? tmpl.lines.map((l) => ({ ...l }))
        : [emptyLine()],
    );
    setOpen(true);
  };

  const handleItemSelect = (idx: number, itemIdStr: string) => {
    const itemId = itemIdStr ? Number(itemIdStr) : null;
    const item = items.find((i: any) => i.id === itemId);
    setLines((prev) =>
      prev.map((ln, i) => {
        if (i !== idx) return ln;
        if (!item) return { ...ln, item_id: null };
        const unit = units.find((u: any) => u.id === item.unit_id);
        const tax = taxRates.find((t: any) => t.id === item.tax_rate_id);
        return {
          ...ln,
          item_id: item.id,
          product_name: item.name,
          unit_id: item.unit_id ?? null,
          unit_name: unit?.name || '',
          unit_price: Number(item.sales_price || 0),
          tax_rate_id: item.tax_rate_id ?? null,
          tax_pct: tax ? Number(tax.rate || 0) : Number(item.sales_tax_pct || 0),
        };
      }),
    );
  };

  const handleSave = async () => {
    if (!name.trim()) {
      toast.showError('Template name is required');
      return;
    }
    const validLines = lines.filter((l) => l.product_name.trim());
    if (validLines.length === 0) {
      toast.showError('Add at least one combo item');
      return;
    }
    const payload = {
      name: name.trim(),
      description: description.trim() || null,
      is_active: isActive,
      lines: validLines.map((l) => ({
        ...l,
        qty: Number(l.qty) || 1,
        unit_price: Number(l.unit_price) || 0,
        tax_pct: Number(l.tax_pct) || 0,
      })),
    };
    try {
      if (editing) {
        await updateTemplate({ id: editing.id, body: payload }).unwrap();
        toast.showSuccess('Template updated');
      } else {
        await createTemplate(payload).unwrap();
        toast.showSuccess('Template created');
      }
      setOpen(false);
    } catch (err: any) {
      toast.showError(err?.data?.detail || 'Failed to save template');
    }
  };

  const handleDelete = async (tmpl: SalesTemplate) => {
    try {
      await deleteTemplate(tmpl.id).unwrap();
      toast.showSuccess('Template deleted');
    } catch (err: any) {
      toast.showError(err?.data?.detail || 'Failed to delete template');
    }
  };

  if (isLoading) return <PageLoader />;
  if (error) return <ErrorState onRetry={refetch} />;

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
        <Box>
          <Typography variant="h6" sx={{ fontWeight: 700, fontSize: 16 }}>
            Combo Templates & Pricings
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Define reusable combo packs with items and pricings for Sales Quotations.
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<Plus size={16} />} onClick={openCreate} sx={{ textTransform: 'none' }}>
          New Template
        </Button>
      </Box>

      {templates.length === 0 ? (
        <EmptyState
          title="No sales templates yet"
          hint="Create a combo template to pre-fill products and pricings in quotations."
        />
      ) : (
        <Paper elevation={0} sx={{ border: '1px solid #E4EBE1', borderRadius: '12px', overflow: 'hidden' }}>
          <Table size="small">
            <TableHead sx={{ backgroundColor: '#F8FAF7' }}>
              <TableRow>
                <TableCell sx={{ fontWeight: 700 }}>Template Name</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>Description</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>Combo Items</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                <TableCell align="right" sx={{ fontWeight: 700 }}>Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {templates.map((t) => (
                <TableRow key={t.id} hover>
                  <TableCell sx={{ fontWeight: 600 }}>{t.name}</TableCell>
                  <TableCell>{t.description || '-'}</TableCell>
                  <TableCell>{t.lines.length} item(s)</TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      label={t.is_active ? 'Active' : 'Inactive'}
                      color={t.is_active ? 'success' : 'default'}
                    />
                  </TableCell>
                  <TableCell align="right">
                    <IconButton size="small" onClick={() => openEdit(t)}>
                      <Pencil size={15} />
                    </IconButton>
                    <IconButton size="small" color="error" onClick={() => handleDelete(t)}>
                      <Trash2 size={15} />
                    </IconButton>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Paper>
      )}

      <Dialog open={open} onClose={() => setOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>{editing ? 'Edit Template' : 'New Combo Template'}</DialogTitle>
        <DialogContent dividers>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2, mb: 2 }}>
            <TextField
              label="Template Name"
              size="small"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Switch checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
              <Typography variant="body2">Active</Typography>
            </Box>
            <TextField
              label="Description"
              size="small"
              fullWidth
              sx={{ gridColumn: '1 / -1' }}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Box>

          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
              Combo Items & Pricings
            </Typography>
            <Button
              size="small"
              startIcon={<Plus size={14} />}
              onClick={() => setLines((p) => [...p, emptyLine()])}
              sx={{ textTransform: 'none' }}
            >
              Add Item
            </Button>
          </Box>

          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Product</TableCell>
                <TableCell width={80}>Qty</TableCell>
                <TableCell width={110}>Unit</TableCell>
                <TableCell width={115}>Unit Price (₹)</TableCell>
                <TableCell width={110}>Tax %</TableCell>
                <TableCell width={40} />
              </TableRow>
            </TableHead>
            <TableBody>
              {lines.map((ln, idx) => (
                <TableRow key={idx}>
                  <TableCell>
                    {(() => {
                      const activeMatch = activeItems.find(
                        (it: any) => it.id === ln.item_id && it.name === ln.product_name,
                      );
                      const selectVal = activeMatch ? ln.item_id : ln.product_name ? '__snapshot__' : '';
                      return (
                        <TextField
                          select
                          size="small"
                          fullWidth
                          value={selectVal}
                          onChange={(e) => {
                            if (e.target.value !== '__snapshot__') {
                              handleItemSelect(idx, e.target.value);
                            }
                          }}
                        >
                          <MenuItem value="">Select product...</MenuItem>
                          {selectVal === '__snapshot__' && (
                            <MenuItem value="__snapshot__">{ln.product_name}</MenuItem>
                          )}
                          {activeItems.map((it: any) => (
                            <MenuItem key={it.id} value={it.id}>
                              {it.name} ({it.sku})
                            </MenuItem>
                          ))}
                        </TextField>
                      );
                    })()}
                  </TableCell>
                  <TableCell>
                    <TextField
                      type="number"
                      size="small"
                      value={ln.qty}
                      onChange={(e) =>
                        setLines((p) => p.map((r, i) => (i === idx ? { ...r, qty: Number(e.target.value) } : r)))
                      }
                    />
                  </TableCell>
                  <TableCell>
                    <TextField
                      select
                      size="small"
                      fullWidth
                      value={ln.unit_id ?? ''}
                      onChange={(e) => {
                        const uid = e.target.value ? Number(e.target.value) : null;
                        const u = units.find((x: any) => x.id === uid);
                        setLines((p) =>
                          p.map((r, i) => (i === idx ? { ...r, unit_id: uid, unit_name: u?.name || '' } : r)),
                        );
                      }}
                    >
                      <MenuItem value="">-</MenuItem>
                      {units.map((u: any) => (
                        <MenuItem key={u.id} value={u.id}>
                          {u.name}
                        </MenuItem>
                      ))}
                    </TextField>
                  </TableCell>
                  <TableCell>
                    <TextField
                      type="number"
                      size="small"
                      value={ln.unit_price}
                      onChange={(e) =>
                        setLines((p) =>
                          p.map((r, i) => (i === idx ? { ...r, unit_price: Number(e.target.value) } : r)),
                        )
                      }
                    />
                  </TableCell>
                  <TableCell>
                    <TextField
                      select
                      size="small"
                      fullWidth
                      value={ln.tax_rate_id ?? ''}
                      onChange={(e) => {
                        const tid = e.target.value ? Number(e.target.value) : null;
                        const tr = taxRates.find((x: any) => x.id === tid);
                        setLines((p) =>
                          p.map((r, i) =>
                            i === idx ? { ...r, tax_rate_id: tid, tax_pct: tr ? Number(tr.rate) : 0 } : r,
                          ),
                        );
                      }}
                    >
                      <MenuItem value="">0%</MenuItem>
                      {taxRates.map((tr: any) => (
                        <MenuItem key={tr.id} value={tr.id}>
                          {tr.name} ({tr.rate}%)
                        </MenuItem>
                      ))}
                    </TextField>
                  </TableCell>
                  <TableCell>
                    <IconButton
                      size="small"
                      color="error"
                      disabled={lines.length === 1}
                      onClick={() => setLines((p) => p.filter((_, i) => i !== idx))}
                    >
                      <Trash2 size={14} />
                    </IconButton>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)} sx={{ textTransform: 'none' }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleSave}
            disabled={isCreating || isUpdating}
            sx={{ textTransform: 'none' }}
          >
            Save Template
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
