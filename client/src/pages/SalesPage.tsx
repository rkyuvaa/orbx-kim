import { useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Box,
  Button,
  Chip,
  IconButton,
  InputAdornment,
  Paper,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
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
      {/* 1. 4-Tab Filter Row (All - Quotations - Orders - Invoice) */}
      <div style={{ marginBottom: 12 }}>
        <Tabs
          value={activeTab}
          onChange={(_, val) => {
            setActiveTab(val);
            setPage(0);
          }}
          sx={{
            minHeight: 36,
            bgcolor: '#FFFFFF',
            border: '1px solid',
            borderColor: 'divider',
            borderRadius: '10px',
            p: 0.4,
            display: 'inline-flex',
            '& .MuiTabs-indicator': { display: 'none' },
            '& .MuiTab-root': {
              minHeight: 30,
              py: 0.5,
              px: 2,
              fontSize: 12.5,
              fontWeight: 700,
              textTransform: 'none',
              borderRadius: '7px',
              color: '#475569',
              '&.Mui-selected': {
                bgcolor: '#023020',
                color: '#FFFFFF',
              },
            },
          }}
        >
          <Tab value="all" label="All" />
          <Tab value="quotations" label="Quotations" />
          <Tab value="orders" label="Orders" />
          <Tab value="invoice" label="Invoice" />
        </Tabs>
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
              fontSize: '13px',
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
            <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 600 }}>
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
            <Table size="small">
              <TableHead sx={{ backgroundColor: '#F8FAF7' }}>
                <TableRow>
                  <TableCell sx={{ fontWeight: 700, fontSize: 12, py: 1 }}>
                    {activeTab === 'quotations'
                      ? 'Quote #'
                      : activeTab === 'orders'
                        ? 'Order #'
                        : activeTab === 'invoice'
                          ? 'Invoice #'
                          : 'Document #'}
                  </TableCell>
                  <TableCell sx={{ fontWeight: 700, fontSize: 12, py: 1 }}>Customer</TableCell>
                  <TableCell sx={{ fontWeight: 700, fontSize: 12, py: 1 }}>Date / Expiry</TableCell>
                  <TableCell sx={{ fontWeight: 700, fontSize: 12, py: 1 }}>Finance</TableCell>
                  <TableCell sx={{ fontWeight: 700, fontSize: 12, py: 1 }}>Vehicle / DO</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700, fontSize: 12, py: 1 }}>Total (₹)</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700, fontSize: 12, py: 1 }}>Balance Finance (₹)</TableCell>
                  <TableCell sx={{ fontWeight: 700, fontSize: 12, py: 1 }}>Status</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700, fontSize: 12, py: 1 }}>Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {pagedQuotations.map((q) => (
                  <TableRow
                    key={q.id}
                    hover
                    onClick={() => {
                      setEditing(q);
                      setEditorOpen(true);
                    }}
                    sx={{ cursor: 'pointer' }}
                  >
                    <TableCell sx={{ py: 0.75 }}>
                      {(() => {
                        const primary =
                          activeTab === 'quotations'
                            ? q.quote_no
                            : activeTab === 'orders'
                              ? q.order_no || q.quote_no
                              : activeTab === 'invoice'
                                ? q.invoice_no || q.quote_no
                                : q.invoice_no || q.order_no || q.quote_no;
                        const subParts: string[] = [];
                        if (q.invoice_no && primary !== q.invoice_no) subParts.push(`INV: ${q.invoice_no}`);
                        if (q.order_no && primary !== q.order_no) subParts.push(`SO: ${q.order_no}`);
                        if (q.quote_no && primary !== q.quote_no) subParts.push(`QT: ${q.quote_no}`);
                        return (
                          <>
                            <Typography variant="body2" fontWeight={700} sx={{ fontSize: 12.5 }}>
                              {primary}
                            </Typography>
                            {subParts.length > 0 && (
                              <Typography variant="caption" color="text.secondary" sx={{ fontSize: 11, display: 'block' }}>
                                {subParts.join(' • ')}
                              </Typography>
                            )}
                          </>
                        );
                      })()}
                    </TableCell>
                    <TableCell sx={{ py: 0.75 }}>
                      <Typography variant="body2" fontWeight={600} sx={{ fontSize: 12.5 }}>{q.customer_name}</Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ fontSize: 11 }}>
                        {[q.customer_phone, q.city].filter(Boolean).join(' • ') || '-'}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ py: 0.75 }}>
                      <Typography variant="body2" sx={{ fontSize: 12.5 }}>{q.quote_date}</Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ fontSize: 11 }}>
                        Exp: {q.expiry_date}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ fontSize: 12.5, py: 0.75 }}>{q.finance_company_name || '-'}</TableCell>
                    <TableCell sx={{ py: 0.75 }}>
                      <Typography variant="body2" sx={{ fontSize: 12.5 }}>{q.vehicle_number || '-'}</Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ fontSize: 11 }}>
                        {q.do_number ? `DO: ${q.do_number}` : ''}
                      </Typography>
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 600, fontSize: 12.5, py: 0.75 }}>
                      ₹{Number(q.grand_total).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </TableCell>
                    <TableCell align="right" sx={{ fontSize: 12.5, py: 0.75 }}>
                      ₹{Number(q.balance_by_finance).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </TableCell>
                    <TableCell sx={{ py: 0.75 }}>
                      <Chip
                        size="small"
                        label={STATUS_LABEL[q.status]}
                        color={STATUS_COLORS[q.status]}
                        sx={{ height: 20, fontSize: 10.5, fontWeight: 700 }}
                      />
                    </TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap', py: 0.75 }}>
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
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>
    </div>
  );
}
