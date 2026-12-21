import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Box,
  Typography,
  Paper,
  Button,
  TextField,
  InputAdornment,
  Chip,
  IconButton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Grid,
  Tooltip,
  Drawer,
  Divider,
  Menu,
  Autocomplete,
} from '@mui/material';
import {
  ClipboardList,
  Package,
  Laptop,
  Plus,
  Search,
  Trash2,
  Edit3,
  Eye,
  CheckCircle2,
  Clock,
  AlertTriangle,
  XCircle,
  DollarSign,
  X,
  MoreVertical,
  Paperclip,
  Calendar,
  Printer,
  Truck,
} from 'lucide-react';
import { useTableSort } from '../hooks/useTableSort';
import ErpSortHeaderCell from '../components/ui/ErpSortHeaderCell';
import { useToast } from '@/components/ui/ToastHost';
import { formatDate } from '@/utils/format';
import { useAppDispatch, useAppSelector } from '../app/hooks';
import { RequirementItem, MaterialRequisitionItem, AttachmentFile } from '@/types/requirements';
import ITRequirementFormModal from '@/components/requirements/ITRequirementFormModal';
import ITRequirementDetailDrawer from '@/components/requirements/ITRequirementDetailDrawer';
import { printRequirement } from '@/components/print';
import { usePermission } from '@/context/AuthPermissionContext';
// Removed useDatabaseStoredState - using local state + server submit only
import {
  useGenerateDocumentNumberMutation,
  usePreviewCurrentDocumentNumberMutation,
} from '@/api/documentNumberingApi';
import { useDropdownOptionsQuery } from '@/api/mastersApi';
import {
  useUploadMaterialRequirementAttachmentMutation,
  useListMaterialRequirementAttachmentsQuery,
  useDeleteMaterialRequirementAttachmentMutation,
  useSubmitMaterialRequirementMutation,
  useUpdateStoreManagerStatusMutation,
  useDeleteMaterialRequirementMutation,
} from '@/api/materialRequirementsApi';
import { useGetAppDataQuery } from '@/api/appDataApi';
import { useMeQuery } from '@/api/authApi';
import { useGetAllUsersQuery } from '@/api/rbacApi';
import { setUser } from '../auth/authSlice';

const numberFieldSx = {
  m: -1.5,
  '& input[type=number]': { MozAppearance: 'textfield' },
  '& input[type=number]::-webkit-outer-spin-button, & input[type=number]::-webkit-inner-spin-button': {
    WebkitAppearance: 'none',
    margin: 0,
  },
};

// Store Manager post-approval status progression: NEW → IN_PROGRESS → SOURCING → COMPLETED → CLOSED
// Starts from APPROVED (set by the approver) and advances only via Store Manager clicks.
const STORE_MANAGER_STATUS_ORDER: Record<string, string> = {
  APPROVED: 'NEW',
  NEW: 'IN_PROGRESS',
  IN_PROGRESS: 'SOURCING',
  SOURCING: 'COMPLETED',
  COMPLETED: 'CLOSED',
};

// Helper Badge Colors
const getPriorityChip = (priority: string) => {
  switch (priority) {
    case 'CRITICAL':
      return <Chip label="CRITICAL" size="small" sx={{ bgcolor: '#FEE2E2', color: '#DC2626', fontWeight: 700, fontSize: '0.65rem' }} />;
    case 'HIGH':
      return <Chip label="HIGH" size="small" sx={{ bgcolor: '#FFEDD5', color: '#EA580C', fontWeight: 700, fontSize: '0.65rem' }} />;
    case 'MEDIUM':
      return <Chip label="MEDIUM" size="small" sx={{ bgcolor: '#FEF3C7', color: '#D97706', fontWeight: 700, fontSize: '0.65rem' }} />;
    default:
      return <Chip label="LOW" size="small" sx={{ bgcolor: '#F1F5F9', color: '#475569', fontWeight: 700, fontSize: '0.65rem' }} />;
  }
};

const getStatusChip = (status: string) => {
  switch (status) {
    case 'FULFILLED':
    case 'COMPLETED':
      return <Chip label="COMPLETED" size="small" icon={<CheckCircle2 size={12} />} sx={{ bgcolor: '#DCFCE7', color: '#15803D', fontWeight: 700, fontSize: '0.68rem' }} />;
    case 'CLOSED':
      return <Chip label="CLOSED" size="small" icon={<CheckCircle2 size={12} />} sx={{ bgcolor: '#E2E8F0', color: '#475569', fontWeight: 700, fontSize: '0.68rem' }} />;
    case 'APPROVED':
      return <Chip label="APPROVED" size="small" sx={{ bgcolor: '#DBEAFE', color: '#1D4ED8', fontWeight: 700, fontSize: '0.68rem' }} />;
    case 'NEW':
      return <Chip label="NEW" size="small" icon={<Clock size={12} />} sx={{ bgcolor: '#DBEAFE', color: '#1D4ED8', fontWeight: 700, fontSize: '0.68rem' }} />;
    case 'IN_PROGRESS':
      return <Chip label="IN PROGRESS" size="small" icon={<Clock size={12} />} sx={{ bgcolor: '#FEF3C7', color: '#B45309', fontWeight: 700, fontSize: '0.68rem' }} />;
    case 'SOURCING':
      return <Chip label="SOURCING" size="small" icon={<Truck size={12} />} sx={{ bgcolor: '#E0E7FF', color: '#4338CA', fontWeight: 700, fontSize: '0.68rem' }} />;
    case 'SUBMITTED':
      return <Chip label="SUBMITTED" size="small" icon={<Clock size={12} />} sx={{ bgcolor: '#FEF3C7', color: '#B45309', fontWeight: 700, fontSize: '0.68rem' }} />;
    case 'MANAGER_APPROVAL':
      return <Chip label="MANAGER APPROVAL" size="small" icon={<Clock size={12} />} sx={{ bgcolor: '#DBEAFE', color: '#1D4ED8', fontWeight: 700, fontSize: '0.68rem' }} />;
    case 'IT_MANAGER_REVIEW':
      return <Chip label="IT REVIEW" size="small" icon={<Clock size={12} />} sx={{ bgcolor: '#E0E7FF', color: '#4338CA', fontWeight: 700, fontSize: '0.68rem' }} />;
    case 'DEPT_HEAD_APPROVAL':
      return <Chip label="DEPT APPROVAL" size="small" icon={<Clock size={12} />} sx={{ bgcolor: '#F3E8FF', color: '#7E22CE', fontWeight: 700, fontSize: '0.68rem' }} />;
    case 'IT_PROCESSING':
      return <Chip label="IT PROCESSING" size="small" icon={<Laptop size={12} />} sx={{ bgcolor: '#CCFBF1', color: '#0F766E', fontWeight: 700, fontSize: '0.68rem' }} />;
    case 'REJECTED':
      return <Chip label="REJECTED" size="small" icon={<XCircle size={12} />} sx={{ bgcolor: '#FEE2E2', color: '#B91C1C', fontWeight: 700, fontSize: '0.68rem' }} />;
    case 'DRAFT':
      return <Chip label="DRAFT" size="small" sx={{ bgcolor: '#F1F5F9', color: '#64748B', fontWeight: 700, fontSize: '0.68rem' }} />;
    default:
      return <Chip label="PENDING" size="small" icon={<AlertTriangle size={12} />} sx={{ bgcolor: '#FEF3C7', color: '#B45309', fontWeight: 700, fontSize: '0.68rem' }} />;
  }
};

// ── Requirement table row component (extracts useState so hooks stay valid) ──
interface RequirementRowProps {
  item: RequirementItem;
  isIT: boolean;
  setSelectedDetailItem: (item: RequirementItem | null) => void;
  handleOpenEdit: (item: RequirementItem) => void;
  handleDeleteItem: (id: string) => void;
  handleUpdateStatus: (id: string, newStatus: string, rejectionReason?: string) => void;
  loggedUser: { full_name: string } | null;
  can: (action: string, resource: string) => boolean;
  isSuperAdmin: boolean;
}

function RequirementRow({ item, isIT, setSelectedDetailItem, handleOpenEdit, handleDeleteItem, handleUpdateStatus, loggedUser, can, isSuperAdmin }: RequirementRowProps) {
  const [anchorEl, setAnchorEl] = React.useState<null | HTMLElement>(null);
  const open = Boolean(anchorEl);

  const handleMenuOpen = (event: React.MouseEvent<HTMLElement>) => {
    event.stopPropagation();
    setAnchorEl(event.currentTarget);
  };
  const handleMenuClose = () => setAnchorEl(null);
  const handleEdit = (e: React.MouseEvent) => {
    e.stopPropagation();
    handleOpenEdit(item);
    handleMenuClose();
  };
  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    handleDeleteItem(item.id);
    handleMenuClose();
  };
  const handleView = (e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedDetailItem(item);
    handleMenuClose();
  };
  const handleApprove = (e: React.MouseEvent) => {
    e.stopPropagation();
    handleUpdateStatus(item.id, 'APPROVED');
    handleMenuClose();
  };
  const handleReject = (e: React.MouseEvent) => {
    e.stopPropagation();
    const reason = window.prompt('Enter rejection reason:');
    if (reason !== null && reason.trim()) {
      handleUpdateStatus(item.id, 'REJECTED', reason.trim());
    }
    handleMenuClose();
  };

  const isApprover = loggedUser?.full_name === item.approver;
  const canApproveReject = (item.status === 'SUBMITTED' || item.status === 'MANAGER_APPROVAL') && isApprover;
  
  // RBAC permission checks
  const resourceCode = isIT ? 'req_it' : 'req_material';
  const canView = isSuperAdmin || can('view', resourceCode);
  const canEdit = isSuperAdmin || can('edit', resourceCode);
  const canDelete = isSuperAdmin || can('delete', resourceCode);
  const canApprove = isSuperAdmin || can('approve', resourceCode);

  return (
    <TableRow key={item.id} hover sx={{ cursor: canView ? 'pointer' : 'default' }} onClick={canView ? () => setSelectedDetailItem(item) : undefined}>
      <TableCell sx={{ fontWeight: 600 }}>{item.title}</TableCell>
      <TableCell sx={{ fontSize: '0.85rem', color: 'text.secondary' }}>{item.requester_name || item.requested_by || '-'}</TableCell>
      {!isIT && (
        <TableCell sx={{ fontWeight: 600 }}>
          {item.quantity} {item.unit}
        </TableCell>
      )}
      {!isIT && (
        <TableCell sx={{ fontWeight: 700 }}>
          ₹{(item.total_cost || 0).toLocaleString()}
        </TableCell>
      )}
      <TableCell>{item.department}</TableCell>
      <TableCell sx={{ fontSize: '0.8rem' }}>{formatDate(item.preferred_go_live_date || item.required_by_date)}</TableCell>
      <TableCell sx={{ fontSize: '0.8rem' }}>{item.created_at ? formatDate(item.created_at) : '-'}</TableCell>
      <TableCell>{item.urgency ? <Chip label={item.urgency} size="small" variant="outlined" /> : getPriorityChip(item.priority)}</TableCell>
      <TableCell>{getStatusChip(item.status)}</TableCell>
      <TableCell align="right" onClick={(e) => e.stopPropagation()}>
        <IconButton size="small" onClick={handleMenuOpen} sx={{ color: 'text.secondary' }}>
          <MoreVertical size={16} />
        </IconButton>
        <Menu
          anchorEl={anchorEl}
          open={open}
          onClose={handleMenuClose}
          PaperProps={{ sx: { borderRadius: 2, border: '1px solid', borderColor: 'divider' } }}
          anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        >
          {canView && (
            <MenuItem onClick={handleView} dense sx={{ py: 1, fontSize: '0.8rem' }}>
              <Box sx={{ mr: 1, display: 'inline-flex' }}><Eye size={14} /></Box> View
            </MenuItem>
          )}
          {canEdit && (
            <MenuItem onClick={handleEdit} dense sx={{ py: 1, fontSize: '0.8rem', color: '#2563EB' }}>
              <Box sx={{ mr: 1, display: 'inline-flex' }}><Edit3 size={14} /></Box> Edit
            </MenuItem>
          )}
          {canApprove && canApproveReject && (
            <>
              <MenuItem onClick={handleApprove} dense sx={{ py: 1, fontSize: '0.8rem', color: '#15803D' }}>
                <Box sx={{ mr: 1, display: 'inline-flex' }}><CheckCircle2 size={14} /></Box> Approve
              </MenuItem>
              <MenuItem onClick={handleReject} dense sx={{ py: 1, fontSize: '0.8rem', color: '#DC2626' }}>
                <Box sx={{ mr: 1, display: 'inline-flex' }}><XCircle size={14} /></Box> Reject
              </MenuItem>
            </>
          )}
          {canDelete && (
            <MenuItem onClick={handleDelete} dense sx={{ py: 1, fontSize: '0.8rem', color: '#DC2626' }}>
              <Box sx={{ mr: 1, display: 'inline-flex' }}><Trash2 size={14} /></Box> Delete
            </MenuItem>
          )}
        </Menu>
      </TableCell>
    </TableRow>
  );
}

export default function RequirementsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { showSuccess, showError } = useToast();
  const loggedUser = useAppSelector((state) => state.auth.user);
  const dispatch = useAppDispatch();
  const { data: meUser } = useMeQuery();
  const { data: allUsers = [], isLoading: usersLoading } = useGetAllUsersQuery();
  const { can, isSuperAdmin } = usePermission();
  const { data: configuredUoms = [], isLoading: uomsLoading } =
    useDropdownOptionsQuery('unit_of_measure');
  const uomOptions = useMemo(
    () => configuredUoms.filter((option) => option.is_active),
    [configuredUoms],
  );

  // Build a lookup map of user id -> full name for reporting manager resolution
  const userNameMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const u of allUsers) {
      if (u.id != null) map.set(u.id, u.full_name || '');
    }
    return map;
  }, [allUsers]);
  const currentUserRecord = useMemo(
    () => allUsers.find((user) => user.id === loggedUser?.id),
    [allUsers, loggedUser?.id],
  );

  // Sync fresh user from /auth/me (includes department & manager name) into Redux
  useEffect(() => {
    if (meUser) {
      dispatch(setUser(meUser));
    }
  }, [meUser, dispatch]);

  // Auto-populate header fields from logged-in user (Settings > Users / RBAC profile)
  const populateHeaderDefaults = useCallback(() => {
    const requesterName = loggedUser?.full_name || '';
    setFormRequesterName(requesterName);
    setFormRequestedBy(requesterName || 'Admin User');
    setFormRequestDate(new Date().toISOString().split('T')[0]);

    // Prefer the user-list profile, then fall back to the authenticated profile.
    setFormDepartment(
      currentUserRecord?.primary_department_name ||
      loggedUser?.primary_department_name ||
      '',
    );

    // Resolve the manager id from the logged-in user's row first, then /auth/me.
    const managerId =
      currentUserRecord?.reporting_manager_id ?? loggedUser?.reporting_manager_id;
    const managerName =
      (managerId != null ? userNameMap.get(managerId) : '') ||
      currentUserRecord?.reporting_manager_name ||
      loggedUser?.reporting_manager_name ||
      '';
    setFormApprover(managerName);
  }, [currentUserRecord, loggedUser, userNameMap]);

  // Auto-populate header fields when loggedUser changes (department & manager from /auth/me)
  useEffect(() => {
    populateHeaderDefaults();
  }, [loggedUser, populateHeaderDefaults]);

  // Active tab check
  const isIT = location.pathname.includes('/requirements/it');
  const reqType: 'MATERIAL' | 'IT' = isIT ? 'IT' : 'MATERIAL';

  // RBAC permission checks for main component (used in Detail Drawer)
  const resourceCode = isIT ? 'req_it' : 'req_material';
  const canView = isSuperAdmin || can('view', resourceCode);
  const canEdit = isSuperAdmin || can('edit', resourceCode);
  const canDelete = isSuperAdmin || can('delete', resourceCode);
  const canApprove = isSuperAdmin || can('approve', resourceCode);

  // Fetch initial requirements data from server (read-only, no auto-save)
  const { data: requirementsData, refetch: refetchRequirements } = useGetAppDataQuery('crm_requirements_items_data');
  const { data: storeConfig } = useGetAppDataQuery('crm_requirements_store_incharges');

  // Store Manager detection: user is a store incharge if their id is in the configured user_ids list.
  const storeManagerUserIds = useMemo(() => {
    const value = storeConfig?.value as { user_ids?: number[] } | number[] | null | undefined;
    return Array.isArray(value) ? value : value?.user_ids || [];
  }, [storeConfig]);
  const isStoreManager = useMemo(() => Boolean(loggedUser?.id && storeManagerUserIds.includes(loggedUser.id)), [loggedUser?.id, storeManagerUserIds]);
  const [requirements, setRequirements] = useState<RequirementItem[]>([]);

  // Initialize local state from server data once
  useEffect(() => {
    if (requirementsData?.value) {
      setRequirements(requirementsData.value as RequirementItem[]);
    }
  }, [requirementsData]);

  const [generateDocumentNumber] = useGenerateDocumentNumberMutation();
  const [previewCurrentDocumentNumber, { isLoading: requestNumberPreviewLoading }] =
    usePreviewCurrentDocumentNumberMutation();
  const [submitMaterialRequirement] = useSubmitMaterialRequirementMutation();
  const [updateStoreManagerStatus] = useUpdateStoreManagerStatusMutation();
  const [deleteMaterialRequirement] = useDeleteMaterialRequirementMutation();

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Modal & Drawer State
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<RequirementItem | null>(null);
  const [selectedDetailItem, setSelectedDetailItem] = useState<RequirementItem | null>(null);

  // Legacy Material Form State
  const [formCategory, setFormCategory] = useState('');
  const [formQuantity, setFormQuantity] = useState<number>(1);
  const [formUnit, setFormUnit] = useState('Nos');
  const [formUnitCost, setFormUnitCost] = useState<number>(0);
  const [formPriority, setFormPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'>('MEDIUM');
  const [formStatus, setFormStatus] = useState<string>('PENDING');
  const [formDepartment, setFormDepartment] = useState('Operations');
  const [formRequestedBy, setFormRequestedBy] = useState('Admin User');
  const [formRequiredByDate, setFormRequiredByDate] = useState(new Date().toISOString().split('T')[0]);
  const [formJustification, setFormJustification] = useState('');
  const [formSpecifications, setFormSpecifications] = useState('');
  const [formVendorSuggestion, setFormVendorSuggestion] = useState('');
  const [formNotes, setFormNotes] = useState('');

  // Material requisition header fields
  const [formRequestNo, setFormRequestNo] = useState('');
  const [formRequestDate, setFormRequestDate] = useState(new Date().toISOString().split('T')[0]);
  const [formRequesterName, setFormRequesterName] = useState('');
  const [formApprover, setFormApprover] = useState('');
  const [formProjectCode, setFormProjectCode] = useState('');

  // Attachment API hooks (placed after formRequestNo to avoid use-before-declare)
  const [uploadAttachment] = useUploadMaterialRequirementAttachmentMutation();
  const { data: savedAttachments = [], isLoading: attachmentsLoading } =
    useListMaterialRequirementAttachmentsQuery(formRequestNo || '__none__');
  const [deleteAttachment] = useDeleteMaterialRequirementAttachmentMutation();
  const [formProjectName, setFormProjectName] = useState('');
  const [formCostCentre, setFormCostCentre] = useState('');

  // Fetch cost centres from dropdown options
  const { data: costCentreOptions = [] } = useDropdownOptionsQuery('cost_centre');

  // Material requisition item lines
  const [formItems, setFormItems] = useState<MaterialRequisitionItem[]>([]);
  const [formAttachments, setFormAttachments] = useState<AttachmentFile[]>([]);
  const [pendingAttachments, setPendingAttachments] = useState<Array<AttachmentFile & { file: File }>>([]);
  const attachmentFileInputRef = useRef<HTMLInputElement>(null);
  const reservedRequestNumberRef = useRef<string | null>(null);
  const reservingRequestNumberRef = useRef<Promise<string> | null>(null);

  // Categories list
  const materialCategories = ['Raw Materials', 'Consumables', 'Safety Equipment', 'Tools & Machinery', 'Office Supplies', 'Packaging'];
  const itCategories = ['New Feature / Module', 'Enhancement / Change', 'Bug Fix', 'Hardware / Device', 'Access / Permission', 'Other'];
  const categoryOptions = reqType === 'IT' ? itCategories : materialCategories;

  // Filter items matching active type & criteria
  const typeFiltered = useMemo(() => {
    return requirements.filter((item) => item.type === reqType);
  }, [requirements, reqType]);

  const filteredItems = useMemo(() => {
    return typeFiltered.filter((item) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchTitle = item.title.toLowerCase().includes(q);
        const matchId = item.id.toLowerCase().includes(q);
        const matchDept = item.department.toLowerCase().includes(q);
        const matchCat = (item.category || '').toLowerCase().includes(q);
        const matchReq = (item.requested_by || '').toLowerCase().includes(q);
        if (!matchTitle && !matchId && !matchDept && !matchCat && !matchReq) return false;
      }
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;

      return true;
    });
  }, [typeFiltered, searchQuery, statusFilter]);

  const { sortState, handleSort, sortData } = useTableSort<RequirementItem>();
  const sortedItems = useMemo(() => sortData(filteredItems), [filteredItems, sortData]);

  // Statistics KPIs
  const totalCount = typeFiltered.length;
  const pendingCount = typeFiltered.filter((i) => i.status === 'PENDING' || i.status === 'DRAFT' || i.status === 'SUBMITTED' || i.status === 'MANAGER_APPROVAL').length;
  const approvedCount = typeFiltered.filter((i) => i.status === 'APPROVED' || i.status === 'IN_PROCUREMENT' || i.status === 'IT_PROCESSING' || i.status === 'IT_MANAGER_REVIEW' || i.status === 'DEPT_HEAD_APPROVAL').length;
  const fulfilledCount = typeFiltered.filter((i) => i.status === 'FULFILLED' || i.status === 'COMPLETED').length;
  const totalCostEstimate = typeFiltered.reduce((acc, curr) => acc + (curr.total_cost || 0), 0);

  const reserveRequestNumber = (): Promise<string> => {
    if (reservedRequestNumberRef.current) {
      return Promise.resolve(reservedRequestNumberRef.current);
    }
    if (reservingRequestNumberRef.current) {
      return reservingRequestNumberRef.current;
    }

    const documentType = isIT ? 'it_requirement' : 'mr';
    const reservation = generateDocumentNumber({ document_type: documentType })
      .unwrap()
      .then((result) => {
        reservedRequestNumberRef.current = result.document_number;
        setFormRequestNo(result.document_number);
        return result.document_number;
      })
      .finally(() => {
        reservingRequestNumberRef.current = null;
      });
    reservingRequestNumberRef.current = reservation;
    return reservation;
  };

  // Form Reset for Material
  const resetForm = () => {
    setEditingItem(null);
    setFormCategory(categoryOptions[0] || '');
    setFormQuantity(1);
    setFormUnit('Pcs');
    setFormUnitCost(0);
    setFormPriority('MEDIUM');
    setFormStatus('PENDING');
    populateHeaderDefaults();
    setFormRequiredByDate(new Date().toISOString().split('T')[0]);
    setFormJustification('');
    setFormSpecifications('');
    setFormVendorSuggestion('');
    setFormProjectCode('');
    setFormProjectName('');
    setFormCostCentre('');
    setFormRequestNo('');
    reservedRequestNumberRef.current = null;
    setFormNotes('');
    setFormAttachments([]);
    setPendingAttachments([]);
    setFormItems([]);
  };

  const handleOpenCreate = async () => {
    resetForm();
    setIsCreateOpen(true);
    const documentType = isIT ? 'it_requirement' : 'mr';
    try {
      const result = await previewCurrentDocumentNumber({ document_type: documentType }).unwrap();
      if (!reservedRequestNumberRef.current) {
        setFormRequestNo(result.document_number);
      }
    } catch {
      showError('Failed to load the current request number. It will be generated when you save.');
    }
  };

  const handleOpenEdit = async (item: RequirementItem) => {
    setEditingItem(item);
    reservedRequestNumberRef.current = item.request_no || null;
    setFormRequestNo(item.request_no || '');
    setFormAttachments([]);
    setPendingAttachments([]);
    if (!isIT) {
      setFormCategory(item.category);
      setFormQuantity(item.quantity);
      setFormUnit(item.unit);
      setFormUnitCost(item.estimated_unit_cost);
      setFormPriority(item.priority);
      setFormStatus(item.status);
      setFormDepartment(item.department);
      setFormRequestedBy(item.requested_by);
      setFormRequiredByDate(item.required_by_date);
      setFormJustification(item.justification);
      setFormSpecifications(item.specifications);
      setFormVendorSuggestion(item.vendor_suggestion || '');
      setFormRequestNo(item.request_no || '');
      setFormRequestDate(item.request_date || new Date().toISOString().split('T')[0]);
      setFormRequesterName(item.requester_name || '');
      setFormApprover(item.approver || '');
      setFormProjectCode(item.project_code || '');
      setFormProjectName(item.project_name || '');
      setFormCostCentre(item.cost_centre || '');
      setFormItems(item.material_items || []);
    }
    setIsCreateOpen(true);
  };

  // Load saved attachments into form state when they arrive from the API
  useEffect(() => {
    if (!formRequestNo || formRequestNo === '__none__') return;
    if (savedAttachments.length === 0) {
      setFormAttachments([]);
      return;
    }
    const encodedRequestNo = encodeURIComponent(formRequestNo);
    setFormAttachments(
      savedAttachments.map((a: AttachmentFile) => ({
        ...a,
        data_url: `/material-requirements/${encodedRequestNo}/attachments/${a.id}`,
      })),
    );
  }, [savedAttachments, formRequestNo]);

  // Save IT Requirement from modal
  const handleSaveITRequirement = async (payload: Partial<RequirementItem>, isDraft: boolean) => {
    let requestNo: string;
    try {
      requestNo = await reserveRequestNumber();
    } catch {
      showError('Failed to generate request number. Please configure document numbering for it_requirement.');
      return;
    }
    let savedItem: RequirementItem | undefined;
    if (editingItem) {
      const updated: RequirementItem = {
        ...editingItem,
        ...payload,
        request_no: requestNo,
        title: payload.title || editingItem.title,
        status: isDraft ? 'DRAFT' : payload.status || editingItem.status,
      };
      const next = requirements.map((r) => (r.id === editingItem.id ? updated : r));
      setRequirements(next);
      savedItem = updated;
      showSuccess(`Updated ${editingItem.id} successfully`);
    } else {
      const newId = requestNo;
      const newItem: RequirementItem = {
        id: newId,
        type: 'IT',
        title: payload.title || 'Untitled Request',
        category: payload.category || 'New Feature / Module',
        quantity: 1,
        unit: 'System Request',
        estimated_unit_cost: 0,
        total_cost: 0,
        priority: payload.priority || 'MEDIUM',
        status: isDraft ? 'DRAFT' : payload.status || 'SUBMITTED',
        department: payload.department || 'Operations',
        requested_by: payload.requested_by || loggedUser?.full_name || 'Admin User',
        required_by_date: payload.required_by_date || new Date().toISOString().split('T')[0],
        justification: payload.justification || '',
        specifications: payload.specifications || '',
        request_no: requestNo,
        created_at: new Date().toISOString(),
        ...payload,
      };

      const next = [newItem, ...requirements];
      setRequirements(next);
      savedItem = newItem;
      showSuccess(`${isDraft ? 'Saved draft' : 'Created request'} ${requestNo} successfully`);
    }

    // If not a draft, submit for approval via API using the freshly built item
    if (!isDraft && savedItem) {
      try {
        const result = await submitMaterialRequirement({ requirement: savedItem }).unwrap();
        if (result.ok) {
          showSuccess(result.message || `Approval request sent to ${savedItem.approver}`);
        } else {
          showError(result.message || 'Failed to submit for approval');
        }
      } catch (err: any) {
        showError(err?.data?.detail || err?.data?.message || 'Failed to submit for approval. Please try again.');
      }
    }

    setIsCreateOpen(false);
    setEditingItem(null);
  };

  // Material requisition item line helpers
  const addItemRow = () => {
    const nextSNo = formItems.length + 1;
    const newRow: MaterialRequisitionItem = {
      s_no: nextSNo,
      material_service_code: '',
      item_description: '',
      drawing_specs_yn: 'N',
      hsn_sac: '',
      uom: 'Nos',
      qty: 1,
      rate: 0,
      budget_amount: 0,
      amount: 0,
      remarks: '',
    };
    setFormItems([...formItems, newRow]);
  };

  const removeItemRow = (index: number) => {
    const next = formItems.filter((_, i) => i !== index).map((row, i) => ({ ...row, s_no: i + 1 }));
    setFormItems(next);
  };

  // Keep new files local until submit so cancelling never consumes a number.
  const handleAttachmentUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const selected = Array.from(files).map((file, index): AttachmentFile & { file: File } => ({
      id: `pending-${Date.now()}-${index}-${Math.random().toString(36).slice(2)}`,
      name: file.name,
      size: file.size,
      type: file.type || 'application/octet-stream',
      uploaded_at: new Date().toISOString(),
      file,
    }));
    setPendingAttachments((prev) => [...prev, ...selected]);
    e.target.value = '';
  };

  const uploadPendingAttachments = async (requestNo: string): Promise<AttachmentFile[]> => {
    const uploaded: AttachmentFile[] = [];
    const remaining: Array<AttachmentFile & { file: File }> = [];
    const failedNames: string[] = [];

    for (const pending of pendingAttachments) {
      try {
        const result = await uploadAttachment({ request_no: requestNo, file: pending.file }).unwrap();
        uploaded.push({
          id: result.id || pending.id,
          name: pending.name,
          size: pending.size,
          type: pending.type,
          uploaded_at: result.uploaded_at || new Date().toISOString(),
          uploaded_by: result.uploaded_by || loggedUser?.full_name || 'Current User',
          data_url: result.data_url || `/material-requirements/${encodeURIComponent(requestNo)}/attachments/${result.id}`,
        });
      } catch {
        remaining.push(pending);
        failedNames.push(pending.name);
      }
    }

    if (uploaded.length > 0) {
      setFormAttachments((prev) => [...prev, ...uploaded]);
    }
    setPendingAttachments(remaining);
    if (failedNames.length > 0) {
      throw new Error(`Failed to upload: ${failedNames.join(', ')}. Please try again.`);
    }
    return uploaded;
  };

  // Open file dialog for attachment
  const handleOpenAttachmentDialog = () => {
    attachmentFileInputRef.current?.click();
  };

  // Attachment delete handler
  const handleDeleteAttachment = async (attachment: AttachmentFile) => {
    if (!window.confirm(`Delete attachment "${attachment.name}"?`)) return;
    const requestNo = formRequestNo.trim();
    if (!requestNo) return;
    try {
      await deleteAttachment({ request_no: requestNo, attachment_id: attachment.id }).unwrap();
      setFormAttachments((prev) => prev.filter((a) => a.id !== attachment.id));
      showSuccess('Attachment deleted');
    } catch {
      showError('Failed to delete attachment.');
    }
  };

  const updateItemField = (index: number, field: keyof MaterialRequisitionItem, value: any) => {
    const next = [...formItems];
    const row = { ...next[index], [field]: value };
    // Recalculate amount when qty/rate changes
    if (field === 'qty' || field === 'rate') {
      row.amount = Number(row.qty) * Number(row.rate);
    }
    next[index] = row;
    setFormItems(next);
  };

  const totalItemsAmount = formItems.reduce((acc, row) => acc + (row.amount || 0), 0);

  // Save Material Requirement from standard dialog
  const handleSaveMaterialRequirement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formItems.length === 0) {
      showError('Please add at least one item line');
      return;
    }

    // Reuse the existing/reserved number, or reserve it on first save.
    const documentType = isIT ? 'it_requirement' : 'mr';
    let requestNo: string;
    try {
      requestNo = await reserveRequestNumber();
    } catch {
      showError(`Failed to generate request number. Please configure document numbering for ${documentType}.`);
      return;
    }

    let newlyUploadedAttachments: AttachmentFile[];
    try {
      newlyUploadedAttachments = await uploadPendingAttachments(requestNo);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to upload attachments. Please try again.');
      return;
    }
    const attachmentsForSave = [...formAttachments, ...newlyUploadedAttachments];

    const calculatedTotal = formQuantity * formUnitCost;
    let savedItem: RequirementItem;

    if (editingItem) {
      const updated: RequirementItem = {
        ...editingItem,
        title: requestNo,
        category: formCategory || categoryOptions[0],
        quantity: Number(formQuantity),
        unit: formUnit.trim(),
        estimated_unit_cost: Number(formUnitCost),
        total_cost: calculatedTotal,
        priority: formPriority,
        status: formStatus,
        department: formDepartment,
        requested_by: formRequestedBy.trim(),
        required_by_date: formRequiredByDate,
        justification: formJustification.trim(),
        specifications: formSpecifications.trim(),
        vendor_suggestion: formVendorSuggestion.trim(),
        request_no: requestNo,
        request_date: formRequestDate,
        requester_name: formRequesterName,
        approver: formApprover,
        project_code: formProjectCode.trim() || undefined,
        project_name: formProjectName.trim() || undefined,
        cost_centre: formCostCentre.trim() || undefined,
        material_items: formItems,
        attachments: attachmentsForSave,
      };
      const next = requirements.map((r) => (r.id === editingItem.id ? updated : r));
      setRequirements(next);
      savedItem = updated;
      showSuccess(`Updated ${requestNo} successfully`);
    } else {
      const prefix = 'REQ-MAT';
      const maxId = requirements.reduce((max, r) => {
        if (!r.id.startsWith('REQ-MAT')) return max;
        const parts = r.id.split('-');
        const num = parseInt(parts[parts.length - 1], 10);
        return !isNaN(num) && num > max ? num : max;
      }, 0);

      const newId = `${prefix}-${maxId + 1}`;
      const newItem: RequirementItem = {
        id: newId,
        type: 'MATERIAL',
        title: requestNo,
        category: formCategory || categoryOptions[0],
        quantity: Number(formQuantity),
        unit: formUnit.trim(),
        estimated_unit_cost: Number(formUnitCost),
        total_cost: calculatedTotal,
        priority: formPriority,
        status: 'SUBMITTED',
        department: formDepartment,
        requested_by: formRequestedBy.trim(),
        required_by_date: formRequiredByDate,
        justification: formJustification.trim(),
        specifications: formSpecifications.trim(),
        vendor_suggestion: formVendorSuggestion.trim(),
        request_no: requestNo,
        request_date: formRequestDate,
        requester_name: formRequesterName,
        approver: formApprover,
        project_code: formProjectCode.trim() || undefined,
        project_name: formProjectName.trim() || undefined,
        cost_centre: formCostCentre.trim() || undefined,
        material_items: formItems,
        attachments: attachmentsForSave,
        created_at: new Date().toISOString(),
      };

      const next = [newItem, ...requirements];
      setRequirements(next);
      savedItem = newItem;
      showSuccess(`Created requisition ${requestNo}`);
    }

    // Submit the freshly constructed item; React state updates are asynchronous.
    try {
      const result = await submitMaterialRequirement({ requirement: savedItem }).unwrap();
      if (result.ok) {
        showSuccess(result.message || `Approval request sent to ${savedItem.approver}`);
      } else {
        showError(result.message || 'Failed to submit for approval');
      }
    } catch (err: any) {
      showError(err?.data?.detail || err?.data?.message || 'Failed to submit for approval. Please try again.');
    }

    setIsCreateOpen(false);
    resetForm();
  };

  const handleDeleteItem = async (id: string) => {
    if (!window.confirm(`Are you sure you want to delete requisition ${id}?`)) {
      return;
    }
    try {
      const result = await deleteMaterialRequirement(id).unwrap();
      setRequirements((prev) => prev.filter((item) => item.id !== id));
      if (selectedDetailItem?.id === id) {
        setSelectedDetailItem(null);
      }
      showSuccess(result.message || `Requisition ${id} deleted`);
    } catch (err: any) {
      await refetchRequirements();
      showError(err?.data?.detail || err?.data?.message || `Failed to delete requisition ${id}`);
    }
  };

  const handleUpdateStatus = (id: string, newStatus: string, rejectionReason?: string) => {
    // Find the item to get the request_no for toast message
    const item = requirements.find(r => r.id === id);
    const requestNo = item?.request_no || id;
    
    setRequirements((prev) =>
      prev.map((r) =>
        r.id === id
          ? {
              ...r,
              status: newStatus,
              rejection_reason: rejectionReason || r.rejection_reason,
            }
          : r,
      ),
    );
    if (selectedDetailItem?.id === id) {
      setSelectedDetailItem((prev) =>
        prev
          ? {
              ...prev,
              status: newStatus,
              rejection_reason: rejectionReason || prev.rejection_reason,
            }
          : null,
      );
    }
    showSuccess(`${requestNo} status updated to ${newStatus.replace('_', ' ')}`);
  };

  const handleUpdateStoreManagerStatus = async () => {
    if (!selectedDetailItem?.request_no) return;

    try {
      // Refetch authoritative data first so the transition is based on the
      // true DB status, not potentially stale local state. Read fresh data
      // from the refetch result (local `requirements` state isn't updated
      // synchronously by refetch).
      const { data: refetchedData } = await refetchRequirements();
      const serverItems = (refetchedData?.value as RequirementItem[]) || [];
      const fresh = serverItems.find((r) => r.id === selectedDetailItem?.id);

      // Sync local state with the server so the drawer reflects reality.
      setRequirements(serverItems);
      if (fresh) setSelectedDetailItem(fresh);

      const currentStatus = fresh?.status ?? selectedDetailItem.status;
      const nextStatus = STORE_MANAGER_STATUS_ORDER[currentStatus];
      if (!nextStatus) {
        showError('No next status available for this requirement.');
        return;
      }

      const result = await updateStoreManagerStatus({
        request_no: selectedDetailItem.request_no,
        status: nextStatus,
      }).unwrap();

      if (result.ok) {
        setRequirements((prev) =>
          prev.map((r) =>
            r.id === selectedDetailItem?.id ? { ...r, status: nextStatus } : r,
          ),
        );
        setSelectedDetailItem((prev) =>
          prev ? { ...prev, status: nextStatus } : null,
        );
        showSuccess(`${selectedDetailItem.request_no} status updated to ${nextStatus.replace('_', ' ')}`);
      } else {
        showError(result.message || 'Failed to update store manager status.');
      }
    } catch (err: any) {
      // On conflict (409) or any failure, resync local state with the authoritative DB record
      await refetchRequirements();
      showError(err?.data?.detail || err?.data?.message || 'Failed to update store manager status.');
    }
  };

  return (
    <Box sx={{ width: '100%', maxWidth: 'none', minWidth: 0, px: 0, py: 0.5, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', flex: 1 }}>
      {/* ── Sub-menu Navigation Tabs ────────────────────────────────────────── */}
      <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 2.5, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1.5 }}>
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Button
            variant={!isIT ? 'contained' : 'text'}
            startIcon={<Package size={18} />}
            onClick={() => navigate('/requirements/material')}
            sx={{
              bgcolor: !isIT ? '#04552B' : 'transparent',
              color: !isIT ? '#ffffff' : 'text.secondary',
              textTransform: 'none',
              fontWeight: 700,
              fontSize: '14px',
              borderRadius: '8px 8px 0 0',
              px: 2.5,
              py: 1,
              '&:hover': { bgcolor: !isIT ? '#034120' : 'action.hover' },
            }}
          >
            Material Requirement
          </Button>

          <Button
            variant={isIT ? 'contained' : 'text'}
            startIcon={<Laptop size={18} />}
            onClick={() => navigate('/requirements/it')}
            sx={{
              bgcolor: isIT ? '#04552B' : 'transparent',
              color: isIT ? '#ffffff' : 'text.secondary',
              textTransform: 'none',
              fontWeight: 700,
              fontSize: '14px',
              borderRadius: '8px 8px 0 0',
              px: 2.5,
              py: 1,
              '&:hover': { bgcolor: isIT ? '#034120' : 'action.hover' },
            }}
          >
            IT Requirement
          </Button>
        </Box>

        {/* Action Buttons */}
        {can('create', isIT ? 'req_it' : 'req_material') && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1 }}>
            <Button
              variant="contained"
              size="small"
              startIcon={<Plus size={16} />}
              onClick={handleOpenCreate}
              sx={{ bgcolor: '#04552B', '&:hover': { bgcolor: '#034120' }, borderRadius: '8px', textTransform: 'none', fontWeight: 600, px: 2 }}
            >
              {isIT ? 'New Request' : 'New Requisition'}
            </Button>
          </Box>
        )}
      </Box>

      {/* ── KPI Stat Cards ──────────────────────────────────────────────────── */}
      <Grid container spacing={2} sx={{ mb: 2.5 }}>
        <Grid item xs={12} sm={6} md={3}>
          <Paper elevation={0} sx={{ p: 2, border: '1px solid', borderColor: 'divider', borderRadius: '10px', bgcolor: 'background.paper' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
              <Typography variant="body2" color="textSecondary" sx={{ fontWeight: 600, fontSize: 13 }}>
                {isIT ? 'Total Requests' : 'Total Requisitions'}
              </Typography>
              <Box sx={{ p: 0.8, borderRadius: '8px', bgcolor: '#F1F5F9', color: '#475569' }}>
                <ClipboardList size={18} />
              </Box>
            </Box>
            <Typography variant="h5" sx={{ fontWeight: 800, color: 'text.primary' }}>
              {totalCount}
            </Typography>
          </Paper>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Paper elevation={0} sx={{ p: 2, border: '1px solid', borderColor: 'divider', borderRadius: '10px', bgcolor: 'background.paper' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
              <Typography variant="body2" color="textSecondary" sx={{ fontWeight: 600, fontSize: 13 }}>
                Pending / Draft
              </Typography>
              <Box sx={{ p: 0.8, borderRadius: '8px', bgcolor: '#FEF3C7', color: '#D97706' }}>
                <Clock size={18} />
              </Box>
            </Box>
            <Typography variant="h5" sx={{ fontWeight: 800, color: '#D97706' }}>
              {pendingCount}
            </Typography>
          </Paper>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Paper elevation={0} sx={{ p: 2, border: '1px solid', borderColor: 'divider', borderRadius: '10px', bgcolor: 'background.paper' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
              <Typography variant="body2" color="textSecondary" sx={{ fontWeight: 600, fontSize: 13 }}>
                {isIT ? 'In Processing / Review' : 'Approved / Procuring'}
              </Typography>
              <Box sx={{ p: 0.8, borderRadius: '8px', bgcolor: '#DBEAFE', color: '#1D4ED8' }}>
                <CheckCircle2 size={18} />
              </Box>
            </Box>
            <Typography variant="h5" sx={{ fontWeight: 800, color: '#1D4ED8' }}>
              {approvedCount}
            </Typography>
          </Paper>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Paper elevation={0} sx={{ p: 2, border: '1px solid', borderColor: 'divider', borderRadius: '10px', bgcolor: 'background.paper' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
              <Typography variant="body2" color="textSecondary" sx={{ fontWeight: 600, fontSize: 13 }}>
                {isIT ? 'Completed Requests' : 'Est. Total Investment'}
              </Typography>
              <Box sx={{ p: 0.8, borderRadius: '8px', bgcolor: '#DCFCE7', color: '#15803D' }}>
                {isIT ? <CheckCircle2 size={18} /> : <DollarSign size={18} />}
              </Box>
            </Box>
            <Typography variant="h5" sx={{ fontWeight: 800, color: '#15803D' }}>
              {isIT ? fulfilledCount : `₹${totalCostEstimate.toLocaleString()}`}
            </Typography>
          </Paper>
        </Grid>
      </Grid>

      {/* ── Toolbar & Filter Controls ────────────────────────────────────────── */}
      <Paper elevation={0} sx={{ p: 2, mb: 2.5, border: '1px solid', borderColor: 'divider', borderRadius: '10px', bgcolor: 'background.paper' }}>
        <Grid container spacing={2} alignItems="center">
          <Grid item xs={12} md={4}>
            <TextField
              fullWidth
              size="small"
              placeholder={`Search ${reqType.toLowerCase()} requests by Title, ID, Department...`}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <Search size={16} color="#64748B" />
                  </InputAdornment>
                ),
              }}
            />
          </Grid>

          <Grid item xs={12} sm={4} md={2.5}>
            <FormControl fullWidth size="small">
              <InputLabel>Status</InputLabel>
              <Select value={statusFilter} label="Status" onChange={(e) => setStatusFilter(e.target.value)}>
                <MenuItem value="ALL">All Statuses</MenuItem>
                <MenuItem value="DRAFT">Draft</MenuItem>
                <MenuItem value="SUBMITTED">Submitted</MenuItem>
                <MenuItem value="MANAGER_APPROVAL">Manager Approval</MenuItem>
                <MenuItem value="IT_MANAGER_REVIEW">IT Manager Review</MenuItem>
                <MenuItem value="DEPT_HEAD_APPROVAL">Dept Head Approval</MenuItem>
                <MenuItem value="IT_PROCESSING">IT Processing</MenuItem>
                <MenuItem value="COMPLETED">Completed</MenuItem>
                <MenuItem value="REJECTED">Rejected</MenuItem>
              </Select>
            </FormControl>
          </Grid>
        </Grid>
      </Paper>

      {/* ── Main Data Table / Empty State ───────────────────────────────────── */}
      <TableContainer component={Paper} elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '10px', bgcolor: 'background.paper', flex: 1 }}>
        <Table size="small">
          <TableHead sx={{ bgcolor: 'background.default' }}>
            <TableRow>
              <ErpSortHeaderCell variant="mui" field="title" label="Requirement Title" sortState={sortState} onSort={handleSort} sx={{ py: 1.5 }} />
              <ErpSortHeaderCell variant="mui" field="requester_name" label="Requester Name" sortState={sortState} onSort={handleSort} />
              {!isIT && <ErpSortHeaderCell variant="mui" field="quantity" label="Qty & Unit" sortState={sortState} onSort={handleSort} />}
              {!isIT && <ErpSortHeaderCell variant="mui" field="total_cost" label="Est. Cost (₹)" sortState={sortState} onSort={handleSort} />}
              <ErpSortHeaderCell variant="mui" field="department" label="Department" sortState={sortState} onSort={handleSort} />
              <ErpSortHeaderCell variant="mui" field="required_by_date" label={isIT ? 'Preferred Go-Live' : 'Required By'} sortState={sortState} onSort={handleSort} />
              <ErpSortHeaderCell variant="mui" field="created_at" label="Created Date" sortState={sortState} onSort={handleSort} />
              <ErpSortHeaderCell variant="mui" field="priority" label={isIT ? 'Urgency' : 'Priority'} sortState={sortState} onSort={handleSort} />
              <ErpSortHeaderCell variant="mui" field="status" label="Status" sortState={sortState} onSort={handleSort} />
              <ErpSortHeaderCell variant="mui" label="Actions" align="right" sortable={false} />
            </TableRow>
          </TableHead>
          <TableBody>
            {sortedItems.map((item) => (
              <RequirementRow
                key={item.id}
                item={item}
                isIT={isIT}
                setSelectedDetailItem={setSelectedDetailItem}
                handleOpenEdit={handleOpenEdit}
                handleDeleteItem={handleDeleteItem}
                handleUpdateStatus={handleUpdateStatus}
                loggedUser={loggedUser}
                can={can}
                isSuperAdmin={isSuperAdmin}
              />
            ))}

            {/* Clean Empty State Message */}
            {filteredItems.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} align="center" sx={{ py: 8 }}>
                  <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5, color: 'text.secondary' }}>
                    <Box sx={{ p: 2, borderRadius: '50%', bgcolor: 'action.hover', color: '#04552B' }}>
                      {reqType === 'IT' ? <Laptop size={36} /> : <Package size={36} />}
                    </Box>
                    <Typography variant="h6" sx={{ fontWeight: 700, color: 'text.primary' }}>
                      No {reqType === 'IT' ? 'IT' : 'Material'} Requisitions Found
                    </Typography>
                    <Typography variant="body2" color="textSecondary" sx={{ maxWidth: 420 }}>
                      There are no {reqType.toLowerCase()} requirements raised matching your filters. Click below to add your first request.
                    </Typography>
                    {can('create', isIT ? 'req_it' : 'req_material') && (
                    <Button
                      variant="contained"
                      startIcon={<Plus size={16} />}
                      onClick={handleOpenCreate}
                      sx={{ bgcolor: '#04552B', '&:hover': { bgcolor: '#034120' }, mt: 1, textTransform: 'none', fontWeight: 600 }}
                    >
                      {reqType === 'IT' ? 'Create IT Request' : 'Create Requisition'}
                    </Button>
                  )}
                  </Box>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>

      {/* ── IT Requirement Request Modal (When active tab is IT) ───────────── */}
      {isIT && (
        <ITRequirementFormModal
          open={isCreateOpen}
          onClose={() => {
            setIsCreateOpen(false);
            setEditingItem(null);
          }}
          onSave={handleSaveITRequirement}
          editingItem={editingItem}
          currentUser={{
            name: loggedUser?.full_name || 'Admin User',
            designation: loggedUser?.role || 'Manager',
            department: 'Operations',
          }}
        />
      )}

      {/* ── IT Requirement Detail Drawer (When active tab is IT) ──────────── */}
      {isIT && (
        <ITRequirementDetailDrawer
          item={selectedDetailItem}
          open={Boolean(selectedDetailItem)}
          onClose={() => setSelectedDetailItem(null)}
          onEdit={handleOpenEdit}
          onDelete={handleDeleteItem}
          onUpdateStatus={handleUpdateStatus}
          canEdit={canEdit}
          canDelete={canDelete}
          canApprove={canApprove}
          loggedUser={loggedUser}
        />
      )}

      {/* ── Legacy Material Requirement Modal (When active tab is Material) ── */}
      {!isIT && (
        <Dialog
          open={isCreateOpen}
          onClose={() => setIsCreateOpen(false)}
          maxWidth="xl"
          sx={{
            '& .MuiDialog-container': {
              alignItems: 'center',
              justifyContent: 'center',
            },
          }}
          PaperProps={{
            sx: {
              width: '100%',
              maxWidth: { xs: '100%', sm: 1150 },
              m: { xs: 1, sm: 2 },
              borderRadius: 3,
              border: '1px solid',
              borderColor: 'divider',
              boxShadow: '0 24px 80px rgba(15, 23, 42, 0.22)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            },
          }}
        >
          <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
            <form onSubmit={handleSaveMaterialRequirement}>
              <Box
              sx={{
                px: { xs: 2.5, sm: 3.5 },
                py: 1.5,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                borderBottom: '1px solid',
                borderColor: 'divider',
                flexShrink: 0,
              }}
            >
              <Box>
                <Typography variant="caption" color="text.secondary">
                  Material / Service Request No
                </Typography>
                <Typography variant="h6" sx={{ color: 'text.primary', fontWeight: 700 }}>
                  {formRequestNo || (requestNumberPreviewLoading ? 'Loading…' : '—')}
                </Typography>
              </Box>
              <Box sx={{ display: 'flex', gap: 1 }}>
                <Button
                  onClick={() => setIsCreateOpen(false)}
                  size="small"
                  sx={{ color: 'text.secondary', px: 1.5 }}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="contained"
                  size="small"
                  sx={{
                    bgcolor: '#04552B',
                    '&:hover': { bgcolor: '#034120' },
                    px: 2,
                    py: 0.75,
                    borderRadius: 2,
                    fontWeight: 700,
                    boxShadow: 'none',
                    textTransform: 'none',
                  }}
                >
                  {editingItem ? 'Save Changes' : 'Submit Requisition'}
                </Button>
              </Box>
            </Box>
            <DialogContent
              sx={{
                px: { xs: 2.5, sm: 3.5 },
                py: 2.5,
                flex: 1,
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: 2.5,
              }}
            >
              <Grid container spacing={2}>
                {/* Both date fields together in same row, matching styling */}
                <Grid item xs={12} sm={6} md={3}>
                  <TextField
                    fullWidth
                    size="small"
                    label="Material / Service Request Date"
                    type="date"
                    value={formRequestDate}
                    onChange={(e) => setFormRequestDate(e.target.value)}
                    InputProps={{
                      startAdornment: (
                        <InputAdornment position="start">
                          <Box sx={{ mr: 0.5, color: 'text.secondary' }}>
                            <Calendar size={16} />
                          </Box>
                        </InputAdornment>
                      ),
                    }}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'action.hover' } }}
                  />
                </Grid>

                <Grid item xs={12} sm={6} md={3}>
                  <TextField
                    fullWidth
                    size="small"
                    label="Name (Requester)"
                    value={formRequesterName}
                    InputProps={{ readOnly: true }}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'action.hover' } }}
                  />
                </Grid>

                <Grid item xs={12} sm={6} md={3}>
                  <TextField
                    fullWidth
                    size="small"
                    label="Department"
                    value={formDepartment}
                    InputProps={{ readOnly: true }}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'action.hover' } }}
                  />
                </Grid>

                <Grid item xs={12} sm={6} md={3}>
                  <TextField
                    fullWidth
                    size="small"
                    label="Approver (Requester's Manager)"
                    value={formApprover}
                    onChange={(e) => setFormApprover(e.target.value)}
                    placeholder="Enter approver name"
                  />
                </Grid>

                <Grid item xs={12} sm={6} md={3}>
                  <TextField
                    fullWidth
                    size="small"
                    label="Project Code"
                    value={formProjectCode}
                    onChange={(e) => setFormProjectCode(e.target.value)}
                  />
                </Grid>

                <Grid item xs={12} sm={6} md={3}>
                  <TextField
                    fullWidth
                    size="small"
                    label="Project Name"
                    value={formProjectName}
                    onChange={(e) => setFormProjectName(e.target.value)}
                  />
                </Grid>

                <Grid item xs={12} sm={6} md={3}>
                  <Autocomplete
                    fullWidth
                    size="small"
                    options={costCentreOptions}
                    getOptionLabel={(opt) => opt.label}
                    value={costCentreOptions.find(opt => opt.value === formCostCentre) || null}
                    onChange={(_, value) => setFormCostCentre(value?.value || '')}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        fullWidth
                        size="small"
                        label="Cost Centre"
                        placeholder="Select cost centre"
                      />
                    )}
                  />
                </Grid>

                <Grid item xs={12} sm={6} md={3}>
                  <TextField
                    fullWidth
                    size="small"
                    label="Required Date"
                    type="date"
                    value={formRequiredByDate}
                    onChange={(e) => setFormRequiredByDate(e.target.value)}
                    InputProps={{
                      startAdornment: (
                        <InputAdornment position="start">
                          <Box sx={{ mr: 0.5, color: 'text.secondary' }}>
                            <Calendar size={16} />
                          </Box>
                        </InputAdornment>
                      ),
                    }}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'action.hover' } }}
                  />
                </Grid>
              </Grid>

              <Divider sx={{ my: 1 }} />
              <Box sx={{ mb: 1 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 700, color: 'text.primary' }}>
                  Item Lines
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Add each material / service line item. Amount is calculated as Qty × Rate.
                </Typography>
              </Box>
              <TableContainer component={Paper} elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '8px', mb: 1, flexShrink: 0 }}>
                <Table size="small">
                  <TableHead sx={{ bgcolor: 'background.default' }}>
                    <TableRow>
                      <TableCell sx={{ width: 40 }} />
                      <TableCell>Material / Service Code</TableCell>
                      <TableCell>Item &amp; Description</TableCell>
                      <TableCell sx={{ minWidth: 75, maxWidth: 95, whiteSpace: 'normal', lineHeight: 1.1 }}>
                        Data Sheet*
                      </TableCell>
                      <TableCell sx={{ minWidth: 70 }}>HSN / SAC</TableCell>
                      <TableCell sx={{ minWidth: 60 }}>UOM</TableCell>
                      <TableCell sx={{ minWidth: 60 }}>Qty</TableCell>
                      <TableCell sx={{ minWidth: 70 }}>Rate (₹)</TableCell>
                      <TableCell sx={{ minWidth: 80 }}>Budget Amount (₹)</TableCell>
                      <TableCell sx={{ minWidth: 70 }}>Amount (₹)</TableCell>
                      <TableCell>Remarks</TableCell>
                      <TableCell align="right" sx={{ width: 52 }} />
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {formItems.map((row, index) => (
                      <TableRow key={index} sx={{ '&:last-child td, &:last-child th': { borderBottom: 0 } }}>
                        <TableCell sx={{ fontWeight: 700, color: '#64748B' }}>{row.s_no}</TableCell>
                        <TableCell>
                          <TextField
                            fullWidth
                            size="small"
                            value={row.material_service_code}
                            onChange={(e) => updateItemField(index, 'material_service_code', e.target.value)}
                            sx={{ m: -1.5 }}
                          />
                        </TableCell>
                        <TableCell>
                          <TextField
                            fullWidth
                            size="small"
                            value={row.item_description}
                            onChange={(e) => updateItemField(index, 'item_description', e.target.value)}
                            sx={{ m: -1.5 }}
                          />
                        </TableCell>
                        <TableCell>
                          <FormControl fullWidth size="small" sx={{ m: -1.5 }}>
                            <Select
                              value={row.drawing_specs_yn === 'Y' ? 'Yes' : 'No'}
                              onChange={(e) => updateItemField(index, 'drawing_specs_yn', (e.target.value === 'Yes' ? 'Y' : 'N') as 'Y' | 'N')}
                              displayEmpty
                            >
                              <MenuItem value="Y">Yes</MenuItem>
                              <MenuItem value="N">No</MenuItem>
                            </Select>
                          </FormControl>
                        </TableCell>
                        <TableCell>
                          <TextField
                            fullWidth
                            size="small"
                            value={row.hsn_sac}
                            onChange={(e) => updateItemField(index, 'hsn_sac', e.target.value)}
                            sx={{ m: -1.5 }}
                          />
                        </TableCell>
                        <TableCell sx={{ minWidth: 70, maxWidth: 90 }}>
                          <FormControl fullWidth size="small" sx={{ m: -1.5, minWidth: 60 }}>
                            <Select
                              value={uomOptions.some((option) => option.value === row.uom) ? row.uom : 'Nos'}
                              disabled={uomsLoading || uomOptions.length === 0}
                              displayEmpty
                              renderValue={(value) =>
                                value || (uomsLoading ? 'Loading…' : 'Configure UOM')
                              }
                              onChange={(e) => updateItemField(index, 'uom', e.target.value)}
                              sx={{ '& .MuiSelect-select': { minWidth: 60, textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' } }}
                            >
                              {uomOptions.map((option) => (
                                <MenuItem key={option.id} value={option.value}>
                                  {option.label}
                                </MenuItem>
                              ))}
                            </Select>
                          </FormControl>
                        </TableCell>
                        <TableCell>
                          <TextField
                            fullWidth
                            size="small"
                            type="number"
                            value={row.qty}
                            onChange={(e) => updateItemField(index, 'qty', Number(e.target.value || 0))}
                            sx={numberFieldSx}
                          />
                        </TableCell>
                        <TableCell>
                          <TextField
                            fullWidth
                            size="small"
                            type="number"
                            value={row.rate}
                            onChange={(e) => updateItemField(index, 'rate', Number(e.target.value || 0))}
                            sx={numberFieldSx}
                          />
                        </TableCell>
                        <TableCell>
                          <TextField
                            fullWidth
                            size="small"
                            type="number"
                            value={row.budget_amount}
                            onChange={(e) => updateItemField(index, 'budget_amount', Number(e.target.value || 0))}
                            sx={numberFieldSx}
                          />
                        </TableCell>
                        <TableCell
                          sx={{ fontWeight: 700, color: '#04552B' }}
                        >
                          ₹{(row.amount || 0).toLocaleString()}
                        </TableCell>
                        <TableCell>
                          <TextField
                            fullWidth
                            size="small"
                            value={row.remarks}
                            onChange={(e) => updateItemField(index, 'remarks', e.target.value)}
                            sx={{ m: -1.5 }}
                          />
                        </TableCell>
                        <TableCell align="right">
                          <IconButton
                            size="small"
                            onClick={() => removeItemRow(index)}
                            sx={{ color: '#DC2626', p: 0.5 }}
                            title="Remove row"
                          >
                            <Trash2 size={16} />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
              <Box sx={{ display: 'flex', justifyContent: 'flex-start', gap: 1, mt: 0.5, mb: 1, flexShrink: 0 }}>
                <Button
                  variant="outlined"
                  size="small"
                  startIcon={<Plus size={14} />}
                  onClick={addItemRow}
                  sx={{ textTransform: 'none', fontWeight: 600 }}
                >
                  Add Item Line
                </Button>
                {formItems.length > 0 && (
                  <Typography variant="caption" color="text.secondary" sx={{ mt: 0.4, ml: 1 }}>
                    Total: ₹{totalItemsAmount.toLocaleString()}
                  </Typography>
                )}
              </Box>

              {/* Notes / Purpose + Attachment */}
              <Grid container spacing={2} sx={{ mb: 1 }}>
                <Grid item xs={12} md={8}>
                  <Box>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700, color: 'text.primary', mb: 0.5 }}>
                      Notes / Purpose
                    </Typography>
                  </Box>
                  <TextField
                    fullWidth
                    size="small"
                    multiline
                    rows={2}
                    label="Notes / Purpose"
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                  />
                </Grid>
                <Grid item xs={12} md={4}>
                  <Box>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700, color: 'text.primary', mb: 0.5 }}>
                      Attachment
                    </Typography>
                  </Box>
                  <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1, height: 120, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1, cursor: 'pointer', '&:hover': { borderColor: '#04552B', bgcolor: '#f0fdf4' } }}
                    onClick={handleOpenAttachmentDialog}>
                    <Paperclip size={20} color="#04552B" />
                    <Typography variant="caption" color="text.secondary" sx={{ textAlign: 'center', fontWeight: 600 }}>
                      Add Attachment
                    </Typography>
                    <input ref={attachmentFileInputRef} type="file" hidden accept="image/*,.pdf,.doc,.docx" onChange={handleAttachmentUpload} />
                  </Box>
                  {formAttachments.length > 0 && (
                    <Box sx={{ mt: 1, maxHeight: 120, overflowY: 'auto', borderTop: '1px solid', borderColor: 'divider', pt: 0.5 }}>
                      {formAttachments.map((a) => (
                        <Box key={a.id} sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 1, py: 0.5, fontSize: '0.75rem', borderBottom: '1px solid', borderColor: 'divider' }}>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flex: 1, minWidth: 0 }}>
                            <Paperclip size={14} color="#04552B" />
                            <a href={a.data_url || `#`} target="_blank" rel="noopener noreferrer" style={{ color: '#1976d2', textDecoration: 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</a>
                          </Box>
                          <IconButton size="small" onClick={() => handleDeleteAttachment(a)} sx={{ p: 0.5, color: 'text.secondary', '&:hover': { color: '#DC2626' } }} title="Delete">
                            <Trash2 size={14} />
                          </IconButton>
                        </Box>
                      ))}
                    </Box>
                  )}
                  {pendingAttachments.length > 0 && (
                    <Box sx={{ mt: 1, maxHeight: 120, overflowY: 'auto', borderTop: '1px solid', borderColor: 'divider', pt: 0.5 }}>
                      <Typography variant="caption" color="text.secondary" sx={{ px: 1 }}>
                        Pending upload — files will be attached when you submit
                      </Typography>
                      {pendingAttachments.map((attachment) => (
                        <Box key={attachment.id} sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 1, py: 0.5, fontSize: '0.75rem', borderBottom: '1px solid', borderColor: 'divider' }}>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flex: 1, minWidth: 0 }}>
                            <Paperclip size={14} color="#04552B" />
                            <Typography noWrap sx={{ fontSize: '0.75rem' }}>{attachment.name}</Typography>
                          </Box>
                          <IconButton
                            size="small"
                            onClick={() => setPendingAttachments((prev) => prev.filter((item) => item.id !== attachment.id))}
                            sx={{ p: 0.5, color: 'text.secondary', '&:hover': { color: '#DC2626' } }}
                            title="Remove pending file"
                          >
                            <Trash2 size={14} />
                          </IconButton>
                        </Box>
                      ))}
                    </Box>
                  )}
                </Grid>
              </Grid>
            </DialogContent>
          </form>
          </Box>
        </Dialog>
      )}

      {/* ── Legacy Material Detail Drawer (When active tab is Material) ────── */}
      {!isIT && (
        <Drawer anchor="right" open={Boolean(selectedDetailItem)} onClose={() => setSelectedDetailItem(null)} PaperProps={{ sx: { width: { xs: '100%', sm: 520 }, p: 3 } }}>
          {selectedDetailItem && (
            <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2 }}>
                <Box>
                  <Typography variant="overline" sx={{ fontWeight: 800, color: '#04552B', letterSpacing: 1 }}>
                    {selectedDetailItem.id} • MATERIAL REQUISITION
                  </Typography>
                  <Typography variant="h6" sx={{ fontWeight: 700, mt: 0.5 }}>
                    {selectedDetailItem.title}
                  </Typography>
                </Box>
                <IconButton onClick={() => setSelectedDetailItem(null)} size="small">
                  <XCircle size={20} />
                </IconButton>
              </Box>

              <Divider sx={{ mb: 2.5 }} />

              <Box sx={{ display: 'flex', gap: 1, mb: 2.5 }}>
                {getStatusChip(selectedDetailItem.status)}
                {getPriorityChip(selectedDetailItem.priority)}
                <Chip label={selectedDetailItem.category} size="small" variant="outlined" />
              </Box>

              <Grid container spacing={2} sx={{ mb: 3 }}>
                <Grid item xs={6}>
                  <Typography variant="caption" color="textSecondary">Quantity</Typography>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                    {selectedDetailItem.quantity} {selectedDetailItem.unit}
                  </Typography>
                </Grid>
                <Grid item xs={6}>
                  <Typography variant="caption" color="textSecondary">Est. Total Cost</Typography>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#15803D' }}>
                    ₹{(selectedDetailItem.total_cost || 0).toLocaleString()}
                  </Typography>
                </Grid>
                <Grid item xs={6}>
                  <Typography variant="caption" color="textSecondary">Request No</Typography>
                  <Typography variant="subtitle2" sx={{ fontWeight: 600, fontFamily: 'monospace' }}>
                    {selectedDetailItem.request_no || '—'}
                  </Typography>
                </Grid>
                <Grid item xs={6}>
                  <Typography variant="caption" color="textSecondary">Request Date</Typography>
                  <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>{formatDate(selectedDetailItem.request_date)}</Typography>
                </Grid>
                <Grid item xs={6}>
                  <Typography variant="caption" color="textSecondary">Department</Typography>
                  <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>{selectedDetailItem.department}</Typography>
                </Grid>
                <Grid item xs={6}>
                  <Typography variant="caption" color="textSecondary">Requested By</Typography>
                  <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>{selectedDetailItem.requested_by}</Typography>
                </Grid>
                <Grid item xs={6}>
                  <Typography variant="caption" color="textSecondary">Approver</Typography>
                  <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>{selectedDetailItem.approver || '—'}</Typography>
                </Grid>
                <Grid item xs={6}>
                  <Typography variant="caption" color="textSecondary">Project Code / Name</Typography>
                  <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
                    {selectedDetailItem.project_code || '—'}{selectedDetailItem.project_name ? ` • ${selectedDetailItem.project_name}` : ''}
                  </Typography>
                </Grid>
              </Grid>

              {selectedDetailItem.material_items && selectedDetailItem.material_items.length > 0 && (
                <Box sx={{ mb: 2 }}>
                  <Typography variant="caption" color="textSecondary" sx={{ mb: 1 }}>
                    Item Lines
                  </Typography>
                  <Table size="small">
                    <TableBody>
                      {selectedDetailItem.material_items.map((row) => (
                        <TableRow key={row.s_no} sx={{ '&:last-child td': { borderBottom: 0 } }}>
                          <TableCell sx={{ width: 40, fontWeight: 700, color: '#64748B' }}>{row.s_no}</TableCell>
                          <TableCell sx={{ fontWeight: 600, minWidth: 120 }}>{row.item_description}</TableCell>
                          <TableCell sx={{ minWidth: 70 }}>{row.qty} {row.uom}</TableCell>
                          <TableCell sx={{ minWidth: 70 }}>₹{(row.rate || 0).toLocaleString()}</TableCell>
                          <TableCell sx={{ minWidth: 70, fontWeight: 700, color: '#04552B' }}>
                            ₹{(row.amount || 0).toLocaleString()}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Box>
              )}

              {/* Approve/Reject buttons for Approver */}
              {canView && (selectedDetailItem.status === 'SUBMITTED' || selectedDetailItem.status === 'MANAGER_APPROVAL') &&
                loggedUser?.full_name === selectedDetailItem.approver && canApprove && (
                  <Box sx={{ mb: 2, display: 'flex', gap: 1.5 }}>
                    <Button
                      variant="contained"
                      color="success"
                      fullWidth
                      startIcon={<CheckCircle2 size={16} />}
                      onClick={() => {
                        handleUpdateStatus(selectedDetailItem.id, 'APPROVED');
                        setSelectedDetailItem(null);
                      }}
                      sx={{ borderRadius: '8px', textTransform: 'none', fontWeight: 600 }}
                    >
                      Approve
                    </Button>
                    <Button
                      variant="contained"
                      color="error"
                      fullWidth
                      startIcon={<XCircle size={16} />}
                      onClick={() => {
                        const reason = window.prompt('Enter rejection reason:');
                        if (reason !== null && reason.trim()) {
                          handleUpdateStatus(selectedDetailItem.id, 'REJECTED', reason.trim());
                          setSelectedDetailItem(null);
                        }
                      }}
                      sx={{ borderRadius: '8px', textTransform: 'none', fontWeight: 600 }}
                    >
                      Reject
                    </Button>
                  </Box>
                )}

              {/* Store Manager status progression buttons (post-approval stage) */}
              {isStoreManager && Boolean(STORE_MANAGER_STATUS_ORDER[selectedDetailItem.status]) && (
                <Box sx={{ mb: 2 }}>
                  <Typography variant="caption" color="textSecondary" sx={{ mb: 0.75, fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                    Store Manager — Next Status
                  </Typography>
                  <Button
                    variant="contained"
                    color="primary"
                    fullWidth
                    startIcon={<Truck size={16} />}
                    onClick={handleUpdateStoreManagerStatus}
                    sx={{ borderRadius: '8px', textTransform: 'none', fontWeight: 600, '&:hover': { bgcolor: '#04552B' } }}
                  >
                    {STORE_MANAGER_STATUS_ORDER[selectedDetailItem.status].replace('_', ' ')}
                  </Button>
                </Box>
              )}

              <Box sx={{ mt: 'auto', pt: 2, display: 'flex', gap: 1.5 }}>
                {canEdit && (
                  <Button
                    variant="outlined"
                    fullWidth
                    startIcon={<Edit3 size={16} />}
                    onClick={() => {
                      const item = selectedDetailItem;
                      setSelectedDetailItem(null);
                      handleOpenEdit(item);
                    }}
                    sx={{ borderRadius: '8px', textTransform: 'none', fontWeight: 600 }}
                  >
                    Edit Requisition
                  </Button>
                )}
                {canDelete && (
                  <Button
                    variant="contained"
                    color="error"
                    fullWidth
                    startIcon={<Trash2 size={16} />}
                    onClick={() => handleDeleteItem(selectedDetailItem.id)}
                    sx={{ borderRadius: '8px', textTransform: 'none', fontWeight: 600 }}
                  >
                    Delete
                  </Button>
                )}
                <Button
                  variant="outlined"
                  fullWidth
                  startIcon={<Printer size={16} />}
                  onClick={() => printRequirement(selectedDetailItem)}
                  sx={{ borderRadius: '8px', textTransform: 'none', fontWeight: 600 }}
                >
                  Print
                </Button>
              </Box>
            </Box>
          )}
        </Drawer>
      )}
    </Box>
  );
}
