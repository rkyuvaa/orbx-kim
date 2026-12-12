import React, { useMemo, useState } from 'react';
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
} from '@mui/material';
import { Printer, Receipt, RefreshCw, Search } from 'lucide-react';

import { useAppDispatch } from '@/app/hooks';
import { inventoryApi } from '@/api/inventoryApi';
import { useGetVSComplaintsQuery, vehicleServiceApi } from '@/api/vehicleServiceApi';
import { printTaxInvoice } from '@/components/print';
import { useToast } from '@/components/ui/ToastHost';
import type { VSComplaint } from '@/types/vehicleService';
import { formatDateTime } from '@/utils/format';

const money = (v: number) => `₹${v.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export default function VSServiceInvoiceTab() {
  const dispatch = useAppDispatch();
  const { showToast } = useToast();
  const [search, setSearch] = useState('');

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
    } catch {
      showToast('Failed to prepare tax invoice print view.', 'error');
    }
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
              fontSize: 11.5,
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
                            fontSize: 11,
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
                          sx={{ fontWeight: 600, fontSize: 11 }}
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
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>
    </Box>
  );
}
