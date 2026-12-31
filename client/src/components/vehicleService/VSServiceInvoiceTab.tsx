import React, { useMemo, useState, useCallback } from 'react';
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  InputAdornment,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TableFooter,
  TablePagination,
  Alert,
} from '@mui/material';
import { Printer, Receipt, RefreshCw, Search, Edit, Save, Delete, Plus, X, Lock } from 'lucide-react';

import { useAppDispatch } from '@/app/hooks';
import { inventoryApi } from '@/api/inventoryApi';
import { useGetVSComplaintsQuery, vehicleServiceApi } from '@/api/vehicleServiceApi';
import { printTaxInvoice } from '@/components/print';
import { useToast } from '@/components/ui/ToastHost';
import type { VSComplaint, VSServiceCost, VSServiceCostUpdate } from '@/types/vehicleService';
import { formatDateTime } from '@/utils/format';

const money = (v: number) => `₹${v.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

interface SparesRow extends VSServiceCost {
  isEditing?: boolean;
  isNew?: boolean;
  editData?: Partial<VSServiceCostUpdate>;
}

export default function VSServiceInvoiceTab() {
  const dispatch = useAppDispatch();
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingComplaint, setEditingComplaint] = useState<VSComplaint | null>(null);
  const [sparesRows, setSparesRows] = useState<SparesRow[]>([]);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const [addVSServiceCost] = vehicleServiceApi.endpoints.addVSServiceCost.useMutation();
  const [updateVSServiceCost] = vehicleServiceApi.endpoints.updateVSServiceCost.useMutation();
  const [deleteVSServiceCost] = vehicleServiceApi.endpoints.deleteVSServiceCost.useMutation();

  const { data: complaints = [], isLoading, isFetching, refetch } = useGetVSComplaintsQuery({
    search: search.trim() || undefined,
  });

  const invoicedWorkOrders = useMemo(
    () => complaints.filter((c) => c.invoice_no && (c.status === 'RESOLVED' || c.status === 'CLOSED')),
    [complaints],
  );

  const handlePrint = async (complaint: VSComplaint) => {
    try {
      const [invoiceComplaintRes, issuesRes, itemsRes] = await Promise.all([
        complaint.invoice_no
          ? Promise.resolve({ data: complaint })
          : dispatch(vehicleServiceApi.endpoints.generateVSInvoiceNumber.initiate(complaint.id)),
        dispatch(
          inventoryApi.endpoints.listIssues.initiate({ complaint_id: complaint.id }, { forceRefetch: true }),
        ),
        dispatch(inventoryApi.endpoints.listItems.initiate({ is_active: true })),
      ]);
      const resolvedComplaint = ('data' in invoiceComplaintRes && invoiceComplaintRes.data)
        ? invoiceComplaintRes.data
        : complaint;
      await printTaxInvoice({
        complaint: resolvedComplaint,
        issues: issuesRes.data ?? [],
        items: itemsRes.data ?? [],
      });
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to prepare tax invoice print view.', 'error');
    }
  };

  const handleOpenEditDialog = useCallback((complaint: VSComplaint) => {
    if (complaint.status === 'CLOSED') {
      showToast('Cannot edit spares on a closed work order. Create a credit note for corrections.', 'warning');
      return;
    }
    setEditingComplaint(complaint);
    setSparesRows((complaint.costs || []).map((cost) => ({ ...cost, isEditing: false })));
    setDialogError(null);
    setEditDialogOpen(true);
  }, [showToast]);

  const handleCloseEditDialog = useCallback(() => {
    setEditDialogOpen(false);
    setEditingComplaint(null);
    setSparesRows([]);
    setDialogError(null);
  }, []);

  const calculateTotal = (row: Partial<SparesRow>): number => {
    const qty = row.quantity ?? 0;
    const price = row.unit_price ?? 0;
    const tax = row.tax_pct ?? 0;
    return Math.round(qty * price * (1 + tax / 100) * 100) / 100;
  };

  const handleRowEdit = (index: number) => {
    setSparesRows((prev) =>
      prev.map((row, i) =>
        i === index ? { ...row, isEditing: true, editData: { ...row } } : row
      )
    );
  };

  const handleRowCancel = (index: number) => {
    setSparesRows((prev) =>
      prev.map((row, i) =>
        i === index ? { ...row, isEditing: false, editData: undefined } : row
      )
    );
  };

  const handleRowChange = (index: number, field: keyof VSServiceCostUpdate, value: string | number) => {
    setSparesRows((prev) =>
      prev.map((row, i) =>
        i === index
          ? {
              ...row,
              editData: { ...row.editData, [field]: typeof value === 'string' && value === '' ? undefined : Number(value) },
            }
          : row
      )
    );
  };

  const handleRowSave = async (index: number) => {
    const row = sparesRows[index];
    if (!row.id || row.isNew) return;

    const editData = row.editData;
    if (!editData) return;

    // Validate
    if (editData.item_name !== undefined && !editData.item_name.trim()) {
      setDialogError('Item name is required');
      return;
    }
    if (editData.quantity !== undefined && editData.quantity <= 0) {
      setDialogError('Quantity must be greater than 0');
      return;
    }
    if (editData.unit_price !== undefined && editData.unit_price < 0) {
      setDialogError('Unit price cannot be negative');
      return;
    }
    if (editData.tax_pct !== undefined && (editData.tax_pct < 0 || editData.tax_pct > 100)) {
      setDialogError('Tax percentage must be between 0 and 100');
      return;
    }

    try {
      await updateVSServiceCost({
        complaintId: editingComplaint!.id,
        costId: row.id,
        body: editData,
      }).unwrap();
      showToast('Spare updated successfully', 'success');
      setSparesRows((prev) =>
        prev.map((r, i) =>
          i === index ? { ...r, ...editData, isEditing: false, editData: undefined, total_price: calculateTotal({ ...r, ...editData }) } : r
        )
      );
      setDialogError(null);
      // Refresh the complaints list
      void refetch();
    } catch (err: any) {
      setDialogError(err?.data?.detail || 'Failed to update spare');
    }
  };

  const handleRowDelete = async (index: number) => {
    const row = sparesRows[index];
    if (!row.id) {
      // Just remove new row
      setSparesRows((prev) => prev.filter((_, i) => i !== index));
      return;
    }

    if (!window.confirm('Are you sure you want to delete this spare?')) return;

    try {
      await deleteVSServiceCost({
        complaintId: editingComplaint!.id,
        costId: row.id,
      }).unwrap();
      showToast('Spare deleted successfully', 'success');
      setSparesRows((prev) => prev.filter((_, i) => i !== index));
      void refetch();
    } catch (err: any) {
      setDialogError(err?.data?.detail || 'Failed to delete spare');
    }
  };

  const handleAddNewRow = () => {
    const newRow: SparesRow = {
      id: Date.now(), // temporary ID
      complaint_id: editingComplaint?.id ?? null,
      maintenance_id: null,
      item_name: '',
      quantity: 1,
      unit_price: 0,
      tax_pct: 0,
      total_price: 0,
      created_at: new Date().toISOString(),
      isEditing: true,
      isNew: true,
      editData: { item_name: '', quantity: 1, unit_price: 0, tax_pct: 0 },
    };
    setSparesRows((prev) => [...prev, newRow]);
  };

  const handleNewRowSave = async (index: number) => {
    const row = sparesRows[index];
    if (!row.isNew) return;

    const editData = row.editData;
    if (!editData) return;

    // Validate
    if (!editData.item_name?.trim()) {
      setDialogError('Item name is required');
      return;
    }
    if (!editData.quantity || editData.quantity <= 0) {
      setDialogError('Quantity must be greater than 0');
      return;
    }
    if (editData.unit_price === undefined || editData.unit_price < 0) {
      setDialogError('Unit price is required and cannot be negative');
      return;
    }
    if (editData.tax_pct === undefined || editData.tax_pct < 0 || editData.tax_pct > 100) {
      setDialogError('Tax percentage must be between 0 and 100');
      return;
    }

    try {
      const result = await addVSServiceCost({
        complaintId: editingComplaint!.id,
        body: {
          item_name: editData.item_name.trim(),
          quantity: editData.quantity,
          unit_price: editData.unit_price,
          tax_pct: editData.tax_pct,
        },
      }).unwrap();
      showToast('Spare added successfully', 'success');
      setSparesRows((prev) =>
        prev.map((r, i) =>
          i === index
            ? { ...result, isEditing: false, isNew: false, editData: undefined }
            : r
        )
      );
      setDialogError(null);
      void refetch();
    } catch (err: any) {
      setDialogError(err?.data?.detail || 'Failed to add spare');
    }
  };

  const handleNewRowCancel = (index: number) => {
    setSparesRows((prev) => prev.filter((_, i) => i !== index));
  };

  const getDialogTotal = () => {
    return sparesRows.reduce((sum, row) => {
      if (row.isEditing && row.editData) {
        return sum + calculateTotal({ ...row, ...row.editData });
      }
      return sum + (row.total_price || 0);
    }, 0);
  };

  return (
    <Box>
      <Box
        sx={{
          display: 'flex',
          alignItems: { xs: 'flex-start', sm: 'center' },
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 1.5,
          mb: 2,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
          <Receipt size={20} color="#023020" />
          <Typography variant="h6" fontWeight={800} color="#023020">
            Service Invoice
          </Typography>
          <Chip
            label={`${invoicedWorkOrders.length} Invoiced`}
            size="small"
            sx={{
              height: 22,
              fontSize: 12.5,
              fontWeight: 700,
              bgcolor: '#DCFCE7',
              color: '#15803D',
            }}
          />
        </Box>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <TextField
            size="small"
            placeholder="Search by ID, Vehicle, Owner..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            sx={{ minWidth: { xs: 200, sm: 260 }, bgcolor: '#FFFFFF' }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <Search size={16} color="#94a3b8" />
                </InputAdornment>
              ),
            }}
          />
          <Button
            variant="outlined"
            size="small"
            startIcon={<RefreshCw size={14} />}
            onClick={() => void refetch()}
            disabled={isFetching}
            sx={{ textTransform: 'none', height: 40 }}
          >
            Refresh
          </Button>
        </Box>
      </Box>

      <Paper sx={{ borderRadius: 3, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
        {isLoading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 10 }}>
            <CircularProgress />
          </Box>
        ) : invoicedWorkOrders.length === 0 ? (
          <Box sx={{ py: 10, textAlign: 'center', color: 'text.secondary' }}>
            <Receipt size={44} strokeWidth={1.2} style={{ margin: '0 auto 14px', color: '#94a3b8' }} />
            <Typography variant="h6" fontWeight={700}>
              No Invoiced Work Orders
            </Typography>
            <Typography variant="body2" sx={{ maxWidth: 420, mx: 'auto', mt: 0.75 }}>
              Work Orders with a generated Service Invoice (Resolved or Closed) appear here.
            </Typography>
          </Box>
        ) : (
          <TableContainer sx={{ overflowX: 'auto' }}>
            <Table
              size="small"
              sx={{
                '& .MuiTableCell-root': {
                  px: 1.25,
                  py: 1,
                },
              }}
            >
              <TableHead>
                <TableRow sx={{ bgcolor: '#f8fafc' }}>
                  <TableCell sx={{ fontWeight: 700 }}>Complaint ID</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Vehicle &amp; Owner</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Invoice No.</TableCell>
                  <TableCell sx={{ fontWeight: 700, whiteSpace: 'nowrap', width: 1 }}>Completed</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Category</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Assigned To</TableCell>
                  <TableCell sx={{ fontWeight: 700 }} align="right">Services Total</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Resolved / Closed At</TableCell>
                  <TableCell sx={{ fontWeight: 700 }} align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {invoicedWorkOrders.map((c) => {
                  const servicesTotal = (c.costs || []).reduce(
                    (sum, item) => sum + Number(item.total_price || 0),
                    0,
                  );
                  const pct = c.complaints_completion_pct ?? 0;
                  const completionDate = c.status === 'CLOSED' ? c.closed_at : c.resolved_at;
                  return (
                    <TableRow key={c.id} hover>
                      <TableCell sx={{ fontWeight: 800, color: '#2563eb', whiteSpace: 'nowrap' }}>
                        {c.complaint_no}
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={700}>
                          {c.vehicle_number || `Vehicle #${c.vehicle_id}`}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {c.owner_name} ({c.owner_phone})
                        </Typography>
                      </TableCell>
                      <TableCell sx={{ fontWeight: 600, whiteSpace: 'nowrap', color: '#023020' }}>
                        {c.invoice_no}
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        <Chip
                          label={`${pct}%`}
                          size="small"
                          sx={{
                            height: 22,
                            fontSize: 12.5,
                            fontWeight: 700,
                            bgcolor: pct === 100 ? '#DCFCE7' : pct > 0 ? '#E0F2FE' : '#F1F5F9',
                            color: pct === 100 ? '#15803D' : pct > 0 ? '#0369A1' : '#64748B',
                          }}
                        />
                      </TableCell>
                      <TableCell>
                        <Chip label={c.category} size="small" variant="outlined" />
                      </TableCell>
                      <TableCell>
                        <Chip
                          label={c.status}
                          size="small"
                          color={c.status === 'CLOSED' ? 'default' : 'success'}
                          sx={{ fontWeight: 600, fontSize: 12.5 }}
                        />
                      </TableCell>
                      <TableCell>
                        {c.assigned_to_name ? (
                          <Typography variant="caption" fontWeight={600}>
                            {c.assigned_to_name}
                          </Typography>
                        ) : (
                          <Typography variant="caption" color="text.secondary" fontStyle="italic">
                            Unassigned
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                        {money(servicesTotal)}
                      </TableCell>
                      <TableCell>
                        <Typography variant="caption" sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>
                          {formatDateTime(completionDate || c.updated_at)}
                        </Typography>
                      </TableCell>
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                        <Tooltip title="Print Tax Invoice">
                          <IconButton
                            size="small"
                            onClick={() => void handlePrint(c)}
                            sx={{
                              color: '#023020',
                              borderRadius: '8px',
                              border: '1px solid #E2E8E2',
                              p: 0.6,
                              '&:hover': {
                                backgroundColor: '#F0FDF4',
                                borderColor: '#023020',
                              },
                            }}
                          >
                            <Printer size={15} />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title={c.status === 'CLOSED' ? 'Cannot edit closed invoice' : 'Edit Spares'}>
                          <IconButton
                            size="small"
                            onClick={() => void handleOpenEditDialog(c)}
                            disabled={c.status === 'CLOSED'}
                            sx={{
                              color: c.status === 'CLOSED' ? '#94a3b8' : '#2563eb',
                              borderRadius: '8px',
                              border: '1px solid #E2E8E2',
                              p: 0.6,
                              '&:hover': {
                                backgroundColor: c.status === 'CLOSED' ? '#F1F5F9' : '#EFF6FF',
                                borderColor: c.status === 'CLOSED' ? '#94a3b8' : '#2563eb',
                              },
                            }}
                          >
                            {c.status === 'CLOSED' ? <Lock size={15} /> : <Edit size={15} />}
                          </IconButton>
                        </Tooltip>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>

      {/* Edit Spares Dialog */}
      <Dialog
        open={editDialogOpen}
        onClose={handleCloseEditDialog}
        maxWidth="xl"
        fullWidth
        sx={{ '& .MuiDialogContent-root': { px: 3, pb: 2 } }}
      >
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Edit size={22} color="#023020" />
            <Typography variant="h6" fontWeight={700} color="#023020">
              Edit Spares - {editingComplaint?.complaint_no}
            </Typography>
            <Chip
              label={editingComplaint?.status === 'CLOSED' ? 'CLOSED' : 'RESOLVED'}
              size="small"
              color={editingComplaint?.status === 'CLOSED' ? 'default' : 'success'}
              sx={{ fontWeight: 600 }}
            />
          </Box>
        </DialogTitle>
        <DialogContent>
          {dialogError && (
            <Alert severity="error" sx={{ mb: 2 }} onClose={() => setDialogError(null)}>
              {dialogError}
            </Alert>
          )}
          <Box sx={{ overflowX: 'auto' }}>
            <Table size="small">
              <TableHead>
                <TableRow sx={{ bgcolor: '#f8fafc' }}>
                  <TableCell sx={{ fontWeight: 700 }}>Item Name</TableCell>
                  <TableCell sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>Qty</TableCell>
                  <TableCell sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>Unit Price</TableCell>
                  <TableCell sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>Tax %</TableCell>
                  <TableCell sx={{ fontWeight: 700, whiteSpace: 'nowrap', align: 'right' }}>Total</TableCell>
                  <TableCell sx={{ fontWeight: 700, whiteSpace: 'nowrap', width: 1 }}>Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {sparesRows.map((row, index) => {
                  const isEditing = row.isEditing;
                  const displayData = isEditing ? { ...row, ...row.editData } : row;
                  const rowTotal = calculateTotal(displayData);
                  return (
                    <TableRow key={index}>
                      <TableCell>
                        {isEditing ? (
                          <TextField
                            size="small"
                            value={row.editData?.item_name || ''}
                            onChange={(e) => handleRowChange(index, 'item_name', e.target.value)}
                            placeholder="Item name"
                            sx={{ width: '100%' }}
                            autoFocus
                          />
                        ) : (
                          <Typography variant="body2" fontWeight={500}>
                            {row.item_name}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        {isEditing ? (
                          <TextField
                            size="small"
                            type="number"
                            value={row.editData?.quantity ?? ''}
                            onChange={(e) => handleRowChange(index, 'quantity', e.target.value)}
                            inputProps={{ min: 0.01, step: 1 }}
                            sx={{ width: 80 }}
                          />
                        ) : (
                          <Typography variant="body2">{row.quantity}</Typography>
                        )}
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        {isEditing ? (
                          <TextField
                            size="small"
                            type="number"
                            value={row.editData?.unit_price ?? ''}
                            onChange={(e) => handleRowChange(index, 'unit_price', e.target.value)}
                            inputProps={{ min: 0, step: 0.01 }}
                            sx={{ width: 100 }}
                          />
                        ) : (
                          <Typography variant="body2">{money(row.unit_price)}</Typography>
                        )}
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        {isEditing ? (
                          <TextField
                            size="small"
                            type="number"
                            value={row.editData?.tax_pct ?? ''}
                            onChange={(e) => handleRowChange(index, 'tax_pct', e.target.value)}
                            inputProps={{ min: 0, max: 100, step: 0.01 }}
                            sx={{ width: 80 }}
                          />
                        ) : (
                          <Typography variant="body2">{row.tax_pct}%</Typography>
                        )}
                      </TableCell>
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap', fontWeight: 600 }}>
                        {money(rowTotal)}
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        {isEditing ? (
                          <Box sx={{ display: 'flex', gap: 0.5 }}>
                            <IconButton
                              size="small"
                              onClick={() => row.isNew ? handleNewRowSave(index) : handleRowSave(index)}
                              color="success"
                              sx={{ p: 0.5 }}
                            >
                              <Save size={14} />
                            </IconButton>
                            <IconButton
                              size="small"
                              onClick={() => row.isNew ? handleNewRowCancel(index) : handleRowCancel(index)}
                              color="default"
                              sx={{ p: 0.5 }}
                            >
                              <X size={14} />
                            </IconButton>
                          </Box>
                        ) : (
                          <Box sx={{ display: 'flex', gap: 0.5 }}>
                            <IconButton
                              size="small"
                              onClick={() => handleRowEdit(index)}
                              color="primary"
                              sx={{ p: 0.5 }}
                            >
                              <Edit size={14} />
                            </IconButton>
                            <IconButton
                              size="small"
                              onClick={() => handleRowDelete(index)}
                              color="error"
                              sx={{ p: 0.5 }}
                            >
                              <Delete size={14} />
                            </IconButton>
                          </Box>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
                {/* Add new row button at the bottom */}
                {!sparesRows.some((r) => r.isNew) && (
                  <TableRow>
                    <TableCell colSpan={6} sx={{ py: 1, textAlign: 'center' }}>
                      <Button
                        variant="outlined"
                        size="small"
                        startIcon={<Plus size={14} />}
                        onClick={handleAddNewRow}
                        sx={{ textTransform: 'none' }}
                      >
                        Add Spare
                      </Button>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
              <TableFooter>
                <TableRow sx={{ bgcolor: '#f8fafc' }}>
                  <TableCell sx={{ fontWeight: 700 }} colSpan={4} align="right">
                    Total:
                  </TableCell>
                  <TableCell sx={{ fontWeight: 700, align: 'right' }}>
                    {money(getDialogTotal())}
                  </TableCell>
                  <TableCell />
                </TableRow>
              </TableFooter>
            </Table>
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={handleCloseEditDialog} variant="outlined">
            Close
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}