import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  Menu,
  MenuItem,
  Paper,
  Popover,
  Select,
  TablePagination,
  TextField,
  useMediaQuery,
} from '@mui/material';
import {
  Archive,
  ArchiveRestore,
  Calendar,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Download,
  MoreVertical,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import * as XLSX from 'xlsx';

import {
  useApplicationsQuery,
  useBulkChangeCustomerStatusMutation,
  useDeleteApplicationMutation,
  useExportApplicationsMutation,
  useLazyMatchingApplicationIdsQuery,
  useUpdateApplicationMutation,
} from '@/api/applicationsApi';
import { useDropdownOptionsQuery, useUsersQuery } from '@/api/mastersApi';
import EmptyState from '@/components/ui/EmptyState';
import ErpSortHeaderCell from '@/components/ui/ErpSortHeaderCell';
import { LoadingRows } from '@/components/ui/PageState';
import { useToast } from '@/components/ui/ToastHost';
import { usePermission } from '@/context/AuthPermissionContext';
import { useTableSort } from '@/hooks/useTableSort';
import type { ApplicationItem } from '@/types';
import { formatDate } from '@/utils/format';

type CustomerBucket = 'won' | 'lost' | 'archived';

const CUSTOMER_PILLS: { key: CustomerBucket; label: string; color: string; bg: string; border: string }[] = [
  { key: 'won', label: 'Won', color: '#04552B', bg: '#E6F3EA', border: '#B7DFC5' },
  { key: 'lost', label: 'Lost', color: '#B91C1C', bg: '#FEE2E2', border: '#FCA5A5' },
  { key: 'archived', label: 'Archived', color: '#475569', bg: '#F1F5F9', border: '#CBD5E1' },
];

const CUSTOMER_COLUMNS: { field?: string; label: string; sortable?: boolean; align?: 'left' | 'center' | 'right' }[] = [
  { field: 'app_no', label: 'App ID', sortable: true },
  { field: 'customer_name', label: 'Customer', sortable: true },
  { field: 'customer_phone', label: 'Phone Number', sortable: true },
  { field: 'customer_status', label: 'Customer Status', sortable: true },
  { field: 'lead_source', label: 'Source', sortable: true },
  { field: 'assigned_to_name', label: 'Responsible', sortable: true },
  { field: 'bucket', label: 'Status', sortable: true },
  { field: 'created_at', label: 'Created on', sortable: true },
  { field: 'updated_at', label: 'Updated on', sortable: true },
  { field: 'aging', label: 'Aging', sortable: true },
  { label: 'Actions', sortable: false, align: 'left' },
];

export default function CustomersPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { can, isAdmin } = usePermission();
  const isSmallMobile = useMediaQuery('(max-width:640px)');

  const [selectedBucket, setSelectedBucket] = useState<CustomerBucket | undefined>(undefined);
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(20);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkCustomerStatusOpen, setBulkCustomerStatusOpen] = useState(false);
  const [bulkCustomerStatusValue, setBulkCustomerStatusValue] = useState('');

  const [dateField, setDateField] = useState<'created_at' | 'updated_at'>('created_at');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedAssignees, setSelectedAssignees] = useState<string[]>([]);
  const [selectedSources, setSelectedSources] = useState<string[]>([]);
  const [selectedCustomerStatuses, setSelectedCustomerStatuses] = useState<string[]>([]);

  const [filterAnchorEl, setFilterAnchorEl] = useState<null | HTMLElement>(null);
  const [draftDateField, setDraftDateField] = useState<'created_at' | 'updated_at'>('created_at');
  const [draftDateFrom, setDraftDateFrom] = useState('');
  const [draftDateTo, setDraftDateTo] = useState('');
  const [draftAssignees, setDraftAssignees] = useState<string[]>([]);
  const [draftSources, setDraftSources] = useState<string[]>([]);
  const [draftCustomerStatuses, setDraftCustomerStatuses] = useState<string[]>([]);

  const [menuFor, setMenuFor] = useState<ApplicationItem | null>(null);
  const [menuAnchor, setMenuAnchor] = useState<null | HTMLElement>(null);

  const hasDateFilter = Boolean(dateFrom || dateTo);
  const hasCustomFilter = hasDateFilter || selectedAssignees.length > 0 || selectedSources.length > 0 || selectedCustomerStatuses.length > 0;
  const dateFromIso = dateFrom ? new Date(`${dateFrom}T00:00:00`).toISOString() : undefined;
  const dateToIso = dateTo ? new Date(`${dateTo}T23:59:59.999`).toISOString() : undefined;

  const customFilterParams = {
    ...(hasDateFilter ? { date_field: dateField, date_from: dateFromIso, date_to: dateToIso } : {}),
    ...(selectedAssignees.length > 0 ? { assigned_to_ids: selectedAssignees.join(',') } : {}),
    ...(selectedSources.length > 0 ? { lead_sources: selectedSources.join(',') } : {}),
    ...(selectedCustomerStatuses.length > 0 ? { customer_statuses: selectedCustomerStatuses.join(',') } : {}),
  };

  const { data, isFetching, isError, refetch } = useApplicationsQuery({
    page: page + 1,
    page_size: rowsPerPage,
    q: searchInput.trim() || undefined,
    module: 'CUSTOMER',
    stage_key: selectedBucket,
    ...customFilterParams,
  });

  const { data: users = [] } = useUsersQuery();
  const { data: customerStatuses = [] } = useDropdownOptionsQuery('customer_status');
  const { data: leadSources = [] } = useDropdownOptionsQuery('lead_source');
  const { data: fuelTypes = [] } = useDropdownOptionsQuery('fuel_type');
  const { data: lostReasons = [] } = useDropdownOptionsQuery('lost_reason');

  const [updateApplication] = useUpdateApplicationMutation();
  const [deleteApplication] = useDeleteApplicationMutation();
  const [bulkChangeCustomerStatus, { isLoading: changingCustomerStatus }] = useBulkChangeCustomerStatusMutation();
  const [fetchMatchingIds, { isFetching: selectingAllMatching }] = useLazyMatchingApplicationIdsQuery();
  const [exportApplications, { isLoading: exportingSelected }] = useExportApplicationsMutation();

  const rows = data?.items ?? [];
  const totalMatchingCount = data?.total ?? rows.length;
  const totalPages = Math.max(1, Math.ceil(totalMatchingCount / rowsPerPage));
  const counts = data?.stage_counts ?? {};

  useEffect(() => {
    if (data && page >= totalPages) {
      setPage(totalPages - 1);
    }
  }, [data, page, totalPages]);

  const resolveDropdownLabel = (val: string | null | undefined, options: { value: string; label: string }[]) => {
    if (!val) return '';
    const norm = val.toLowerCase().trim();
    return options.find((o) => o.value.toLowerCase() === norm || o.label.toLowerCase() === norm)?.label || val;
  };

  const getCustomerBucket = (app: ApplicationItem): CustomerBucket => {
    if (app.is_archived) return 'archived';
    const st = String(app.status || '').toUpperCase();
    const sk = String(app.stage_key || '').toLowerCase().trim();
    if (st === 'COMPLETED' || sk === 'completed' || sk === 'won') return 'won';
    return 'lost';
  };

  const getAgingDaysCount = (createdAt?: string | null) => {
    if (!createdAt) return 0;
    const ms = Date.now() - new Date(createdAt).getTime();
    if (!Number.isFinite(ms) || ms <= 0) return 0;
    return Math.floor(ms / (1000 * 60 * 60 * 24));
  };

  const formatAgingDays = (createdAt?: string | null) => {
    const days = getAgingDaysCount(createdAt);
    return days === 1 ? '1 day' : `${days} days`;
  };

  const { sortState, handleSort, sortData } = useTableSort<ApplicationItem>({
    getValue: {
      aging: (app) => getAgingDaysCount(app.created_at),
      customer_status: (app) => resolveDropdownLabel(app.customer_status, customerStatuses),
      lead_source: (app) => resolveDropdownLabel(app.lead_source, leadSources),
      assigned_to_name: (app) => app.assigned_to_name || '',
      bucket: (app) => getCustomerBucket(app),
    },
  });

  const sortedRows = useMemo(() => sortData(rows), [rows, sortData]);

  const handleSelectAll = () => {
    if (selectedIds.size === rows.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(rows.map((r) => r.id)));
    }
  };

  const handleSelectAllMatching = async () => {
    try {
      const res = await fetchMatchingIds({
        q: searchInput.trim() || undefined,
        module: 'CUSTOMER',
        stage_key: selectedBucket,
        ...customFilterParams,
      }).unwrap();
      setSelectedIds(new Set(res.ids));
    } catch {
      showToast('Could not select all matching customers', 'error');
    }
  };

  const handleExportSelected = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    try {
      const exported = await exportApplications({ application_ids: ids }).unwrap();
      if (!exported.length) {
        showToast('No accessible records found to export', 'warning');
        return;
      }
      const exportRows = exported.map((app) => ({
        'App ID': app.app_no,
        'Customer Name': app.customer_name,
        'Phone Number': app.customer_phone,
        'Vehicle Number': app.vehicle_number || '',
        'Customer Vehicle Model': app.vehicle || '',
        'Vehicle Year': app.vehicle_year || '',
        'Fuel Type': resolveDropdownLabel(app.fuel_type, fuelTypes) || '',
        'Customer Status': resolveDropdownLabel(app.customer_status, customerStatuses) || '',
        'Source': resolveDropdownLabel(app.lead_source, leadSources) || '',
        'Coupon Code': app.coupon_code || '',
        'Responsible': app.assigned_to_name || 'Unassigned',
        'Lost Reason': resolveDropdownLabel(app.lost_reason, lostReasons) || '',
        'Notes': app.notes || '',
        'Customer Outcome': getCustomerBucket(app).toUpperCase(),
        'Status': app.status,
        'Created on': formatDate(app.created_at),
        'Updated on': formatDate(app.updated_at),
        'Aging': formatAgingDays(app.created_at),
      }));
      const worksheet = XLSX.utils.json_to_sheet(exportRows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Customers');
      XLSX.writeFile(workbook, `customers_export_${new Date().toISOString().slice(0, 10)}.xlsx`);
      showToast(`Exported ${exportRows.length} selected customer(s)`, 'success');
    } catch {
      showToast('Failed to export selected customers', 'error');
    }
  };

  const toggleArchive = async (app: ApplicationItem) => {
    try {
      await updateApplication({
        id: app.id,
        body: { is_archived: !app.is_archived },
      }).unwrap();
      showToast(app.is_archived ? `${app.app_no} unarchived` : `${app.app_no} archived`, 'success');
      refetch();
    } catch {
      showToast('Could not update archive status', 'error');
    }
  };

  return (
    <div>
      {/* 1. Status Pills: Won, Lost, Archived */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
        {CUSTOMER_PILLS.map((pill) => {
          const isActive = selectedBucket === pill.key;
          const count = counts[pill.key] ?? 0;
          return (
            <button
              key={pill.key}
              type="button"
              onClick={() => {
                setSelectedBucket((prev) => (prev === pill.key ? undefined : pill.key));
                setPage(0);
                setSelectedIds(new Set());
              }}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                minWidth: 132,
                padding: '10px 18px',
                borderRadius: 12,
                background: pill.bg,
                color: pill.color,
                border: isActive ? `2px solid ${pill.color}` : `1px solid ${pill.border}`,
                boxShadow: isActive ? '0 4px 12px rgba(2,48,32,0.12)' : 'none',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              <span style={{ fontSize: 18, fontWeight: 800, lineHeight: 1.2 }}>{count}</span>
              <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 2 }}>
                {pill.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* 2. Search, Custom Filter, Selection & Export */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, flexWrap: 'wrap', minWidth: isSmallMobile ? '100%' : 260 }}>
          <TextField
            size="small"
            placeholder="Search Customers (use , for multiple)..."
            value={searchInput}
            onChange={(e) => {
              setSearchInput(e.target.value);
              setPage(0);
            }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <Search size={16} color="#64748B" />
                </InputAdornment>
              ),
              endAdornment: searchInput ? (
                <InputAdornment position="end">
                  <IconButton size="small" onClick={() => { setSearchInput(''); setPage(0); }}>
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
              '& .MuiOutlinedInput-root': { borderRadius: '8px', fontSize: '13px', height: 38 },
            }}
          />

          <Button
            size="small"
            variant={hasCustomFilter ? 'contained' : 'outlined'}
            startIcon={<Calendar size={14} />}
            onClick={(e) => {
              setDraftDateField(dateField);
              setDraftDateFrom(dateFrom);
              setDraftDateTo(dateTo);
              setDraftAssignees(selectedAssignees);
              setDraftSources(selectedSources);
              setDraftCustomerStatuses(selectedCustomerStatuses);
              setFilterAnchorEl(e.currentTarget);
            }}
            sx={{ textTransform: 'none', fontWeight: 600, fontSize: 12, height: 38, px: 1.75, flexShrink: 0, whiteSpace: 'nowrap', borderRadius: '8px' }}
          >
            Custom Filter
          </Button>

          {selectedBucket && (
            <Chip
              label={`Status: ${CUSTOMER_PILLS.find((p) => p.key === selectedBucket)?.label}`}
              size="small"
              onDelete={() => { setSelectedBucket(undefined); setPage(0); }}
              color="primary"
              variant="outlined"
              sx={{ fontSize: 11, fontWeight: 600, borderRadius: '6px' }}
            />
          )}
          {hasDateFilter && (
            <Chip
              label={`${dateField === 'updated_at' ? 'Last updated on' : 'Created on'}: ${dateFrom ? formatDate(dateFrom) : '...'} – ${dateTo ? formatDate(dateTo) : '...'}`}
              size="small"
              onDelete={() => { setDateFrom(''); setDateTo(''); setPage(0); setSelectedIds(new Set()); }}
              color="primary"
              variant="outlined"
              sx={{ fontSize: 11, fontWeight: 600, borderRadius: '6px' }}
            />
          )}
          {selectedAssignees.length > 0 && (
            <Chip
              label={`Responsible: ${selectedAssignees.length} selected`}
              size="small"
              onDelete={() => { setSelectedAssignees([]); setPage(0); setSelectedIds(new Set()); }}
              color="primary"
              variant="outlined"
              sx={{ fontSize: 11, fontWeight: 600, borderRadius: '6px' }}
            />
          )}
          {selectedSources.length > 0 && (
            <Chip
              label={`Source: ${selectedSources.length} selected`}
              size="small"
              onDelete={() => { setSelectedSources([]); setPage(0); setSelectedIds(new Set()); }}
              color="primary"
              variant="outlined"
              sx={{ fontSize: 11, fontWeight: 600, borderRadius: '6px' }}
            />
          )}
          {selectedCustomerStatuses.length > 0 && (
            <Chip
              label={`Customer Status: ${selectedCustomerStatuses.length} selected`}
              size="small"
              onDelete={() => { setSelectedCustomerStatuses([]); setPage(0); setSelectedIds(new Set()); }}
              color="primary"
              variant="outlined"
              sx={{ fontSize: 11, fontWeight: 600, borderRadius: '6px' }}
            />
          )}

          {selectedIds.size > 0 && (
            <>
              <Chip
                icon={<CheckSquare size={16} />}
                label={`${selectedIds.size} selected`}
                size="small"
                onDelete={() => setSelectedIds(new Set())}
                color="primary"
                sx={{ fontSize: 11, fontWeight: 600, borderRadius: '6px' }}
              />
              {totalMatchingCount > selectedIds.size && (
                <Button
                  size="small"
                  variant="outlined"
                  disabled={selectingAllMatching}
                  onClick={handleSelectAllMatching}
                  sx={{ textTransform: 'none', fontWeight: 600, fontSize: 11, py: 0.35, px: 1.25, flexShrink: 0, whiteSpace: 'nowrap' }}
                >
                  {selectingAllMatching ? 'Selecting...' : `Select all ${totalMatchingCount}`}
                </Button>
              )}
            </>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {selectedIds.size > 0 && can('edit', 'customers') && (
            <Button
              size="small"
              variant="outlined"
              onClick={() => {
                setBulkCustomerStatusValue('');
                setBulkCustomerStatusOpen(true);
              }}
              sx={{ textTransform: 'none', fontWeight: 600 }}
            >
              Customer Status
            </Button>
          )}
          {selectedIds.size > 0 && can('export', 'customers') && (
            <Button
              size="small"
              variant="outlined"
              startIcon={<Download size={14} />}
              disabled={exportingSelected}
              onClick={handleExportSelected}
              sx={{ textTransform: 'none', fontWeight: 600 }}
            >
              {exportingSelected ? 'Exporting...' : 'Export'}
            </Button>
          )}
        </div>
      </div>

      {/* Custom Filter Popover */}
      <Popover
        open={Boolean(filterAnchorEl)}
        anchorEl={filterAnchorEl}
        onClose={() => setFilterAnchorEl(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        PaperProps={{ sx: { p: 2, width: 340, borderRadius: '12px', mt: 0.5 } }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#023020' }}>Custom Filter</div>
          <TextField
            select
            fullWidth
            size="small"
            label="Filter by"
            value={draftDateField}
            onChange={(e) => setDraftDateField(e.target.value as 'created_at' | 'updated_at')}
          >
            <MenuItem value="created_at">Created on</MenuItem>
            <MenuItem value="updated_at">Last updated on</MenuItem>
          </TextField>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <TextField
              fullWidth
              size="small"
              type="date"
              label="From Date"
              value={draftDateFrom}
              onChange={(e) => setDraftDateFrom(e.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
            />
            <TextField
              fullWidth
              size="small"
              type="date"
              label="To Date"
              value={draftDateTo}
              onChange={(e) => setDraftDateTo(e.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
            />
          </div>
          <TextField
            select
            fullWidth
            size="small"
            label="Responsible"
            value={draftAssignees}
            SelectProps={{
              multiple: true,
              onChange: (e) => setDraftAssignees(typeof e.target.value === 'string' ? e.target.value.split(',') : (e.target.value as string[])),
              renderValue: (selected) => {
                const vals = selected as string[];
                if (vals.length === 0) return 'All';
                return vals.map((v) => (v === 'unassigned' ? 'Unassigned' : users.find((u) => String(u.id) === v)?.full_name || v)).join(', ');
              },
            }}
          >
            <MenuItem value="unassigned">
              <Checkbox size="small" checked={draftAssignees.includes('unassigned')} />
              Unassigned
            </MenuItem>
            {users.map((u) => {
              const idStr = String(u.id);
              return (
                <MenuItem key={u.id} value={idStr}>
                  <Checkbox size="small" checked={draftAssignees.includes(idStr)} />
                  {u.full_name}
                </MenuItem>
              );
            })}
          </TextField>
          <TextField
            select
            fullWidth
            size="small"
            label="Source"
            value={draftSources}
            SelectProps={{
              multiple: true,
              onChange: (e) => setDraftSources(typeof e.target.value === 'string' ? e.target.value.split(',') : (e.target.value as string[])),
              renderValue: (selected) => {
                const vals = selected as string[];
                if (vals.length === 0) return 'All';
                return vals.map((v) => resolveDropdownLabel(v, leadSources) || v).join(', ');
              },
            }}
          >
            {leadSources.map((src) => (
              <MenuItem key={src.id} value={src.value}>
                <Checkbox size="small" checked={draftSources.includes(src.value)} />
                {src.label}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            fullWidth
            size="small"
            label="Customer Status"
            value={draftCustomerStatuses}
            SelectProps={{
              multiple: true,
              onChange: (e) => setDraftCustomerStatuses(typeof e.target.value === 'string' ? e.target.value.split(',') : (e.target.value as string[])),
              renderValue: (selected) => {
                const vals = selected as string[];
                if (vals.length === 0) return 'All';
                return vals.map((v) => resolveDropdownLabel(v, customerStatuses) || v).join(', ');
              },
            }}
          >
            {customerStatuses.map((cs) => (
              <MenuItem key={cs.id} value={cs.value}>
                <Checkbox size="small" checked={draftCustomerStatuses.includes(cs.value)} />
                {cs.label}
              </MenuItem>
            ))}
          </TextField>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 4 }}>
            <Button
              size="small"
              onClick={() => {
                setDraftDateField('created_at');
                setDraftDateFrom('');
                setDraftDateTo('');
                setDraftAssignees([]);
                setDraftSources([]);
                setDraftCustomerStatuses([]);
                setDateField('created_at');
                setDateFrom('');
                setDateTo('');
                setSelectedAssignees([]);
                setSelectedSources([]);
                setSelectedCustomerStatuses([]);
                setPage(0);
                setSelectedIds(new Set());
                setFilterAnchorEl(null);
              }}
              sx={{ textTransform: 'none', fontWeight: 600 }}
            >
              Clear
            </Button>
            <Button
              size="small"
              variant="contained"
              onClick={() => {
                setDateField(draftDateField);
                setDateFrom(draftDateFrom);
                setDateTo(draftDateTo);
                setSelectedAssignees(draftAssignees);
                setSelectedSources(draftSources);
                setSelectedCustomerStatuses(draftCustomerStatuses);
                setPage(0);
                setSelectedIds(new Set());
                setFilterAnchorEl(null);
              }}
              sx={{ textTransform: 'none', fontWeight: 600 }}
            >
              Apply
            </Button>
          </div>
        </div>
      </Popover>

      {/* 3. Table */}
      <Paper sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '14px', overflow: 'hidden' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 16px', borderBottom: '1px solid var(--border)' }}>
          <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>
            Customers ({totalMatchingCount})
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <IconButton size="small" onClick={() => setPage(Math.max(0, page - 1))} disabled={page === 0}>
              <ChevronLeft size={18} />
            </IconButton>
            <span style={{ fontSize: 12, color: 'var(--text-muted)', minWidth: 60, textAlign: 'center' }}>
              Page {page + 1} of {totalPages}
            </span>
            <IconButton
              size="small"
              onClick={() => setPage(Math.min(totalPages - 1, page + 1))}
              disabled={page >= totalPages - 1}
            >
              <ChevronRight size={18} />
            </IconButton>
          </div>
        </div>

        <div className="table-scroll-wrap scroll-touch" style={{ overflowX: 'auto', width: '100%' }}>
          {isFetching && !data ? (
            <LoadingRows rows={8} />
          ) : isError ? (
            <div style={{ padding: 24, textAlign: 'center' }}>
              <Button variant="outlined" onClick={refetch}>Retry loading customers</Button>
            </div>
          ) : rows.length === 0 ? (
            <EmptyState
              title="No customers found"
              hint={
                selectedBucket
                  ? `No ${selectedBucket} customer records match the current filters.`
                  : 'Won, Lost, and Archived records will appear here.'
              }
            />
          ) : (
            <>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 960 }}>
                <thead>
                  <tr>
                    <th
                      style={{
                        background: 'var(--primary-lighter)',
                        padding: '10px 8px',
                        borderBottom: '1px solid var(--border)',
                        textAlign: 'center',
                        width: 40,
                      }}
                    >
                      <Checkbox
                        size="small"
                        checked={selectedIds.size === rows.length && rows.length > 0}
                        indeterminate={selectedIds.size > 0 && selectedIds.size < rows.length}
                        onChange={handleSelectAll}
                      />
                    </th>
                    {CUSTOMER_COLUMNS.map((col) => (
                      <ErpSortHeaderCell
                        key={col.label}
                        field={col.field}
                        label={col.label}
                        sortState={sortState}
                        onSort={handleSort}
                        sortable={col.sortable}
                        align={col.align}
                      />
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sortedRows.map((app) => {
                    const bucket = getCustomerBucket(app);
                    const pillMeta = CUSTOMER_PILLS.find((p) => p.key === bucket) ?? CUSTOMER_PILLS[0];
                    return (
                      <tr
                        key={app.id}
                        onClick={() => navigate(`/customers/${app.id}`)}
                        style={{ cursor: 'pointer', transition: 'background 0.15s ease' }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--primary-light)')}
                        onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                      >
                        <td
                          onClick={(e) => e.stopPropagation()}
                          style={{ padding: '11px 8px', borderBottom: '1px solid var(--border)', textAlign: 'center' }}
                        >
                          <Checkbox
                            size="small"
                            checked={selectedIds.has(app.id)}
                            onClick={(e) => e.stopPropagation()}
                            onChange={() => {
                              const next = new Set(selectedIds);
                              if (next.has(app.id)) next.delete(app.id);
                              else next.add(app.id);
                              setSelectedIds(next);
                            }}
                          />
                        </td>
                        <td style={{ padding: '11px 16px', borderBottom: '1px solid var(--border)' }}>
                          <span className="app-id">{app.app_no}</span>
                        </td>
                        <td style={{ padding: '11px 16px', borderBottom: '1px solid var(--border)', fontWeight: 600, fontSize: 13 }}>
                          {app.customer_name}
                        </td>
                        <td style={{ padding: '11px 16px', borderBottom: '1px solid var(--border)', color: 'var(--text-soft)', fontSize: 13 }}>
                          {app.customer_phone || '—'}
                        </td>
                        <td style={{ padding: '11px 16px', borderBottom: '1px solid var(--border)', color: 'var(--text-soft)', fontSize: 12.5 }}>
                          {resolveDropdownLabel(app.customer_status, customerStatuses) || '—'}
                        </td>
                        <td style={{ padding: '11px 16px', borderBottom: '1px solid var(--border)', color: 'var(--text-soft)', fontSize: 12.5 }}>
                          {resolveDropdownLabel(app.lead_source, leadSources) || '—'}
                        </td>
                        <td style={{ padding: '11px 16px', borderBottom: '1px solid var(--border)', color: 'var(--text-soft)', fontSize: 12.5 }}>
                          {app.assigned_to_name || 'Unassigned'}
                        </td>
                        <td style={{ padding: '11px 16px', borderBottom: '1px solid var(--border)' }}>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '3px 10px',
                              borderRadius: 999,
                              fontSize: 11,
                              fontWeight: 700,
                              background: pillMeta.bg,
                              color: pillMeta.color,
                              border: `1px solid ${pillMeta.border}`,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {bucket === 'won' && <CheckCircle2 size={12} />}
                            {bucket === 'lost' && <XCircle size={12} />}
                            {bucket === 'archived' && <Archive size={12} />}
                            {pillMeta.label}
                          </span>
                        </td>
                        <td style={{ padding: '11px 16px', borderBottom: '1px solid var(--border)', color: 'var(--text-muted)', fontSize: 12, whiteSpace: 'nowrap' }}>
                          {formatDate(app.created_at)}
                        </td>
                        <td style={{ padding: '11px 16px', borderBottom: '1px solid var(--border)', color: 'var(--text-muted)', fontSize: 12, whiteSpace: 'nowrap' }}>
                          {formatDate(app.updated_at)}
                        </td>
                        <td style={{ padding: '11px 16px', borderBottom: '1px solid var(--border)', color: 'var(--text-soft)', fontSize: 12, whiteSpace: 'nowrap' }}>
                          {formatAgingDays(app.created_at)}
                        </td>
                        <td style={{ padding: '11px 16px', borderBottom: '1px solid var(--border)', textAlign: 'right' }}>
                          <IconButton
                            size="small"
                            onClick={(e) => {
                              e.stopPropagation();
                              setMenuFor(app);
                              setMenuAnchor(e.currentTarget);
                            }}
                          >
                            <MoreVertical size={16} />
                          </IconButton>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <TablePagination
                rowsPerPageOptions={[10, 20, 50]}
                component="div"
                count={totalMatchingCount}
                rowsPerPage={rowsPerPage}
                page={page}
                onPageChange={(_, newPage) => setPage(newPage)}
                onRowsPerPageChange={(e) => { setRowsPerPage(parseInt(e.target.value, 10)); setPage(0); }}
                labelDisplayedRows={({ from, to, count }) => `${from}–${to} of ${count}`}
              />
            </>
          )}
        </div>
      </Paper>

      <Menu
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor && menuFor)}
        onClose={() => { setMenuAnchor(null); setMenuFor(null); }}
      >
        <MenuItem
          onClick={() => {
            if (menuFor) navigate(`/customers/${menuFor.id}`);
            setMenuAnchor(null);
            setMenuFor(null);
          }}
        >
          View Details
        </MenuItem>
        {can('edit', 'customers') && menuFor && (
          <MenuItem
            onClick={() => {
              toggleArchive(menuFor);
              setMenuAnchor(null);
              setMenuFor(null);
            }}
          >
            {menuFor.is_archived ? (
              <>
                <ArchiveRestore size={14} style={{ marginRight: 8 }} /> Unarchive
              </>
            ) : (
              <>
                <Archive size={14} style={{ marginRight: 8 }} /> Archive
              </>
            )}
          </MenuItem>
        )}
        {isAdmin && can('delete', 'customers') && menuFor && (
          <MenuItem
            sx={{ color: 'error.main' }}
            onClick={async () => {
              const target = menuFor;
              setMenuAnchor(null);
              setMenuFor(null);
              try {
                await deleteApplication(target.id).unwrap();
                showToast(`Deleted ${target.app_no}`, 'success');
                refetch();
              } catch {
                showToast('Could not delete record', 'error');
              }
            }}
          >
            <Trash2 size={14} style={{ marginRight: 8 }} /> Delete
          </MenuItem>
        )}
      </Menu>

      <Dialog open={bulkCustomerStatusOpen} onClose={() => setBulkCustomerStatusOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 700, color: '#023020' }}>
          Change Customer Status
        </DialogTitle>
        <DialogContent sx={{ pt: 2 }}>
          <div style={{ fontSize: 13, color: '#44584C', marginBottom: 12, fontWeight: 600 }}>
            Change customer status for {selectedIds.size} customer{selectedIds.size !== 1 ? 's' : ''} to:
          </div>
          <Select
            fullWidth
            displayEmpty
            value={bulkCustomerStatusValue}
            onChange={(e) => setBulkCustomerStatusValue(e.target.value)}
            renderValue={(value) => {
              if (!value) return 'Select customer status';
              if (value === '__CLEAR__') return 'Clear Customer Status';
              return customerStatuses.find((cs) => cs.value === value)?.label ?? value;
            }}
          >
            <MenuItem value="">Select customer status</MenuItem>
            {customerStatuses.map((cs) => (
              <MenuItem key={cs.id} value={cs.value}>
                {cs.label}
              </MenuItem>
            ))}
            <MenuItem value="__CLEAR__" sx={{ color: 'text.secondary', fontStyle: 'italic' }}>
              Clear Customer Status
            </MenuItem>
          </Select>
        </DialogContent>
        <DialogActions sx={{ p: 2, gap: 1 }}>
          <Button
            variant="outlined"
            onClick={() => setBulkCustomerStatusOpen(false)}
            sx={{ textTransform: 'none', fontWeight: 600 }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            disabled={!bulkCustomerStatusValue || changingCustomerStatus}
            onClick={async () => {
              const ids = Array.from(selectedIds);
              if (ids.length === 0 || !bulkCustomerStatusValue) return;
              try {
                const nextCustomerStatus = bulkCustomerStatusValue === '__CLEAR__' ? null : bulkCustomerStatusValue;
                await bulkChangeCustomerStatus({ application_ids: ids, customer_status: nextCustomerStatus }).unwrap();
                showToast(`Updated customer status for ${ids.length} customer${ids.length !== 1 ? 's' : ''}`, 'success');
                setSelectedIds(new Set());
                setBulkCustomerStatusOpen(false);
                setBulkCustomerStatusValue('');
                refetch();
              } catch (err) {
                const errMsg = (err as { data?: { detail?: string } })?.data?.detail || 'Bulk operation failed';
                showToast(errMsg, 'error');
              }
            }}
            sx={{ textTransform: 'none', fontWeight: 600 }}
          >
            {changingCustomerStatus ? 'Processing...' : 'Confirm'}
          </Button>
        </DialogActions>
      </Dialog>
    </div>
  );
}
