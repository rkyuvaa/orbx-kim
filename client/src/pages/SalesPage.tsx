import { useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Box,
  Button,
  Chip,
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
  useMediaQuery,
} from '@mui/material';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Search,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';

import {
  useDeleteSalesQuotationMutation,
  useListSalesQuotationsQuery,
} from '@/api/salesApi';
import EmptyState from '@/components/ui/EmptyState';
import Pipeline from '@/components/ui/Pipeline';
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

const STATUS_LABEL: Record<SalesQuoteStatus, string> = {
  DRAFT: 'DRAFT',
  SENT: 'SENT',
  CONFIRMED: 'SO',
  INVOICED: 'INVOICED',
  CANCELLED: 'CANCELLED',
};

export function SalesPage() {
  const { pathname } = useLocation();
  const toast = useToast();
  const isSmallMobile = useMediaQuery('(max-width:600px)');

  const isReports = pathname === '/sales/reports';
  const isConfiguration = pathname === '/sales/configuration';

  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<'all' | 'quotations' | 'orders' | 'invoice'>('all');
  const [page, setPage] = useState(0);
  const rowsPerPage = 20;
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<SalesQuotation | null>(null);

  const {
    data: quotations = [],
    isLoading,
    error,
    refetch,
  } = useListSalesQuotationsQuery(search.trim() ? { q: search.trim() } : undefined);
  const [deleteQuotation] = useDeleteSalesQuotationMutation();

  const pipelineStages = useMemo(() => {
    const quotationsCount = quotations.filter((q) => q.status === 'DRAFT' || q.status === 'SENT').length;
    const ordersCount = quotations.filter((q) => q.status === 'CONFIRMED').length;
    const invoiceCount = quotations.filter((q) => q.status === 'INVOICED').length;
    return [
      {
        key: 'all',
        status: 'LEAD' as const,
        label: 'All',
        count: quotations.length,
        tip: `All Sales (${quotations.length})`,
        color: '#023020',
      },
      {
        key: 'quotations',
        status: 'LEAD' as const,
        label: 'Quotations',
        count: quotationsCount,
        tip: `Quotations (${quotationsCount})`,
        color: '#2563EB',
      },
      {
        key: 'orders',
        status: 'LEAD' as const,
        label: 'Orders',
        count: ordersCount,
        tip: `Sales Orders (${ordersCount})`,
        color: '#D97706',
      },
      {
        key: 'invoice',
        status: 'LEAD' as const,
        label: 'Invoice',
        count: invoiceCount,
        tip: `Invoices (${invoiceCount})`,
        color: '#059669',
      },
    ];
  }, [quotations]);

  const filteredQuotations = useMemo(() => {
    if (activeTab === 'quotations') {
      return quotations;
    }
    if (activeTab === 'orders') {
      return quotations.filter((q) => Boolean(q.order_no) || q.status === 'CONFIRMED' || q.status === 'INVOICED');
    }
    if (activeTab === 'invoice') {
      return quotations.filter((q) => Boolean(q.invoice_no) || q.status === 'INVOICED');
    }
    return quotations;
  }, [quotations, activeTab]);

  const totalPages = Math.max(1, Math.ceil(filteredQuotations.length / rowsPerPage));
  const pagedQuotations = useMemo(
    () => filteredQuotations.slice(page * rowsPerPage, (page + 1) * rowsPerPage),
    [filteredQuotations, page],
  );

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

  const handleDelete = async (e: React.MouseEvent, q: SalesQuotation) => {
    e.stopPropagation();
    try {
      await deleteQuotation(q.id).unwrap();
      toast.showSuccess(`Quotation ${q.quote_no} deleted`);
    } catch (err: any) {
      toast.showError(err?.data?.detail || 'Failed to delete quotation');
    }
  };

  if (isConfiguration) {
    return (
      <Box sx={{ width: '100%' }}>
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Settings2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Sales Configuration</h1>
            <p className="text-sm text-muted-foreground">Configure combo templates with items and pricings.</p>
          </div>
        </div>
        <SalesTemplatesPanel />
      </Box>
    );
  }

  if (isReports) {
    return (
      <div className="w-full space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">Sales Reports</h1>
              <p className="text-sm text-muted-foreground">
                View quotation summaries, confirmed orders, and finance totals.
              </p>
            </div>
          </div>
        </div>

        {isLoading ? (
          <PageLoader />
        ) : error ? (
          <ErrorState onRetry={refetch} />
        ) : quotations.length === 0 ? (
          <EmptyState
            title="No sales reports available"
            hint="Reports will appear here once sales quotations are created."
          />
        ) : (
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' }, gap: 1.5 }}>
            <Paper elevation={0} sx={{ p: 2, border: '1px solid #E4EBE1', borderRadius: '14px' }}>
              <Typography variant="caption" color="text.secondary">Total Quotations</Typography>
              <Typography variant="h5" fontWeight={700} sx={{ mt: 0.25 }}>{reportStats.total}</Typography>
            </Paper>
            <Paper elevation={0} sx={{ p: 2, border: '1px solid #E4EBE1', borderRadius: '14px' }}>
              <Typography variant="caption" color="text.secondary">Confirmed Orders</Typography>
              <Typography variant="h5" fontWeight={700} color="success.main" sx={{ mt: 0.25 }}>{reportStats.confirmed}</Typography>
            </Paper>
            <Paper elevation={0} sx={{ p: 2, border: '1px solid #E4EBE1', borderRadius: '14px' }}>
              <Typography variant="caption" color="text.secondary">Total Sales Value</Typography>
              <Typography variant="h5" fontWeight={700} sx={{ mt: 0.25 }}>
                ₹{reportStats.totalValue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </Typography>
            </Paper>
            <Paper elevation={0} sx={{ p: 2, border: '1px solid #E4EBE1', borderRadius: '14px' }}>
              <Typography variant="caption" color="text.secondary">Total Financed Balance</Typography>
              <Typography variant="h5" fontWeight={700} color="primary.main" sx={{ mt: 0.25 }}>
                ₹{reportStats.financedValue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </Typography>
            </Paper>
          </Box>
        )}
      </div>
    );
  }

  // Inline KIT-Installation-style Form View
  if (editorOpen) {
    return (
      <SalesQuotationDialog
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        editing={editing}
      />
    );
  }

  // KIT-Installation-style List View
  return (
    <div>
      {/* 1. 4-Stage Pills Row (All - Quotations - Orders - Invoice) */}
      <div style={{ marginBottom: 12 }}>
        <Pipeline
          stages={pipelineStages}
          selectedStageKey={activeTab}
          onStageClick={(stage) => {
            setActiveTab(stage.key as 'all' | 'quotations' | 'orders' | 'invoice');
            setPage(0);
          }}
        />
      </div>

      {/* 2. Action row below tabs (matching KitInstallationListView) */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 14,
          flexWrap: 'wrap',
          gap: 10,
          width: '100%',
        }}
      >
        <TextField
          size="small"
          placeholder="Search Sales (quote / order / invoice #, customer, phone, vehicle, DO)..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <Search size={16} color="#64748B" />
              </InputAdornment>
            ),
            endAdornment: search ? (
              <InputAdornment position="end">
                <IconButton
                  size="small"
                  onClick={() => {
                    setSearch('');
                    setPage(0);
                  }}
                >
                  <X size={14} />
                </IconButton>
              </InputAdornment>
            ) : null,
          }}
          sx={{
            bgcolor: '#ffffff',
            borderRadius: '8px',
            flex: isSmallMobile ? '1 1 100%' : '1 1 240px',
            maxWidth: isSmallMobile ? '100%' : 360,
            minWidth: isSmallMobile ? '100%' : 200,
            '& .MuiOutlinedInput-root': {
              borderRadius: '8px',
              fontSize: '14px',
              height: 38,
            },
          }}
        />

        <Button
          variant="contained"
          startIcon={<Plus size={16} />}
          onClick={() => {
            setEditing(null);
            setEditorOpen(true);
          }}
          sx={{ height: 38, borderRadius: '10px', px: 2.5, textTransform: 'none', fontWeight: 700 }}
        >
          New Quotation
        </Button>
      </div>

      {/* 3. Main List Card (matching KitInstallationListView) */}
      <Paper sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '14px', overflow: 'hidden' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '10px 16px',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>
            All Sales ({filteredQuotations.length})
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <IconButton
              size="small"
              aria-label="Previous page"
              disabled={page <= 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              <ChevronLeft size={16} />
            </IconButton>
            <span style={{ fontSize: 13.5, color: 'var(--text-secondary)', fontWeight: 600 }}>
              Page {page + 1} of {totalPages}
            </span>
            <IconButton
              size="small"
              aria-label="Next page"
              disabled={page + 1 >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            >
              <ChevronRight size={16} />
            </IconButton>
          </div>
        </div>

        {isLoading ? (
          <PageLoader />
        ) : error ? (
          <ErrorState onRetry={refetch} />
        ) : pagedQuotations.length === 0 ? (
          <EmptyState
            title="No sales records found"
            hint="No matching sales records found. Click New Quotation to create one."
          />
        ) : (
          <TableContainer>
            <Table>
              <TableHead>
                <TableRow sx={{ bgcolor: '#f8fafc' }}>
                  <TableCell sx={{ fontWeight: 700 }}>
                    {activeTab === 'quotations'
                      ? 'Quote #'
                      : activeTab === 'orders'
                        ? 'Order #'
                        : activeTab === 'invoice'
                          ? 'Invoice #'
                          : 'Document #'}
                  </TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Customer</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Phone</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Vehicle #</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Finance</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Date</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>Total (₹)</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {pagedQuotations.map((q) => {
                  const docNo =
                    activeTab === 'quotations'
                      ? q.quote_no
                      : activeTab === 'orders'
                        ? q.order_no || q.quote_no
                        : activeTab === 'invoice'
                          ? q.invoice_no || q.quote_no
                          : q.invoice_no || q.order_no || q.quote_no;
                  return (
                  <TableRow
                    key={q.id}
                    hover
                    onClick={() => {
                      setEditing(q);
                      setEditorOpen(true);
                    }}
                    sx={{ cursor: 'pointer' }}
                  >
                    <TableCell sx={{ fontWeight: 800, color: '#2563eb', whiteSpace: 'nowrap' }}>
                      {docNo}
                    </TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>
                      {q.customer_name}
                    </TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      {q.customer_phone || '-'}
                    </TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      {q.vehicle_number || '-'}
                    </TableCell>
                    <TableCell>
                      {q.finance_company_name || '-'}
                    </TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      {q.quote_date}
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                      ₹{Number(q.grand_total).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={STATUS_LABEL[q.status]}
                        color={STATUS_COLORS[q.status]}
                        sx={{ height: 22, fontSize: 12.5, fontWeight: 700 }}
                      />
                    </TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                      <Tooltip title="Edit">
                        <IconButton
                          size="small"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditing(q);
                            setEditorOpen(true);
                          }}
                        >
                          <Pencil size={14} />
                        </IconButton>
                      </Tooltip>
                      {(q.status === 'DRAFT' || q.status === 'CANCELLED') && (
                        <Tooltip title="Delete">
                          <IconButton size="small" color="error" onClick={(e) => handleDelete(e, q)}>
                            <Trash2 size={14} />
                          </IconButton>
                        </Tooltip>
                      )}
                    </TableCell>
                  </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>
    </div>
  );
}
