import { useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Box,
  Button,
  Chip,
  IconButton,
  MenuItem,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  BarChart3,
  CheckCircle2,
  FileText,
  Pencil,
  Plus,
  Settings2,
  Trash2,
  XCircle,
} from 'lucide-react';

import {
  useDeleteSalesQuotationMutation,
  useListSalesQuotationsQuery,
  useUpdateSalesQuotationStatusMutation,
} from '@/api/salesApi';
import EmptyState from '@/components/ui/EmptyState';
import { ErrorState, PageLoader } from '@/components/ui/PageState';
import { useToast } from '@/components/ui/ToastHost';
import SalesQuotationDialog from '@/features/sales/SalesQuotationDialog';
import SalesTemplatesPanel from '@/features/sales/SalesTemplatesPanel';
import type { SalesQuotation, SalesQuoteStatus } from '@/types/sales';

const STATUS_COLORS: Record<SalesQuoteStatus, 'default' | 'info' | 'success' | 'primary' | 'error'> = {
  DRAFT: 'default',
  SENT: 'info',
  CONFIRMED: 'success',
  INVOICED: 'primary',
  CANCELLED: 'error',
};

export function SalesPage() {
  const { pathname } = useLocation();
  const toast = useToast();

  const isReports = pathname === '/sales/reports';
  const isConfiguration = pathname === '/sales/configuration';

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<SalesQuotation | null>(null);

  const {
    data: quotations = [],
    isLoading,
    error,
    refetch,
  } = useListSalesQuotationsQuery(
    search || statusFilter ? { q: search || undefined, status: statusFilter || undefined } : undefined,
  );
  const [updateStatus] = useUpdateSalesQuotationStatusMutation();
  const [deleteQuotation] = useDeleteSalesQuotationMutation();

  const reportStats = useMemo(() => {
    const total = quotations.length;
    const confirmed = quotations.filter((q) => q.status === 'CONFIRMED' || q.status === 'INVOICED').length;
    const draft = quotations.filter((q) => q.status === 'DRAFT' || q.status === 'SENT').length;
    const totalValue = quotations
      .filter((q) => q.status !== 'CANCELLED')
      .reduce((acc, q) => acc + Number(q.grand_total || 0), 0);
    const financedValue = quotations
      .filter((q) => q.status !== 'CANCELLED')
      .reduce((acc, q) => acc + Number(q.balance_by_finance || 0), 0);
    return { total, confirmed, draft, totalValue, financedValue };
  }, [quotations]);

  const handleStatusChange = async (q: SalesQuotation, status: SalesQuoteStatus) => {
    try {
      await updateStatus({ id: q.id, status }).unwrap();
      toast.show(
        status === 'CONFIRMED'
          ? `Order ${q.quote_no} confirmed and stock deducted`
          : `Status updated to ${status}`,
        'success',
      );
    } catch (err: any) {
      toast.show(err?.data?.detail || 'Failed to update status', 'error');
    }
  };

  const handleDelete = async (q: SalesQuotation) => {
    try {
      await deleteQuotation(q.id).unwrap();
      toast.show(`Quotation ${q.quote_no} deleted`, 'success');
    } catch (err: any) {
      toast.show(err?.data?.detail || 'Failed to delete quotation', 'error');
    }
  };

  const title = isReports
    ? 'Sales Reports'
    : isConfiguration
      ? 'Sales Configuration'
      : 'Sales Quotations';

  const subtitle = isReports
    ? 'View quotation summaries, confirmed orders, and finance totals.'
    : isConfiguration
      ? 'Configure combo templates with items and pricings.'
      : 'Create and manage sales quotations, vehicle & finance details, and order confirmations.';

  const Icon = isReports ? BarChart3 : isConfiguration ? Settings2 : FileText;

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Icon className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            <p className="text-sm text-muted-foreground">{subtitle}</p>
          </div>
        </div>
        {!isReports && !isConfiguration && (
          <Button
            variant="contained"
            startIcon={<Plus size={16} />}
            onClick={() => {
              setEditing(null);
              setDialogOpen(true);
            }}
            sx={{ textTransform: 'none', borderRadius: '10px', fontWeight: 600 }}
          >
            New Quotation
          </Button>
        )}
      </div>

      {isConfiguration ? (
        <SalesTemplatesPanel />
      ) : isReports ? (
        isLoading ? (
          <PageLoader label="Loading sales reports..." />
        ) : error ? (
          <ErrorState message="Failed to load sales reports" onRetry={refetch} />
        ) : quotations.length === 0 ? (
          <EmptyState
            icon={<BarChart3 size={28} />}
            title="No sales reports available"
            description="Reports will appear here once sales quotations are created."
          />
        ) : (
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' }, gap: 2 }}>
            <Paper elevation={0} sx={{ p: 2.5, border: '1px solid #E4EBE1', borderRadius: '12px' }}>
              <Typography variant="body2" color="text.secondary">Total Quotations</Typography>
              <Typography variant="h5" fontWeight={700} sx={{ mt: 0.5 }}>{reportStats.total}</Typography>
            </Paper>
            <Paper elevation={0} sx={{ p: 2.5, border: '1px solid #E4EBE1', borderRadius: '12px' }}>
              <Typography variant="body2" color="text.secondary">Confirmed Orders</Typography>
              <Typography variant="h5" fontWeight={700} color="success.main" sx={{ mt: 0.5 }}>{reportStats.confirmed}</Typography>
            </Paper>
            <Paper elevation={0} sx={{ p: 2.5, border: '1px solid #E4EBE1', borderRadius: '12px' }}>
              <Typography variant="body2" color="text.secondary">Total Sales Value</Typography>
              <Typography variant="h5" fontWeight={700} sx={{ mt: 0.5 }}>
                ₹{reportStats.totalValue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </Typography>
            </Paper>
            <Paper elevation={0} sx={{ p: 2.5, border: '1px solid #E4EBE1', borderRadius: '12px' }}>
              <Typography variant="body2" color="text.secondary">Total Financed Balance</Typography>
              <Typography variant="h5" fontWeight={700} color="primary.main" sx={{ mt: 0.5 }}>
                ₹{reportStats.financedValue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </Typography>
            </Paper>
          </Box>
        )
      ) : (
        <>
          <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
            <TextField
              size="small"
              placeholder="Search quote #, customer, phone, vehicle, DO..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              sx={{ minWidth: 280, backgroundColor: '#fff' }}
            />
            <TextField
              select
              size="small"
              label="Status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              sx={{ minWidth: 160, backgroundColor: '#fff' }}
            >
              <MenuItem value="">All Statuses</MenuItem>
              <MenuItem value="DRAFT">Draft</MenuItem>
              <MenuItem value="SENT">Sent</MenuItem>
              <MenuItem value="CONFIRMED">Confirmed</MenuItem>
              <MenuItem value="INVOICED">Invoiced</MenuItem>
              <MenuItem value="CANCELLED">Cancelled</MenuItem>
            </TextField>
          </Box>

          {isLoading ? (
            <PageLoader label="Loading sales quotations..." />
          ) : error ? (
            <ErrorState message="Failed to load sales quotations" onRetry={refetch} />
          ) : quotations.length === 0 ? (
            <EmptyState
              icon={<FileText size={28} />}
              title="No sales quotations found"
              description="No sales quotations have been created yet."
              actionLabel="New Quotation"
              onAction={() => {
                setEditing(null);
                setDialogOpen(true);
              }}
            />
          ) : (
            <Paper elevation={0} sx={{ border: '1px solid #E4EBE1', borderRadius: '12px', overflowX: 'auto' }}>
              <Table size="small">
                <TableHead sx={{ backgroundColor: '#F8FAF7' }}>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700 }}>Quote #</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Customer</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Date / Expiry</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Finance</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Vehicle / DO</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700 }}>Total (₹)</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700 }}>Balance Finance (₹)</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700 }}>Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {quotations.map((q) => (
                    <TableRow key={q.id} hover>
                      <TableCell sx={{ fontWeight: 700 }}>{q.quote_no}</TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>{q.customer_name}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          {[q.customer_phone, q.city].filter(Boolean).join(' • ') || '-'}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2">{q.quote_date}</Typography>
                        <Typography variant="caption" color="text.secondary">Exp: {q.expiry_date}</Typography>
                      </TableCell>
                      <TableCell>{q.finance_company_name || '-'}</TableCell>
                      <TableCell>
                        <Typography variant="body2">{q.vehicle_number || '-'}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          {q.do_number ? `DO: ${q.do_number}` : ''}
                        </Typography>
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 600 }}>
                        ₹{Number(q.grand_total).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </TableCell>
                      <TableCell align="right">
                        ₹{Number(q.balance_by_finance).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </TableCell>
                      <TableCell>
                        <Chip size="small" label={q.status} color={STATUS_COLORS[q.status]} />
                      </TableCell>
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                        {(q.status === 'DRAFT' || q.status === 'SENT') && (
                          <>
                            <Tooltip title="Edit">
                              <IconButton
                                size="small"
                                onClick={() => {
                                  setEditing(q);
                                  setDialogOpen(true);
                                }}
                              >
                                <Pencil size={15} />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title="Confirm Sales Order (Deducts Stock)">
                              <IconButton
                                size="small"
                                color="success"
                                onClick={() => handleStatusChange(q, 'CONFIRMED')}
                              >
                                <CheckCircle2 size={15} />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title="Cancel">
                              <IconButton
                                size="small"
                                color="warning"
                                onClick={() => handleStatusChange(q, 'CANCELLED')}
                              >
                                <XCircle size={15} />
                              </IconButton>
                            </Tooltip>
                          </>
                        )}
                        {(q.status === 'DRAFT' || q.status === 'CANCELLED') && (
                          <Tooltip title="Delete">
                            <IconButton size="small" color="error" onClick={() => handleDelete(q)}>
                              <Trash2 size={15} />
                            </IconButton>
                          </Tooltip>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Paper>
          )}
        </>
      )}

      <SalesQuotationDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        editing={editing}
      />
    </div>
  );
}
