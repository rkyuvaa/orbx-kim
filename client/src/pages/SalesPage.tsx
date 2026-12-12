import { useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Box,
  Button,
  Chip,
  IconButton,
  Paper,
  Tab,
  Tabs,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { BarChart3, FileText, Pencil, Plus, Settings2, Trash2 } from 'lucide-react';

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

  const isReports = pathname === '/sales/reports';
  const isConfiguration = pathname === '/sales/configuration';

  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<'all' | 'quotations' | 'orders' | 'invoice'>('all');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<SalesQuotation | null>(null);

  const {
    data: quotations = [],
    isLoading,
    error,
    refetch,
  } = useListSalesQuotationsQuery(search ? { q: search } : undefined);
  const [deleteQuotation] = useDeleteSalesQuotationMutation();

  const filteredQuotations = useMemo(() => {
    if (activeTab === 'quotations') {
      return quotations.filter((q) => q.status === 'DRAFT' || q.status === 'SENT');
    }
    if (activeTab === 'orders') {
      return quotations.filter((q) => q.status === 'CONFIRMED');
    }
    if (activeTab === 'invoice') {
      return quotations.filter((q) => q.status === 'INVOICED');
    }
    return quotations;
  }, [quotations, activeTab]);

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

  const title = isReports
    ? 'Sales Reports'
    : isConfiguration
      ? 'Sales Configuration'
      : 'Sales Quotations';

  const subtitle = isReports
    ? 'View quotation summaries, confirmed orders, and finance totals.'
    : isConfiguration
      ? 'Configure combo templates with items and pricings.'
      : 'Click any row to open, confirm Sales Order / Invoice, or print.';

  const Icon = isReports ? BarChart3 : isConfiguration ? Settings2 : FileText;

  return (
    <Box sx={{ p: 1.5, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 1.5 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
          <Box
            sx={{
              display: 'flex',
              height: 36,
              width: 36,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: '8px',
              bgcolor: 'rgba(2, 48, 32, 0.08)',
              color: '#023020',
            }}
          >
            <Icon size={18} />
          </Box>
          <Box>
            <Typography variant="h6" sx={{ fontWeight: 800, fontSize: 18, lineHeight: 1.2, color: '#023020' }}>
              {title}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {subtitle}
            </Typography>
          </Box>
        </Box>
        {!isReports && !isConfiguration && (
          <Button
            size="small"
            variant="contained"
            startIcon={<Plus size={15} />}
            onClick={() => {
              setEditing(null);
              setDialogOpen(true);
            }}
            sx={{ textTransform: 'none', borderRadius: '8px', fontWeight: 700, px: 1.75 }}
          >
            New Quotation
          </Button>
        )}
      </Box>

      {isConfiguration ? (
        <SalesTemplatesPanel />
      ) : isReports ? (
        isLoading ? (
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
            <Paper elevation={0} sx={{ p: 2, border: '1px solid #E4EBE1', borderRadius: '10px' }}>
              <Typography variant="caption" color="text.secondary">Total Quotations</Typography>
              <Typography variant="h5" fontWeight={700} sx={{ mt: 0.25 }}>{reportStats.total}</Typography>
            </Paper>
            <Paper elevation={0} sx={{ p: 2, border: '1px solid #E4EBE1', borderRadius: '10px' }}>
              <Typography variant="caption" color="text.secondary">Confirmed Orders</Typography>
              <Typography variant="h5" fontWeight={700} color="success.main" sx={{ mt: 0.25 }}>{reportStats.confirmed}</Typography>
            </Paper>
            <Paper elevation={0} sx={{ p: 2, border: '1px solid #E4EBE1', borderRadius: '10px' }}>
              <Typography variant="caption" color="text.secondary">Total Sales Value</Typography>
              <Typography variant="h5" fontWeight={700} sx={{ mt: 0.25 }}>
                ₹{reportStats.totalValue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </Typography>
            </Paper>
            <Paper elevation={0} sx={{ p: 2, border: '1px solid #E4EBE1', borderRadius: '10px' }}>
              <Typography variant="caption" color="text.secondary">Total Financed Balance</Typography>
              <Typography variant="h5" fontWeight={700} color="primary.main" sx={{ mt: 0.25 }}>
                ₹{reportStats.financedValue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </Typography>
            </Paper>
          </Box>
        )
      ) : (
        <>
          <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
            <Tabs
              value={activeTab}
              onChange={(_, val) => setActiveTab(val)}
              sx={{
                minHeight: 36,
                bgcolor: '#F8FAF7',
                border: '1px solid #E4EBE1',
                borderRadius: '8px',
                p: 0.35,
                '& .MuiTabs-indicator': { display: 'none' },
                '& .MuiTab-root': {
                  minHeight: 30,
                  py: 0.5,
                  px: 1.75,
                  fontSize: 12.5,
                  fontWeight: 700,
                  textTransform: 'none',
                  borderRadius: '6px',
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

            <TextField
              size="small"
              placeholder="Search quote #, customer, phone, vehicle, DO..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              sx={{ minWidth: 280, flex: { xs: 1, sm: '0 0 300px' }, backgroundColor: '#fff' }}
            />
          </Box>

          {isLoading ? (
            <PageLoader />
          ) : error ? (
            <ErrorState onRetry={refetch} />
          ) : filteredQuotations.length === 0 ? (
            <EmptyState
              title="No records found"
              hint="No matching sales records found for the selected tab."
            />
          ) : (
            <Paper elevation={0} sx={{ border: '1px solid #E4EBE1', borderRadius: '10px', overflowX: 'auto' }}>
              <Table size="small">
                <TableHead sx={{ backgroundColor: '#F8FAF7' }}>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700, fontSize: 12, py: 1 }}>Quote #</TableCell>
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
                  {filteredQuotations.map((q) => (
                    <TableRow
                      key={q.id}
                      hover
                      onClick={() => {
                        setEditing(q);
                        setDialogOpen(true);
                      }}
                      sx={{ cursor: 'pointer' }}
                    >
                      <TableCell sx={{ fontWeight: 700, fontSize: 12.5, py: 0.75 }}>
                        {q.status === 'INVOICED'
                          ? (q.invoice_no || q.quote_no)
                          : q.status === 'CONFIRMED'
                            ? (q.order_no || q.quote_no)
                            : q.quote_no}
                        {((q.status === 'INVOICED' && q.invoice_no && q.invoice_no !== q.quote_no) ||
                          (q.status === 'CONFIRMED' && q.order_no && q.order_no !== q.quote_no)) && (
                          <Typography variant="caption" display="block" color="text.secondary" sx={{ fontSize: 10.5 }}>
                            Ref: {q.quote_no}
                          </Typography>
                        )}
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
                              setDialogOpen(true);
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
            </Paper>
          )}
        </>
      )}

      <SalesQuotationDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        editing={editing}
      />
    </Box>
  );
}
