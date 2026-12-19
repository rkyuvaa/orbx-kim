import { useMemo, useState, useEffect } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Menu,
  MenuItem,
  Paper,
  Popover,
  Select,
  TablePagination,
  TextField,
  InputAdornment,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  useMediaQuery,
} from '@mui/material';
import {
  Plus,
  Trash2,
  Edit,
  MoreVertical,
  ChevronLeft,
  ChevronRight,
  List,
  LayoutGrid,
  Calendar,
  Clock,
  Sparkles,
  CheckSquare,
  XCircle,
  Upload,
  Download,
  Archive,
  Search,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import UniversalImportModal, { type ERPFieldOption } from '@/components/ui/UniversalImportModal';
import { useTableSort } from '@/hooks/useTableSort';
import ErpSortHeaderCell from '@/components/ui/ErpSortHeaderCell';

import {
  useApplicationsQuery,
  useCreateApplicationMutation,
  useDeleteApplicationMutation,
  useUpdateApplicationMutation,
  useBulkAssignLeadsMutation,
  useBulkChangeStatusMutation,
  useBulkChangeCustomerStatusMutation,
  useBulkDeleteLeadsMutation,
  useLazyMatchingApplicationIdsQuery,
  useExportApplicationsMutation,
} from '@/api/applicationsApi';
import { useDashboardQuery } from '@/api/dashboardApi';
import {
  useDropdownOptionsQuery,
  useFinanceCompaniesQuery,
  useStagesByModuleQuery,
  useUsersQuery,
  useVehicleModelsQuery,
} from '@/api/mastersApi';
import EmptyState from '@/components/ui/EmptyState';
import NewApplicationDialog from '@/components/ui/NewApplicationDialog';
import Pipeline from '@/components/ui/Pipeline';
import { LoadingRows } from '@/components/ui/PageState';
import { formatAmount, formatDate, statusMeta } from '@/utils/format';
import { useToast } from '@/components/ui/ToastHost';
import { usePermission } from '@/context/AuthPermissionContext';
import type { ApplicationItem, ApplicationStatus, PipelineStage } from '@/types';

const CRM_TABLE_COLUMNS: { field?: string; label: string; sortable?: boolean; align?: 'left' | 'center' | 'right' }[] = [
  { field: 'customer_name', label: 'Customer', sortable: true },
  { field: 'customer_phone', label: 'Phone Number', sortable: true },
  { field: 'customer_status', label: 'Customer Status', sortable: true },
  { field: 'lead_source', label: 'Source', sortable: true },
  { field: 'assigned_to_name', label: 'Responsible', sortable: true },
  { field: 'stage_key', label: 'Stage', sortable: true },
  { field: 'created_at', label: 'Created on', sortable: true },
  { field: 'updated_at', label: 'Updated on', sortable: true },
  { field: 'aging', label: 'Aging', sortable: true },
  { label: 'Actions', sortable: false, align: 'left' },
];

export default function LeadsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const isOpportunityModule = location.pathname.startsWith('/opportunities');
  const detailPrefix = isOpportunityModule ? '/opportunities' : '/leads';
  const isOpportunityRoute = location.pathname === '/opportunities';
  const currentModule = isOpportunityRoute ? 'OPPORTUNITY' : 'LEAD';
  const tableColumns = CRM_TABLE_COLUMNS;
  const [searchParams] = useSearchParams();
  const searchQ = searchParams.get('q') ?? '';
  const [searchInput, setSearchInput] = useState(searchQ);

  useEffect(() => {
    setSearchInput(searchQ);
    setPage(0);
  }, [searchQ]);

  useEffect(() => {
    setPage(0);
    setSelectedStageKey(undefined);
    setSelectedIds(new Set());
  }, [location.pathname]);

  const isSmallMobile = useMediaQuery('(max-width:640px)');
  const [selectedStageKey, setSelectedStageKey] = useState<string | undefined>(undefined);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(20);
  const [viewMode, setViewMode] = useState<'list' | 'kanban'>('list');

  const [draggedAppId, setDraggedAppId] = useState<number | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkActionDialogOpen, setBulkActionDialogOpen] = useState(false);
  const [bulkActionType, setBulkActionType] = useState<'assign' | 'status' | 'customer_status' | 'delete' | null>(null);
  const [bulkAssigneeId, setBulkAssigneeId] = useState<number | null>(null);
  const [bulkStatusValue, setBulkStatusValue] = useState<string>('');
  const [bulkCustomerStatusValue, setBulkCustomerStatusValue] = useState<string>('');
  const [dateField, setDateField] = useState<'created_at' | 'updated_at'>('created_at');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [rangeAnchorEl, setRangeAnchorEl] = useState<null | HTMLElement>(null);
  const [draftDateField, setDraftDateField] = useState<'created_at' | 'updated_at'>('created_at');
  const [draftDateFrom, setDraftDateFrom] = useState<string>('');
  const [draftDateTo, setDraftDateTo] = useState<string>('');
  const [selectedAssignees, setSelectedAssignees] = useState<string[]>([]);
  const [selectedSources, setSelectedSources] = useState<string[]>([]);
  const [selectedStagesFilter, setSelectedStagesFilter] = useState<string[]>([]);
  const [selectedCustomerStatuses, setSelectedCustomerStatuses] = useState<string[]>([]);
  const [selectedFinanceCompanyId, setSelectedFinanceCompanyId] = useState<string>('');
  const [draftAssignees, setDraftAssignees] = useState<string[]>([]);
  const [draftSources, setDraftSources] = useState<string[]>([]);
  const [draftStagesFilter, setDraftStagesFilter] = useState<string[]>([]);
  const [draftCustomerStatuses, setDraftCustomerStatuses] = useState<string[]>([]);
  const [draftFinanceCompanyId, setDraftFinanceCompanyId] = useState<string>('');

  const hasDateFilter = Boolean(dateFrom || dateTo);
  const hasCustomFilter =
    hasDateFilter ||
    selectedAssignees.length > 0 ||
    selectedSources.length > 0 ||
    selectedStagesFilter.length > 0 ||
    selectedCustomerStatuses.length > 0 ||
    Boolean(isOpportunityRoute && selectedFinanceCompanyId);
  const dateFromIso = dateFrom ? new Date(`${dateFrom}T00:00:00`).toISOString() : undefined;
  const dateToIso = dateTo ? new Date(`${dateTo}T23:59:59.999`).toISOString() : undefined;

  const customFilterParams = {
    ...(hasDateFilter ? { date_field: dateField, date_from: dateFromIso, date_to: dateToIso } : {}),
    ...(selectedAssignees.length > 0 ? { assigned_to_ids: selectedAssignees.join(',') } : {}),
    ...(selectedSources.length > 0 ? { lead_sources: selectedSources.join(',') } : {}),
    ...(selectedStagesFilter.length > 0 ? { stage_keys: selectedStagesFilter.join(',') } : {}),
    ...(selectedCustomerStatuses.length > 0 ? { customer_statuses: selectedCustomerStatuses.join(',') } : {}),
    ...(isOpportunityRoute && selectedFinanceCompanyId
      ? { finance_company_id: Number(selectedFinanceCompanyId) }
      : {}),
  };

  const queryParams = {
    page: page + 1,
    page_size: rowsPerPage,
    q: searchQ || undefined,
    module: currentModule,
    stage_key: selectedStageKey || undefined,
    ...customFilterParams,
  };

  const { data, isFetching, isError, refetch } = useApplicationsQuery(queryParams);
  const { data: dashboard } = useDashboardQuery();
  const { data: moduleStages = [] } = useStagesByModuleQuery(currentModule);
  const { data: users = [] } = useUsersQuery();
  const { data: vehicleModels = [] } = useVehicleModelsQuery();
  const { data: financeCompanies = [] } = useFinanceCompaniesQuery();
  const { data: fuelTypes = [] } = useDropdownOptionsQuery('fuel_type');
  const { data: customerStatuses = [] } = useDropdownOptionsQuery('customer_status');
  const { data: leadSources = [] } = useDropdownOptionsQuery('lead_source');
  const { data: lostReasons = [] } = useDropdownOptionsQuery('lost_reason');
  const { data: cities = [] } = useDropdownOptionsQuery('city');
  const { data: states = [] } = useDropdownOptionsQuery('state');
  const [createOpen, setCreateOpen] = useState(false);
  const [createOppOpen, setCreateOppOpen] = useState(false);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [menuFor, setMenuFor] = useState<ApplicationItem | null>(null);
  const [menuAnchor, setMenuAnchor] = useState<null | HTMLElement>(null);
  const [createApplication] = useCreateApplicationMutation();
  const [deleteApplication] = useDeleteApplicationMutation();
  const [updateApplication] = useUpdateApplicationMutation();
  const [bulkAssignLeads, { isLoading: assigningLeads }] = useBulkAssignLeadsMutation();
  const [bulkChangeStatus, { isLoading: changingStatus }] = useBulkChangeStatusMutation();
  const [bulkChangeCustomerStatus, { isLoading: changingCustomerStatus }] = useBulkChangeCustomerStatusMutation();
  const [bulkDeleteLeads, { isLoading: deletingLeads }] = useBulkDeleteLeadsMutation();
  const [fetchMatchingIds, { isFetching: selectingAllMatching }] = useLazyMatchingApplicationIdsQuery();
  const [exportApplications, { isLoading: exportingSelected }] = useExportApplicationsMutation();
  const { showToast } = useToast();
  const { can, isAdmin } = usePermission();
  const currentResource = isOpportunityRoute ? 'opportunities' : 'leads';

  const isLeadStageKey = (key: string, status?: string | null) => {
    if (status === 'LEAD') return true;
    const k = key.toLowerCase();
    return ['new', 'contacted', 'interested', 'not-interested', 'not_interested', 'qualified', 'lead', 'leads'].includes(k);
  };

  const isAppInStage = (app: ApplicationItem, stage: PipelineStage, idx: number, isOpportunity: boolean) => {
    const appStatusUpper = app.status ? String(app.status).toUpperCase() : '';
    const appStageKeyLower = app.stage_key ? app.stage_key.toLowerCase().trim() : '';
    const stageKeyLower = stage.key ? stage.key.toLowerCase().trim() : '';
    const stageStatusUpper = stage.status ? String(stage.status).toUpperCase() : '';

    if (!isOpportunity && appStatusUpper !== 'LEAD' && !['new', 'contacted', 'interested', 'not_interested', 'not-interested', 'qualified', 'lead', 'leads'].includes(appStageKeyLower)) {
      return false;
    }
    if (isOpportunity && appStatusUpper === 'LEAD' && ['new', 'contacted', 'interested', 'not_interested', 'not-interested', 'qualified', 'lead', 'leads'].includes(appStageKeyLower)) {
      return false;
    }

    if (appStageKeyLower && appStageKeyLower === stageKeyLower) {
      return true;
    }

    const keyAliases: Record<string, string[]> = {
      new: ['new', 'lead', 'leads', 'all_leads', 'new_lead'],
      contacted: ['contacted', 'contact'],
      interested: ['interested'],
      not_interested: ['not_interested', 'not-interested', 'disqualified'],
      qualified: ['qualified'],

      new_opportunity: ['new_opportunity', 'new-opportunity', 'application', 'applications', 'all_opportunities'],
      document_upload: ['document_upload', 'doc_upload', 'upload_documents'],
      document_verification: ['document_verification', 'doc_verification', 'verification'],
      final_submission: ['final_submission', 'submission'],
      finance_approval: ['finance_approval', 'finance', 'query'],
      loan_sanctioned: ['loan_sanctioned', 'sanctioned', 'sanction'],
      disbursement: ['disbursement', 'disburse', 'delivery'],
      completed: ['completed', 'closed'],
    };

    const aliasesForStage = keyAliases[stageKeyLower] || [];
    if (appStageKeyLower && aliasesForStage.includes(appStageKeyLower)) {
      return true;
    }

    if (stageStatusUpper && stageStatusUpper !== 'APPLICATION' && stageStatusUpper !== 'LEAD') {
      if (appStatusUpper === stageStatusUpper) return true;
    }

    if (idx === 0 && !appStageKeyLower) {
      if (!isOpportunity && appStatusUpper === 'LEAD') {
        return true;
      }
      if (isOpportunity && appStatusUpper === 'APPLICATION') {
        return true;
      }
    }

    return false;
  };

  const pipelineStages: PipelineStage[] = useMemo(() => {
    let stagesForModule = moduleStages.filter((s) => {
      if (!s.enabled) return false;
      if (s.module) return s.module.toUpperCase() === currentModule;
      const isLead = isLeadStageKey(s.key, s.status);
      return currentModule === 'LEAD' ? isLead : !isLead;
    });

    if (stagesForModule.length === 0 && dashboard?.pipeline) {
      stagesForModule = dashboard.pipeline.filter((s) => {
        const isLead = isLeadStageKey(s.key, s.status);
        return currentModule === 'LEAD' ? isLead : !isLead;
      }) as any;
    }

    if (currentModule === 'OPPORTUNITY') {
      stagesForModule = stagesForModule.filter((s) => {
        const k = (s.key || '').toLowerCase().trim();
        const lbl = (s.label || '').toLowerCase().trim();
        const st = (s.status ? String(s.status) : '').toUpperCase().trim();
        return k !== 'leads' && k !== 'lead' && lbl !== 'leads' && st !== 'LEAD';
      });
    }

    return stagesForModule.map((s, idx) => {
      const keyLower = s.key?.toLowerCase().trim() || '';
      const statusLower = (s.status ? String(s.status) : '').toLowerCase().trim();

      let count = 0;
      if (data?.stage_counts && data.stage_counts[keyLower] !== undefined) {
        count = data.stage_counts[keyLower];
      } else if (
        data?.stage_counts &&
        statusLower &&
        !['application', 'lead'].includes(statusLower) &&
        data.stage_counts[statusLower] !== undefined
      ) {
        count = data.stage_counts[statusLower];
      } else {
        count = (data?.items ?? []).filter((app) => isAppInStage(app, s as any, idx, isOpportunityRoute)).length;
      }

      return {
        key: s.key,
        status: (s.status ?? (isOpportunityRoute ? 'APPLICATION' : 'LEAD')) as ApplicationStatus,
        label: s.label,
        tip: `${s.label} (${count})`,
        count,
        color: s.color,
      };
    });
  }, [moduleStages, dashboard?.pipeline, data?.stage_counts, data?.items, currentModule, isOpportunityRoute]);

  const kanbanColumns = useMemo(() => {
    return pipelineStages.map((col) => {
      const meta = statusMeta(col.status as ApplicationStatus);
      const color = col.color || meta.dot || '#16C47F';
      return {
        key: col.key,
        status: col.status as ApplicationStatus,
        label: col.label,
        color,
        bg: `${color}0A`,
        border: color,
        badgeBg: `${color}18`,
        badgeColor: color,
      };
    });
  }, [pipelineStages]);

  // Filter rows based on route, selected stage, and search query
  const allRows = data?.items ?? [];
  const rows = allRows.filter((app) => {
    const appStatusUpper = app.status ? String(app.status).toUpperCase() : '';
    if (!isOpportunityRoute && appStatusUpper !== 'LEAD') {
      return false;
    }
    if (isOpportunityRoute && appStatusUpper === 'LEAD') {
      return false;
    }

    if (selectedStageKey) {
      const selectedObj = pipelineStages.find((s) => s.key === selectedStageKey);
      const selectedIdx = pipelineStages.findIndex((s) => s.key === selectedStageKey);
      if (selectedObj && !isAppInStage(app, selectedObj, selectedIdx, isOpportunityRoute)) {
        return false;
      }
    }

    if (searchQ) {
      const terms = searchQ
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);
      if (terms.length > 0) {
        const matchesAny = terms.some((qLower) => {
          const matchNo = app.app_no?.toLowerCase().includes(qLower);
          const matchName = app.customer_name?.toLowerCase().includes(qLower);
          const matchPhone = app.customer_phone?.toLowerCase().includes(qLower);
          const matchVehicle = app.vehicle?.toLowerCase().includes(qLower);
          const matchStatus = app.status?.toLowerCase().includes(qLower);
          return Boolean(matchNo || matchName || matchPhone || matchVehicle || matchStatus);
        });
        if (!matchesAny) return false;
      }
    }

    return true;
  });

  const resolveDropdownLabel = (val: string | null | undefined, options: { value: string; label: string }[]) => {
    if (!val) return '';
    const norm = val.toLowerCase().trim();
    return options.find((o) => o.value.toLowerCase() === norm || o.label.toLowerCase() === norm)?.label || val;
  };

  const resolveStageLabel = (app: ApplicationItem) => {
    const key = (app.stage_key || '').toLowerCase().trim();
    const matched =
      pipelineStages.find((s) => s.key.toLowerCase().trim() === key) ||
      pipelineStages.find(
        (s) => s.status && app.status && String(s.status).toUpperCase() === String(app.status).toUpperCase(),
      );
    if (matched) return matched.label;
    return app.stage_key ? app.stage_key.replace(/[_-]+/g, ' ').toUpperCase() : app.status;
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
      stage_key: (app) => resolveStageLabel(app),
    },
  });

  const sortedRows = useMemo(() => sortData(rows), [rows, sortData]);

  const handleChangePage = (_event: unknown, newPage: number) => {
    setPage(newPage);
  };

  const handleChangeRowsPerPage = (event: React.ChangeEvent<HTMLInputElement>) => {
    setRowsPerPage(parseInt(event.target.value, 10));
    setPage(0);
  };

  const handleStageChange = async (app: ApplicationItem, newStageKey: string, newStatus?: ApplicationStatus) => {
    if (app.stage_key === newStageKey) return;
    try {
      const body: any = { stage_key: newStageKey };
      if (newStatus) body.status = newStatus;
      await updateApplication({ id: app.id, body }).unwrap();
      showToast(`Moved ${app.app_no} to ${newStageKey.toUpperCase()}`, 'success');
    } catch {
      showToast(`Failed to update stage for ${app.app_no}`, 'error');
    }
  };

  const handleDrop = (targetStageKey: string, targetStatus?: ApplicationStatus) => {
    if (!draggedAppId) return;
    const targetApp = rows.find((a) => a.id === draggedAppId);
    if (targetApp) {
      handleStageChange(targetApp, targetStageKey, targetStatus);
    }
    setDraggedAppId(null);
  };

  const totalMatchingCount = data?.total ?? rows.length;
  const totalPages = Math.max(1, Math.ceil(totalMatchingCount / rowsPerPage));

  useEffect(() => {
    if (data && page >= totalPages) {
      setPage(totalPages - 1);
    }
  }, [data, page, totalPages]);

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
        q: searchQ || undefined,
        module: currentModule,
        stage_key: selectedStageKey,
        ...customFilterParams,
      }).unwrap();
      setSelectedIds(new Set(res.ids));
    } catch {
      showToast('Could not select all matching records', 'error');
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
        'Area': app.area || '',
        'City': resolveDropdownLabel(app.city, cities) || '',
        'State': resolveDropdownLabel(app.state, states) || '',
        'Responsible': app.assigned_to_name || 'Unassigned',
        'Lost Reason': resolveDropdownLabel(app.lost_reason, lostReasons) || '',
        'Notes': app.notes || '',
        'Stage': resolveStageLabel(app),
        'Status': app.status,
        'Lead Score': app.lead_score ?? 0,
        'Vehicle Price': app.vehicle_price ?? '',
        'Down Payment': app.down_payment ?? '',
        'Loan Amount': app.amount ?? 0,
        'Finance Company': app.finance_company_name || '',
        'Created on': formatDate(app.created_at),
        'Updated on': formatDate(app.updated_at),
        'Aging': formatAgingDays(app.created_at),
      }));
      const worksheet = XLSX.utils.json_to_sheet(exportRows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, isOpportunityRoute ? 'Opportunities' : 'Leads');
      const today = new Date().toISOString().slice(0, 10);
      XLSX.writeFile(workbook, `${isOpportunityRoute ? 'opportunities' : 'leads'}_export_${today}.xlsx`);
      showToast(`Exported ${exportRows.length} selected record(s)`, 'success');
    } catch {
      showToast('Failed to export selected records', 'error');
    }
  };

  const handleSelectRow = (id: number) => {
    const newSelection = new Set(selectedIds);
    if (newSelection.has(id)) {
      newSelection.delete(id);
    } else {
      newSelection.add(id);
    }
    setSelectedIds(newSelection);
  };

  const handleBulkAction = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) {
      showToast('Please select at least one lead', 'warning');
      return;
    }

    try {
      if (bulkActionType === 'assign' && bulkAssigneeId) {
        await bulkAssignLeads({ application_ids: ids, assigned_to: bulkAssigneeId }).unwrap();
        showToast(`Assigned ${ids.length} leads`, 'success');
      } else if (bulkActionType === 'status' && bulkStatusValue) {
        await bulkChangeStatus({ application_ids: ids, status: bulkStatusValue }).unwrap();
        showToast(`Updated status for ${ids.length} leads`, 'success');
      } else if (bulkActionType === 'customer_status' && bulkCustomerStatusValue) {
        const nextCustomerStatus = bulkCustomerStatusValue === '__CLEAR__' ? null : bulkCustomerStatusValue;
        await bulkChangeCustomerStatus({ application_ids: ids, customer_status: nextCustomerStatus }).unwrap();
        showToast(`Updated customer status for ${ids.length} lead${ids.length !== 1 ? 's' : ''}`, 'success');
      } else if (bulkActionType === 'delete') {
        await bulkDeleteLeads({ application_ids: ids }).unwrap();
        showToast(`Deleted ${ids.length} leads`, 'success');
      }
      setSelectedIds(new Set());
      setBulkActionDialogOpen(false);
      setBulkActionType(null);
      setBulkCustomerStatusValue('');
      refetch();
    } catch (err) {
      const errMsg = (err as { data?: { detail?: string } })?.data?.detail || 'Bulk operation failed';
      showToast(errMsg, 'error');
    }
  };

  return (
    <div>
      {/* 1. Full-width Stage Pills row */}
      <div style={{ marginBottom: 12 }}>
        <Pipeline
          stages={pipelineStages}
          selectedStageKey={selectedStageKey}
          onStageClick={(stage) => {
            setSelectedStageKey((prev) => (prev === stage.key ? undefined : stage.key));
            setPage(0);
            setSelectedIds(new Set());
          }}
        />
      </div>

      {/* 2. Action row below stage pills */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10, width: '100%' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, flexWrap: 'wrap', minWidth: isSmallMobile ? '100%' : 260, width: isSmallMobile ? '100%' : undefined }}>
          <TextField
            size="small"
            placeholder={isOpportunityRoute ? "Search Opportunities (use , for multiple)..." : "Search Leads (use , for multiple)..."}
            value={searchInput}
            onChange={(e) => {
              const val = e.target.value;
              setSearchInput(val);
              setPage(0);
              const params = new URLSearchParams(searchParams);
              if (val.trim()) {
                params.set('q', val);
              } else {
                params.delete('q');
              }
              navigate(`${location.pathname}?${params.toString()}`, { replace: true });
            }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <Search size={16} color="#64748B" />
                </InputAdornment>
              ),
              endAdornment: searchInput ? (
                <InputAdornment position="end">
                  <IconButton
                    size="small"
                    onClick={() => {
                      setSearchInput('');
                      setPage(0);
                      const params = new URLSearchParams(searchParams);
                      params.delete('q');
                      navigate(`${location.pathname}?${params.toString()}`, { replace: true });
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

          {selectedIds.size > 0 && !isOpportunityRoute && (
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
                  sx={{ textTransform: 'none', fontWeight: 600, fontSize: 11, py: 0.35, px: 1.25, whiteSpace: 'nowrap' }}
                >
                  {selectingAllMatching ? 'Selecting...' : `Select all ${totalMatchingCount}`}
                </Button>
              )}
            </>
          )}
          {selectedStageKey && (
            <Chip
              label={`Filtered by: ${pipelineStages.find((s) => s.key === selectedStageKey)?.label ?? selectedStageKey}`}
              size="small"
              onDelete={() => {
                setSelectedStageKey(undefined);
                setPage(0);
                setSelectedIds(new Set());
              }}
              color="primary"
              variant="outlined"
              sx={{ fontSize: 11, fontWeight: 600, borderRadius: '6px' }}
            />
          )}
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
              setDraftStagesFilter(selectedStagesFilter);
              setDraftCustomerStatuses(selectedCustomerStatuses);
              setDraftFinanceCompanyId(selectedFinanceCompanyId);
              setRangeAnchorEl(e.currentTarget);
            }}
            sx={{
              textTransform: 'none',
              fontWeight: 600,
              fontSize: 12,
              height: 38,
              px: 1.75,
              flexShrink: 0,
              whiteSpace: 'nowrap',
              borderRadius: '8px',
            }}
          >
            Custom Filter
          </Button>
          {hasDateFilter && (
            <Chip
              label={`${dateField === 'updated_at' ? 'Last updated on' : 'Created on'}: ${dateFrom ? formatDate(dateFrom) : '...'} – ${dateTo ? formatDate(dateTo) : '...'}`}
              size="small"
              onDelete={() => {
                setDateFrom('');
                setDateTo('');
                setPage(0);
                setSelectedIds(new Set());
              }}
              color="primary"
              variant="outlined"
              sx={{ fontSize: 11, fontWeight: 600, borderRadius: '6px' }}
            />
          )}
          {selectedAssignees.length > 0 && (
            <Chip
              label={`Responsible: ${selectedAssignees.length} selected`}
              size="small"
              onDelete={() => {
                setSelectedAssignees([]);
                setPage(0);
                setSelectedIds(new Set());
              }}
              color="primary"
              variant="outlined"
              sx={{ fontSize: 11, fontWeight: 600, borderRadius: '6px' }}
            />
          )}
          {selectedSources.length > 0 && (
            <Chip
              label={`Source: ${selectedSources.length} selected`}
              size="small"
              onDelete={() => {
                setSelectedSources([]);
                setPage(0);
                setSelectedIds(new Set());
              }}
              color="primary"
              variant="outlined"
              sx={{ fontSize: 11, fontWeight: 600, borderRadius: '6px' }}
            />
          )}
          {selectedStagesFilter.length > 0 && (
            <Chip
              label={`Stage: ${selectedStagesFilter.length} selected`}
              size="small"
              onDelete={() => {
                setSelectedStagesFilter([]);
                setPage(0);
                setSelectedIds(new Set());
              }}
              color="primary"
              variant="outlined"
              sx={{ fontSize: 11, fontWeight: 600, borderRadius: '6px' }}
            />
          )}
          {selectedCustomerStatuses.length > 0 && (
            <Chip
              label={`Customer Status: ${selectedCustomerStatuses.length} selected`}
              size="small"
              onDelete={() => {
                setSelectedCustomerStatuses([]);
                setPage(0);
                setSelectedIds(new Set());
              }}
              color="primary"
              variant="outlined"
              sx={{ fontSize: 11, fontWeight: 600, borderRadius: '6px' }}
            />
          )}
          {isOpportunityRoute && selectedFinanceCompanyId && (
            <Chip
              label={`Financier: ${
                financeCompanies.find((fc) => String(fc.id) === selectedFinanceCompanyId)?.name ||
                selectedFinanceCompanyId
              }`}
              size="small"
              onDelete={() => {
                setSelectedFinanceCompanyId('');
                setPage(0);
                setSelectedIds(new Set());
              }}
              color="primary"
              variant="outlined"
              sx={{ fontSize: 11, fontWeight: 600, borderRadius: '6px' }}
            />
          )}
          <Popover
            open={Boolean(rangeAnchorEl)}
            anchorEl={rangeAnchorEl}
            onClose={() => setRangeAnchorEl(null)}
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
                    return vals
                      .map((v) => (v === 'unassigned' ? 'Unassigned' : users.find((u) => String(u.id) === v)?.full_name || v))
                      .join(', ');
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
                label="Stage"
                value={draftStagesFilter}
                SelectProps={{
                  multiple: true,
                  onChange: (e) => setDraftStagesFilter(typeof e.target.value === 'string' ? e.target.value.split(',') : (e.target.value as string[])),
                  renderValue: (selected) => {
                    const vals = selected as string[];
                    if (vals.length === 0) return 'All';
                    return vals.map((v) => pipelineStages.find((s) => s.key === v)?.label || v).join(', ');
                  },
                }}
              >
                {pipelineStages.map((stg) => (
                  <MenuItem key={stg.key} value={stg.key}>
                    <Checkbox size="small" checked={draftStagesFilter.includes(stg.key)} />
                    {stg.label}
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
              {isOpportunityRoute && (
                <TextField
                  select
                  fullWidth
                  size="small"
                  label="Financier"
                  value={draftFinanceCompanyId}
                  onChange={(e) => setDraftFinanceCompanyId(e.target.value)}
                >
                  <MenuItem value="">All Financiers</MenuItem>
                  {financeCompanies.map((fc) => (
                    <MenuItem key={fc.id} value={String(fc.id)}>
                      {fc.name}
                    </MenuItem>
                  ))}
                </TextField>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 4 }}>
                <Button
                  size="small"
                  onClick={() => {
                    setDraftDateField('created_at');
                    setDraftDateFrom('');
                    setDraftDateTo('');
                    setDraftAssignees([]);
                    setDraftSources([]);
                    setDraftStagesFilter([]);
                    setDraftCustomerStatuses([]);
                    setDraftFinanceCompanyId('');
                    setDateField('created_at');
                    setDateFrom('');
                    setDateTo('');
                    setSelectedAssignees([]);
                    setSelectedSources([]);
                    setSelectedStagesFilter([]);
                    setSelectedCustomerStatuses([]);
                    setSelectedFinanceCompanyId('');
                    setPage(0);
                    setSelectedIds(new Set());
                    setRangeAnchorEl(null);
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
                    setSelectedStagesFilter(draftStagesFilter);
                    setSelectedCustomerStatuses(draftCustomerStatuses);
                    setSelectedFinanceCompanyId(draftFinanceCompanyId);
                    setPage(0);
                    setSelectedIds(new Set());
                    setRangeAnchorEl(null);
                  }}
                  sx={{ textTransform: 'none', fontWeight: 600 }}
                >
                  Apply
                </Button>
              </div>
            </div>
          </Popover>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {selectedIds.size > 0 && !isOpportunityRoute && (
            <>
              {can('edit', currentResource) && (
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<Edit size={14} />}
                  onClick={() => {
                    setBulkActionType('assign');
                    setBulkActionDialogOpen(true);
                  }}
                  sx={{ textTransform: 'none', fontWeight: 600 }}
                >
                  Assign
                </Button>
              )}
              {can('edit', currentResource) && (
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() => {
                    setBulkActionType('status');
                    setBulkActionDialogOpen(true);
                  }}
                  sx={{ textTransform: 'none', fontWeight: 600 }}
                >
                  Change Status
                </Button>
              )}
              {can('edit', currentResource) && (
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() => {
                    setBulkActionType('customer_status');
                    setBulkCustomerStatusValue('');
                    setBulkActionDialogOpen(true);
                  }}
                  sx={{ textTransform: 'none', fontWeight: 600 }}
                >
                  Customer Status
                </Button>
              )}
              {can('export', currentResource) && (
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
              {isAdmin && can('delete', currentResource) && (
                <Button
                  size="small"
                  variant="outlined"
                  color="error"
                  startIcon={<Trash2 size={14} />}
                  onClick={() => {
                    setBulkActionType('delete');
                    setBulkActionDialogOpen(true);
                  }}
                  sx={{ textTransform: 'none', fontWeight: 600 }}
                >
                  Delete
                </Button>
              )}
            </>
          )}

          {/* View Switcher: List vs Kanban */}
          <ToggleButtonGroup
            value={viewMode}
            exclusive
            onChange={(_e, val) => val && setViewMode(val)}
            size="small"
            sx={{
              background: '#F0F4EE',
              borderRadius: '10px',
              p: '2px',
              border: '1px solid #E4EBE1',
              '& .MuiToggleButton-root': {
                border: 'none',
                borderRadius: '8px',
                px: 1.5,
                py: 0.5,
                fontSize: 12,
                fontWeight: 600,
                color: '#526658',
                textTransform: 'none',
                gap: '6px',
                '&.Mui-selected': {
                  background: '#FFFFFF',
                  color: '#16C47F',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
                },
              },
            }}
          >
            <ToggleButton value="list">
              <List size={15} />
              List
            </ToggleButton>
            <ToggleButton value="kanban">
              <LayoutGrid size={15} />
              Kanban
            </ToggleButton>
          </ToggleButtonGroup>

          {!isSmallMobile && can('import', currentResource) && (
            <Button
              variant="outlined"
              startIcon={<Upload size={16} />}
              onClick={() => setImportDialogOpen(true)}
              sx={{ height: 38, borderRadius: '10px', px: 2, borderColor: '#cbd5e1', color: '#334155', textTransform: 'none', fontWeight: 600 }}
            >
              Import
            </Button>
          )}

          {can('create', 'leads') && (
            <Button
              variant="contained"
              startIcon={<Plus size={16} />}
              onClick={() => setCreateOpen(true)}
              sx={{ height: 38, borderRadius: '10px', px: 2.5 }}
            >
              New Lead
            </Button>
          )}

          {can('create', 'opportunities') && (
            <Button
              variant="outlined"
              startIcon={<Sparkles size={16} />}
              onClick={() => setCreateOppOpen(true)}
              sx={{
                height: 38,
                borderRadius: '10px',
                px: 2,
                borderColor: '#2563EB',
                color: '#2563EB',
                fontWeight: 600,
                '&:hover': {
                  borderColor: '#1D4ED8',
                  background: 'rgba(37, 99, 235, 0.04)',
                },
              }}
            >
              + Opportunity
            </Button>
          )}
        </div>
      </div>

      {viewMode === 'list' ? (
        <Paper sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '14px', overflow: 'hidden' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 16px', borderBottom: '1px solid var(--border)' }}>
            <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>
              {isOpportunityRoute ? 'All Opportunities' : location.pathname === '/activities' ? 'All Activities' : 'All Leads'} ({totalMatchingCount})
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <IconButton
                size="small"
                aria-label="Previous page"
                onClick={() => handleChangePage(null, Math.max(0, page - 1))}
                disabled={page === 0}
                sx={{ color: page === 0 ? 'var(--text-muted)' : 'text.primary' }}
              >
                <ChevronLeft size={18} />
              </IconButton>
              <span style={{ fontSize: 12, color: 'var(--text-muted)', minWidth: 60, textAlign: 'center' }}>
                Page {page + 1} of {totalPages}
              </span>
              <IconButton
                size="small"
                aria-label="Next page"
                onClick={() => handleChangePage(null, Math.min(totalPages - 1, page + 1))}
                disabled={page >= totalPages - 1}
                sx={{ color: page >= totalPages - 1 ? 'var(--text-muted)' : 'text.primary' }}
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
                <Button variant="outlined" onClick={refetch}>
                  {isOpportunityRoute ? 'Retry loading opportunities' : 'Retry loading leads'}
                </Button>
              </div>
            ) : rows.length === 0 ? (
              <EmptyState
                title={isOpportunityRoute ? 'No opportunities found' : 'No leads found'}
                hint={
                  searchQ
                    ? `No results for "${searchQ}".`
                    : isOpportunityRoute
                    ? 'Opportunities will appear here as they are created or converted.'
                    : 'Leads will appear here as they are captured.'
                }
              />
            ) : (
              <>
                <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 960 }}>
                  <thead>
                    <tr>
                      {!isOpportunityRoute && (
                        <th
                          style={{
                            background: 'var(--primary-lighter)',
                            fontSize: 10,
                            fontWeight: 700,
                            color: 'var(--text-muted)',
                            textTransform: 'uppercase',
                            letterSpacing: 0.6,
                            textAlign: 'center',
                            padding: '10px 8px',
                            borderBottom: '1px solid var(--border)',
                            whiteSpace: 'nowrap',
                            width: '40px',
                          }}
                        >
                          <Checkbox
                            size="small"
                            checked={selectedIds.size === rows.length && rows.length > 0}
                            indeterminate={selectedIds.size > 0 && selectedIds.size < rows.length}
                            onChange={handleSelectAll}
                          />
                        </th>
                      )}
                      {tableColumns.map((col) => (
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
                    {sortedRows.map((app) => (
                      <tr
                        key={app.id}
                        onClick={() => navigate(`${detailPrefix}/${app.id}`)}
                        style={{ cursor: 'pointer', transition: 'background 0.15s ease' }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--primary-light)')}
                        onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                      >
                        {!isOpportunityRoute && (
                          <td
                            onClick={(e) => e.stopPropagation()}
                            style={{ padding: '11px 8px', borderBottom: '1px solid var(--border)', textAlign: 'center' }}
                          >
                            <Checkbox
                              size="small"
                              checked={selectedIds.has(app.id)}
                              onClick={(e) => e.stopPropagation()}
                              onChange={() => handleSelectRow(app.id)}
                            />
                          </td>
                        )}
                        <td style={{ padding: '11px 16px', borderBottom: '1px solid var(--border)', fontWeight: 600, color: 'var(--text)', fontSize: 13 }}>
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
                              display: 'inline-block',
                              padding: '3px 10px',
                              borderRadius: 999,
                              fontSize: 11,
                              fontWeight: 700,
                              background: '#F0F4EE',
                              color: '#04552B',
                              border: '1px solid #D8E2D5',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {resolveStageLabel(app)}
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
                            aria-label={`More actions for ${app.app_no}`}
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
                    ))}
                  </tbody>
                </table>
                <TablePagination
                  rowsPerPageOptions={[10, 20, 50]}
                  component="div"
                  count={data?.total ?? 0}
                  rowsPerPage={rowsPerPage}
                  page={page}
                  onPageChange={handleChangePage}
                  onRowsPerPageChange={handleChangeRowsPerPage}
                  labelDisplayedRows={({ from, to, count }) => `${from}–${to} of ${count}`}
                  labelRowsPerPage="Rows per page:"
                  SelectProps={{ size: 'small' }}
                />
              </>
            )}
          </div>
        </Paper>
      ) : (
        /* KANBAN VIEW */
        <div className="table-scroll-wrap scroll-touch" style={{ overflowX: 'auto', width: '100%', paddingBottom: 16 }}>
          {isFetching && !data ? (
            <LoadingRows rows={4} />
          ) : isError ? (
            <div style={{ padding: 24, textAlign: 'center' }}>
              <Button variant="outlined" onClick={refetch}>
                {isOpportunityRoute ? 'Retry loading opportunities' : 'Retry loading leads'}
              </Button>
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                gap: 14,
                minWidth: 'max-content',
                alignItems: 'flex-start',
                padding: '4px 2px',
              }}
            >
              {kanbanColumns.map((col) => {
                const colApps = rows.filter((app) => {
                  const colIdx = pipelineStages.findIndex((s) => s.key === col.key);
                  const stageObj = pipelineStages.find((s) => s.key === col.key);
                  return isAppInStage(app, (stageObj || col) as any, colIdx >= 0 ? colIdx : 0, isOpportunityRoute);
                });

                return (
                  <div
                    key={col.key}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => handleDrop(col.key, col.status)}
                    style={{
                      width: 280,
                      flexShrink: 0,
                      background: col.bg,
                      borderRadius: 14,
                      border: '1px solid #E4EBE1',
                      borderTop: `4px solid ${col.border}`,
                      display: 'flex',
                      flexDirection: 'column',
                      maxHeight: 'calc(100dvh - 220px)',
                      minHeight: 460,
                      WebkitOverflowScrolling: 'touch',
                      boxShadow: '0 2px 6px rgba(0,0,0,0.02)',
                    }}
                  >
                    {/* Column Header */}
                    <div
                      style={{
                        padding: '12px 14px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        borderBottom: '1px solid rgba(0,0,0,0.06)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            background: col.color,
                          }}
                        />
                        <span style={{ fontWeight: 700, fontSize: 13, color: '#16231B' }}>{col.label}</span>
                      </div>
                      <span
                        style={{
                          background: col.badgeBg,
                          color: col.badgeColor,
                          fontSize: 11,
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 12,
                        }}
                      >
                        {colApps.length}
                      </span>
                    </div>

                    {/* Column Body / Cards List */}
                    <div
                      className="scroll-touch"
                      style={{
                        padding: 10,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                        overflowY: 'auto',
                        flex: 1,
                      }}
                    >
                      {colApps.length === 0 ? (
                        <div
                          style={{
                            padding: '30px 10px',
                            textAlign: 'center',
                            color: '#9BA99F',
                            fontSize: 12,
                            border: '1px dashed #D5E0D2',
                            borderRadius: 10,
                            margin: '8px 0',
                          }}
                        >
                          {isOpportunityRoute ? `No opportunities in ${col.label}` : `No leads in ${col.label}`}
                        </div>
                      ) : (
                        colApps.map((app) => (
                          <Paper
                            key={app.id}
                            draggable
                            onDragStart={() => setDraggedAppId(app.id)}
                            onClick={() => navigate(`${detailPrefix}/${app.id}`)}
                            sx={{
                              p: 1.5,
                              borderRadius: '12px',
                              border: '1px solid #E2E8E0',
                              cursor: 'grab',
                              transition: 'all 0.2s ease',
                              background: '#FFFFFF',
                              '&:hover': {
                                boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
                                transform: 'translateY(-2px)',
                                borderColor: col.border,
                              },
                            }}
                          >
                            {/* Card Top: App ID & Aging */}
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                              <span style={{ fontWeight: 700, fontSize: 12.5, color: '#16C47F' }}>
                                {isOpportunityRoute ? app.app_no : (app.vehicle || 'Lead')}
                              </span>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                <Tooltip title="Aging duration">
                                  <span
                                    style={{
                                      fontSize: 10.5,
                                      fontWeight: 600,
                                      color: '#526658',
                                      background: '#F0F4EE',
                                      padding: '1px 6px',
                                      borderRadius: 4,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 3,
                                    }}
                                  >
                                    <Clock size={10} />
                                    {app.aging_label}
                                  </span>
                                </Tooltip>
                                <IconButton
                                  size="small"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setMenuFor(app);
                                    setMenuAnchor(e.currentTarget);
                                  }}
                                  sx={{ p: 0.3 }}
                                >
                                  <MoreVertical size={14} color="#7A8B80" />
                                </IconButton>
                              </div>
                            </div>

                            {/* Customer info */}
                            <div style={{ marginBottom: 8 }}>
                              <div style={{ fontWeight: 600, fontSize: 13, color: '#16231B', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {app.customer_name}
                              </div>
                              <div style={{ fontSize: 11, color: '#7A8B80' }}>{app.customer_phone}</div>
                            </div>

                            {/* Vehicle & Amount */}
                            <div
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                background: '#F7F9F6',
                                padding: '6px 8px',
                                borderRadius: 8,
                                marginBottom: 8,
                                fontSize: 11.5,
                              }}
                            >
                              <span style={{ color: '#44584C', fontWeight: 500 }}>{app.vehicle}</span>
                              <span style={{ fontWeight: 700, color: '#16231B' }}>{formatAmount(app.amount)}</span>
                            </div>

                            {/* Created & Updated dates */}
                            <div
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                fontSize: 10.5,
                                color: '#7A8B80',
                                paddingTop: '4px',
                                borderTop: '1px dashed #EAF0E9',
                              }}
                            >
                              <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                                <Calendar size={10} /> Created: {formatDate(app.created_at)}
                              </span>
                              <span>Updated: {formatDate(app.updated_at)}</span>
                            </div>
                          </Paper>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Quick menu for delete / edit / convert */}
      <Menu
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor)}
        onClose={() => {
          setMenuAnchor(null);
          setMenuFor(null);
        }}
      >
        {isAdmin && can('delete', currentResource) && (
          <MenuItem
            onClick={async () => {
              if (!menuFor) return;
              try {
                await deleteApplication(menuFor.id).unwrap();
                showToast(`Lead ${menuFor.app_no} deleted`, 'success');
              } catch {
                showToast('Could not delete the lead', 'error');
              }
              setMenuAnchor(null);
              setMenuFor(null);
            }}
            sx={{ color: '#DC2626' }}
          >
            <Trash2 size={15} style={{ marginRight: 9 }} /> Delete
          </MenuItem>
        )}
        {can('edit', currentResource) && (
          <MenuItem
            onClick={() => {
              if (menuFor) {
                navigate(`${detailPrefix}/${menuFor.id}`);
              }
              setMenuAnchor(null);
              setMenuFor(null);
            }}
            sx={{ color: '#1976D2' }}
          >
            <Edit size={15} style={{ marginRight: 9 }} /> Edit
          </MenuItem>
        )}
        {can('edit', currentResource) && (
          <MenuItem
            onClick={async () => {
              if (!menuFor) return;
              const target = menuFor;
              setMenuAnchor(null);
              setMenuFor(null);
              try {
                await updateApplication({ id: target.id, body: { is_archived: true } }).unwrap();
                showToast(`${target.app_no} archived`, 'success');
                refetch();
              } catch {
                showToast('Could not archive record', 'error');
              }
            }}
            sx={{ color: '#475569' }}
          >
            <Archive size={15} style={{ marginRight: 9 }} /> Archive
          </MenuItem>
        )}
      </Menu>

      <NewApplicationDialog title="New Lead" open={createOpen} onClose={() => setCreateOpen(false)} />
      <NewApplicationDialog
        title="New Opportunity"
        submitLabel="Create Opportunity"
        initialStatus="APPLICATION"
        open={createOppOpen}
        onClose={() => setCreateOppOpen(false)}
      />

      {/* Bulk Action Dialog */}
      <Dialog open={bulkActionDialogOpen} onClose={() => setBulkActionDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 700, color: '#023020' }}>
          {bulkActionType === 'assign' && 'Assign Leads'}
          {bulkActionType === 'status' && 'Change Lead Status'}
          {bulkActionType === 'customer_status' && 'Change Customer Status'}
          {bulkActionType === 'delete' && 'Delete Leads'}
        </DialogTitle>
        <DialogContent sx={{ pt: 2 }}>
          {bulkActionType === 'assign' && (
            <div>
              <div style={{ fontSize: 13, color: '#44584C', marginBottom: 12, fontWeight: 600 }}>
                Assign {selectedIds.size} lead{selectedIds.size !== 1 ? 's' : ''} to:
              </div>
              <Select
                fullWidth
                displayEmpty
                value={bulkAssigneeId || ''}
                onChange={(e) => setBulkAssigneeId(Number(e.target.value))}
                renderValue={(value) => (value ? users.find((u) => u.id === value)?.full_name ?? 'Select user' : 'Select user')}
              >
                <MenuItem value="">Select user</MenuItem>
                {users.map((u) => (
                  <MenuItem key={u.id} value={u.id}>
                    {u.full_name}
                  </MenuItem>
                ))}
              </Select>
            </div>
          )}
          {bulkActionType === 'status' && (
            <div>
              <div style={{ fontSize: 13, color: '#44584C', marginBottom: 12, fontWeight: 600 }}>
                Change status for {selectedIds.size} lead{selectedIds.size !== 1 ? 's' : ''} to:
              </div>
              <Select
                fullWidth
                displayEmpty
                value={bulkStatusValue}
                onChange={(e) => setBulkStatusValue(e.target.value)}
                renderValue={(value) => (value ? value : 'Select status')}
              >
                <MenuItem value="">Select status</MenuItem>
                <MenuItem value="LEAD">Lead</MenuItem>
                <MenuItem value="APPLICATION">Application</MenuItem>
                <MenuItem value="VERIFICATION">Verification</MenuItem>
                <MenuItem value="FINANCE">Finance</MenuItem>
                <MenuItem value="REJECTED">Rejected</MenuItem>
              </Select>
            </div>
          )}
          {bulkActionType === 'customer_status' && (
            <div>
              <div style={{ fontSize: 13, color: '#44584C', marginBottom: 12, fontWeight: 600 }}>
                Change customer status for {selectedIds.size} lead{selectedIds.size !== 1 ? 's' : ''} to:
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
            </div>
          )}
          {bulkActionType === 'delete' && (
            <div style={{ padding: '12px', background: '#FEF2F2', borderRadius: 8, border: '1px solid #FCE4EC' }}>
              <div style={{ fontSize: 13, color: '#C62828', fontWeight: 700, marginBottom: 8 }}>
                ⚠️ Warning
              </div>
              <div style={{ fontSize: 12, color: '#D32F2F' }}>
                This will permanently delete {selectedIds.size} lead{selectedIds.size !== 1 ? 's' : ''}. This action cannot be undone.
              </div>
            </div>
          )}
        </DialogContent>
        <DialogActions sx={{ p: 2, gap: 1 }}>
          <Button
            variant="outlined"
            onClick={() => setBulkActionDialogOpen(false)}
            sx={{ textTransform: 'none', fontWeight: 600 }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            color={bulkActionType === 'delete' ? 'error' : 'primary'}
            onClick={handleBulkAction}
            disabled={
              (bulkActionType === 'assign' && !bulkAssigneeId) ||
              (bulkActionType === 'status' && !bulkStatusValue) ||
              (bulkActionType === 'customer_status' && !bulkCustomerStatusValue) ||
              assigningLeads ||
              changingStatus ||
              changingCustomerStatus ||
              deletingLeads
            }
            sx={{ textTransform: 'none', fontWeight: 600 }}
          >
            {assigningLeads || changingStatus || changingCustomerStatus || deletingLeads ? 'Processing...' : 'Confirm'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Universal Import Modal */}
      <UniversalImportModal
        open={importDialogOpen}
        onClose={() => setImportDialogOpen(false)}
        title={isOpportunityRoute ? 'Import Opportunities' : 'Import Leads'}
        entityName={isOpportunityRoute ? 'Opportunities' : 'Leads'}
        erpFields={(() => {
          const baseFields: ERPFieldOption[] = [
            { key: 'customer_name', label: 'Customer Name', required: true },
            { key: 'customer_phone', label: 'Phone Number', required: true },
            { key: 'vehicle_number', label: 'Vehicle Number' },
            { key: 'vehicle', label: 'Customer Vehicle Model' },
            { key: 'vehicle_year', label: 'Vehicle Year' },
            { key: 'fuel_type', label: 'Fuel Type' },
            { key: 'customer_status', label: 'Customer Status' },
            { key: 'lead_source', label: 'Source' },
            { key: 'coupon_code', label: 'Coupon Code' },
            { key: 'area', label: 'Area' },
            { key: 'city', label: 'City' },
            { key: 'state', label: 'State' },
            { key: 'assigned_to', label: 'Responsible' },
            { key: 'lost_reason', label: 'Lost Reason' },
            { key: 'lost_remarks', label: 'Lost Remarks' },
            { key: 'user_log', label: 'Change Log' },
            { key: 'notes', label: 'Notes' },
            { key: 'stage_key', label: 'Stage' },
          ];
          if (isOpportunityRoute) {
            baseFields.push(
              { key: 'status', label: 'Status' },
              { key: 'vehicle_price', label: 'Vehicle Price' },
              { key: 'down_payment', label: 'Down Payment' },
              { key: 'amount', label: 'Loan Amount' },
              { key: 'finance_company_id', label: 'Finance Company' },
            );
          }
          return baseFields;
        })()}
        onImport={async (mappedRows) => {
          const resolveOption = (raw: string | undefined, options: { value: string; label: string }[]) => {
            const trimmed = raw?.trim();
            if (!trimmed) return null;
            const norm = trimmed.toLowerCase();
            const match = options.find((o) => o.value.toLowerCase() === norm || o.label.toLowerCase() === norm);
            return match ? match.value : trimmed;
          };
          const parseNum = (raw: string | undefined): number | undefined => {
            if (!raw?.trim()) return undefined;
            const num = Number(raw.replace(/[^0-9.-]/g, ''));
            return Number.isFinite(num) && num >= 0 ? num : undefined;
          };

          const validStatuses: ApplicationStatus[] = [
            'LEAD', 'APPLICATION', 'VERIFICATION', 'FINANCE', 'QUERY',
            'SANCTIONED', 'DELIVERY', 'DISBURSEMENT', 'COMPLETED', 'REJECTED',
          ];

          let successCount = 0;
          let duplicateCount = 0;
          let failedCount = 0;

          for (const row of mappedRows) {
            const customerName = row.customer_name?.trim() || '';
            const customerPhone = row.customer_phone?.trim() || '';
            if (!customerName && !customerPhone) continue;
            if (customerName.length < 2 || customerPhone.length < 8) {
              failedCount += 1;
              continue;
            }

            const vehicleRaw = row.vehicle?.trim() || '';
            const matchedModel = vehicleRaw
              ? vehicleModels.find((m) => m.name.toLowerCase() === vehicleRaw.toLowerCase() || String(m.id) === vehicleRaw)
              : undefined;

            const respRaw = row.assigned_to?.trim() || '';
            const matchedUser = respRaw
              ? users.find(
                  (u) =>
                    u.full_name.toLowerCase() === respRaw.toLowerCase() ||
                    u.email.toLowerCase() === respRaw.toLowerCase() ||
                    String(u.id) === respRaw,
                )
              : undefined;

            const finRaw = row.finance_company_id?.trim() || '';
            const matchedCompany = finRaw
              ? financeCompanies.find((c) => c.name.toLowerCase() === finRaw.toLowerCase() || String(c.id) === finRaw)
              : undefined;

            const stageRaw = row.stage_key?.trim() || '';
            const matchedStage = stageRaw
              ? moduleStages.find((s) => s.key.toLowerCase() === stageRaw.toLowerCase() || s.label.toLowerCase() === stageRaw.toLowerCase())
              : undefined;

            const resolvedStageKeyRaw =
              matchedStage?.key ?? (stageRaw ? stageRaw.toLowerCase() : isOpportunityRoute ? 'applications' : 'new');
            const resolvedLostReason = resolveOption(row.lost_reason, lostReasons);
            const isLostImport =
              resolvedStageKeyRaw.toLowerCase() === 'lost' ||
              resolvedStageKeyRaw.toLowerCase() === 'rejected';

            const rawStatus = row.status?.trim().toUpperCase() as ApplicationStatus | undefined;
            const resolvedStatus: ApplicationStatus =
              rawStatus && validStatuses.includes(rawStatus)
                ? rawStatus
                : isLostImport
                ? 'REJECTED'
                : isOpportunityRoute
                ? 'APPLICATION'
                : 'LEAD';
            const resolvedStageKey = isLostImport ? 'lost' : resolvedStageKeyRaw;

            try {
              await createApplication({
                customer_name: customerName,
                customer_phone: customerPhone,
                vehicle: matchedModel?.name ?? vehicleRaw,
                vehicle_model_id: matchedModel?.id ?? null,
                vehicle_number: row.vehicle_number?.trim() || null,
                vehicle_year: row.vehicle_year?.trim() || null,
                fuel_type: resolveOption(row.fuel_type, fuelTypes),
                customer_status: resolveOption(row.customer_status, customerStatuses),
                lead_source: resolveOption(row.lead_source, leadSources),
                coupon_code: row.coupon_code?.trim() || null,
                area: row.area?.trim() || null,
                city: resolveOption(row.city, cities),
                state: resolveOption(row.state, states),
                assigned_to: matchedUser?.id ?? null,
                lost_reason: resolvedLostReason,
                lost_remarks: row.lost_remarks?.trim() || null,
                user_log: row.user_log?.trim() || null,
                notes: row.notes?.trim() || null,
                stage_key: resolvedStageKey,
                status: resolvedStatus,
                vehicle_price: parseNum(row.vehicle_price),
                down_payment: parseNum(row.down_payment),
                amount: parseNum(row.amount) ?? 0,
                finance_company_id: matchedCompany?.id ?? null,
              }).unwrap();
              successCount += 1;
            } catch (err: any) {
              if (err?.status === 409) {
                duplicateCount += 1;
              } else {
                failedCount += 1;
              }
            }
          }

          refetch();
          if (successCount === 0 && failedCount > 0 && duplicateCount === 0) {
            throw new Error(`Could not import records (${failedCount} invalid or failed rows)`);
          }
          if (duplicateCount > 0) {
            showToast(`${duplicateCount} duplicate mobile number(s) skipped`, 'info');
          }
          if (failedCount > 0) {
            showToast(`${failedCount} row(s) skipped due to validation errors`, 'error');
          }
          return successCount;
        }}
      />
    </div>
  );
}
