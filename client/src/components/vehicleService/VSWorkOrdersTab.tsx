import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  Grid,
  IconButton,
  InputAdornment,
  InputLabel,
  Menu,
  MenuItem,
  Paper,
  Rating,
  Select,
  Tab,
  Tabs,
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
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  BatteryCharging,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
    Cpu,
    Download,
    ExternalLink,
    FileText,
    Filter,
    History,
    Image,
    MapPin,
    MessageSquare,
    MoreVertical,
    Plus,
    Printer,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Sliders,
  Trash2,
  Upload,
  User,
  Wrench,
  X,
  Zap,
  Calendar,
  CheckSquare,
  Timer,
  Gauge,
  FileImage,
  FileQuestion,
  Edit2,
  Eye,
  Trash2 as TrashIcon,
} from 'lucide-react';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { usePermission } from '@/context/AuthPermissionContext';
import { useToast } from '@/components/ui/ToastHost';
import { printWorkOrder } from '@/components/print';
import { useDropdownOptionsQuery, useUsersQuery } from '@/api/mastersApi';
import { AppDropdown } from '@/components/ui/AppDropdown';
import WorkOrderForm, { OdooFieldRow, OdooSectionHeader, odooStandardInputSx } from './WorkOrderForm';
import ComponentsPanel from './ComponentsPanel';
import { PDI_CHECK_ITEMS } from './pdiConstants';
import { inventoryApi } from '@/api/inventoryApi';
import { LocationDisplay, formatNoteLocation, useResolvedAddress } from '@/utils/geolocation';
import { formatDate, formatDateTime } from '@/utils/format';
import StandardDateInput from '@/components/common/StandardDateInput';

function formatDuration(createdAt: string, closedAt?: string | null): string {
  const endMs = closedAt ? new Date(closedAt).getTime() : Date.now();
  const diffMs = endMs - new Date(createdAt).getTime();
  if (diffMs < 0) return '—';
  const totalMins = Math.floor(diffMs / 60_000);
  const days = Math.floor(totalMins / 1440);
  const hours = Math.floor((totalMins % 1440) / 60);
  const mins = totalMins % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

function formatServiceElapsed(startedAt: string | null, endedAt: string | null, serviceHours: number | null, now: number): string {
  const elapsedMs = startedAt && !endedAt
    ? Math.max(0, now - new Date(startedAt).getTime())
    : serviceHours !== null
      ? serviceHours * 60 * 60 * 1000
      : startedAt && endedAt
        ? Math.max(0, new Date(endedAt).getTime() - new Date(startedAt).getTime())
        : null;
  if (elapsedMs === null || !Number.isFinite(elapsedMs)) return '—';

  const totalSeconds = Math.floor(elapsedMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${hours}h ${minutes}m ${seconds}s`;
}

// Status-based required field validation
function getRequiredFieldsForStatus(fields: VSCustomFieldDefinition[], status: string): VSCustomFieldDefinition[] {
  return fields.filter((field) => {
    if (!field.is_required) return false;
    // If field has status-specific required rules, check them
    if (field.required_by_status) {
      return field.required_by_status[status] === true;
    }
    // Default: required for all statuses
    return true;
  });
}

function validateRequiredFields(values: Record<string, any>, requiredFields: VSCustomFieldDefinition[]): string[] {
  const errors: string[] = [];
  requiredFields.forEach((field) => {
    const value = values[String(field.id)];
    if (value === undefined || value === null || value === '') {
      errors.push(`${field.label} is required`);
    }
  });
  return errors;
}

// OTP Countdown Component
function OTPCountdown({ expiresAt }: { expiresAt: string }) {
  const [timeLeft, setTimeLeft] = useState<string>('');

  useEffect(() => {
    const updateTimer = () => {
      const diff = new Date(expiresAt).getTime() - Date.now();
      if (diff <= 0) {
        setTimeLeft('Expired');
        return;
      }
      const minutes = Math.floor(diff / 60000);
      const seconds = Math.floor((diff % 60000) / 1000);
      setTimeLeft(`${minutes}:${seconds.toString().padStart(2, '0')}`);
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [expiresAt]);

  return <span>{timeLeft}</span>;
}

// Custom Field Renderer Component
interface CustomFieldRendererProps {
  field: VSCustomFieldDefinition;
  value: any;
  onChange: (fieldId: number, value: any) => void;
  users: { id: number; full_name: string; department?: string }[];
  uploadFile: (file: File) => Promise<any>;
  disabled?: boolean;
}

function CustomFieldRenderer({ field, value, onChange, users, uploadFile, disabled = false }: CustomFieldRendererProps) {
  const [filePreview, setFilePreview] = useState<{ previewUrl: string | null; originalName: string; mimeType: string | null } | null>(null);
  const [uploading, setUploading] = useState(false);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    setUploading(true);
    try {
      const result = await uploadFile(file);
      onChange(field.id, result.filename); // Store filename as value
      setFilePreview({
        previewUrl: result.preview_url || result.url,
        originalName: result.original_name,
        mimeType: result.mime_type,
      });
    } catch (err) {
      console.error('File upload failed:', err);
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = () => {
    if (filePreview?.previewUrl) {
      const link = document.createElement('a');
      link.href = filePreview.previewUrl;
      link.download = filePreview.originalName || 'file';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  const handlePreview = () => {
    if (filePreview?.previewUrl) {
      window.open(filePreview.previewUrl, '_blank');
    }
  };

  const isImage = filePreview?.mimeType?.startsWith('image/') || false;
  const isPdf = filePreview?.mimeType === 'application/pdf' || filePreview?.originalName?.toLowerCase().endsWith('.pdf');

  const handleValueChange = (newValue: any) => {
    onChange(field.id, newValue);
  };

  // Timer field: HH:MM format
  if (field.field_type === 'timer') {
    return (
      <TextField
        label={field.label}
        placeholder={field.placeholder || 'HH:MM'}
        value={value || ''}
        onChange={(e) => handleValueChange(e.target.value)}
        fullWidth
        size="small"
        disabled={disabled || field.is_readonly}
        inputProps={{
          pattern: '^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$',
          maxLength: 5,
        }}
        helperText={field.help_text}
        sx={{ '& .MuiOutlinedInput-root': { fontSize: 13.5 } }}
      />
    );
  }

  // Number field
  if (field.field_type === 'number') {
    return (
      <TextField
        label={field.label}
        placeholder={field.placeholder}
        type="number"
        value={value || ''}
        onChange={(e) => handleValueChange(e.target.value)}
        fullWidth
        size="small"
        disabled={disabled || field.is_readonly}
        helperText={field.help_text}
        sx={{ '& .MuiOutlinedInput-root': { fontSize: 13.5 } }}
      />
    );
  }

  // Date field
  if (field.field_type === 'date') {
    return (
      <Box>
        <StandardDateInput
          label={field.label}
          value={value || ''}
          onChange={(val) => handleValueChange(val)}
          fullWidth
          size="small"
          disabled={disabled || field.is_readonly}
          sx={{ '& .MuiOutlinedInput-root': { fontSize: 13.5 } }}
        />
        {field.help_text && (
          <Typography variant="caption" color="text.secondary" sx={{ ml: 1.5 }}>
            {field.help_text}
          </Typography>
        )}
      </Box>
    );
  }

  // User dropdown (filtered by department)
  if (field.field_type === 'user') {
    const filterByDept = field.user_config?.filter_by_department;
    const deptField = field.user_config?.department_field;
    // For now, show all users. Department filtering would need the user's department
    const filteredUsers = users; // In real implementation, filter by department
    
    return (
      <AppDropdown
        label={field.label}
        value={value || ''}
        emptyLabel="Select user"
        allowEmpty={!field.is_required}
        options={filteredUsers.map((u) => ({ value: String(u.id), label: u.full_name }))}
        onChange={(val) => handleValueChange(val ? Number(val) : '')}
        disabled={disabled || field.is_readonly}
        helperText={field.help_text}
        size="small"
      />
    );
  }

  // Dropdown field
  if (field.field_type === 'dropdown') {
    const options = field.options || [];
    return (
      <AppDropdown
        label={field.label}
        value={value || ''}
        emptyLabel={field.placeholder || 'Select option'}
        allowEmpty={!field.is_required}
        options={options.map((opt) => ({ value: opt.value, label: opt.label }))}
        onChange={(val) => handleValueChange(val)}
        disabled={disabled || field.is_readonly}
        helperText={field.help_text}
        size="small"
      />
    );
  }

  // File field
  if (field.field_type === 'file') {
    return (
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
        <input
          type="file"
          accept={field.file_config?.allowed_extensions?.join(',') || '*'}
          onChange={handleFileUpload}
          disabled={disabled || field.is_readonly || uploading}
          style={{ display: 'none' }}
          id={`custom-field-file-${field.id}`}
        />
        <Button
          variant="outlined"
          size="small"
          startIcon={uploading ? <CircularProgress size={16} /> : <Upload size={16} />}
          onClick={() => document.getElementById(`custom-field-file-${field.id}`)?.click()}
          disabled={disabled || field.is_readonly || uploading}
          fullWidth
        >
          {uploading ? 'Uploading...' : 'Select File'}
        </Button>
        {filePreview && (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              {/* Image Preview */}
              {isImage && (
                <Box sx={{ border: '1px solid #e0e0e0', borderRadius: 1, overflow: 'hidden', maxWidth: 300 }}>
                  <img 
                    src={filePreview.previewUrl} 
                    alt={filePreview.originalName} 
                    style={{ maxWidth: '100%', height: 'auto', display: 'block' }}
                    onClick={handlePreview}
                  />
                </Box>
              )}
            
              {/* PDF Preview */}
              {isPdf && (
                <Box sx={{ border: '1px solid #e0e0e0', borderRadius: 1, overflow: 'hidden', maxWidth: 500 }}>
                  <iframe 
                    src={`${filePreview.previewUrl}#toolbar=0&navpanes=0&scrollbar=0`}
                    style={{ width: '100%', height: '400px', border: 'none', display: 'block' }}
                    title={filePreview.originalName}
                  />
                </Box>
              )}
            
              {/* File info and actions */}
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, p: 1, bgcolor: '#f5f5f5', borderRadius: 1, flexWrap: 'wrap' }}>
                {isImage ? <Image size={16} color="primary" /> : isPdf ? <FileText size={16} color="primary" /> : <FileText size={16} color="primary" />}
                <Typography variant="body2" color="primary" sx={{ flex: 1, cursor: 'pointer', minWidth: 0 }} onClick={handlePreview} noWrap>
                  {filePreview.originalName}
                </Typography>
                <IconButton size="small" onClick={handleDownload} aria-label="Download" disabled={disabled || field.is_readonly}>
                  <Download size={16} />
                </IconButton>
                <IconButton size="small" onClick={() => { setFilePreview(null); onChange(field.id, ''); }} aria-label="Remove" disabled={disabled || field.is_readonly}>
                  <X size={14} />
                </IconButton>
              </Box>
            </Box>
          )}
          {field.help_text && <Typography variant="caption" color="text.secondary">{field.help_text}</Typography>}
        </Box>
      );
    }

  // Default text field
  return (
    <TextField
      label={field.label}
      placeholder={field.placeholder}
      value={value || ''}
      onChange={(e) => handleValueChange(e.target.value)}
      fullWidth
      size="small"
      multiline={field.field_type === 'textarea'}
      rows={field.field_type === 'textarea' ? 3 : 1}
      disabled={disabled || field.is_readonly}
      helperText={field.help_text}
      sx={{ '& .MuiOutlinedInput-root': { fontSize: 13.5 } }}
    />
  );
}

import {
  vehicleServiceApi,
  useAddVSComplaintNoteMutation,
  useCloseVSComplaintMutation,
  useAddVSComplaintIssueMatrixItemsMutation,
  useCreateVSComplaintMutation,
  useCreateVSTechnicianAdviceMutation,
  useDeleteVSTechnicianAdviceMutation,
  useDeleteVSComplaintIssueMatrixItemMutation,
  useDeleteVSComplaintMutation,
  useGetVSTechnicianAdviceQuery,
  useGetVSIssueMatrixConfigQuery,
  useGetVSComplaintIssueMatrixItemsQuery,
  useGetVSComplaintsQuery,
  useGetVSPublicCategoriesQuery,
  useGetVSKitsQuery,
  useGetVSVehiclesQuery,
  useReplaceVSComponentMutation,
  useUpdateVSComplaintMutation,
  useUpdateVSTechnicianAdviceMutation,
  useSendVSComplaintOTPMutation,
  useVerifyVSComplaintOTPMutation,
  useUploadInitialChecklistMutation,
  useUploadMasterChecklistMutation,
  useUploadComplaints8DMutation,
  useUploadCanDataMutation,
  useUploadIotDataMutation,
  useUploadVehicleImagesMutation,
  // Custom Fields
    useGetCustomFieldDefinitionsQuery,
    useGetCustomFieldDefinitionsForComplaintQuery,
    useGetCustomFieldValuesForComplaintQuery,
    useUpsertCustomFieldValuesForComplaintMutation,
    useUploadCustomFieldFileMutation,
  } from '@/api/vehicleServiceApi';
import {
  vsWorkflowApi,
  useGetVSWorkflowCaseQuery,
  useSaveVSPDIRMutation,
} from '@/api/vsWorkflowApi';
import type {
  VSComplaint,
  VSComplaintCloseRequest,
  VSComplaintCreate,
  VSComplaintUpdate,
  VSKit,
  VSVehicle,
  VSCustomFieldDefinition,
  VSComplaintCustomFieldValue,
  VSTechnicianAdvice,
} from '@/types/vehicleService';

const SEVERITY_COLORS: Record<string, string> = {
  CRITICAL: '#ef4444',
  HIGH: '#f97316',
  MEDIUM: '#f59e0b',
  LOW: '#10b981',
};

const STATUS_COLORS: Record<string, 'default' | 'primary' | 'secondary' | 'error' | 'info' | 'success' | 'warning'> = {
  OPEN: 'error',
  ACKNOWLEDGED: 'warning',
  ASSIGNED: 'info',
  IN_PROGRESS: 'primary',
  RESOLVED: 'success',
  CLOSED: 'default',
};

const WORKFLOW_STATUS_STAGES = [
  { key: 'OPEN', label: 'OPEN', color: '#2563EB', bg: '#EFF6FF', border: '#BFDBFE', tip: 'Newly registered complaints awaiting acknowledgement' },
  { key: 'ACKNOWLEDGED', label: 'ACKNOWLEDGED', color: '#059669', bg: '#ECFDF5', border: '#A7F3D0', tip: 'Verified and acknowledged complaints' },
  { key: 'ASSIGNED', label: 'ASSIGNED', color: '#0891B2', bg: '#CFFAFE', border: '#A5F3FC', tip: 'Assigned to service technician' },
  { key: 'IN_PROGRESS', label: 'IN PROGRESS', color: '#7C3AED', bg: '#F3E8FF', border: '#DDD6FE', tip: 'Under active repair or diagnostic check' },
  { key: 'RESOLVED', label: 'RESOLVED', color: '#D97706', bg: '#FEF3C7', border: '#FDE68A', tip: 'Repairs completed, pending final closure' },
  { key: 'CLOSED', label: 'CLOSED', color: '#475569', bg: '#F8FAFC', border: '#CBD5E1', tip: 'Closed work orders with customer feedback' },
];

const ISSUE_MATRIX_PICKER_COLUMN_WIDTHS: Record<string, number> = {
  Issue: 220,
  System: 170,
  Subsystem: 160,
  Priority: 90,
  'Safety Risk': 110,
  'Operable Vehicle': 130,
  'Diagnostic Method': 190,
  'Action Type': 140,
  'Corrective Action': 260,
  'Part ID': 140,
  Qty: 70,
  SOP: 180,
  'Labour Time in Minutes': 150,
  'Serviceable Location': 190,
  Warranty: 100,
  'Warranty Policy': 280,
  'Loaner Vehicle Required': 160,
  'Part Cost': 110,
  'Rework Cost (Software, Connector, Terminal)': 230,
  'Labour Cost': 120,
  'Root Cause Category': 180,
  'Issue Code': 150,
};

export default function VSWorkOrdersTab() {
  const [search, setSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

  // Unfiltered complaints for status pipeline counts
  const { data: allComplaints = [] } = useGetVSComplaintsQuery({});

  // Filtered complaints for table
  const { data: complaints = [], isLoading, refetch } = useGetVSComplaintsQuery({
    search: search || undefined,
    severity: severityFilter || undefined,
    status: statusFilter || undefined,
    category: categoryFilter || undefined,
  });

  const { data: vehicles = [] } = useGetVSVehiclesQuery();
  const { data: kits = [] } = useGetVSKitsQuery();
  const { data: users = [] } = useUsersQuery();
  const serviceUsers = useMemo(
    () => users.filter((u) => (u.departments || []).some((d) => d.trim().toLowerCase() === 'service')),
    [users],
  );
  const {
    data: complaintCategories = [],
    isLoading: isComplaintCategoriesLoading,
    isError: isComplaintCategoriesError,
  } = useGetVSPublicCategoriesQuery();
  const {
    data: sourceOptions = [],
    isLoading: isSourceOptionsLoading,
  } = useDropdownOptionsQuery('source');
  const {
    data: serviceLocationOptions = [],
    isLoading: isServiceLocationOptionsLoading,
  } = useDropdownOptionsQuery('service_location');
  const {
    data: serviceTypeOptions = [],
    isLoading: isServiceTypeOptionsLoading,
  } = useDropdownOptionsQuery('service_type');

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {
      OPEN: 0,
      ACKNOWLEDGED: 0,
      ASSIGNED: 0,
      IN_PROGRESS: 0,
      RESOLVED: 0,
      CLOSED: 0,
    };
    allComplaints.forEach((c) => {
      if (counts[c.status] !== undefined) {
        counts[c.status]++;
      }
    });
    return counts;
  }, [allComplaints]);

  const handlePillClick = (statusKey: string) => {
    if (statusFilter === statusKey) {
      setStatusFilter('');
    } else {
      setStatusFilter(statusKey);
    }
  };

  const { isSuperAdmin, can } = usePermission();
  const dispatch = useAppDispatch();
  const currentUser = useAppSelector((state) => state.auth.user);
  const isAdminUser = isSuperAdmin || currentUser?.role === 'ADMIN';
  const canDeleteWorkOrder = isAdminUser;

  const { showToast } = useToast();

  // Mutations
  const [createComplaint, { isLoading: isCreating }] = useCreateVSComplaintMutation();
  const [updateComplaint] = useUpdateVSComplaintMutation();
  const [deleteComplaint, { isLoading: isDeletingComplaint }] = useDeleteVSComplaintMutation();
  const [addNote, { isLoading: isAddingNote }] = useAddVSComplaintNoteMutation();
  const [closeComplaint, { isLoading: isClosing }] = useCloseVSComplaintMutation();
  const [replaceComponent, { isLoading: isReplacing }] = useReplaceVSComponentMutation();
  const [createTechnicianAdvice, { isLoading: isCreatingAdvice }] = useCreateVSTechnicianAdviceMutation();
  const [updateTechnicianAdvice, { isLoading: isUpdatingAdvice }] = useUpdateVSTechnicianAdviceMutation();
  const [deleteTechnicianAdvice] = useDeleteVSTechnicianAdviceMutation();
  const [addIssueMatrixItems, { isLoading: isAddingIssueMatrixItems }] = useAddVSComplaintIssueMatrixItemsMutation();
  const [deleteIssueMatrixItem] = useDeleteVSComplaintIssueMatrixItemMutation();
    const [sendOTP, { isLoading: isSendingOTP }] = useSendVSComplaintOTPMutation();
    const [verifyOTP, { isLoading: isVerifyingOTP }] = useVerifyVSComplaintOTPMutation();
        const [uploadInitialChecklist] = useUploadInitialChecklistMutation();
        const [uploadMasterChecklist] = useUploadMasterChecklistMutation();
        const [uploadComplaints8D] = useUploadComplaints8DMutation();
        const [uploadCanData] = useUploadCanDataMutation();
        const [uploadIotData] = useUploadIotDataMutation();
        const [uploadVehicleImages] = useUploadVehicleImagesMutation();

      // 3-dot Action Menu state
  const [actionMenuAnchor, setActionMenuAnchor] = useState<null | HTMLElement>(null);
  const [actionTargetComplaint, setActionTargetComplaint] = useState<VSComplaint | null>(null);

  const handleOpenActionMenu = (e: React.MouseEvent<HTMLElement>, complaint: VSComplaint) => {
    e.stopPropagation();
    setActionMenuAnchor(e.currentTarget);
    setActionTargetComplaint(complaint);
  };

  const handleCloseActionMenu = () => {
    setActionMenuAnchor(null);
    setActionTargetComplaint(null);
  };

  const handlePrintWorkOrder = async (complaint: VSComplaint) => {
    try {
      const [adviceRes, matrixRes, workflowRes, issuesRes, itemsRes] = await Promise.all([
        dispatch(
          vehicleServiceApi.endpoints.getVSTechnicianAdvice.initiate(complaint.id, { forceRefetch: true }),
        ),
        dispatch(
          vehicleServiceApi.endpoints.getVSComplaintIssueMatrixItems.initiate(complaint.id, { forceRefetch: true }),
        ),
        dispatch(
          vsWorkflowApi.endpoints.getVSWorkflowCase.initiate(complaint.id, { forceRefetch: true }),
        ),
        dispatch(
          inventoryApi.endpoints.listIssues.initiate({ complaint_id: complaint.id }, { forceRefetch: true }),
        ),
        dispatch(
          inventoryApi.endpoints.listItems.initiate({ is_active: true }),
        ),
      ]);

      const vehicle = vehicles.find((v) => v.id === complaint.vehicle_id);
      const kit =
        (vehicle?.kit_id ? kits.find((k) => k.id === vehicle.kit_id) : undefined) ||
        (vehicle?.kit_number ? kits.find((k) => k.kit_number === vehicle.kit_number) : undefined) ||
        (complaint.vehicle_number
          ? kits.find((k) => (k.vehicle_number || '').toUpperCase() === complaint.vehicle_number!.toUpperCase())
          : undefined);

      const getComponentSerial = (type: string) => {
        const fromKit = kit?.component_types?.find(
          (c) => c.component_type.toUpperCase() === type || c.label.toUpperCase().includes(type),
        )?.serial_number;
        if (fromKit) return fromKit;
        return vehicle?.components?.find(
          (c) => c.component_type.toUpperCase() === type || c.component_label.toUpperCase().includes(type),
        )?.serial_number;
      };

      const kitDetails = {
        kitNo: kit?.kit_number || vehicle?.kit_number || undefined,
        motorNo: getComponentSerial('MOTOR') || undefined,
        batteryNo: getComponentSerial('BATTERY') || undefined,
        controllerNo: getComponentSerial('CONTROLLER') || undefined,
      };

      const rawChecklist = workflowRes.data?.pdir_check?.pdir_checklist || {};
      const pdiChecklist: Record<string, boolean> = {};
      for (const item of PDI_CHECK_ITEMS) {
        pdiChecklist[item] = rawChecklist[item] === true;
      }

      const spareItemMap = Object.fromEntries((itemsRes.data ?? []).map((item) => [item.id, item]));

      await printWorkOrder({
        complaint,
        adviceItems: adviceRes.data ?? [],
        issueMatrixItems: matrixRes.data ?? [],
        kitDetails,
        pdiChecklist,
        spareIssues: issuesRes.data ?? [],
        spareItemMap,
      });
    } catch {
      showToast('Failed to prepare print view.', 'error');
    }
  };

  // Delete Work Order state
  const [deleteTargetComplaint, setDeleteTargetComplaint] = useState<VSComplaint | null>(null);

  const handleConfirmDeleteComplaint = async () => {
    if (!deleteTargetComplaint) return;
    try {
      await deleteComplaint(deleteTargetComplaint.id).unwrap();
      showToast(`Work Order '${deleteTargetComplaint.complaint_no}' deleted successfully`, 'success');
      setDeleteTargetComplaint(null);
      refetch();
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to delete work order.', 'error');
    }
  };

  // Dialog states
  const [isNewDialogOpen, setIsNewDialogOpen] = useState(false);
  const [showNewChangelog, setShowNewChangelog] = useState(false);
  const [showManageChangelog, setShowManageChangelog] = useState(false);
  const [selectedComplaint, setSelectedComplaint] = useState<VSComplaint | null>(null);
  const [selectedWorkOrderTab, setSelectedWorkOrderTab] = useState(0);
  const { data: selectedWorkflow } = useGetVSWorkflowCaseQuery(selectedComplaint?.id as number, {
    skip: !selectedComplaint,
  });
  const [saveVSPDIR] = useSaveVSPDIRMutation();
  const [newCustomerVoice, setNewCustomerVoice] = useState('');
  const [newTechnicianVoice, setNewTechnicianVoice] = useState('');
  const customerVoiceInputRef = useRef<HTMLInputElement | null>(null);
  const [editingAdviceId, setEditingAdviceId] = useState<number | null>(null);
  const [editingCustomerVoice, setEditingCustomerVoice] = useState('');
  const [editingTechnicianVoice, setEditingTechnicianVoice] = useState('');
  const [adviceConfirmAction, setAdviceConfirmAction] = useState<{
    type: 'done' | 'delete';
    advice: VSTechnicianAdvice;
  } | null>(null);
  const [isIssueMatrixPickerOpen, setIsIssueMatrixPickerOpen] = useState(false);
  const [issueMatrixSearch, setIssueMatrixSearch] = useState('');
  const [issueMatrixSystemFilter, setIssueMatrixSystemFilter] = useState('');
  const [expandedIssueSystems, setExpandedIssueSystems] = useState<Record<string, boolean>>({});
  const [selectedIssueRowIndexes, setSelectedIssueRowIndexes] = useState<number[]>([]);
  const { data: issueMatrixConfig, isLoading: isIssueMatrixConfigLoading } = useGetVSIssueMatrixConfigQuery();
  const {
    data: selectedIssueMatrixItems = [],
    isLoading: isSelectedIssueMatrixLoading,
    isError: isSelectedIssueMatrixError,
  } = useGetVSComplaintIssueMatrixItemsQuery(selectedComplaint?.id ?? 0, { skip: !selectedComplaint });
  const {
    data: technicianAdvice = [],
    isLoading: isAdviceLoading,
    isError: isAdviceError,
  } = useGetVSTechnicianAdviceQuery(selectedComplaint?.id ?? 0, { skip: !selectedComplaint });
  const issueMatrixHeaders = issueMatrixConfig?.headers ?? [];
  const systemColumnIndex = issueMatrixHeaders.indexOf('System');
  const issueCodeColumnIndex = issueMatrixHeaders.indexOf('Issue Code');
  const issueColumnIndex = issueMatrixHeaders.indexOf('Issue');
  const subsystemColumnIndex = issueMatrixHeaders.indexOf('Subsystem');
  const reworkCostColumnIndex = issueMatrixHeaders.indexOf('Rework Cost (Software, Connector, Terminal)');
  const labourCostColumnIndex = issueMatrixHeaders.indexOf('Labour Cost');
  const issueMatrixSystems = useMemo(
    () => [...new Set((issueMatrixConfig?.rows ?? []).map((row) => row[systemColumnIndex]?.trim()).filter(Boolean))].sort(),
    [issueMatrixConfig, systemColumnIndex],
  );
  const filteredIssueMatrixGroups = useMemo(() => {
    const searchTerm = issueMatrixSearch.trim().toLowerCase();
    const groups = new Map<string, { row: string[]; index: number }[]>();
    (issueMatrixConfig?.rows ?? []).forEach((row, index) => {
      const system = row[systemColumnIndex]?.trim() || 'Unspecified System';
      if (issueMatrixSystemFilter && system !== issueMatrixSystemFilter) return;
      if (searchTerm && !row.some((cell) => cell.toLowerCase().includes(searchTerm))) return;
      const group = groups.get(system) ?? [];
      group.push({ row, index });
      groups.set(system, group);
    });
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [issueMatrixConfig, issueMatrixSearch, issueMatrixSystemFilter, systemColumnIndex]);
  const selectedIssueCodes = useMemo(
    () => new Set(selectedIssueMatrixItems.map((item) => item.issue_code)),
    [selectedIssueMatrixItems],
  );
  const selectedIssueMatrixTotals = useMemo(() => {
    const sumColumn = (columnIndex: number) => selectedIssueMatrixItems.reduce((total, item) => {
      const value = Number((item.issue_row[columnIndex] ?? '').replace(/,/g, '').trim());
      return total + (Number.isFinite(value) ? value : 0);
    }, 0);
    return {
      reworkCost: sumColumn(reworkCostColumnIndex),
      labourCost: sumColumn(labourCostColumnIndex),
    };
  }, [selectedIssueMatrixItems, reworkCostColumnIndex, labourCostColumnIndex]);
  const formatIssueMatrixCost = (amount: number) =>
    `₹${amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const complaintAddress = useResolvedAddress(
    selectedComplaint?.gps_latitude,
    selectedComplaint?.gps_longitude,
    selectedComplaint?.gps_address,
  );

  // New Complaint Form
  const [vehicleSearchText, setVehicleSearchText] = useState('');
  const [selectedKit, setSelectedKit] = useState<VSKit | null>(null);
  const [isVehicleMenuOpen, setIsVehicleMenuOpen] = useState(false);
  const [newVehicleId, setNewVehicleId] = useState<number | ''>('');
  const [newComponentId, setNewComponentId] = useState<number | ''>('');
  const [newReportedBy, setNewReportedBy] = useState('');
  const [newReportedPhone, setNewReportedPhone] = useState('');
  const [newReporterAddress, setNewReporterAddress] = useState('');
  const [newSource, setNewSource] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [newServiceLocation, setNewServiceLocation] = useState('');
  const [newServiceType, setNewServiceType] = useState('');
  const [newOdometerReading, setNewOdometerReading] = useState<number | ''>('');
  const [newEstDeliveryDate, setNewEstDeliveryDate] = useState('');
  const [newCanDataFile, setNewCanDataFile] = useState<File | null>(null);
  const [newIotDataFile, setNewIotDataFile] = useState<File | null>(null);
  const [newSeverity, setNewSeverity] = useState('MEDIUM');
  const [newDescription, setNewDescription] = useState('');
  const [newAssignedTo, setNewAssignedTo] = useState<number | ''>('');
  const [newJobWorkAssignedTo, setNewJobWorkAssignedTo] = useState<number | ''>('');
  const [newInitialNote, setNewInitialNote] = useState('');
  const [newWorkOrderTab, setNewWorkOrderTab] = useState(0);
  const [newDraftComplaints, setNewDraftComplaints] = useState<{ customer_voice: string; technician_voice: string }[]>([]);
  const [draftCustomerVoice, setDraftCustomerVoice] = useState('');
  const [draftTechnicianVoice, setDraftTechnicianVoice] = useState('');
  const draftCustomerVoiceRef = useRef<HTMLInputElement | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);

  // Timeline note state
  const [newNoteText, setNewNoteText] = useState('');

  // Close Complaint Dialog state
  const [isCloseDialogOpen, setIsCloseDialogOpen] = useState(false);
  const [closeResolutionSummary, setCloseResolutionSummary] = useState('');
  const [closeRating, setCloseRating] = useState<number | null>(5);
  const [closeFeedbackComment, setCloseFeedbackComment] = useState('');

    // OTP Verification state
    const [isOTPDialogOpen, setIsOTPDialogOpen] = useState(false);
    const [otpCode, setOtpCode] = useState('');
    const [otpSending, setOtpSending] = useState(false);
    const [otpVerifying, setOtpVerifying] = useState(false);
  const [otpBypassReason, setOtpBypassReason] = useState('');
    const [otpExpiresAt, setOtpExpiresAt] = useState<string | null>(null);
    const [otpError, setOtpError] = useState<string | null>(null);
    const [otpSkippedNoPhone, setOtpSkippedNoPhone] = useState(false);

  const isValidCustomerPhone = (phone?: string | null): boolean => {
    let digits = (phone || '').replace(/\D/g, '');
    if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
    else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
    if (digits.length !== 10) return false;
    if (new Set(digits.split('')).size === 1) return false;
    if (digits === '1234567890' || digits === '0123456789') return false;
    return true;
  };

      // Custom Fields state
    const [newCustomFieldValues, setNewCustomFieldValues] = useState<Record<string, any>>({});
    const [manageCustomFieldValues, setManageCustomFieldValues] = useState<Record<string, any>>({});

    // Service Workflow state
    const [estDeliveryDate, setEstDeliveryDate] = useState<string | ''>('');
    const [canDataCollected, setCanDataCollected] = useState(false);
    const [technicianRemarks, setTechnicianRemarks] = useState('');
    const [odometerReading, setOdometerReading] = useState<number | ''>('');
    const [serviceType, setServiceType] = useState<string>('');
    const [manageSource, setManageSource] = useState('');
    const [manageJobWorkAssignedTo, setManageJobWorkAssignedTo] = useState<number | ''>('');
    const [manageCategory, setManageCategory] = useState('');
    const [manageServiceLocation, setManageServiceLocation] = useState('');
    const [manageDescription, setManageDescription] = useState('');
    const [manageSeverity, setManageSeverity] = useState('MEDIUM');
    const [manageDetailsSaving, setManageDetailsSaving] = useState(false);
    const [pdiMotorCondition, setPdiMotorCondition] = useState('');
    const [pdiCharger, setPdiCharger] = useState('');
    const [pdiSaving, setPdiSaving] = useState(false);
    const [pdiChecks, setPdiChecks] = useState<Record<string, boolean>>({});
    const [pdiChecksSaving, setPdiChecksSaving] = useState(false);
    const [timerRunning, setTimerRunning] = useState(false);
    const [timerStartTime, setTimerStartTime] = useState<Date | null>(null);
    const [serviceHours, setServiceHours] = useState<number | null>(null);
    const [timerNow, setTimerNow] = useState(Date.now());
    const [workflowDirty, setWorkflowDirty] = useState(false);
    const [workflowAutoSaveStatus, setWorkflowAutoSaveStatus] = useState<'saved' | 'unsaved' | 'saving' | 'error'>('saved');
    const [customFieldsDirty, setCustomFieldsDirty] = useState(false);
    const [customFieldsAutoSaveStatus, setCustomFieldsAutoSaveStatus] = useState<'saved' | 'unsaved' | 'saving' | 'error'>('saved');
    const workflowRevisionRef = useRef(0);
    const customFieldsRevisionRef = useRef(0);
    const workflowSaveChainRef = useRef<Promise<boolean>>(Promise.resolve(true));
    const customFieldsSaveChainRef = useRef<Promise<boolean>>(Promise.resolve(true));
    const workflowSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const customFieldsSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const initializedComplaintIdRef = useRef<number | null>(null);
    const loadedCustomFieldsComplaintIdRef = useRef<number | null>(null);

    // File upload states
    const [initialChecklistFile, setInitialChecklistFile] = useState<File | null>(null);
    const [masterChecklistFile, setMasterChecklistFile] = useState<File | null>(null);
    const [complaints8dFile, setComplaints8dFile] = useState<File | null>(null);
    const [vehicleImagesFiles, setVehicleImagesFiles] = useState<File[]>([]);
    const [uploadingInitialChecklist, setUploadingInitialChecklist] = useState(false);
    const [uploadingCanData, setUploadingCanData] = useState(false);
    const [uploadingIotData, setUploadingIotData] = useState(false);
    const [uploadingMasterChecklist, setUploadingMasterChecklist] = useState(false);
    const [uploadingComplaints8d, setUploadingComplaints8d] = useState(false);
    const [uploadingVehicleImages, setUploadingVehicleImages] = useState(false);

    // Component Replacement inside Complaint Dialog
  const [isReplaceDialogOpen, setIsReplaceDialogOpen] = useState(false);
  const [replaceComponentId, setReplaceComponentId] = useState<number | ''>('');
  const [replaceNewSerial, setReplaceNewSerial] = useState('');
  const [replaceReason, setReplaceReason] = useState('');

  const selectedVehicleObj: VSVehicle | undefined = vehicles.find((v) => v.id === newVehicleId);

  useEffect(() => {
    if (!timerRunning) return;
    const intervalId = setInterval(() => setTimerNow(Date.now()), 1000);
    return () => clearInterval(intervalId);
  }, [timerRunning]);

  useEffect(() => {
    if (!complaintCategories.length) {
      setNewCategory('');
      return;
    }
    if (!complaintCategories.some((category) => category.key === newCategory)) {
      setNewCategory(complaintCategories[0].key);
    }
  }, [complaintCategories, newCategory]);

  const searchTrimmed = vehicleSearchText.trim();
  const hasMinDigits = searchTrimmed.length >= 4;

  const matchedKits = useMemo(() => {
    if (!hasMinDigits) return [];
    const q = searchTrimmed.toLowerCase();
    return kits.filter((k) => {
      const vNo = (k.vehicle_number || '').toLowerCase();
      const kNo = (k.kit_number || '').toLowerCase();
      const kName = (k.kit_name || '').toLowerCase();
      const cust = (k.customer_name || '').toLowerCase();
      return vNo.includes(q) || kNo.includes(q) || kName.includes(q) || cust.includes(q);
    });
  }, [kits, searchTrimmed, hasMinDigits]);

  const availableComponents = useMemo(() => {
    if (selectedKit?.component_types && selectedKit.component_types.length > 0) {
      return selectedKit.component_types.map((ct) => ({
        id: ct.id,
        label: ct.serial_number ? `${ct.label} (Serial: ${ct.serial_number})` : ct.label,
        serial_number: ct.serial_number,
      }));
    }
    if (selectedVehicleObj?.components && selectedVehicleObj.components.length > 0) {
      return selectedVehicleObj.components.map((c) => ({
        id: c.id,
        label: `${c.component_label} (Serial: ${c.serial_number})`,
        serial_number: c.serial_number,
      }));
    }
    return [];
  }, [selectedKit, selectedVehicleObj]);

  const handleOpenNewDialog = () => {
    setVehicleSearchText('');
    setSelectedKit(null);
    setIsVehicleMenuOpen(false);
    setNewVehicleId('');
    setNewComponentId('');
    setNewReportedBy('');
    setNewReportedPhone('');
    setNewReporterAddress('');
    setNewSource('');
    setNewCategory(complaintCategories[0]?.key ?? '');
    setNewSeverity('MEDIUM');
    setNewDescription('');
    setNewAssignedTo('');
    setNewJobWorkAssignedTo('');
    setNewInitialNote('');
    setNewWorkOrderTab(0);
    setNewDraftComplaints([]);
    setDraftCustomerVoice('');
    setDraftTechnicianVoice('');
    setCreateError(null);
    setIsNewDialogOpen(true);
  };

  const handleAddDraftComplaintLine = () => {
    const cv = draftCustomerVoice.trim();
    const tv = draftTechnicianVoice.trim();
    if (!cv && !tv) return;
    setNewDraftComplaints((prev) => [...prev, { customer_voice: cv, technician_voice: tv }]);
    setDraftCustomerVoice('');
    setDraftTechnicianVoice('');
    requestAnimationFrame(() => {
      draftCustomerVoiceRef.current?.focus();
    });
  };

  const handleSelectKitInForm = (k: VSKit) => {
    setSelectedKit(k);
    setVehicleSearchText(k.vehicle_number ? `${k.vehicle_number} — ${k.kit_name}` : `${k.kit_name} (${k.kit_number})`);
    setIsVehicleMenuOpen(false);
    setNewComponentId('');

    // Pre-fill reporter name with customer name
    if (k.customer_name) {
      setNewReportedBy(k.customer_name);
    }

    // Check if vehicle exists for kit to sync phone/id (prefer exact vehicle_number match over kit_id)
    const matchedVeh =
      (k.vehicle_number
        ? vehicles.find((v) => v.vehicle_number.toUpperCase() === k.vehicle_number!.toUpperCase())
        : undefined) || vehicles.find((v) => v.kit_id === k.id);
    if (matchedVeh) {
      setNewVehicleId(matchedVeh.id);
      if (matchedVeh.owner_phone && !newReportedPhone) {
        setNewReportedPhone(matchedVeh.owner_phone);
      }
    } else {
      setNewVehicleId('');
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVehicleId && !selectedKit) {
      setCreateError('Please search and select a vehicle/kit from KIT Master.');
      return;
    }
    if (!newSource) {
      setCreateError('Source is required');
      return;
    }
    setCreateError(null);
    if (!complaintCategories.some((category) => category.key === newCategory)) {
      setCreateError('Select a category configured in Vehicle Service Configuration.');
      return;
    }

      const hasInitialCustomFieldValues = Object.values(newCustomFieldValues).some(
        (value) => value !== undefined && value !== null && String(value).trim() !== '',
      );
      const hasPendingDraftVoice = Boolean(draftCustomerVoice.trim() || draftTechnicianVoice.trim());
      if (!newAssignedTo && (newInitialNote.trim() || hasInitialCustomFieldValues || newDraftComplaints.length > 0 || hasPendingDraftVoice || newCanDataFile || newIotDataFile)) {
        setCreateError('Assign a Service Manager before saving intake notes, custom fields, CAN/IoT files, or complaint lines.');
        return;
      }
      if (!newServiceType) {
        setCreateError('Please select Service Type.');
        return;
      }

      // Validate required custom fields for OPEN status
      const requiredFields = getRequiredFieldsForStatus(newCustomFields, 'OPEN');
      const validationErrors = validateRequiredFields(newCustomFieldValues, requiredFields);
      if (validationErrors.length > 0) {
        setCreateError(validationErrors.join('; '));
        return;
      }

      const reporter = newReportedBy.trim() || selectedKit?.customer_name || 'Customer';
      const phone = newReportedPhone.trim() || '0000000000';
      const desc =
        newDescription.trim() ||
        `${complaintCategories.find((category) => category.key === newCategory)?.label ?? newCategory} issue reported for ${selectedKit?.vehicle_number || selectedKit?.kit_name || 'Vehicle'}`;

      const payload: VSComplaintCreate = {
        kit_id: selectedKit?.id,
        vehicle_id: newVehicleId ? Number(newVehicleId) : undefined,
        vehicle_number: selectedKit?.vehicle_number || selectedVehicleObj?.vehicle_number || undefined,
        affected_component_id: newComponentId ? Number(newComponentId) : undefined,
        reported_by: reporter,
        reported_phone: phone,
        reporter_address: newReporterAddress.trim() || undefined,
        source: newSource,
        category: newCategory,
        service_location: newServiceLocation || undefined,
        service_type: newServiceType,
        odometer_reading: newOdometerReading !== '' ? Number(newOdometerReading) : undefined,
        est_delivery_date: newEstDeliveryDate || undefined,
        severity: newSeverity,
        description: desc,
        assigned_to_id: newAssignedTo ? Number(newAssignedTo) : undefined,
        job_work_assigned_to_id: newJobWorkAssignedTo ? Number(newJobWorkAssignedTo) : undefined,
      };

      try {
        const created = await createComplaint(payload).unwrap();
        if (newInitialNote.trim()) {
          try {
            await addNote({ complaintId: created.id, note: newInitialNote.trim() }).unwrap();
          } catch {
            // Non-blocking note
          }
        }
      
        const voiceLinesToSave = [
          ...newDraftComplaints,
          ...(draftCustomerVoice.trim() || draftTechnicianVoice.trim()
            ? [{ customer_voice: draftCustomerVoice.trim(), technician_voice: draftTechnicianVoice.trim() }]
            : []),
        ];
        if (voiceLinesToSave.length > 0) {
          for (const line of voiceLinesToSave) {
            try {
              await createTechnicianAdvice({
                complaintId: created.id,
                customer_voice: line.customer_voice,
                technician_voice: line.technician_voice,
              }).unwrap();
            } catch {
              // Non-blocking line save
            }
          }
        }

        // Save custom field values for new complaint
        if (Object.keys(newCustomFieldValues).length > 0) {
          try {
            await upsertCustomFieldValuesForComplaint({
                      complaint_id: created.id,
                      body: {
                        values: Object.entries(newCustomFieldValues).map(([field_id, value]) => ({
                          field_id: Number(field_id),
                          value: String(value),
                        })),
                      },
                    }).unwrap();
                  } catch (err) {
                    console.error('Failed to save custom field values:', err);
                  }
                }
      
        if (newCanDataFile && created.assigned_to_id) {
          try {
            await uploadCanData({ complaintId: created.id, file: newCanDataFile }).unwrap();
          } catch {
            // Non-blocking upload
          }
        }
        if (newIotDataFile && created.assigned_to_id) {
          try {
            await uploadIotData({ complaintId: created.id, file: newIotDataFile }).unwrap();
          } catch {
            // Non-blocking upload
          }
        }

        setNewOdometerReading('');
        setNewEstDeliveryDate('');
        setNewServiceType('');
        setNewServiceLocation('');
        setNewCanDataFile(null);
        setNewIotDataFile(null);
        setIsNewDialogOpen(false);
        refetch();
      } catch (err: any) {
        setCreateError(err?.data?.detail || 'Failed to create work order.');
      }
    };

    // Custom Fields: Fetch definitions and values for Create dialog
        // Use general definitions endpoint (not complaint-specific since complaint doesn't exist yet)
        const { data: newCustomFields = [] } = useGetCustomFieldDefinitionsQuery({
          active_only: true
        });
        const [uploadCustomFieldFileMutation] = useUploadCustomFieldFileMutation();
        const uploadCustomFieldFile = async (file: File) => {
          // For create dialog, we don't have a complaint_id yet, use 0 as placeholder
          // The backend should handle this appropriately (might need adjustment)
          const result = await uploadCustomFieldFileMutation({ file, field_id: 0, complaint_id: 0 }).unwrap();
          return result;
        };

        // Custom Fields: Fetch definitions and values for Manage dialog
        const { data: manageCustomFields = [] } = useGetCustomFieldDefinitionsForComplaintQuery(
          selectedComplaint?.id || 0,
          { skip: !selectedComplaint }
        );
    const { currentData: manageCustomFieldValuesData, isSuccess: manageCustomFieldValuesLoaded } = useGetCustomFieldValuesForComplaintQuery(
      selectedComplaint?.id || 0,
      { skip: !selectedComplaint }
    );
        const [uploadCustomFieldFileMutationManage] = useUploadCustomFieldFileMutation();
        const uploadCustomFieldFileManage = async (file: File, fieldId: number) => {
          if (!selectedComplaint) return;
          const result = await uploadCustomFieldFileMutationManage({ file, field_id: fieldId, complaint_id: selectedComplaint.id }).unwrap();
          return result;
        };
        const [upsertCustomFieldValuesForComplaint] = useUpsertCustomFieldValuesForComplaintMutation();

    // Sync fetched values to local state for Manage dialog
    React.useEffect(() => {
      if (
        !selectedComplaint
        || !manageCustomFieldValuesLoaded
        || !manageCustomFieldValuesData
        || loadedCustomFieldsComplaintIdRef.current === selectedComplaint.id
      ) return;
      const valuesMap: Record<string, any> = {};
      manageCustomFieldValuesData.forEach((v) => {
        valuesMap[String(v.field_id)] = v.value;
      });
      setManageCustomFieldValues(valuesMap);
      loadedCustomFieldsComplaintIdRef.current = selectedComplaint.id;
    }, [selectedComplaint?.id, manageCustomFieldValuesData, manageCustomFieldValuesLoaded]);

    const markWorkflowDirty = () => {
      workflowRevisionRef.current += 1;
      setWorkflowDirty(true);
      setWorkflowAutoSaveStatus('unsaved');
    };

    const markCustomFieldsDirty = () => {
      customFieldsRevisionRef.current += 1;
      setCustomFieldsDirty(true);
      setCustomFieldsAutoSaveStatus('unsaved');
    };

    const buildWorkflowPayload = useCallback((): VSComplaintUpdate => ({
      est_delivery_date: estDeliveryDate || null,
      can_data_collected: canDataCollected,
      technician_remarks: technicianRemarks.trim() || null,
      odometer_reading: odometerReading !== '' ? Number(odometerReading) : null,
      ...(serviceType ? { service_type: serviceType } : {}),
      ...(manageSource ? { source: manageSource } : {}),
      job_work_assigned_to_id: manageJobWorkAssignedTo ? Number(manageJobWorkAssignedTo) : null,
      ...(manageCategory ? { category: manageCategory } : {}),
      service_location: manageServiceLocation || null,
      description: manageDescription,
      severity: manageSeverity,
    }), [
      estDeliveryDate,
      canDataCollected,
      technicianRemarks,
      odometerReading,
      serviceType,
      manageSource,
      manageJobWorkAssignedTo,
      manageCategory,
      manageServiceLocation,
      manageDescription,
      manageSeverity,
    ]);

    const queueWorkflowSave = useCallback((complaintId: number, payload: VSComplaintUpdate, revision: number) => {
      const save = async (): Promise<boolean> => {
        setWorkflowAutoSaveStatus('saving');
        try {
          await updateComplaint({ id: complaintId, body: payload }).unwrap();
          if (workflowRevisionRef.current === revision) {
            setWorkflowDirty(false);
            setWorkflowAutoSaveStatus('saved');
          }
          return true;
        } catch (err: any) {
          if (workflowRevisionRef.current === revision) {
            setWorkflowAutoSaveStatus('error');
            showToast(err?.data?.detail || 'Failed to automatically save workflow details.', 'error');
          }
          return false;
        }
      };

      const queuedSave = workflowSaveChainRef.current.then(save, save);
      workflowSaveChainRef.current = queuedSave;
      return queuedSave;
    }, [updateComplaint, showToast]);

    const queueCustomFieldsSave = useCallback((
      complaintId: number,
      valuesSnapshot: Record<string, any>,
      revision: number,
    ) => {
      const save = async (): Promise<boolean> => {
        setCustomFieldsAutoSaveStatus('saving');
        try {
          await upsertCustomFieldValuesForComplaint({
            complaint_id: complaintId,
            body: {
              values: Object.entries(valuesSnapshot).map(([field_id, value]) => ({
                field_id: Number(field_id),
                value: value === null || value === undefined ? null : String(value),
              })),
            },
          }).unwrap();
          if (customFieldsRevisionRef.current === revision) {
            setCustomFieldsDirty(false);
            setCustomFieldsAutoSaveStatus('saved');
          }
          return true;
        } catch (err: any) {
          if (customFieldsRevisionRef.current === revision) {
            setCustomFieldsAutoSaveStatus('error');
            showToast(err?.data?.detail || 'Failed to automatically save custom fields.', 'error');
          }
          return false;
        }
      };

      const queuedSave = customFieldsSaveChainRef.current.then(save, save);
      customFieldsSaveChainRef.current = queuedSave;
      return queuedSave;
    }, [upsertCustomFieldValuesForComplaint, showToast]);

    React.useEffect(() => {
      if (!selectedComplaint || !workflowDirty) return;

      const complaintId = selectedComplaint.id;
      const revision = workflowRevisionRef.current;
      const payload = buildWorkflowPayload();
      const timer = setTimeout(() => {
        workflowSaveTimerRef.current = null;
        void queueWorkflowSave(complaintId, payload, revision);
      }, 650);
      workflowSaveTimerRef.current = timer;

      return () => {
        clearTimeout(timer);
        if (workflowSaveTimerRef.current === timer) workflowSaveTimerRef.current = null;
      };
    }, [selectedComplaint?.id, workflowDirty, buildWorkflowPayload, queueWorkflowSave]);

    React.useEffect(() => {
      if (!selectedComplaint || !customFieldsDirty) return;

      const complaintId = selectedComplaint.id;
      const revision = customFieldsRevisionRef.current;
      const valuesSnapshot = manageCustomFieldValues;
      const timer = setTimeout(() => {
        customFieldsSaveTimerRef.current = null;
        void queueCustomFieldsSave(complaintId, valuesSnapshot, revision);
      }, 650);
      customFieldsSaveTimerRef.current = timer;

      return () => {
        clearTimeout(timer);
        if (customFieldsSaveTimerRef.current === timer) customFieldsSaveTimerRef.current = null;
      };
    }, [selectedComplaint?.id, customFieldsDirty, manageCustomFieldValues, queueCustomFieldsSave]);

    const flushAutoSaves = async (complaintId: number) => {
      if (workflowSaveTimerRef.current) {
        clearTimeout(workflowSaveTimerRef.current);
        workflowSaveTimerRef.current = null;
      }
      if (customFieldsSaveTimerRef.current) {
        clearTimeout(customFieldsSaveTimerRef.current);
        customFieldsSaveTimerRef.current = null;
      }

      const pendingSaves: Promise<boolean>[] = [];
      if (workflowDirty) {
        pendingSaves.push(queueWorkflowSave(
          complaintId,
          buildWorkflowPayload(),
          workflowRevisionRef.current,
        ));
      }
      if (customFieldsDirty) {
        pendingSaves.push(queueCustomFieldsSave(
          complaintId,
          manageCustomFieldValues,
          customFieldsRevisionRef.current,
        ));
      }
      const results = await Promise.all(pendingSaves);
      return results.every(Boolean);
    };

  const handleOpenWorkOrder = async (complaint: VSComplaint) => {
    setSelectedComplaint(complaint);
    if (complaint.status !== 'OPEN') return;

    try {
      const updated = await updateComplaint({
        id: complaint.id,
        body: { status: 'ACKNOWLEDGED' },
      }).unwrap();
      setSelectedComplaint((current) => current?.id === complaint.id ? updated : current);
      refetch();
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to acknowledge work order.', 'error');
    }
  };

  const handleAssignUser = async (complaintId: number, userId: number) => {
    try {
      const updated = await updateComplaint({ id: complaintId, body: { assigned_to_id: userId } }).unwrap();
      setSelectedComplaint(updated);
      showToast('Technician assigned successfully.', 'success');
      refetch();
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to assign technician.', 'error');
    }
  };

  const handleAddNote = async () => {
    if (!selectedComplaint || !newNoteText.trim()) return;
    try {
      await addNote({ complaintId: selectedComplaint.id, note: newNoteText.trim() }).unwrap();
      setNewNoteText('');
      const updated = await updateComplaint({ id: selectedComplaint.id, body: {} }).unwrap();
      setSelectedComplaint(updated);
      showToast('Note added to changelog.', 'success');
      refetch();
    } catch (err: any) {
      showToast('Failed to add note.', 'error');
    }
  };

  const handleCloseSubmit = async () => {
    if (!selectedComplaint) return;
    if (timerRunning || (selectedComplaint.timer_started_at && !selectedComplaint.timer_ended_at)) {
      showToast('Stop the service timer before closing this work order.', 'warning');
      return;
    }

    // Validate required custom fields for CLOSED status
    const requiredFields = getRequiredFieldsForStatus(manageCustomFields, 'CLOSED');
    const validationErrors = validateRequiredFields(manageCustomFieldValues, requiredFields);
    if (validationErrors.length > 0) {
      showToast(`Cannot close work order: ${validationErrors.join('; ')}`, 'warning');
      return;
    }
    // Validate that at least one voice line has both customer and technician voice
    const hasCompleteVoiceLine = technicianAdvice.some(
      (line) => line.customer_voice?.trim() && line.technician_voice?.trim()
    ) || newDraftComplaints.some(
      (line) => line.customer_voice.trim() && line.technician_voice.trim()
    );
    if (!hasCompleteVoiceLine) {
      showToast('Customer voice and technician voice are required before closing the work order.', 'warning');
      return;
    }
    if (!(await flushAutoSaves(selectedComplaint.id))) return;
    if (!(await saveManageDetailsAndVoices({ showToastOnSuccess: false }))) return;

    const hasValidPhone = isValidCustomerPhone(selectedComplaint.reported_phone);
    if (!hasValidPhone) {
      if (!isAdminUser) {
        showToast(
          'Valid 10-digit customer contact number is required to send closure OTP. Update Reporter Phone or contact an Admin.',
          'warning',
        );
        return;
      }
      setOtpSkippedNoPhone(true);
      setOtpError(null);
      setOtpExpiresAt(null);
      setOtpCode('');
      setIsCloseDialogOpen(false);
      setIsOTPDialogOpen(true);
      showToast('No valid customer phone number — SMS OTP skipped. Use Admin Bypass to close.', 'info');
      return;
    }

    // Send OTP first
    setOtpSkippedNoPhone(false);
    setOtpSending(true);
    setOtpError(null);
    try {
      const response = await sendOTP({ id: selectedComplaint.id, body: {} }).unwrap();
      if (response.expires_at) {
        setOtpExpiresAt(response.expires_at);
      }
      setIsCloseDialogOpen(false);
      setIsOTPDialogOpen(true);
      setOtpCode('');
      showToast('OTP sent to customer phone.', 'success');
    } catch (err: any) {
      setOtpError(err?.data?.detail || 'Failed to send OTP. Please try again.');
      showToast(err?.data?.detail || 'Failed to send OTP.', 'error');
    } finally {
      setOtpSending(false);
    }
  };

  const handleOTPSubmit = async () => {
    if (timerRunning || (selectedComplaint?.timer_started_at && !selectedComplaint.timer_ended_at)) {
      setOtpError('Stop the service timer before closing this work order.');
      return;
    }
    if (!selectedComplaint || !otpCode.trim()) {
      setOtpError('Please enter the OTP code.');
      return;
    }

    if (otpCode.length !== 6) {
      setOtpError('OTP must be 6 digits.');
      return;
    }

    setOtpVerifying(true);
    setOtpError(null);
    try {
      await verifyOTP({ id: selectedComplaint.id, body: { otp_code: otpCode.trim() } }).unwrap();

      const payload: VSComplaintCloseRequest = {
        resolution_summary: closeResolutionSummary.trim() || undefined,
        rating: closeRating || undefined,
        feedback_comment: closeFeedbackComment.trim() || undefined,
      };

      const res = await closeComplaint({ id: selectedComplaint.id, body: payload }).unwrap();
      setSelectedComplaint(res);
      setIsOTPDialogOpen(false);
      setOtpCode('');
      setOtpExpiresAt(null);
      showToast('Work order closed successfully with verified OTP!', 'success');
      refetch();
    } catch (err: any) {
      setOtpError(err?.data?.detail || 'Invalid OTP. Please try again.');
      showToast(err?.data?.detail || 'Invalid OTP.', 'error');
    } finally {
      setOtpVerifying(false);
    }
  };

  const handleAdminBypassOTPClose = async () => {
    if (!isAdminUser || !selectedComplaint) return;
    if (timerRunning || (selectedComplaint.timer_started_at && !selectedComplaint.timer_ended_at)) {
      setOtpError('Stop the service timer before closing this work order.');
      return;
    }
    setOtpVerifying(true);
    setOtpError(null);
    try {
      const payload: VSComplaintCloseRequest = {
        resolution_summary: closeResolutionSummary.trim() || undefined,
        rating: closeRating || undefined,
        feedback_comment: closeFeedbackComment.trim() || undefined,
        bypass_otp: true,
        bypass_reason: otpBypassReason.trim() || undefined,
      };
      const res = await closeComplaint({ id: selectedComplaint.id, body: payload }).unwrap();
      setSelectedComplaint(res);
      setIsOTPDialogOpen(false);
      setOtpCode('');
      setOtpExpiresAt(null);
      setOtpBypassReason('');
      setOtpSkippedNoPhone(false);
      showToast('Work order closed (OTP bypassed by Admin).', 'success');
      refetch();
    } catch (err: any) {
      setOtpError(err?.data?.detail || 'Failed to bypass OTP and close work order.');
      showToast(err?.data?.detail || 'Failed to bypass OTP.', 'error');
    } finally {
      setOtpVerifying(false);
    }
  };

  const handleResendOTP = async () => {
    if (!selectedComplaint) return;
    setOtpSending(true);
    setOtpError(null);
    try {
      const response = await sendOTP({ id: selectedComplaint.id, body: {} }).unwrap();
      if (response.expires_at) {
        setOtpExpiresAt(response.expires_at);
      }
      setOtpCode('');
      showToast('A new OTP has been sent.', 'success');
    } catch (err: any) {
      setOtpError(err?.data?.detail || 'Failed to resend OTP. Please try again.');
      showToast(err?.data?.detail || 'Failed to resend OTP.', 'error');
    } finally {
      setOtpSending(false);
    }
  };

  const handleReplaceComponentSubmit = async () => {
    if (!selectedComplaint || !replaceComponentId || !replaceNewSerial.trim()) {
      showToast('Please select component and specify new serial number.', 'warning');
      return;
    }

    try {
      await replaceComponent({
        vehicleId: selectedComplaint.vehicle_id,
        componentId: Number(replaceComponentId),
        body: {
          new_serial_number: replaceNewSerial.trim(),
          replaced_date: new Date().toISOString().slice(0, 10),
          reason: replaceReason.trim() || `Replaced during Work Order #${selectedComplaint.complaint_no}`,
          complaint_id: selectedComplaint.id,
        },
      }).unwrap();

      setIsReplaceDialogOpen(false);
      setReplaceComponentId('');
      setReplaceNewSerial('');
      setReplaceReason('');

      // Refresh complaint
      const updated = await updateComplaint({ id: selectedComplaint.id, body: {} }).unwrap();
      setSelectedComplaint(updated);
      showToast('Component replaced successfully.', 'success');
      refetch();
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to record component replacement.', 'error');
    }
  };

  // =====================================================================
  // Service Workflow Handlers
  // =====================================================================

  const handleCreateAdvice = async () => {
    if (!selectedComplaint) return;
    const customerVoice = newCustomerVoice.trim();
    const technicianVoice = newTechnicianVoice.trim();
    if (!customerVoice && !technicianVoice) return;
    try {
      await createTechnicianAdvice({
        complaintId: selectedComplaint.id,
        customer_voice: customerVoice,
        technician_voice: technicianVoice,
      }).unwrap();
      setNewCustomerVoice('');
      setNewTechnicianVoice('');
      showToast('Line added.', 'success');
      requestAnimationFrame(() => {
        customerVoiceInputRef.current?.focus();
      });
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to add line.', 'error');
    }
  };

  const handleUpdateAdvice = async (adviceId: number) => {
    if (!selectedComplaint) return;
    const customerVoice = editingCustomerVoice.trim();
    const technicianVoice = editingTechnicianVoice.trim();
    if (!customerVoice && !technicianVoice) return;
    try {
      await updateTechnicianAdvice({
        complaintId: selectedComplaint.id,
        id: adviceId,
        customer_voice: customerVoice,
        technician_voice: technicianVoice,
      }).unwrap();
      setEditingAdviceId(null);
      setEditingCustomerVoice('');
      setEditingTechnicianVoice('');
      showToast('Line updated.', 'success');
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to update line.', 'error');
    }
  };

  const handleConfirmAdviceAction = async () => {
    if (!selectedComplaint || !adviceConfirmAction) return;
    const { type, advice } = adviceConfirmAction;
    try {
      if (type === 'done') {
        const nextCompleted = !advice.is_completed;
        await updateTechnicianAdvice({
          complaintId: selectedComplaint.id,
          id: advice.id,
          is_completed: nextCompleted,
        }).unwrap();
        showToast(nextCompleted ? 'Line marked as completed.' : 'Line marked as pending.', 'success');
      } else {
        await deleteTechnicianAdvice({ complaintId: selectedComplaint.id, id: advice.id }).unwrap();
        showToast('Line deleted.', 'success');
      }
      setAdviceConfirmAction(null);
    } catch (err: any) {
      showToast(err?.data?.detail || `Failed to ${type === 'done' ? 'update' : 'delete'} line.`, 'error');
    }
  };

  const getIssueMatrixCode = (row: string[], rowIndex: number) =>
    row[issueCodeColumnIndex]?.trim() || `ROW-${rowIndex + 1}`;

  const handleOpenIssueMatrixPicker = () => {
    setIssueMatrixSearch('');
    setIssueMatrixSystemFilter('');
    setSelectedIssueRowIndexes([]);
    setExpandedIssueSystems({});
    setIsIssueMatrixPickerOpen(true);
  };

  const handleToggleIssueMatrixRow = (rowIndex: number) => {
    const row = issueMatrixConfig?.rows[rowIndex];
    if (!row || selectedIssueCodes.has(getIssueMatrixCode(row, rowIndex))) return;
    setSelectedIssueRowIndexes((current) =>
      current.includes(rowIndex)
        ? current.filter((index) => index !== rowIndex)
        : [...current, rowIndex],
    );
  };

  const handleAddSelectedIssueMatrixRows = async () => {
    if (!selectedComplaint || selectedIssueRowIndexes.length === 0) return;
    try {
      const addedItems = await addIssueMatrixItems({
        complaintId: selectedComplaint.id,
        row_indexes: selectedIssueRowIndexes,
      }).unwrap();
      if (addedItems.length === 0) {
        showToast('Those issues are already added to this work order.', 'info');
      } else {
        showToast(`${addedItems.length} issue${addedItems.length === 1 ? '' : 's'} added to this work order.`, 'success');
      }
      setIsIssueMatrixPickerOpen(false);
      setSelectedIssueRowIndexes([]);
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to add selected issues.', 'error');
    }
  };

  const handleRemoveIssueMatrixItem = async (itemId: number) => {
    if (!selectedComplaint) return;
    try {
      await deleteIssueMatrixItem({ complaintId: selectedComplaint.id, itemId }).unwrap();
      showToast('Issue removed from this work order.', 'success');
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to remove issue.', 'error');
    }
  };

  const handleTimerStart = async () => {
    if (!selectedComplaint) return;
    if (!selectedComplaint.assigned_to_id) {
      showToast('Assign a technician before starting service.', 'warning');
      return;
    }
    if (!selectedComplaint.job_work_assigned_to_id) {
      showToast('Assign job work to a user before starting service.', 'warning');
      return;
    }

    const missingMandatory: string[] = [];
    if (odometerReading === '') missingMandatory.push('Odometer (km)');
    if (!estDeliveryDate) missingMandatory.push('Est. Delivery Date');
    const hasVoices = technicianAdvice.some(
      (a) => (a.customer_voice ?? a.issue_to_resolve ?? '').trim() !== '' && (a.technician_voice ?? '').trim() !== ''
    );
    if (!hasVoices) missingMandatory.push('Customer Voice and Technician Voice');
    if (missingMandatory.length > 0) {
      showToast(`Fill the mandatory field: ${missingMandatory.join(', ')}`, 'warning');
      return;
    }

    const requiredFields = getRequiredFieldsForStatus(manageCustomFields, 'IN_PROGRESS');
    const validationErrors = validateRequiredFields(manageCustomFieldValues, requiredFields);
    if (validationErrors.length > 0) {
      showToast(`Cannot start service: ${validationErrors.join('; ')}`, 'warning');
      return;
    }
    if (!(await flushAutoSaves(selectedComplaint.id))) return;
    if (!(await saveManageDetailsAndVoices({ showToastOnSuccess: false }))) return;

    const now = new Date();
    const payload: VSComplaintUpdate = {
      status: 'IN_PROGRESS',
      timer_started_at: now.toISOString(),
      timer_ended_at: null,
      service_hours: 0,
    };
    try {
      const updated = await updateComplaint({ id: selectedComplaint.id, body: payload }).unwrap();
      setSelectedComplaint(updated);
      setTimerStartTime(now);
      setTimerRunning(true);
      setServiceHours(0);
      refetch();
    } catch (err: any) {
      console.error('Failed to start timer:', err);
      showToast(err?.data?.detail || 'Failed to start service timer.', 'error');
    }
  };

  const handleTimerStop = async () => {
    if (!selectedComplaint || !timerStartTime) return;
    if (!selectedComplaint.assigned_to_id) {
      showToast('Assign a technician before ending service.', 'warning');
      return;
    }

    try {
      const issuesRes = await dispatch(
        inventoryApi.endpoints.listIssues.initiate(
          { complaint_id: selectedComplaint.id },
          { forceRefetch: true },
        ),
      );
      const complaintIssues = issuesRes.data ?? [];
      const hasPendingIndent = complaintIssues.some(
        (issue) =>
          issue.status !== 'CANCELLED' &&
          (issue.status !== 'APPROVED' || (issue.lines || []).some((line) => !line.is_done)),
      );
      if (hasPendingIndent) {
        showToast('Indent not fulfilled. All spare requests must be issued before ending service.', 'warning');
        return;
      }
    } catch (err) {
      console.error('Failed to verify spare indents before ending service:', err);
    }

    const requiredFields = getRequiredFieldsForStatus(manageCustomFields, 'RESOLVED');
    const validationErrors = validateRequiredFields(manageCustomFieldValues, requiredFields);
    if (validationErrors.length > 0) {
      showToast(`Cannot end service: ${validationErrors.join('; ')}`, 'warning');
      return;
    }
    if (!(await flushAutoSaves(selectedComplaint.id))) return;
    if (!(await saveManageDetailsAndVoices({ showToastOnSuccess: false }))) return;

    const now = new Date();
    const elapsedHours = (now.getTime() - timerStartTime.getTime()) / 1000 / 60 / 60;
    const finalHours = Number(elapsedHours.toFixed(2));

    const payload: VSComplaintUpdate = {
      status: 'RESOLVED',
      timer_ended_at: now.toISOString(),
      service_hours: finalHours,
    };
    try {
      const updated = await updateComplaint({ id: selectedComplaint.id, body: payload }).unwrap();
      setSelectedComplaint(updated);
      setTimerRunning(false);
      setServiceHours(finalHours);
      setTimerStartTime(null);
      showToast(`Service ended and work order resolved. Recorded: ${finalHours} hrs`, 'success');
      refetch();
    } catch (err: any) {
      console.error('Failed to stop timer:', err);
      showToast(err?.data?.detail || 'Failed to stop service timer.', 'error');
    }
  };

  const handleReopenWorkOrder = async () => {
    if (!selectedComplaint || !isAdminUser) return;
    if (selectedComplaint.status !== 'RESOLVED') return;
    if (!window.confirm('Reopen this resolved work order to IN_PROGRESS? Mandatory fields will be required before it can be resolved again.')) return;
    const now = new Date();
    const payload: VSComplaintUpdate = {
      status: 'IN_PROGRESS',
      reopen: true,
      timer_started_at: now.toISOString(),
      timer_ended_at: null,
      service_hours: 0,
    };
    try {
      const updated = await updateComplaint({ id: selectedComplaint.id, body: payload }).unwrap();
      setSelectedComplaint(updated);
      setTimerStartTime(now);
      setTimerRunning(true);
      setServiceHours(0);
      showToast('Work order reopened. Fill the mandatory fields, then End Service to resolve.', 'success');
      refetch();
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to reopen work order.', 'error');
    }
  };

  const handleInitialChecklistUpload = async (file: File) => {
    if (!selectedComplaint) return;
    setUploadingInitialChecklist(true);
    try {
      const { url } = await uploadInitialChecklist({ complaintId: selectedComplaint.id, file }).unwrap();
      setSelectedComplaint((current) =>
        current?.id === selectedComplaint.id
          ? { ...current, initial_checklist_url: url }
          : current,
      );
      setInitialChecklistFile(null);
      showToast('Initial Checklist uploaded successfully.', 'success');
      refetch();
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to upload Initial Checklist.', 'error');
    } finally {
      setUploadingInitialChecklist(false);
    }
  };

  const handleCanDataUpload = async (file: File) => {
    if (!selectedComplaint) return;
    setUploadingCanData(true);
    try {
      const { url } = await uploadCanData({ complaintId: selectedComplaint.id, file }).unwrap();
      setCanDataCollected(true);
      setSelectedComplaint((current) =>
        current?.id === selectedComplaint.id
          ? { ...current, can_data_url: url, can_data_collected: true }
          : current,
      );
      showToast('CAN Data uploaded successfully.', 'success');
      refetch();
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to upload CAN Data.', 'error');
    } finally {
      setUploadingCanData(false);
    }
  };

  const handleIotDataUpload = async (file: File) => {
    if (!selectedComplaint) return;
    setUploadingIotData(true);
    try {
      const { url } = await uploadIotData({ complaintId: selectedComplaint.id, file }).unwrap();
      setSelectedComplaint((current) =>
        current?.id === selectedComplaint.id
          ? { ...current, iot_data_url: url }
          : current,
      );
      showToast('IoT Data uploaded successfully.', 'success');
      refetch();
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to upload IoT Data.', 'error');
    } finally {
      setUploadingIotData(false);
    }
  };

  const handleMasterChecklistUpload = async (file: File) => {
    if (!selectedComplaint) return;
    setUploadingMasterChecklist(true);
    try {
      const { url } = await uploadMasterChecklist({ complaintId: selectedComplaint.id, file }).unwrap();
      setSelectedComplaint((current) =>
        current?.id === selectedComplaint.id
          ? { ...current, master_checklist_url: url }
          : current,
      );
      setMasterChecklistFile(null);
      showToast('Master Checklist uploaded successfully.', 'success');
      refetch();
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to upload Master Checklist.', 'error');
    } finally {
      setUploadingMasterChecklist(false);
    }
  };

  const handleComplaints8DUpload = async (file: File) => {
    if (!selectedComplaint) return;
    setUploadingComplaints8d(true);
    try {
      const { url } = await uploadComplaints8D({ complaintId: selectedComplaint.id, file }).unwrap();
      setSelectedComplaint((current) =>
        current?.id === selectedComplaint.id
          ? { ...current, complaints_8d_url: url }
          : current,
      );
      setComplaints8dFile(null);
      showToast('Complaints 8D Report uploaded successfully.', 'success');
      refetch();
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to upload Complaints 8D Report.', 'error');
    } finally {
      setUploadingComplaints8d(false);
    }
  };

  const handleVehicleImagesUpload = async (files: File[]) => {
    if (!selectedComplaint) return;
    setUploadingVehicleImages(true);
    try {
      const { urls } = await uploadVehicleImages({ complaintId: selectedComplaint.id, files }).unwrap();
      const existingImages = selectedComplaint.vehicle_images
        ? JSON.parse(selectedComplaint.vehicle_images)
        : [];
      setSelectedComplaint((current) =>
        current?.id === selectedComplaint.id
          ? { ...current, vehicle_images: JSON.stringify([...existingImages, ...urls]) }
          : current,
      );
      setVehicleImagesFiles([]);
      showToast(`${files.length} vehicle image(s) uploaded successfully.`, 'success');
      refetch();
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to upload Vehicle Images.', 'error');
    } finally {
      setUploadingVehicleImages(false);
    }
  };

  const handleDeleteVehicleImage = async (imageUrl: string) => {
    if (!selectedComplaint) return;
    try {
      const currentImages = selectedComplaint.vehicle_images ? JSON.parse(selectedComplaint.vehicle_images) : [];
      const updatedImages = currentImages.filter((img: string) => img !== imageUrl);
      
      const payload: VSComplaintUpdate = {
        vehicle_images: JSON.stringify(updatedImages),
      };
      const updated = await updateComplaint({ id: selectedComplaint.id, body: payload }).unwrap();
      setSelectedComplaint(updated);
      showToast('Image removed.', 'success');
      refetch();
    } catch (err: any) {
      showToast('Failed to delete image.', 'error');
    }
  };

  const handleDeleteDocument = async (field: 'initial_checklist_url' | 'master_checklist_url' | 'complaints_8d_url') => {
    if (!selectedComplaint) return;
    try {
      const payload: VSComplaintUpdate = {
        [field]: null,
      };
      const updated = await updateComplaint({ id: selectedComplaint.id, body: payload }).unwrap();
      setSelectedComplaint(updated);
      showToast('Document removed.', 'success');
      refetch();
    } catch (err: any) {
      showToast('Failed to delete document.', 'error');
    }
  };

  // Load service workflow data when complaint is selected
  React.useEffect(() => {
    const complaintId = selectedComplaint?.id ?? null;
    if (initializedComplaintIdRef.current === complaintId) return;
    initializedComplaintIdRef.current = complaintId;
    setSelectedWorkOrderTab(0);
    workflowRevisionRef.current += 1;
    customFieldsRevisionRef.current += 1;
    setWorkflowDirty(false);
    setWorkflowAutoSaveStatus('saved');
    setCustomFieldsDirty(false);
    setCustomFieldsAutoSaveStatus('saved');
    if (complaintId === null) {
      loadedCustomFieldsComplaintIdRef.current = null;
      setManageCustomFieldValues({});
    } else if (loadedCustomFieldsComplaintIdRef.current !== complaintId) {
      setManageCustomFieldValues({});
    }

    if (selectedComplaint) {
      setEstDeliveryDate(selectedComplaint.est_delivery_date || '');
      setCanDataCollected(selectedComplaint.can_data_collected ?? false);
      setTechnicianRemarks(selectedComplaint.technician_remarks || '');
      setOdometerReading(selectedComplaint.odometer_reading ?? '');
      setServiceType(
        selectedComplaint.service_type && selectedComplaint.service_type !== 'GENERAL'
          ? selectedComplaint.service_type
          : '',
      );
      setManageSource(selectedComplaint.source || '');
      setManageJobWorkAssignedTo(selectedComplaint.job_work_assigned_to_id ?? '');
      setManageCategory(selectedComplaint.category || '');
      setManageServiceLocation(selectedComplaint.service_location || '');
      setManageDescription(selectedComplaint.description || '');
      setManageSeverity(selectedComplaint.severity || 'MEDIUM');
      setPdiMotorCondition(selectedComplaint.pdi_motor_condition || '');
      setPdiCharger(selectedComplaint.pdi_charger || '');
      setTimerRunning(!!selectedComplaint.timer_started_at && !selectedComplaint.timer_ended_at);
      setServiceHours(selectedComplaint.service_hours ?? null);
      setInitialChecklistFile(null);
      setMasterChecklistFile(null);
      setComplaints8dFile(null);
      setVehicleImagesFiles([]);
      
      setTimerStartTime(
        selectedComplaint.timer_started_at && !selectedComplaint.timer_ended_at
          ? new Date(selectedComplaint.timer_started_at)
          : null,
      );
    } else {
      setEstDeliveryDate('');
      setCanDataCollected(false);
      setTechnicianRemarks('');
      setOdometerReading('');
      setServiceType('');
      setManageSource('');
      setManageJobWorkAssignedTo('');
      setManageCategory('');
      setManageServiceLocation('');
      setManageDescription('');
      setManageSeverity('MEDIUM');
      setPdiMotorCondition('');
      setPdiCharger('');
      setTimerRunning(false);
      setTimerStartTime(null);
      setServiceHours(null);
      setInitialChecklistFile(null);
      setMasterChecklistFile(null);
      setComplaints8dFile(null);
      setVehicleImagesFiles([]);
    }
  }, [selectedComplaint]);

  const saveManageDetailsAndVoices = async (opts?: { showToastOnSuccess?: boolean }): Promise<boolean> => {
    if (!selectedComplaint) return false;
    if (!serviceType) {
      showToast('Please select Service Type.', 'warning');
      return false;
    }
    setManageDetailsSaving(true);
    try {
      const updated = await updateComplaint({
        id: selectedComplaint.id,
        body: {
          source: manageSource,
          job_work_assigned_to_id: manageJobWorkAssignedTo ? Number(manageJobWorkAssignedTo) : null,
          category: manageCategory || undefined,
          service_location: manageServiceLocation || null,
          description: manageDescription,
          severity: manageSeverity,
          service_type: serviceType,
        },
      }).unwrap();
      setSelectedComplaint(updated);
      const pendingEditCustomer = editingCustomerVoice.trim();
      const pendingEditTechnician = editingTechnicianVoice.trim();
      if (editingAdviceId && (pendingEditCustomer || pendingEditTechnician)) {
        await updateTechnicianAdvice({
          complaintId: selectedComplaint.id,
          id: editingAdviceId,
          customer_voice: pendingEditCustomer,
          technician_voice: pendingEditTechnician,
        }).unwrap();
        setEditingAdviceId(null);
        setEditingCustomerVoice('');
        setEditingTechnicianVoice('');
      } else if (newCustomerVoice.trim() || newTechnicianVoice.trim()) {
        await createTechnicianAdvice({
          complaintId: selectedComplaint.id,
          customer_voice: newCustomerVoice.trim(),
          technician_voice: newTechnicianVoice.trim(),
        }).unwrap();
        setNewCustomerVoice('');
        setNewTechnicianVoice('');
      }
      if (opts?.showToastOnSuccess !== false) {
        showToast('Complaint details saved.', 'success');
      }
      return true;
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to save complaint details.', 'error');
      return false;
    } finally {
      setManageDetailsSaving(false);
    }
  };

  const pdiChecksRef = useRef<Record<string, boolean>>({});
  pdiChecksRef.current = pdiChecks;

  React.useEffect(() => {
    const checklist = selectedWorkflow?.pdir_check?.pdir_checklist || {};
    const next: Record<string, boolean> = {};
    for (const item of PDI_CHECK_ITEMS) {
      next[item] = checklist[item] === true;
    }
    const current = pdiChecksRef.current;
    const same =
      PDI_CHECK_ITEMS.every((item) => (current[item] ?? false) === next[item]) &&
      Object.keys(current).every((k) => k in next);
    if (!same) {
      setPdiChecks(next);
    }
  }, [selectedComplaint?.id, selectedWorkflow?.pdir_check?.pdir_checklist]);

  const handleTogglePdiCheck = async (item: string, checked: boolean) => {
    if (!selectedComplaint) return;
    const merged = { ...pdiChecksRef.current, [item]: checked };
    setPdiChecks(merged);
    setPdiChecksSaving(true);
    try {
      await saveVSPDIR({
        complaintId: selectedComplaint.id,
        body: { pdir_checklist: merged },
      }).unwrap();
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to save PDI checklist.', 'error');
    } finally {
      setPdiChecksSaving(false);
    }
  };

  const handleSavePdi = async (field: 'pdi_motor_condition' | 'pdi_charger', value: string) => {
    if (!selectedComplaint) return;
    setPdiSaving(true);
    try {
      const updated = await updateComplaint({
        id: selectedComplaint.id,
        body: { [field]: value } as any,
      }).unwrap();
      setSelectedComplaint(updated);
      showToast('PDI details saved.', 'success');
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to save PDI details.', 'error');
    } finally {
      setPdiSaving(false);
    }
  };

  const handleCloseSelectedComplaint = async () => {
    if (!selectedComplaint) return;
    if (!(await flushAutoSaves(selectedComplaint.id))) return;
    if (!(await saveManageDetailsAndVoices({ showToastOnSuccess: false }))) return;
    setSelectedComplaint(null);
  };

  return (
    <div>
      {/* Top Header: Status Pipeline Pills (matching CRM) & Create Work Order */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 2,
          mb: 2,
        }}
      >
        {/* Status Pipeline Pills */}
        <Box sx={{ overflowX: 'auto', py: 0.5, flex: 1, minWidth: 0 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', minWidth: 'max-content', gap: 0 }}>
            {WORKFLOW_STATUS_STAGES.map((stage, i) => {
              const isSelected = statusFilter === stage.key;
              const count = statusCounts[stage.key] || 0;

              return (
                <Box key={stage.key} sx={{ display: 'flex', alignItems: 'center' }}>
                  <Tooltip title={stage.tip} placement="top" arrow>
                    <Box
                      component="button"
                      type="button"
                      onClick={() => handlePillClick(stage.key)}
                      sx={{
                        width: 122,
                        height: 66,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 0.4,
                        border: '1.5px solid',
                        borderColor: isSelected ? stage.color : stage.border,
                        borderRadius: '11px',
                        padding: '4px 4px',
                        cursor: 'pointer',
                        backgroundColor: isSelected ? `${stage.color}18` : stage.bg,
                        boxShadow: isSelected
                          ? `0 4px 14px ${stage.color}33`
                          : '0 1px 3px rgba(0, 0, 0, 0.04)',
                        transition: 'all 0.15s ease',
                        fontFamily: 'inherit',
                        boxSizing: 'border-box',
                        flexShrink: 0,
                        '&:hover': {
                          borderColor: stage.color,
                          transform: 'translateY(-2px)',
                          boxShadow: `0 4px 12px ${stage.color}26`,
                        },
                      }}
                    >
                      {/* Rounded white background badge for count */}
                      <Box
                        sx={{
                          minWidth: 34,
                          height: 25,
                          padding: '0 8px',
                          borderRadius: 13,
                          backgroundColor: '#FFFFFF',
                          boxShadow: '0 2px 4px rgba(0, 0, 0, 0.08)',
                          border: `1px solid ${stage.color}25`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Typography
                          component="span"
                          sx={{
                            fontSize: 15,
                            fontWeight: 800,
                            color: stage.color,
                            letterSpacing: '-0.3px',
                            lineHeight: 1,
                          }}
                        >
                          {count}
                        </Typography>
                      </Box>

                      {/* Stage Label */}
                      <Typography
                        sx={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: stage.color,
                          textAlign: 'center',
                          textTransform: 'uppercase',
                          letterSpacing: 0.3,
                          lineHeight: 1,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {stage.label}
                      </Typography>
                    </Box>
                  </Tooltip>

                  {i < WORKFLOW_STATUS_STAGES.length - 1 && (
                    <Box
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#9BA99F',
                        width: 20,
                        flexShrink: 0,
                      }}
                    >
                      <ChevronRight size={15} />
                    </Box>
                  )}
                </Box>
              );
            })}
          </Box>
        </Box>

        {(isSuperAdmin || can('create', 'vs_work_orders') || can('create', 'vehicle_service')) && (
          <Button
            variant="contained"
            startIcon={<Plus size={16} />}
            onClick={handleOpenNewDialog}
            sx={{
              borderRadius: 2,
              textTransform: 'none',
              fontWeight: 700,
              bgcolor: '#2563eb',
              '&:hover': { bgcolor: '#1d4ed8' },
              px: 2.2,
              py: 1,
              boxShadow: '0 2px 6px rgba(37,99,235,0.25)',
              flexShrink: 0,
            }}
          >
            Create Work Order
          </Button>
        )}
      </Box>

      {/* Filters */}
      <Paper sx={{ p: 2, mb: 2.5, borderRadius: 2.5, border: '1px solid #E4EBE1' }}>
        <Grid container spacing={1.5} alignItems="center">
          <Grid item xs={12} sm={6} md={3.5}>
            <TextField
              size="small"
              placeholder="Search by ID, Vehicle, Owner..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              fullWidth
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <Search size={16} color="#94a3b8" />
                  </InputAdornment>
                ),
              }}
            />
          </Grid>

          <Grid item xs={6} sm={3} md={2}>
            <AppDropdown
              label="Severity"
              value={severityFilter}
              emptyLabel="All Severities"
              allowEmpty
              options={[
                { value: 'CRITICAL', label: '🔴 Critical' },
                { value: 'HIGH', label: '🟠 High' },
                { value: 'MEDIUM', label: '🟡 Medium' },
                { value: 'LOW', label: '🟢 Low' },
              ]}
              onChange={(val) => setSeverityFilter(val)}
            />
          </Grid>

          <Grid item xs={6} sm={3} md={2.5}>
            <AppDropdown
              label="Status"
              value={statusFilter}
              emptyLabel="All Statuses"
              allowEmpty
              options={[
                { value: 'OPEN', label: 'Open' },
                { value: 'ACKNOWLEDGED', label: 'Acknowledged' },
                { value: 'ASSIGNED', label: 'Assigned' },
                { value: 'IN_PROGRESS', label: 'In Progress' },
                { value: 'RESOLVED', label: 'Resolved' },
                { value: 'CLOSED', label: 'Closed' },
              ]}
              onChange={(val) => setStatusFilter(val)}
            />
          </Grid>

          <Grid item xs={6} sm={3} md={2.5}>
            <AppDropdown
              label="Category"
              value={categoryFilter}
              emptyLabel="All Categories"
              allowEmpty
              options={[
                { value: 'BREAKDOWN', label: 'Breakdown' },
                { value: 'BATTERY', label: 'Battery / Range' },
                { value: 'MOTOR', label: 'Motor' },
                { value: 'CONTROLLER', label: 'Controller' },
                { value: 'CHARGING', label: 'Charging' },
                { value: 'PERFORMANCE', label: 'Performance' },
                { value: 'OTHER', label: 'Other' },
              ]}
              onChange={(val) => setCategoryFilter(val)}
            />
          </Grid>

          <Grid item xs={6} sm={3} md={1.5}>
            <Button
              variant="outlined"
              size="small"
              fullWidth
              onClick={() => {
                setSearch('');
                setSeverityFilter('');
                setStatusFilter('');
                setCategoryFilter('');
              }}
              sx={{ textTransform: 'none', height: 40 }}
            >
              Reset
            </Button>
          </Grid>
        </Grid>
      </Paper>

      {/* Complaints Table */}
      <Paper sx={{ borderRadius: 3, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
        {isLoading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 10 }}>
            <CircularProgress />
          </Box>
        ) : complaints.length === 0 ? (
          <Box sx={{ py: 10, textAlign: 'center', color: 'text.secondary' }}>
            <Wrench size={48} strokeWidth={1.2} style={{ margin: '0 auto 16px', color: '#94a3b8' }} />
            <Typography variant="h6" fontWeight={700}>
              No Work Orders Found
            </Typography>
            <Typography variant="body2" sx={{ maxWidth: 420, mx: 'auto', mt: 1 }}>
              No service complaints match your current filters. Click "Create Work Order" or scan vehicle QR code to register a complaint.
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
                  <TableCell sx={{ fontWeight: 700 }}>Vehicle & Owner</TableCell>
                  <TableCell sx={{ fontWeight: 700, whiteSpace: 'nowrap', width: '100px', px: 0.5, textAlign: 'center' }}>Completed</TableCell>
                  <TableCell sx={{ fontWeight: 700, width: '140px', px: 0.5 }}>Category</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Severity</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Assigned To</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Location</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Created At</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Duration</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {complaints.map((c) => (
                  <TableRow
                    key={c.id}
                    hover
                    sx={{ cursor: 'pointer' }}
                    onClick={() => void handleOpenWorkOrder(c)}
                  >
                    <TableCell sx={{ fontWeight: 800, color: '#2563eb' }}>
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
                    <TableCell sx={{ whiteSpace: 'nowrap', width: '100px', px: 0.5, textAlign: 'center' }}>
                      <Chip
                        label={`${c.complaints_completion_pct ?? 0}%`}
                        size="small"
                        sx={{
                          height: 22,
                          fontSize: 12.5,
                          fontWeight: 700,
                          bgcolor:
                            (c.complaints_completion_pct ?? 0) === 100
                              ? '#DCFCE7'
                              : (c.complaints_completion_pct ?? 0) > 0
                                ? '#E0F2FE'
                                : '#F1F5F9',
                          color:
                            (c.complaints_completion_pct ?? 0) === 100
                              ? '#15803D'
                              : (c.complaints_completion_pct ?? 0) > 0
                                ? '#0369A1'
                                : '#64748B',
                        }}
                      />
                    </TableCell>
                    <TableCell sx={{ width: '140px', px: 0.5 }}>
                      <Chip label={c.category} size="small" variant="outlined" />
                    </TableCell>
                    <TableCell>
                      <Chip
                        label={c.severity}
                        size="small"
                        sx={{
                          bgcolor: `${SEVERITY_COLORS[c.severity]}15`,
                          color: SEVERITY_COLORS[c.severity],
                          fontWeight: 700,
                          fontSize: 12.5,
                        }}
                      />
                    </TableCell>
                    <TableCell>
                      <Chip
                        label={c.status}
                        size="small"
                        color={STATUS_COLORS[c.status] || 'default'}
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
                    <TableCell>
                      <LocationDisplay
                        lat={c.gps_latitude}
                        lng={c.gps_longitude}
                        address={c.gps_address}
                        variant="table"
                      />
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption" sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>
                        {formatDateTime(c.created_at)}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption" sx={{ whiteSpace: 'nowrap', fontWeight: 600, color: '#023020' }}>
                        {formatDuration(
                          c.created_at,
                          c.status === 'CLOSED' ? (c.closed_at || c.updated_at) : null,
                        )}
                      </Typography>
                    </TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
                      <IconButton
                        size="small"
                        onClick={(e) => handleOpenActionMenu(e, c)}
                        sx={{
                          color: '#64748B',
                          borderRadius: '8px',
                          border: '1px solid #E2E8E2',
                          p: 0.6,
                          '&:hover': {
                            color: '#023020',
                            backgroundColor: '#F0FDF4',
                            borderColor: '#023020',
                          },
                        }}
                      >
                        <MoreVertical size={16} />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>

      {/* 3-dot Row Action Menu */}
      <Menu
        anchorEl={actionMenuAnchor}
        open={Boolean(actionMenuAnchor)}
        onClose={handleCloseActionMenu}
        PaperProps={{
          sx: {
            minWidth: 175,
            borderRadius: '10px',
            border: '1px solid #E2E8E2',
            boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
            py: 0.5,
          },
        }}
      >
        <MenuItem
          onClick={() => {
            if (actionTargetComplaint) {
              void handleOpenWorkOrder(actionTargetComplaint);
            }
            handleCloseActionMenu();
          }}
          sx={{ display: 'flex', alignItems: 'center', gap: 1.2, py: 1, fontSize: 14, fontWeight: 600, color: '#0F172A' }}
        >
          <Wrench size={15} color="#023020" />
          Manage Work Order
        </MenuItem>

        <MenuItem
          onClick={() => {
            if (actionTargetComplaint) {
              void handlePrintWorkOrder(actionTargetComplaint);
            }
            handleCloseActionMenu();
          }}
          sx={{ display: 'flex', alignItems: 'center', gap: 1.2, py: 1, fontSize: 14, fontWeight: 600, color: '#0F172A' }}
        >
          <Printer size={15} color="#023020" />
          Print Work Order
        </MenuItem>

        {canDeleteWorkOrder && (
          <MenuItem
            onClick={() => {
              if (actionTargetComplaint) {
                setDeleteTargetComplaint(actionTargetComplaint);
              }
              handleCloseActionMenu();
            }}
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.2,
              py: 1,
              fontSize: 14,
              fontWeight: 600,
              color: '#DC2626',
              '&:hover': {
                backgroundColor: '#FEF2F2',
              },
            }}
          >
            <Trash2 size={15} color="#DC2626" />
            Delete Work Order
          </MenuItem>
        )}
      </Menu>

      {/* Delete Work Order Confirmation Dialog */}
      {deleteTargetComplaint && (
        <Dialog
          open={Boolean(deleteTargetComplaint)}
          onClose={() => setDeleteTargetComplaint(null)}
          maxWidth="xs"
          fullWidth
          PaperProps={{ sx: { borderRadius: 3, p: 1 } }}
        >
          <DialogTitle sx={{ fontWeight: 800, color: '#DC2626', display: 'flex', alignItems: 'center', gap: 1 }}>
            <AlertTriangle size={20} /> Delete Work Order
          </DialogTitle>
          <DialogContent>
            <Typography variant="body2" sx={{ color: '#334155', fontSize: 14, lineHeight: 1.5 }}>
              Are you sure you want to permanently delete Work Order <strong>{deleteTargetComplaint.complaint_no}</strong> for vehicle <strong>{deleteTargetComplaint.vehicle_number || 'Vehicle'}</strong>?
              This will remove all associated logs, technician notes, and service cost records.
            </Typography>
          </DialogContent>
          <DialogActions sx={{ px: 2.5, pb: 1.5 }}>
            <Button onClick={() => setDeleteTargetComplaint(null)} sx={{ textTransform: 'none', color: '#64748B' }}>
              Cancel
            </Button>
            <Button
              variant="contained"
              color="error"
              onClick={handleConfirmDeleteComplaint}
              disabled={isDeletingComplaint}
              sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '8px' }}
            >
              {isDeletingComplaint ? 'Deleting...' : 'Delete Work Order'}
            </Button>
          </DialogActions>
        </Dialog>
      )}

      {/* =====================================================================
          NEW WORK ORDER DIALOG
      ====================================================================== */}
      <Dialog
        open={isNewDialogOpen}
        onClose={() => setIsNewDialogOpen(false)}
        maxWidth={false}
        fullWidth
        sx={{
          '& .MuiBackdrop-root': {
            left: { xs: 0, md: 'var(--current-sidebar-width, 244px)' },
            bgcolor: 'rgba(15,23,42,0.45)',
          },
          '& .MuiDialog-container': {
            pt: '16px',
            pb: '16px',
            pl: { xs: '16px', md: 'calc(var(--current-sidebar-width, 244px) + 16px)' },
            pr: '16px',
            justifyContent: 'center',
            alignItems: 'center',
          },
        }}
        PaperProps={{
          sx: {
            width: '100%',
            maxWidth: 'none',
            height: '100%',
            maxHeight: 'none',
            borderRadius: '12px',
            display: 'flex',
            flexDirection: 'column',
            backgroundColor: '#FFFFFF',
            boxSizing: 'border-box',
            m: 0,
          },
        }}
      >
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pb: 1.5, px: 3, pt: 2.5, flexShrink: 0 }}>
          <Box>
            <Typography variant="h6" fontWeight={800} color="#023020">
              Create New Work Order
            </Typography>
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Button
              size="small"
              variant={showNewChangelog ? 'contained' : 'outlined'}
              startIcon={<History size={14} />}
              endIcon={showNewChangelog ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
              onClick={() => setShowNewChangelog((prev) => !prev)}
              sx={{
                textTransform: 'none',
                fontWeight: 700,
                fontSize: 13.5,
                borderRadius: '7px',
                borderColor: '#C8E6C9',
                color: showNewChangelog ? '#FFFFFF' : '#023020',
                bgcolor: showNewChangelog ? '#023020' : '#F8FAF8',
                '&:hover': {
                  bgcolor: showNewChangelog ? '#034530' : '#E8F5E9',
                  borderColor: '#023020',
                },
              }}
            >
              Changelog
            </Button>
            <Chip
              label="NEW"
              sx={{ bgcolor: '#E8F5E9', color: '#1B5E20', fontWeight: 800 }}
            />
            <IconButton size="small" aria-label="Close" onClick={() => { setShowNewChangelog(false); setIsNewDialogOpen(false); }}>
              <X size={18} />
            </IconButton>
          </Box>
        </DialogTitle>

        <DialogContent
          dividers
          sx={{
            p: { xs: 2, md: 2 },
            display: 'flex',
            flexDirection: { xs: 'column', md: 'row' },
            gap: 3,
            overflow: { xs: 'auto', md: 'hidden' },
            flex: 1,
            minHeight: 0,
          }}
        >
          {/* LEFT SIDE: Create form using the Manage Work Order structure */}
          <Box
            sx={{
              flex: showNewChangelog ? { xs: '1 1 100%', md: '1 1 73%' } : '1 1 100%',
              minWidth: 0,
              overflowY: { xs: 'visible', md: 'auto' },
              minHeight: 0,
              pr: { xs: 0, md: showNewChangelog ? 1 : 0 },
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
            }}
          >            {createError && (
              <Alert severity="error" sx={{ borderRadius: 2 }}>
                {createError}
              </Alert>
            )}

            <WorkOrderForm
              mode="create"
              vehicleSummaryRow={
                <OdooFieldRow label="Vehicle / Kit">
                  <Typography variant="body2" fontWeight={700} color="#0f172a" sx={{ borderBottom: '1px solid #E2E8E1', pb: 0.35 }}>
                    {selectedKit ? `${selectedKit.vehicle_number || selectedKit.kit_name} (${selectedKit.kit_number})` : (vehicleSearchText || '—')}
                  </Typography>
                </OdooFieldRow>
              }
              vehicleSection={<Box sx={{ height: '100%' }}>
                  <OdooSectionHeader title="VEHICLE & CUSTOMER DETAILS" />
                  {/* Retrofitted Vehicle Search from KIT Master (Min 4 digits required) */}
                  <Box sx={{ position: 'relative' }}>
                    <OdooFieldRow label="Retrofitted Vehicle" required alignTop>
                      <TextField
                        variant="standard"
                        placeholder="Type at least 4 digits (e.g. TN66, KIM1, 7023)..."
                        fullWidth
                        size="small"
                        required
                        value={vehicleSearchText}
                        onChange={(e) => {
                          setVehicleSearchText(e.target.value);
                          setIsVehicleMenuOpen(true);
                          if (selectedKit) {
                            setSelectedKit(null);
                            setNewComponentId('');
                          }
                        }}
                        onFocus={() => {
                          if (vehicleSearchText.trim().length >= 4) {
                            setIsVehicleMenuOpen(true);
                          }
                        }}
                        InputProps={{
                          startAdornment: (
                            <InputAdornment position="start">
                              <Search size={15} color="#64748B" />
                            </InputAdornment>
                          ),
                          endAdornment: vehicleSearchText ? (
                            <InputAdornment position="end">
                              <IconButton
                                size="small"
                                onClick={() => {
                                  setVehicleSearchText('');
                                  setSelectedKit(null);
                                  setNewComponentId('');
                                  setIsVehicleMenuOpen(false);
                                }}
                              >
                                <X size={14} />
                              </IconButton>
                            </InputAdornment>
                          ) : null,
                        }}
                        helperText={
                          hasMinDigits
                            ? `${matchedKits.length} matching record(s) found in KIT Master.`
                            : ''
                        }
                        sx={odooStandardInputSx}
                      />
                    </OdooFieldRow>

              {/* Matched Results Floating Menu (Only if >= 4 digits entered) */}
              {isVehicleMenuOpen && hasMinDigits && (
                <Paper
                  elevation={4}
                  sx={{
                    position: 'absolute',
                    top: '100%',
                    left: 0,
                    right: 0,
                    zIndex: 1400,
                    maxHeight: 250,
                    overflowY: 'auto',
                    borderRadius: '8px',
                    border: '1px solid #E2E8E2',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.15)',
                    mt: 0.5,
                    backgroundColor: '#FFFFFF',
                  }}
                >
                  {matchedKits.length > 0 ? (
                    matchedKits.map((k) => (
                      <Box
                        key={k.id}
                        onClick={() => handleSelectKitInForm(k)}
                        sx={{
                          p: 1.5,
                          cursor: 'pointer',
                          borderBottom: '1px solid #F1F5F9',
                          '&:hover': {
                            backgroundColor: '#F0FDF4',
                          },
                        }}
                      >
                        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.4 }}>
                          <Typography sx={{ fontWeight: 800, color: '#0F172A', fontSize: 14 }}>
                            {k.vehicle_number || '[No Vehicle No Assigned]'}
                          </Typography>
                          <Chip
                            label={k.kit_name}
                            size="small"
                            sx={{ height: 20, fontSize: 12.5, fontWeight: 700, backgroundColor: '#E2E8F0' }}
                          />
                        </Box>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
                          <Typography variant="caption" sx={{ fontFamily: 'monospace', color: '#1D4ED8', fontWeight: 600 }}>
                            ID: {k.kit_number}
                          </Typography>
                          {k.customer_name && (
                            <Typography variant="caption" sx={{ color: '#334155', fontWeight: 600 }}>
                              Customer: {k.customer_name}
                            </Typography>
                          )}
                          {k.installed_on && (
                            <Typography variant="caption" sx={{ color: '#166534', fontWeight: 600 }}>
                              Installed: {formatDate(k.installed_on)}
                            </Typography>
                          )}
                        </Box>
                      </Box>
                    ))
                  ) : (
                    <Box sx={{ p: 2, textAlign: 'center', color: '#64748B' }}>
                      <Typography variant="body2" sx={{ fontSize: 13.5 }}>
                        No matching records found in KIT Master for <strong>"{searchTrimmed}"</strong>.
                      </Typography>
                    </Box>
                  )}
                </Paper>
              )}
                  </Box>
                  {selectedKit && (
                    <Box sx={{ mt: 1 }}>
                      <OdooFieldRow label="Vehicle / Kit">
                        <Typography variant="body2" fontWeight={700} color="#0F172A" sx={{ borderBottom: '1px solid #E2E8E1', pb: 0.35 }}>
                          {selectedKit.vehicle_number || selectedKit.kit_name} ({selectedKit.kit_number})
                        </Typography>
                      </OdooFieldRow>
                      <OdooFieldRow label="Owner">
                        <Typography variant="body2" sx={{ borderBottom: '1px solid #E2E8E1', pb: 0.35 }}>
                          {selectedKit.customer_name || '—'}
                        </Typography>
                      </OdooFieldRow>
                      <OdooFieldRow label="Contact">
                        <Typography variant="body2" sx={{ borderBottom: '1px solid #E2E8E1', pb: 0.35 }}>
                          {selectedVehicleObj?.owner_phone || '—'}
                        </Typography>
                      </OdooFieldRow>
                    </Box>
                  )}
                </Box>}
              vehicleExtra={selectedKit && (<Box sx={{ p: 1.5, bgcolor: '#F0FDF4', borderRadius: '8px', border: '1px solid #BBF7D0' }}>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.5, flexWrap: 'wrap', gap: 1 }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#166534' }}>
                    {selectedKit.vehicle_number || selectedKit.kit_name}
                  </Typography>
                  <Chip
                    label={selectedKit.kit_number}
                    size="small"
                    sx={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 12.5, backgroundColor: '#DCFCE7', color: '#15803D' }}
                  />
                </Box>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2.5, flexWrap: 'wrap' }}>
                  <Typography variant="caption" sx={{ color: '#334155' }}>
                    Customer: <strong>{selectedKit.customer_name || '—'}</strong>
                  </Typography>
                  <Typography variant="caption" sx={{ color: '#334155' }}>
                    Installed on: <strong>{
                      (() => {
                        const kitDate =
                          selectedKit.installed_on ||
                          selectedVehicleObj?.retrofit_date ||
                          vehicles.find(
                            (v) =>
                              v.kit_id === selectedKit.id ||
                              (selectedKit.vehicle_number &&
                                v.vehicle_number.toUpperCase() === selectedKit.vehicle_number.toUpperCase())
                          )?.retrofit_date;
                        return kitDate ? formatDate(kitDate) : '—';
                      })()
                    }</strong>
                  </Typography>
                </Box>
              </Box>)}
              userOptions={serviceUsers.map((u) => ({ value: u.id, label: u.full_name }))}
              assignedTo={newAssignedTo}
              onAssignedToChange={(v) => setNewAssignedTo(v)}
              severity={newSeverity}
              onSeverityChange={setNewSeverity}
              jobWorkAssignedTo={newJobWorkAssignedTo}
              onJobWorkAssignedToChange={(v) => setNewJobWorkAssignedTo(v)}
              timers={<Box sx={{ mt: 1.25, p: 1.25, border: '1px solid #E4EBE1', borderRadius: 1.5, display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 1 }}>
                    {[
                      { label: 'Start Time', value: 'Not started' },
                      { label: 'End Time', value: '—' },
                      { label: 'Total Time', value: '—' },
                    ].map((item) => (
                      <Box key={item.label} sx={{ minWidth: 0 }}>
                        <Typography variant="caption" color="text.secondary" display="block">{item.label}</Typography>
                        <Typography variant="body2" fontWeight={700}>{item.value}</Typography>
                      </Box>
                    ))}
                  </Box>}
              reportedBy={newReportedBy}
              reportedPhone={newReportedPhone}
              reporterAddress={newReporterAddress}
              reportedByEditable
              onReportedByChange={setNewReportedBy}
              onReportedPhoneChange={setNewReportedPhone}
              onReporterAddressChange={setNewReporterAddress}
              leftServiceFields={
                <Box sx={{ mt: 0.75 }}>
                  <Grid container spacing={2}>
                    <Grid item xs={12} sm={6}>
                      <OdooFieldRow label="Odometer (km)" labelWidth={102}>
                        <TextField
                          variant="standard"
                          type="number"
                          size="small"
                          fullWidth
                          placeholder="Enter reading"
                          value={newOdometerReading}
                          onChange={(e) => setNewOdometerReading(e.target.value === '' ? '' : Number(e.target.value))}
                          InputProps={{
                            startAdornment: (
                              <InputAdornment position="start">
                                <Gauge color="action" fontSize="small" />
                              </InputAdornment>
                            ),
                          }}
                          sx={odooStandardInputSx}
                        />
                      </OdooFieldRow>
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <OdooFieldRow label="Est. Delivery Date" labelWidth={112}>
                        <StandardDateInput
                          variant="standard"
                          size="small"
                          fullWidth
                          value={newEstDeliveryDate}
                          onChange={(val) => setNewEstDeliveryDate(val)}
                          sx={odooStandardInputSx}
                        />
                      </OdooFieldRow>
                    </Grid>
                  </Grid>
                </Box>
              }
              rightServiceFields={(sourceControl) => (
                <Box sx={{ mt: 0.75 }}>
                  <Grid container spacing={2}>
                    <Grid item xs={12} sm={6}>
                      <OdooFieldRow label="Service Type" labelWidth={92} required>
                        <AppDropdown
                          variant="standard"
                          hideLabel
                          value={newServiceType}
                          placeholder="Select Type"
                          options={
                            serviceTypeOptions.filter((o) => o.is_active).length > 0
                              ? serviceTypeOptions.filter((o) => o.is_active).map((o) => ({ value: o.value, label: o.label }))
                              : [
                                  { value: 'FREE', label: 'Warranty / Free Service' },
                                  { value: 'PAID', label: 'Paid Service' },
                                ]
                          }
                          onChange={(val) => setNewServiceType(String(val))}
                          disabled={isServiceTypeOptionsLoading}
                          size="small"
                        />
                      </OdooFieldRow>
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <OdooFieldRow label="Source" labelWidth={62}>
                        {sourceControl}
                      </OdooFieldRow>
                    </Grid>
                  </Grid>
                </Box>
              )}
              workflowChildren={
                <>
                  <OdooFieldRow label="CAN Data Collected">
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                      {newCanDataFile ? (
                        <>
                          <Tooltip title={`View ${newCanDataFile.name}`}>
                            <IconButton
                              size="small"
                              onClick={() => {
                                const url = URL.createObjectURL(newCanDataFile);
                                window.open(url, '_blank', 'noopener,noreferrer');
                              }}
                              sx={{ p: 0.5, color: '#023020' }}
                            >
                              <Eye size={15} />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Replace CAN Data">
                            <IconButton size="small" component="label" sx={{ p: 0.5, color: '#475569' }}>
                              <RefreshCw size={14} />
                              <input
                                type="file"
                                hidden
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) setNewCanDataFile(f);
                                  e.target.value = '';
                                }}
                              />
                            </IconButton>
                          </Tooltip>
                        </>
                      ) : (
                        <Tooltip title="Upload CAN Data">
                          <IconButton size="small" component="label" sx={{ p: 0.5, color: '#023020' }}>
                            <Upload size={15} />
                            <input
                              type="file"
                              hidden
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) setNewCanDataFile(f);
                                e.target.value = '';
                              }}
                            />
                          </IconButton>
                        </Tooltip>
                      )}
                    </Box>
                  </OdooFieldRow>
                  <OdooFieldRow label="IoT Data Collected">
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                      {newIotDataFile ? (
                        <>
                          <Tooltip title={`View ${newIotDataFile.name}`}>
                            <IconButton
                              size="small"
                              onClick={() => {
                                const url = URL.createObjectURL(newIotDataFile);
                                window.open(url, '_blank', 'noopener,noreferrer');
                              }}
                              sx={{ p: 0.5, color: '#023020' }}
                            >
                              <Eye size={15} />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Replace IoT Data">
                            <IconButton size="small" component="label" sx={{ p: 0.5, color: '#475569' }}>
                              <RefreshCw size={14} />
                              <input
                                type="file"
                                hidden
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) setNewIotDataFile(f);
                                  e.target.value = '';
                                }}
                              />
                            </IconButton>
                          </Tooltip>
                        </>
                      ) : (
                        <Tooltip title="Upload IoT Data">
                          <IconButton size="small" component="label" sx={{ p: 0.5, color: '#023020' }}>
                            <Upload size={15} />
                            <input
                              type="file"
                              hidden
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) setNewIotDataFile(f);
                                e.target.value = '';
                              }}
                            />
                          </IconButton>
                        </Tooltip>
                      )}
                    </Box>
                  </OdooFieldRow>
                </>
              }
              source={newSource}
              onSourceChange={(v) => setNewSource(String(v))}
              sourceOptions={sourceOptions.filter((o) => o.is_active).map((o) => ({ value: o.value, label: o.label }))}
              sourceDisabled={isSourceOptionsLoading || sourceOptions.every((o) => !o.is_active)}
              category={newCategory}
              categoryOptions={complaintCategories.map((c) => ({ value: c.key, label: c.label }))}
              onCategoryChange={(v) => setNewCategory(String(v))}
              categoryDisabled={isComplaintCategoriesLoading || isComplaintCategoriesError || !complaintCategories.length}
              serviceLocation={newServiceLocation}
              serviceLocationOptions={serviceLocationOptions.filter((o) => o.is_active).map((o) => ({ value: o.value, label: o.label }))}
              onServiceLocationChange={(v) => setNewServiceLocation(String(v))}
              serviceLocationDisabled={isServiceLocationOptionsLoading || serviceLocationOptions.every((o) => !o.is_active)}
              description={newDescription}
              onDescriptionChange={setNewDescription}
               tabs={[{ label: 'Complaints' }, { label: 'Issue Matrix', disabled: true }, { label: 'Spares & Services', disabled: true }, { label: 'PDI', disabled: true }, { label: 'Documents', disabled: true }]}
               tabValue={newWorkOrderTab}
              onTabChange={setNewWorkOrderTab}
              technicianAdvicePanel={
                <Box role="tabpanel" id="create-work-order-panel-0" sx={{ p: 2 }}>
                  <Box sx={{ mb: 2 }}>
                    <Grid container spacing={2}>
                      <Grid item xs={12} md={6}>
                        <TextField
                          variant="standard"
                          label="Customer Voice"
                          placeholder="Enter customer voice..."
                          value={draftCustomerVoice}
                          onChange={(e) => setDraftCustomerVoice(e.target.value)}
                          inputRef={draftCustomerVoiceRef}
                          multiline
                          minRows={2}
                          fullWidth
                          inputProps={{ maxLength: 2000 }}
                          sx={odooStandardInputSx}
                        />
                      </Grid>
                      <Grid item xs={12} md={6}>
                        <TextField
                          variant="standard"
                          label="Technician Voice"
                          placeholder="Enter technician voice..."
                          value={draftTechnicianVoice}
                          onChange={(e) => setDraftTechnicianVoice(e.target.value)}
                          multiline
                          minRows={2}
                          fullWidth
                          inputProps={{ maxLength: 2000 }}
                          sx={odooStandardInputSx}
                        />
                      </Grid>
                    </Grid>
                  </Box>
                  {newDraftComplaints.length === 0 ? (
                    <Box sx={{ py: 1.5, color: 'text.secondary' }}>
                      <Typography variant="body2">No customer / technician voice entries added.</Typography>
                    </Box>
                  ) : (
                    <Box>
                      {newDraftComplaints.map((line, idx) => (
                        <React.Fragment key={idx}>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, py: 0.75 }}>
                            <Typography variant="body2" sx={{ width: 32, flexShrink: 0, fontWeight: 700, color: 'text.secondary' }}>
                              {idx + 1}.
                            </Typography>
                            <Grid container spacing={2} sx={{ flex: 1, minWidth: 0 }}>
                              <Grid item xs={12} md={6}>
                                <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
                                  {line.customer_voice || '—'}
                                </Typography>
                              </Grid>
                              <Grid item xs={12} md={6}>
                                <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
                                  {line.technician_voice || '—'}
                                </Typography>
                              </Grid>
                            </Grid>
                            <Tooltip title="Remove line">
                              <IconButton
                                size="small"
                                aria-label="Remove line"
                                onClick={() => setNewDraftComplaints((prev) => prev.filter((_, i) => i !== idx))}
                                sx={{ color: '#64748B', '&:hover': { color: '#DC2626', bgcolor: '#FEE2E2' } }}
                              >
                                <TrashIcon size={16} />
                              </IconButton>
                            </Tooltip>
                          </Box>
                          {idx < newDraftComplaints.length - 1 && <Divider />}
                        </React.Fragment>
                      ))}
                    </Box>
                  )}
                </Box>
              }
            />
          </Box>

          {/* RIGHT SIDE: Intake changelog panel matching Manage Work Order */}
          {showNewChangelog && (
          <Paper
            variant="outlined"
            sx={{
              flex: { xs: '1 1 100%', md: '0 0 300px' },
              width: { xs: '100%', md: 300 },
              minWidth: { xs: '100%', md: 260 },
              maxWidth: { md: 300 },
              display: 'flex',
              flexDirection: 'column',
              borderRadius: '8px',
              borderColor: '#EEF2F0',
              backgroundColor: '#FAFBF9',
              p: 2,
              overflow: 'hidden',
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
                <Box sx={{ width: 28, height: 28, borderRadius: '7px', backgroundColor: '#E8F5E9', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#023020' }}>
                  <History size={15} />
                </Box>
                <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#023020', fontSize: 14 }}>
                  Initial Changelog
                </Typography>
              </Box>
              <Tooltip title="Hide Changelog">
                <IconButton size="small" onClick={() => setShowNewChangelog(false)} sx={{ color: '#64748B' }}>
                  <ChevronRight size={16} />
                </IconButton>
              </Tooltip>
            </Box>
            <Box sx={{ p: 1.25, border: '1px solid #E4EBE1', borderRadius: 1.5, backgroundColor: '#FFFFFF' }}>
              <TextField
                placeholder="Add intake observation or initial note..."
                size="small"
                multiline
                rows={3}
                fullWidth
                value={newInitialNote}
                onChange={(e) => setNewInitialNote(e.target.value)}
                disabled={!newAssignedTo}
              />
            </Box>
            <Typography variant="caption" sx={{ color: '#64748B', display: 'block', mt: 1.5 }}>
              The work order changelog will be available after the order is created.
            </Typography>

                        {/* Custom Fields for Create Dialog */}
                                    {newCustomFields.length > 0 ? (
                          <Box sx={{ mt: 1 }}>
                            <Divider sx={{ mb: 1.5, borderColor: '#E4EBE1' }} />
                            <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#023020', fontSize: 14 }}>
                              Custom Fields
                            </Typography>
                            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                              {newCustomFields.map((field) => (
                                <CustomFieldRenderer
                                  key={field.id}
                                  field={field}
                                  value={newCustomFieldValues[String(field.id)]}
                                  onChange={(fieldId, value) => setNewCustomFieldValues(prev => ({ ...prev, [String(fieldId)]: value }))}
                                  users={users}
                                  uploadFile={uploadCustomFieldFile}
                                  disabled={!newAssignedTo}
                                />
                              ))}
                            </Box>
                          </Box>
                                    ) : null}
                      </Paper>
          )}
        </DialogContent>

        <DialogActions sx={{ p: 1.5, px: 3, borderTop: '1px solid #EEF2F0', justifyContent: 'flex-end', flexShrink: 0 }}>
          <Box sx={{ display: 'flex', gap: 1 }}>
          <Button onClick={() => setIsNewDialogOpen(false)} sx={{ textTransform: 'none', color: '#64748B' }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleCreateSubmit}
            disabled={
              isCreating ||
              isSourceOptionsLoading ||
              !newSource ||
              isComplaintCategoriesLoading ||
              isComplaintCategoriesError ||
              !complaintCategories.some((category) => category.key === newCategory)
            }
            sx={{
              textTransform: 'none',
              fontWeight: 700,
              backgroundColor: '#023020',
              '&:hover': { backgroundColor: '#034732' },
              borderRadius: '8px',
              px: 3,
            }}
          >
            {isCreating ? 'Creating...' : 'Create Work Order'}
          </Button>
          </Box>
        </DialogActions>
      </Dialog>

      {/* =====================================================================
          COMPLAINT DETAIL & MANAGEMENT DIALOG
      ====================================================================== */}
      {selectedComplaint && (
        <Dialog
          open={Boolean(selectedComplaint)}
          onClose={() => { void handleCloseSelectedComplaint(); }}
          maxWidth={false}
          fullWidth
          sx={{
            '& .MuiBackdrop-root': {
              left: { xs: 0, md: 'var(--current-sidebar-width, 244px)' },
              bgcolor: 'rgba(15,23,42,0.45)',
            },
            '& .MuiDialog-container': {
              pt: '16px',
              pb: '16px',
              pl: { xs: '16px', md: 'calc(var(--current-sidebar-width, 244px) + 16px)' },
              pr: '16px',
              justifyContent: 'center',
              alignItems: 'center',
            },
          }}
          PaperProps={{
            sx: {
              width: '100%',
              maxWidth: 'none',
              height: '100%',
              maxHeight: 'none',
              borderRadius: '12px',
              display: 'flex',
              flexDirection: 'column',
              backgroundColor: '#FFFFFF',
              overflow: 'hidden',
              overscrollBehavior: 'contain',
              boxSizing: 'border-box',
              m: 0,
            },
          }}
        >
          <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pb: 1.5, px: 3, pt: 2.5, flexShrink: 0 }}>
            <Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                <Typography variant="h6" fontWeight={800} color="#023020">
                  Work Order: {selectedComplaint.complaint_no}
                </Typography>
                {(() => {
                  const pct = isAdviceLoading
                    ? (selectedComplaint.complaints_completion_pct ?? 0)
                    : technicianAdvice.length > 0
                      ? Math.round(
                          (technicianAdvice.filter((item) => item.is_completed).length /
                            technicianAdvice.length) *
                            100,
                        )
                      : 0;
                  return (
                    <Chip
                      label={`${pct}% Completed`}
                      size="small"
                      sx={{
                        height: 22,
                        fontSize: 12.5,
                        fontWeight: 700,
                        bgcolor: pct === 100 ? '#DCFCE7' : pct > 0 ? '#E0F2FE' : '#F1F5F9',
                        color: pct === 100 ? '#15803D' : pct > 0 ? '#0369A1' : '#475569',
                      }}
                    />
                  );
                })()}
              </Box>
              <Typography variant="caption" color="text.secondary">
                Registered via {selectedComplaint.registered_via} on{' '}
                {formatDateTime(selectedComplaint.created_at)}
              </Typography>
            </Box>
            <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 0.5 }}>
              <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                <Button
                  size="small"
                  variant={showManageChangelog ? 'contained' : 'outlined'}
                  startIcon={<History size={14} />}
                  endIcon={showManageChangelog ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
                  onClick={() => setShowManageChangelog((prev) => !prev)}
                  sx={{
                    textTransform: 'none',
                    fontWeight: 700,
                    fontSize: 13.5,
                    borderRadius: '7px',
                    borderColor: '#C8E6C9',
                    color: showManageChangelog ? '#FFFFFF' : '#023020',
                    bgcolor: showManageChangelog ? '#023020' : '#F8FAF8',
                    '&:hover': {
                      bgcolor: showManageChangelog ? '#034530' : '#E8F5E9',
                      borderColor: '#023020',
                    },
                  }}
                >
                  Changelog ({selectedComplaint.notes?.length || 0})
                </Button>
                <Chip
                  label={selectedComplaint.severity}
                  sx={{
                    bgcolor: `${SEVERITY_COLORS[selectedComplaint.severity]}20`,
                    color: SEVERITY_COLORS[selectedComplaint.severity],
                    fontWeight: 800,
                  }}
                />
                <Chip
                  label={selectedComplaint.status.replace('_', ' ')}
                  color={STATUS_COLORS[selectedComplaint.status] || 'default'}
                  aria-label={`Work order status ${selectedComplaint.status.replace('_', ' ')}`}
                  sx={{ fontWeight: 800 }}
                />
                <IconButton
                  size="small"
                  aria-label="Close"
                  onClick={() => { setShowManageChangelog(false); void handleCloseSelectedComplaint(); }}
                >
                  <X size={18} />
                </IconButton>
              </Box>
              {selectedComplaint.status === 'CLOSED' && selectedComplaint.feedback && (
                <Rating value={selectedComplaint.feedback.rating} readOnly size="small" aria-label="Customer satisfaction rating" />
              )}
            </Box>
          </DialogTitle>

          <DialogContent
            dividers
            sx={{
              p: { xs: 2, md: 2 },
              display: 'flex',
              flexDirection: { xs: 'column', md: 'row' },
              gap: 3,
              overflow: { xs: 'auto', md: 'hidden' },
              overscrollBehavior: 'contain',
              flex: 1,
              minHeight: 0,
            }}
          >
            {/* LEFT SIDE: Work Order Form & Details (~73%) */}
            <Box
              sx={{
                flex: showManageChangelog ? { xs: '1 1 100%', md: '1 1 73%' } : '1 1 100%',
                minWidth: 0,
                overflowY: { xs: 'visible', md: 'auto' },
                overscrollBehavior: 'contain',
                minHeight: 0,
                pr: { xs: 0, md: showManageChangelog ? 1 : 0 },
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
              }}
            >            <WorkOrderForm
              mode="manage"
              vehicleSummaryRow={
                <OdooFieldRow label="Vehicle No">
                  <Typography variant="body2" fontWeight={800} color="#0f172a" sx={{ borderBottom: '1px solid #E2E8E1', pb: 0.35 }}>
                    {selectedComplaint.vehicle_number}
                  </Typography>
                </OdooFieldRow>
              }
              vehicleSection={<Box sx={{ height: '100%' }}>
                    <OdooSectionHeader title="VEHICLE & CUSTOMER DETAILS" />
                    <OdooFieldRow label="Vehicle No">
                      <Typography variant="body2" fontWeight={800} color="#0f172a" sx={{ borderBottom: '1px solid #E2E8E1', pb: 0.35 }}>
                        {selectedComplaint.vehicle_number}
                      </Typography>
                    </OdooFieldRow>
                    <OdooFieldRow label="Owner">
                      <Typography variant="body2" sx={{ borderBottom: '1px solid #E2E8E1', pb: 0.35 }}>
                        {selectedComplaint.owner_name || '—'}
                      </Typography>
                    </OdooFieldRow>
                    <OdooFieldRow label="Contact">
                      <Typography variant="body2" sx={{ borderBottom: '1px solid #E2E8E1', pb: 0.35 }}>
                        {selectedComplaint.owner_phone || '—'}
                      </Typography>
                    </OdooFieldRow>
                    {(() => {
                      const veh = vehicles.find((v) => v.id === selectedComplaint.vehicle_id);
                      if (veh?.retrofit_date) {
                        return (
                          <OdooFieldRow label="Installed On">
                            <Typography variant="body2" sx={{ borderBottom: '1px solid #E2E8E1', pb: 0.35 }}>
                              {formatDate(veh.retrofit_date)}
                            </Typography>
                          </OdooFieldRow>
                        );
                      }
                      return null;
                    })()}
                    {selectedComplaint.gps_latitude != null && selectedComplaint.gps_longitude != null && (
                      <Box sx={{ mt: 1 }}>
                        <LocationDisplay
                          lat={selectedComplaint.gps_latitude}
                          lng={selectedComplaint.gps_longitude}
                          address={selectedComplaint.gps_address}
                          variant="card"
                          showMapLink
                        />
                      </Box>
                    )}
                  </Box>}
              userOptions={serviceUsers.map((u) => ({ value: u.id, label: u.full_name }))}
              assignedTo={selectedComplaint.assigned_to_id ?? ''}
              onAssignedToChange={(v) => { if (v) void handleAssignUser(selectedComplaint.id, Number(v)); }}
              severity={manageSeverity}
              onSeverityChange={(v) => { setManageSeverity(v); markWorkflowDirty(); }}
              jobWorkAssignedTo={manageJobWorkAssignedTo}
              onJobWorkAssignedToChange={(v) => { setManageJobWorkAssignedTo(v as number | ''); markWorkflowDirty(); }}
              assignmentDisabled={!selectedComplaint.assigned_to_id}
              timers={<Box
                      sx={{
                        mt: 1.25,
                        p: 1.25,
                        border: '1px solid #E4EBE1',
                        borderRadius: 1.5,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 1.5,
                        flexWrap: 'wrap',
                      }}
                    >
                      <Box
                        sx={{
                          flex: 1,
                          minWidth: 0,
                          display: 'grid',
                          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                          gap: 1,
                        }}
                      >
                        {[
                          {
                            label: 'Start Time',
                            value: selectedComplaint.timer_started_at
                              ? formatDateTime(selectedComplaint.timer_started_at)
                              : 'Not started',
                          },
                          {
                            label: 'End Time',
                            value: selectedComplaint.timer_ended_at
                              ? formatDateTime(selectedComplaint.timer_ended_at)
                              : selectedComplaint.timer_started_at
                                ? 'In progress'
                                : '—',
                          },
                          {
                            label: 'Total Time',
                            value: formatServiceElapsed(
                              selectedComplaint.timer_started_at ?? null,
                              selectedComplaint.timer_ended_at ?? null,
                              selectedComplaint.service_hours ?? null,
                              timerNow,
                            ),
                          },
                        ].map((item) => (
                          <Box key={item.label} sx={{ minWidth: 0 }}>
                            <Typography variant="caption" color="text.secondary" display="block">
                              {item.label}
                            </Typography>
                            <Typography variant="body2" fontWeight={700} sx={{ overflowWrap: 'anywhere' }}>
                              {item.value}
                            </Typography>
                          </Box>
                        ))}
                      </Box>
                      <Button
                        variant="contained"
                        color={timerRunning ? 'error' : 'success'}
                        startIcon={<Timer />}
                        onClick={timerRunning ? handleTimerStop : handleTimerStart}
                        title={
                          !selectedComplaint.job_work_assigned_to_id && !timerRunning
                            ? 'Assign Job Work Assigned to before starting service'
                            : undefined
                        }
                        disabled={
                          !selectedComplaint.assigned_to_id ||
                          !selectedComplaint.job_work_assigned_to_id ||
                          selectedComplaint.status === 'RESOLVED' ||
                          selectedComplaint.status === 'CLOSED'
                        }
                        size="small"
                        sx={{ textTransform: 'none', fontWeight: 700, minHeight: 34, flexShrink: 0 }}
                      >
                        {timerRunning ? 'End Service' : 'Start Service'}
                      </Button>
                      {isAdminUser && selectedComplaint.status === 'RESOLVED' && (
                        <Button
                          variant="outlined"
                          color="warning"
                          size="small"
                          onClick={() => void handleReopenWorkOrder()}
                          sx={{ textTransform: 'none', fontWeight: 700, minHeight: 34, flexShrink: 0 }}
                        >
                          Reopen Work Order
                        </Button>
                      )}
                    </Box>}
              leftServiceFields={
                <Box
                  component="fieldset"
                  disabled={!selectedComplaint.assigned_to_id}
                  sx={{ minWidth: 0, m: 0, mt: 0.75, p: 0, border: 0, opacity: !selectedComplaint.assigned_to_id ? 0.6 : 1 }}
                >
                  <Grid container spacing={2}>
                    <Grid item xs={12} sm={6}>
                      <OdooFieldRow label="Odometer (km)" labelWidth={102}>
                        <TextField
                          variant="standard"
                          type="number"
                          size="small"
                          fullWidth
                          placeholder="Enter reading"
                          value={odometerReading}
                          onChange={(e) => {
                            setOdometerReading(e.target.value === '' ? '' : Number(e.target.value));
                            markWorkflowDirty();
                          }}
                          InputProps={{
                            startAdornment: (
                              <InputAdornment position="start">
                                <Gauge color="action" fontSize="small" />
                              </InputAdornment>
                            ),
                          }}
                          sx={odooStandardInputSx}
                        />
                      </OdooFieldRow>
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <OdooFieldRow label="Est. Delivery Date" labelWidth={112}>
                        <StandardDateInput
                          variant="standard"
                          size="small"
                          fullWidth
                          value={estDeliveryDate}
                          onChange={(val) => {
                            setEstDeliveryDate(val);
                            markWorkflowDirty();
                          }}
                          sx={odooStandardInputSx}
                        />
                      </OdooFieldRow>
                    </Grid>
                  </Grid>
                </Box>
              }
              rightServiceFields={(sourceControl) => (
                <Box
                  component="fieldset"
                  disabled={!selectedComplaint.assigned_to_id}
                  sx={{ minWidth: 0, m: 0, mt: 0.75, p: 0, border: 0, opacity: !selectedComplaint.assigned_to_id ? 0.6 : 1 }}
                >
                  <Grid container spacing={2}>
                    <Grid item xs={12} sm={6}>
                      <OdooFieldRow label="Service Type" labelWidth={92} required>
                        <AppDropdown
                          variant="standard"
                          hideLabel
                          value={serviceType}
                          placeholder="Select Type"
                          options={
                            serviceTypeOptions.filter((o) => o.is_active).length > 0
                              ? serviceTypeOptions.filter((o) => o.is_active).map((o) => ({ value: o.value, label: o.label }))
                              : [
                                  { value: 'FREE', label: 'Warranty / Free Service' },
                                  { value: 'PAID', label: 'Paid Service' },
                                ]
                          }
                          onChange={(val) => {
                            setServiceType(String(val));
                            markWorkflowDirty();
                          }}
                          disabled={isServiceTypeOptionsLoading}
                          size="small"
                        />
                      </OdooFieldRow>
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <OdooFieldRow label="Source" labelWidth={62}>
                        {sourceControl}
                      </OdooFieldRow>
                    </Grid>
                  </Grid>
                </Box>
              )}
              reportedBy={selectedComplaint.reported_by || ''}
              reportedPhone={selectedComplaint.reported_phone || ''}
              reporterAddress={selectedComplaint.reporter_address || ''}
              source={manageSource}
              onSourceChange={(v) => { setManageSource(String(v)); markWorkflowDirty(); }}
              sourceOptions={sourceOptions.filter((o) => o.is_active).map((o) => ({ value: o.value, label: o.label }))}
              sourceDisabled={!selectedComplaint.assigned_to_id || isSourceOptionsLoading || sourceOptions.every((o) => !o.is_active)}
              category={manageCategory}
              categoryOptions={complaintCategories.map((c) => ({ value: c.key, label: c.label }))}
              onCategoryChange={(v) => { setManageCategory(String(v)); markWorkflowDirty(); }}
              categoryDisabled={!selectedComplaint.assigned_to_id || isComplaintCategoriesLoading || isComplaintCategoriesError || !complaintCategories.length}
              serviceLocation={manageServiceLocation}
              serviceLocationOptions={serviceLocationOptions.filter((o) => o.is_active).map((o) => ({ value: o.value, label: o.label }))}
              onServiceLocationChange={(v) => { setManageServiceLocation(String(v)); markWorkflowDirty(); }}
              serviceLocationDisabled={!selectedComplaint.assigned_to_id || isServiceLocationOptionsLoading || serviceLocationOptions.every((o) => !o.is_active)}
              description={manageDescription}
              onDescriptionChange={(v) => { setManageDescription(v); markWorkflowDirty(); }}
              descriptionDisabled={!selectedComplaint.assigned_to_id}
               tabs={[{ label: 'Complaints' }, { label: 'Issue Matrix' }, { label: 'Spares & Services' }, { label: 'PDI' }, { label: 'Documents' }]}
               tabValue={selectedWorkOrderTab}
               onTabChange={setSelectedWorkOrderTab}
              fieldsetDisabled={!selectedComplaint.assigned_to_id}
              workflowChildren={
                <>
                  <OdooFieldRow label="CAN Data Collected">
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                      {selectedComplaint.can_data_url ? (
                        <>
                          <Tooltip title="View CAN Data">
                            <IconButton
                              size="small"
                              onClick={() => window.open(selectedComplaint.can_data_url!, '_blank', 'noopener,noreferrer')}
                              sx={{ p: 0.5, color: '#023020' }}
                            >
                              <Eye size={15} />
                            </IconButton>
                          </Tooltip>
                          {selectedComplaint.status !== 'CLOSED' && selectedComplaint.assigned_to_id && (
                            <Tooltip title="Replace CAN Data">
                              <IconButton
                                size="small"
                                component="label"
                                disabled={uploadingCanData}
                                sx={{ p: 0.5, color: '#475569' }}
                              >
                                {uploadingCanData ? <CircularProgress size={14} /> : <RefreshCw size={14} />}
                                <input
                                  type="file"
                                  hidden
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) void handleCanDataUpload(f);
                                    e.target.value = '';
                                  }}
                                />
                              </IconButton>
                            </Tooltip>
                          )}
                        </>
                      ) : selectedComplaint.status !== 'CLOSED' && selectedComplaint.assigned_to_id ? (
                        <Tooltip title="Upload CAN Data">
                          <IconButton
                            size="small"
                            component="label"
                            disabled={uploadingCanData}
                            sx={{ p: 0.5, color: '#023020' }}
                          >
                            {uploadingCanData ? <CircularProgress size={14} /> : <Upload size={15} />}
                            <input
                              type="file"
                              hidden
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) void handleCanDataUpload(f);
                                e.target.value = '';
                              }}
                            />
                          </IconButton>
                        </Tooltip>
                      ) : (
                        <Typography variant="caption" color="text.secondary">
                          {selectedComplaint.can_data_collected ? 'Collected' : '—'}
                        </Typography>
                      )}
                    </Box>
                  </OdooFieldRow>
                  <OdooFieldRow label="IoT Data Collected">
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                      {selectedComplaint.iot_data_url ? (
                        <>
                          <Tooltip title="View IoT Data">
                            <IconButton
                              size="small"
                              onClick={() => window.open(selectedComplaint.iot_data_url!, '_blank', 'noopener,noreferrer')}
                              sx={{ p: 0.5, color: '#023020' }}
                            >
                              <Eye size={15} />
                            </IconButton>
                          </Tooltip>
                          {selectedComplaint.status !== 'CLOSED' && selectedComplaint.assigned_to_id && (
                            <Tooltip title="Replace IoT Data">
                              <IconButton
                                size="small"
                                component="label"
                                disabled={uploadingIotData}
                                sx={{ p: 0.5, color: '#475569' }}
                              >
                                {uploadingIotData ? <CircularProgress size={14} /> : <RefreshCw size={14} />}
                                <input
                                  type="file"
                                  hidden
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) void handleIotDataUpload(f);
                                    e.target.value = '';
                                  }}
                                />
                              </IconButton>
                            </Tooltip>
                          )}
                        </>
                      ) : selectedComplaint.status !== 'CLOSED' && selectedComplaint.assigned_to_id ? (
                        <Tooltip title="Upload IoT Data">
                          <IconButton
                            size="small"
                            component="label"
                            disabled={uploadingIotData}
                            sx={{ p: 0.5, color: '#023020' }}
                          >
                            {uploadingIotData ? <CircularProgress size={14} /> : <Upload size={15} />}
                            <input
                              type="file"
                              hidden
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) void handleIotDataUpload(f);
                                e.target.value = '';
                              }}
                            />
                          </IconButton>
                        </Tooltip>
                      ) : (
                        <Typography variant="caption" color="text.secondary">
                          —
                        </Typography>
                      )}
                    </Box>
                  </OdooFieldRow>
                </>
              }
              issueMatrixPanel={<Box role="tabpanel" id="work-order-panel-1" aria-labelledby="work-order-tab-1" sx={{ pt: 2 }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5 }}>
                    <Typography variant="subtitle2" fontWeight={800} color="#023020">
                      ISSUE MATRIX
                    </Typography>
                    <Button
                      size="small"
                      variant="contained"
                      startIcon={<Plus size={16} />}
                      onClick={handleOpenIssueMatrixPicker}
                      disabled={isIssueMatrixConfigLoading || !issueMatrixConfig?.rows.length}
                      sx={{ textTransform: 'none', fontWeight: 700 }}
                    >
                      Add Issue Matrix
                    </Button>
                  </Box>
                  {!issueMatrixConfig?.rows.length && !isIssueMatrixConfigLoading && (
                    <Alert severity="info" sx={{ mb: 1.5 }}>
                      No Issue Matrix is configured. Import one from Configuration first.
                    </Alert>
                  )}
                  {isSelectedIssueMatrixError && (
                    <Alert severity="error" sx={{ mb: 1.5 }}>
                      Could not load the issues selected for this work order.
                    </Alert>
                  )}
                  {isSelectedIssueMatrixLoading ? (
                    <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
                      <CircularProgress size={26} />
                    </Box>
                  ) : selectedIssueMatrixItems.length === 0 ? (
                    <Typography variant="body2" color="text.secondary" sx={{ py: 1 }}>
                      No issues selected for this work order.
                    </Typography>
                  ) : (
                    <Box sx={{ overflowX: 'auto' }}>
                      <Box sx={{ minWidth: 760 }}>
                        <Box
                          sx={{
                            display: 'grid',
                            gridTemplateColumns: '40px minmax(260px, 1fr) minmax(130px, 160px) minmax(130px, 160px) 36px',
                            alignItems: 'center',
                            gap: 1,
                            py: 1,
                            borderBottom: '1px solid #E4EBE1',
                          }}
                        >
                          <Box />
                          <Typography variant="caption" fontWeight={700} color="text.secondary">Issue</Typography>
                          <Typography variant="caption" fontWeight={700} color="text.secondary" textAlign="right">
                            Rework Cost
                          </Typography>
                          <Typography variant="caption" fontWeight={700} color="text.secondary" textAlign="right">
                            Labour Cost
                          </Typography>
                          <Box />
                        </Box>
                        {selectedIssueMatrixItems.map((item, index) => {
                          const issueTitle = item.issue_row[issueColumnIndex] || 'Unnamed issue';
                          const details = [
                            item.issue_row[subsystemColumnIndex],
                            item.issue_row[systemColumnIndex],
                          ].filter(Boolean);
                          return (
                            <React.Fragment key={item.id}>
                              <Box
                                sx={{
                                  display: 'grid',
                                  gridTemplateColumns: '40px minmax(260px, 1fr) minmax(130px, 160px) minmax(130px, 160px) 36px',
                                  alignItems: 'center',
                                  gap: 1,
                                  py: 0.75,
                                }}
                              >
                                <Typography
                                  variant="body2"
                                  sx={{ fontWeight: 700, color: 'text.secondary' }}
                                >
                                  {index + 1}.
                                </Typography>
                                <Box sx={{ minWidth: 0 }}>
                                  <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
                                    {issueTitle}
                                  </Typography>
                                  {details.length > 0 && (
                                    <Typography variant="caption" color="text.secondary">
                                      {details.join(' · ')}
                                    </Typography>
                                  )}
                                </Box>
                                <Typography variant="body2" textAlign="right" sx={{ whiteSpace: 'nowrap' }}>
                                  {formatIssueMatrixCost(
                                    Number((item.issue_row[reworkCostColumnIndex] ?? '').replace(/,/g, '').trim()) || 0,
                                  )}
                                </Typography>
                                <Typography variant="body2" textAlign="right" sx={{ whiteSpace: 'nowrap' }}>
                                  {formatIssueMatrixCost(
                                    Number((item.issue_row[labourCostColumnIndex] ?? '').replace(/,/g, '').trim()) || 0,
                                  )}
                                </Typography>
                                <Tooltip title="Remove from work order">
                                  <IconButton
                                    size="small"
                                    aria-label="Remove issue from work order"
                                    onClick={() => handleRemoveIssueMatrixItem(item.id)}
                                  >
                                    <X size={16} />
                                  </IconButton>
                                </Tooltip>
                              </Box>
                              {index < selectedIssueMatrixItems.length - 1 && <Divider />}
                            </React.Fragment>
                          );
                        })}
                        <Box
                          sx={{
                            display: 'grid',
                            gridTemplateColumns: '40px minmax(260px, 1fr) minmax(130px, 160px) minmax(130px, 160px) 36px',
                            alignItems: 'center',
                            gap: 1,
                            py: 1.25,
                            borderTop: '2px solid #CBD5E1',
                            bgcolor: '#F8FAFC',
                          }}
                        >
                          <Box />
                          <Typography variant="body2" fontWeight={800}>Total</Typography>
                          <Typography variant="body2" fontWeight={800} textAlign="right">
                            {formatIssueMatrixCost(selectedIssueMatrixTotals.reworkCost)}
                          </Typography>
                          <Typography variant="body2" fontWeight={800} textAlign="right">
                            {formatIssueMatrixCost(selectedIssueMatrixTotals.labourCost)}
                          </Typography>
                          <Box />
                        </Box>
                    </Box>
                    </Box>
                  )}

                  <Dialog
                    open={isIssueMatrixPickerOpen}
                    onClose={() => setIsIssueMatrixPickerOpen(false)}
                    maxWidth="xl"
                    fullWidth
                  >
                    <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      Add: Issue Matrix
                      <IconButton aria-label="Close issue matrix picker" onClick={() => setIsIssueMatrixPickerOpen(false)}>
                        <X size={20} />
                      </IconButton>
                    </DialogTitle>
                    <DialogContent dividers>
                      <Box
                        sx={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 1.5,
                          mb: 1.5,
                          flexWrap: 'wrap',
                        }}
                      >
                        <TextField
                          size="small"
                          placeholder="Search issues"
                          value={issueMatrixSearch}
                          onChange={(event) => setIssueMatrixSearch(event.target.value)}
                          InputProps={{
                            startAdornment: (
                              <InputAdornment position="start">
                                <Search size={16} />
                              </InputAdornment>
                            ),
                          }}
                          sx={{ flex: 1, minWidth: 220 }}
                        />
                        <FormControl size="small" sx={{ minWidth: 220 }}>
                          <InputLabel id="issue-matrix-system-filter-label">System</InputLabel>
                          <Select
                            labelId="issue-matrix-system-filter-label"
                            value={issueMatrixSystemFilter}
                            label="System"
                            onChange={(event) => setIssueMatrixSystemFilter(event.target.value)}
                          >
                            <MenuItem value="">All Systems</MenuItem>
                            {issueMatrixSystems.map((system) => (
                              <MenuItem key={system} value={system}>{system}</MenuItem>
                            ))}
                          </Select>
                        </FormControl>
                        <Typography variant="body2" color="text.secondary">
                          {selectedIssueRowIndexes.length} selected
                        </Typography>
                      </Box>

                      {issueMatrixConfig?.rows.length ? (
                        <TableContainer
                          component={Paper}
                          variant="outlined"
                          sx={{ maxHeight: '60vh', overflowX: 'auto', width: '100%' }}
                        >
                          <Table
                            size="small"
                            stickyHeader
                            sx={{ minWidth: 3000, tableLayout: 'fixed' }}
                          >
                            <colgroup>
                              <col style={{ width: 44 }} />
                              {issueMatrixHeaders.map((header, index) => (
                                <col
                                  key={`${header}-${index}`}
                                  style={{ width: ISSUE_MATRIX_PICKER_COLUMN_WIDTHS[header] ?? 150 }}
                                />
                              ))}
                            </colgroup>
                            <TableHead>
                              <TableRow>
                                <TableCell padding="checkbox" sx={{ bgcolor: '#F8FAFC' }} />
                                {issueMatrixHeaders.map((header, index) => (
                                  <TableCell
                                    key={`${header}-${index}`}
                                    sx={{
                                      width: ISSUE_MATRIX_PICKER_COLUMN_WIDTHS[header] ?? 150,
                                      bgcolor: '#F8FAFC',
                                      fontWeight: 700,
                                      whiteSpace: 'normal',
                                      overflowWrap: 'anywhere',
                                      verticalAlign: 'top',
                                    }}
                                  >
                                    {header}
                                  </TableCell>
                                ))}
                              </TableRow>
                            </TableHead>
                            <TableBody>
                              {filteredIssueMatrixGroups.map(([system, entries]) => {
                                const isExpanded = expandedIssueSystems[system] === true;
                                return (
                                  <React.Fragment key={system}>
                                    <TableRow
                                      hover
                                      sx={{ cursor: 'pointer', bgcolor: '#F8FAFC' }}
                                      onClick={() =>
                                        setExpandedIssueSystems((current) => ({
                                          ...current,
                                          [system]: !isExpanded,
                                        }))
                                      }
                                    >
                                      <TableCell padding="checkbox">
                                        <IconButton size="small" aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${system}`}>
                                          <ChevronRight
                                            size={16}
                                            style={{ transform: isExpanded ? 'rotate(90deg)' : undefined }}
                                          />
                                        </IconButton>
                                      </TableCell>
                                      <TableCell colSpan={issueMatrixHeaders.length} sx={{ fontWeight: 700 }}>
                                        {system} ({entries.length})
                                      </TableCell>
                                    </TableRow>
                                    {isExpanded && entries.map(({ row, index }) => {
                                      const code = getIssueMatrixCode(row, index);
                                      const isAlreadyAdded = selectedIssueCodes.has(code);
                                      return (
                                        <TableRow key={`${index}-${code}`} hover>
                                          <TableCell padding="checkbox">
                                            <Checkbox
                                              size="small"
                                              checked={isAlreadyAdded || selectedIssueRowIndexes.includes(index)}
                                              disabled={isAlreadyAdded || isAddingIssueMatrixItems}
                                              onChange={() => handleToggleIssueMatrixRow(index)}
                                            />
                                          </TableCell>
                                          {issueMatrixHeaders.map((header, columnIndex) => (
                                            <TableCell
                                              key={`${index}-${header}-${columnIndex}`}
                                              sx={{
                                                width: ISSUE_MATRIX_PICKER_COLUMN_WIDTHS[header] ?? 150,
                                                whiteSpace: 'normal',
                                                overflowWrap: 'anywhere',
                                                verticalAlign: 'top',
                                              }}
                                            >
                                              {row[columnIndex] ?? ''}
                                              {header === 'Issue' && isAlreadyAdded && (
                                                <Typography component="span" variant="caption" color="success.main" sx={{ ml: 1 }}>
                                                  Added
                                                </Typography>
                                              )}
                                            </TableCell>
                                          ))}
                                        </TableRow>
                                      );
                                    })}
                                  </React.Fragment>
                                );
                              })}
                              {filteredIssueMatrixGroups.length === 0 && (
                                <TableRow>
                                  <TableCell
                                    colSpan={issueMatrixHeaders.length + 1}
                                    align="center"
                                    sx={{ py: 4, color: 'text.secondary' }}
                                  >
                                    No matching issues found.
                                  </TableCell>
                                </TableRow>
                              )}
                            </TableBody>
                          </Table>
                        </TableContainer>
                      ) : (
                        <Alert severity="info">Import an Issue Matrix in Configuration before selecting issues.</Alert>
                      )}
                    </DialogContent>
                    <DialogActions sx={{ justifyContent: 'space-between', px: 3, py: 2 }}>
                      <Button
                        variant="contained"
                        onClick={handleAddSelectedIssueMatrixRows}
                        disabled={!selectedIssueRowIndexes.length || isAddingIssueMatrixItems}
                        startIcon={isAddingIssueMatrixItems ? <CircularProgress size={16} color="inherit" /> : <Check size={16} />}
                        sx={{ textTransform: 'none', fontWeight: 700 }}
                      >
                        Select
                      </Button>
                      <Button onClick={() => setIsIssueMatrixPickerOpen(false)} sx={{ textTransform: 'none' }}>
                        Close
                      </Button>
                    </DialogActions>
                  </Dialog>
                </Box>}
              technicianAdvicePanel={<Box role="tabpanel" id="work-order-panel-0" aria-labelledby="work-order-tab-0" sx={{ p: 2 }}>
                  <Box sx={{ mb: 2 }}>
                    <Grid container spacing={2}>
                      <Grid item xs={12} md={6}>
                        <TextField
                          variant="standard"
                          label="Customer Voice"
                          placeholder="Enter customer voice..."
                          value={newCustomerVoice}
                          onChange={(event) => setNewCustomerVoice(event.target.value)}
                          inputRef={customerVoiceInputRef}
                          multiline
                          minRows={2}
                          fullWidth
                          inputProps={{ maxLength: 2000 }}
                          InputProps={{ readOnly: isCreatingAdvice }}
                          sx={odooStandardInputSx}
                        />
                      </Grid>
                      <Grid item xs={12} md={6}>
                        <TextField
                          variant="standard"
                          label="Technician Voice"
                          placeholder="Enter technician voice..."
                          value={newTechnicianVoice}
                          onChange={(event) => setNewTechnicianVoice(event.target.value)}
                          multiline
                          minRows={2}
                          fullWidth
                          inputProps={{ maxLength: 2000 }}
                          InputProps={{ readOnly: isCreatingAdvice }}
                          sx={odooStandardInputSx}
                        />
                      </Grid>
                    </Grid>
                  </Box>
                  {isAdviceError && (
                    <Alert severity="error" sx={{ mb: 2 }}>
                      Could not load customer / technician voice entries for this work order.
                    </Alert>
                  )}
                  {isAdviceLoading ? (
                    <Box sx={{ display: 'flex', justifyContent: 'center', py: 5 }}>
                      <CircularProgress size={28} />
                    </Box>
                  ) : technicianAdvice.length === 0 ? (
                    <Box sx={{ py: 2, color: 'text.secondary' }}>
                      <Typography variant="body2">No customer / technician voice entries added.</Typography>
                    </Box>
                  ) : (
                    <Box>
                      <Box
                        sx={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 1.5,
                          pb: 0.75,
                          borderBottom: '1px solid #DCE3DC',
                          mb: 0.5,
                        }}
                      >
                        <Typography variant="caption" sx={{ width: 32, fontWeight: 800, color: '#475569' }}>
                          #
                        </Typography>
                        <Grid container spacing={2} sx={{ flex: 1, minWidth: 0 }}>
                          <Grid item xs={12} md={6}>
                            <Typography variant="caption" sx={{ fontWeight: 800, color: '#023020', textTransform: 'uppercase' }}>
                              Customer Voice
                            </Typography>
                          </Grid>
                          <Grid item xs={12} md={6}>
                            <Typography variant="caption" sx={{ fontWeight: 800, color: '#023020', textTransform: 'uppercase' }}>
                              Technician Voice
                            </Typography>
                          </Grid>
                        </Grid>
                        <Box sx={{ width: 104, flexShrink: 0 }} />
                      </Box>
                      {technicianAdvice.map((advice, index) => {
                        const customerText = advice.customer_voice ?? advice.issue_to_resolve ?? '';
                        const technicianText = advice.technician_voice ?? '';
                        return (
                          <React.Fragment key={advice.id}>
                            <Box
                              sx={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 1.5,
                                py: 0.9,
                                px: 0.5,
                                borderRadius: 1,
                                bgcolor: advice.is_completed ? '#F0FDF4' : 'transparent',
                              }}
                            >
                              <Typography
                                variant="body2"
                                sx={{ width: 32, flexShrink: 0, fontWeight: 700, color: advice.is_completed ? '#15803D' : 'text.secondary' }}
                              >
                                {index + 1}.
                              </Typography>
                              <Grid container spacing={2} sx={{ flex: 1, minWidth: 0 }}>
                                <Grid item xs={12} md={6}>
                                  {editingAdviceId === advice.id ? (
                                    <TextField
                                      variant="standard"
                                      placeholder="Customer Voice"
                                      value={editingCustomerVoice}
                                      onChange={(event) => setEditingCustomerVoice(event.target.value)}
                                      multiline
                                      minRows={2}
                                      fullWidth
                                      inputProps={{ maxLength: 2000 }}
                                      sx={odooStandardInputSx}
                                    />
                                  ) : (
                                    <Typography
                                      variant="body2"
                                      sx={{
                                        whiteSpace: 'pre-line',
                                        overflowWrap: 'anywhere',
                                        color: customerText ? (advice.is_completed ? '#166534' : 'text.primary') : 'text.secondary',
                                      }}
                                    >
                                      {customerText || '—'}
                                    </Typography>
                                  )}
                                </Grid>
                                <Grid item xs={12} md={6}>
                                  {editingAdviceId === advice.id ? (
                                    <TextField
                                      variant="standard"
                                      placeholder="Technician Voice"
                                      value={editingTechnicianVoice}
                                      onChange={(event) => setEditingTechnicianVoice(event.target.value)}
                                      multiline
                                      minRows={2}
                                      fullWidth
                                      inputProps={{ maxLength: 2000 }}
                                      sx={odooStandardInputSx}
                                    />
                                  ) : (
                                    <Typography
                                      variant="body2"
                                      sx={{
                                        whiteSpace: 'pre-line',
                                        overflowWrap: 'anywhere',
                                        color: technicianText ? (advice.is_completed ? '#166534' : 'text.primary') : 'text.secondary',
                                      }}
                                    >
                                      {technicianText || '—'}
                                    </Typography>
                                  )}
                                </Grid>
                              </Grid>
                              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 0.5, width: editingAdviceId === advice.id ? 'auto' : 104, flexShrink: 0 }}>
                                {editingAdviceId === advice.id ? (
                                  <>
                                    <Button
                                      size="small"
                                      onClick={() => handleUpdateAdvice(advice.id)}
                                      disabled={(!editingCustomerVoice.trim() && !editingTechnicianVoice.trim()) || isUpdatingAdvice}
                                      sx={{ textTransform: 'none' }}
                                    >
                                      Save
                                    </Button>
                                    <Button
                                      size="small"
                                      onClick={() => {
                                        setEditingAdviceId(null);
                                        setEditingCustomerVoice('');
                                        setEditingTechnicianVoice('');
                                      }}
                                      sx={{ textTransform: 'none' }}
                                    >
                                      Cancel
                                    </Button>
                                  </>
                                ) : (
                                  <>
                                    <Tooltip title="Edit line">
                                      <IconButton
                                        size="small"
                                        aria-label="Edit line"
                                        onClick={() => {
                                          setEditingAdviceId(advice.id);
                                          setEditingCustomerVoice(customerText);
                                          setEditingTechnicianVoice(technicianText);
                                        }}
                                      >
                                        <Edit2 size={16} />
                                      </IconButton>
                                    </Tooltip>
                                    <Tooltip title={advice.is_completed ? 'Completed (click to reopen)' : 'Mark as done'}>
                                      <IconButton
                                        size="small"
                                        aria-label={advice.is_completed ? 'Completed' : 'Mark as done'}
                                        onClick={() => setAdviceConfirmAction({ type: 'done', advice })}
                                        sx={{
                                          color: advice.is_completed ? '#16A34A' : '#64748B',
                                          '&:hover': { color: '#15803D', bgcolor: '#DCFCE7' },
                                        }}
                                      >
                                        <CheckCircle2 size={16} />
                                      </IconButton>
                                    </Tooltip>
                                    <Tooltip title="Delete line">
                                      <IconButton
                                        size="small"
                                        aria-label="Delete line"
                                        onClick={() => setAdviceConfirmAction({ type: 'delete', advice })}
                                        sx={{
                                          color: '#64748B',
                                          '&:hover': { color: '#DC2626', bgcolor: '#FEE2E2' },
                                        }}
                                      >
                                        <TrashIcon size={16} />
                                      </IconButton>
                                    </Tooltip>
                                  </>
                                )}
                              </Box>
                            </Box>
                            {index < technicianAdvice.length - 1 && <Divider />}
                          </React.Fragment>
                        );
                      })}
                    </Box>
                  )}
                  <Dialog
                    open={Boolean(adviceConfirmAction)}
                    onClose={() => setAdviceConfirmAction(null)}
                    maxWidth="xs"
                    fullWidth
                  >
                    <DialogTitle sx={{ fontWeight: 700, fontSize: 16 }}>
                      {adviceConfirmAction?.type === 'done'
                        ? adviceConfirmAction.advice.is_completed
                          ? 'Reopen Complaint Line?'
                          : 'Mark Complaint Line as Done?'
                        : 'Delete Complaint Line?'}
                    </DialogTitle>
                    <DialogContent>
                      <Typography variant="body2" color="text.secondary">
                        {adviceConfirmAction?.type === 'done'
                          ? adviceConfirmAction.advice.is_completed
                            ? 'This line is currently marked as done. Do you want to mark it as not completed?'
                            : 'Are you sure you want to mark this complaint line as completed?'
                          : 'Are you sure you want to delete this complaint line? This action cannot be undone.'}
                      </Typography>
                    </DialogContent>
                    <DialogActions sx={{ px: 3, pb: 2 }}>
                      <Button
                        size="small"
                        onClick={() => setAdviceConfirmAction(null)}
                        disabled={isUpdatingAdvice}
                        sx={{ textTransform: 'none' }}
                      >
                        Cancel
                      </Button>
                      <Button
                        size="small"
                        variant="contained"
                        color={adviceConfirmAction?.type === 'delete' ? 'error' : 'success'}
                        onClick={() => void handleConfirmAdviceAction()}
                        disabled={isUpdatingAdvice}
                        sx={{ textTransform: 'none', fontWeight: 700 }}
                      >
                        {adviceConfirmAction?.type === 'done'
                          ? adviceConfirmAction.advice.is_completed
                            ? 'Reopen'
                            : 'Mark Done'
                          : 'Delete'}
                      </Button>
                    </DialogActions>
                  </Dialog>
                </Box>}
               componentsPanel={(() => {
                 const activeVehicle = vehicles.find((v) => v.id === selectedComplaint.vehicle_id);
                 const activeKit =
                   (activeVehicle?.kit_id ? kits.find((k) => k.id === activeVehicle.kit_id) : undefined) ||
                   (activeVehicle?.kit_number ? kits.find((k) => k.kit_number === activeVehicle.kit_number) : undefined) ||
                   (selectedComplaint.vehicle_number
                     ? kits.find((k) => (k.vehicle_number || '').toUpperCase() === selectedComplaint.vehicle_number!.toUpperCase())
                     : undefined);
                 return (
                   <ComponentsPanel
                     complaintId={selectedComplaint.id}
                     costs={selectedComplaint.costs || []}
                     vehicleComponents={activeVehicle?.components || []}
                     kitComponents={activeKit?.component_types || []}
                     onCostsUpdated={(nextCosts) =>
                       setSelectedComplaint((prev) => (prev ? { ...prev, costs: nextCosts } : prev))
                     }
                   />
                 );
               })()}
               pdiPanel={<Box role="tabpanel" id="work-order-panel-3" aria-labelledby="work-order-tab-3" sx={{ p: 2 }}>
                 <OdooSectionHeader title="PDI (PRE-DELIVERY INSPECTION)" />
                 <Grid container spacing={2} sx={{ mt: 0.5 }}>
                   <Grid item xs={12} sm={6}>
                     <OdooFieldRow label="Motor Condition" labelWidth={130}>
                       <AppDropdown
                         variant="standard"
                         hideLabel
                         value={pdiMotorCondition}
                         placeholder="Select"
                         options={[
                           { value: 'GOOD', label: 'Good' },
                           { value: 'AVERAGE', label: 'Average' },
                           { value: 'BAD', label: 'Bad' },
                         ]}
                         onChange={(val) => {
                           const v = String(val);
                           setPdiMotorCondition(v);
                           void handleSavePdi('pdi_motor_condition', v);
                         }}
                         disabled={pdiSaving || !selectedComplaint.assigned_to_id}
                         size="small"
                       />
                     </OdooFieldRow>
                   </Grid>
                   <Grid item xs={12} sm={6}>
                     <OdooFieldRow label="Charger" labelWidth={130}>
                       <AppDropdown
                         variant="standard"
                         hideLabel
                         value={pdiCharger}
                         placeholder="Select"
                         options={[
                           { value: 'YES', label: 'Yes' },
                           { value: 'NO', label: 'No' },
                         ]}
                         onChange={(val) => {
                           const v = String(val);
                           setPdiCharger(v);
                           void handleSavePdi('pdi_charger', v);
                         }}
                         disabled={pdiSaving || !selectedComplaint.assigned_to_id}
                         size="small"
                       />
                     </OdooFieldRow>
                   </Grid>
                 </Grid>
                 <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mt: 2, mb: 1 }}>
                   <Typography variant="subtitle2" fontWeight={800} color="#023020">
                     PDI CHECKLIST
                   </Typography>
                   <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                     {pdiChecksSaving && <CircularProgress size={13} />}
                     <Typography variant="caption" color="text.secondary">
                       {PDI_CHECK_ITEMS.filter((i) => pdiChecks[i]).length}/{PDI_CHECK_ITEMS.length} checked
                     </Typography>
                   </Box>
                 </Box>
                 <Grid container spacing={1}>
                   {PDI_CHECK_ITEMS.map((item) => (
                     <Grid item xs={6} sm={4} md={3} key={item}>
                       <Box
                         sx={{
                           display: 'flex',
                           alignItems: 'center',
                           gap: 0.75,
                           px: 1,
                           py: 0.5,
                           border: '1px solid',
                           borderColor: pdiChecks[item] ? '#023020' : '#E4EBE1',
                           borderRadius: 1,
                           bgcolor: pdiChecks[item] ? '#F0FDF4' : '#FFF',
                           transition: 'background-color 120ms ease, border-color 120ms ease',
                         }}
                       >
                         <input
                           type="checkbox"
                           checked={Boolean(pdiChecks[item])}
                           disabled={!selectedComplaint.assigned_to_id}
                           onChange={(e) => void handleTogglePdiCheck(item, e.target.checked)}
                           style={{ width: 16, height: 16, accentColor: '#023020' }}
                         />
                         <Typography variant="body2" fontWeight={600} sx={{ flex: 1, minWidth: 0 }}>
                           {item}
                         </Typography>
                       </Box>
                     </Grid>
                   ))}
                 </Grid>
               </Box>}
               documentsPanel={<Box sx={{ p: 2 }}>
                <OdooSectionHeader title="DOCUMENTS & REPORTS" />
                <Grid container spacing={2}>
                                {/* Initial Checklist */}
                                <Grid item xs={12} sm={6} md={3}>
                                  <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 1.5, height: '100%', border: initialChecklistFile || selectedComplaint?.initial_checklist_url ? '1px solid #023020' : '1px solid #E4EBE1' }}>
                                    <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', mb: 1 }}>
                                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                        <FileText color="#023020" fontSize={20} />
                                        <Typography variant="body2" fontWeight={700} color="#023020">
                                          Initial Check List
                                        </Typography>
                                      </Box>
                                      {selectedComplaint?.initial_checklist_url && !uploadingInitialChecklist && (
                                        <Tooltip title="Delete document">
                                          <IconButton
                                            size="small"
                                            onClick={() => handleDeleteDocument('initial_checklist_url')}
                                            sx={{ color: '#ef4444', '&:hover': { bgcolor: '#fef2f2' } }}
                                          >
                                            <TrashIcon fontSize={14} />
                                          </IconButton>
                                        </Tooltip>
                                      )}
                                    </Box>
                                    {selectedComplaint?.initial_checklist_url && (
                                      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, mb: 1 }}>
                                        <Typography variant="caption" color="text.secondary" display="block">
                                          Uploaded: {selectedComplaint.initial_checklist_url.split('/').pop()}
                                        </Typography>
                                        <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
                                          <Button
                                            size="small"
                                            variant="outlined"
                                            startIcon={<Eye fontSize={12} />}
                                            onClick={() => window.open(selectedComplaint!.initial_checklist_url!, '_blank')}
                                            disabled={uploadingInitialChecklist}
                                          >
                                            View
                                          </Button>
                                          <Button
                                            variant="contained"
                                            color="primary"
                                            size="small"
                                            startIcon={uploadingInitialChecklist ? <CircularProgress size={14} color="inherit" /> : <Upload fontSize={14} />}
                                            onClick={() => document.getElementById('initial-checklist-upload')?.click()}
                                            disabled={uploadingInitialChecklist}
                                            sx={{ flex: '1 1 88px', minWidth: 84, px: 1, whiteSpace: 'nowrap' }}
                                          >
                                            {uploadingInitialChecklist ? 'Uploading...' : 'Replace'}
                                          </Button>
                                        </Box>
                                      </Box>
                                    )}
                                    <input
                                      type="file"
                                      accept=".pdf,.png,.jpg,.jpeg"
                                      onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        e.target.value = '';
                                        if (file) {
                                          setInitialChecklistFile(file);
                                          handleInitialChecklistUpload(file);
                                        }
                                      }}
                                      disabled={uploadingInitialChecklist}
                                      style={{ display: 'none' }}
                                      id="initial-checklist-upload"
                                    />
                                    {!selectedComplaint?.initial_checklist_url && <Button
                                      variant={initialChecklistFile || selectedComplaint?.initial_checklist_url ? 'contained' : 'outlined'}
                                      color="primary"
                                      size="small"
                                      startIcon={uploadingInitialChecklist ? <CircularProgress size={16} /> : <Upload fontSize={16} />}
                                      onClick={() => document.getElementById('initial-checklist-upload')?.click()}
                                      disabled={uploadingInitialChecklist}
                                      fullWidth
                                    >
                                      {uploadingInitialChecklist ? 'Uploading...' : 'Upload'}
                                    </Button>}
                                  </Paper>
                                </Grid>

                                {/* Master Checklist */}
                                <Grid item xs={12} sm={6} md={3}>
                                  <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 1.5, height: '100%', border: masterChecklistFile || selectedComplaint?.master_checklist_url ? '1px solid #023020' : '1px solid #E4EBE1' }}>
                                    <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', mb: 1 }}>
                                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                        <FileText color="#023020" fontSize={20} />
                                        <Typography variant="body2" fontWeight={700} color="#023020">
                                          Master Check List
                                        </Typography>
                                      </Box>
                                      {selectedComplaint?.master_checklist_url && !uploadingMasterChecklist && (
                                        <Tooltip title="Delete document">
                                          <IconButton
                                            size="small"
                                            onClick={() => handleDeleteDocument('master_checklist_url')}
                                            sx={{ color: '#ef4444', '&:hover': { bgcolor: '#fef2f2' } }}
                                          >
                                            <TrashIcon fontSize={14} />
                                          </IconButton>
                                        </Tooltip>
                                      )}
                                    </Box>
                                    {selectedComplaint?.master_checklist_url && (
                                      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, mb: 1 }}>
                                        <Typography variant="caption" color="text.secondary" display="block">
                                          Uploaded: {selectedComplaint.master_checklist_url.split('/').pop()}
                                        </Typography>
                                        <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
                                          <Button
                                            size="small"
                                            variant="outlined"
                                            startIcon={<Eye fontSize={12} />}
                                            onClick={() => window.open(selectedComplaint!.master_checklist_url!, '_blank')}
                                            disabled={uploadingMasterChecklist}
                                          >
                                            View
                                          </Button>
                                          <Button
                                            variant="contained"
                                            color="primary"
                                            size="small"
                                            startIcon={uploadingMasterChecklist ? <CircularProgress size={14} color="inherit" /> : <Upload fontSize={14} />}
                                            onClick={() => document.getElementById('master-checklist-upload')?.click()}
                                            disabled={uploadingMasterChecklist}
                                            sx={{ flex: '1 1 88px', minWidth: 84, px: 1, whiteSpace: 'nowrap' }}
                                          >
                                            {uploadingMasterChecklist ? 'Uploading...' : 'Replace'}
                                          </Button>
                                        </Box>
                                      </Box>
                                    )}
                                    <input
                                      type="file"
                                      accept=".pdf,.png,.jpg,.jpeg"
                                      onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        e.target.value = '';
                                        if (file) {
                                          setMasterChecklistFile(file);
                                          handleMasterChecklistUpload(file);
                                        }
                                      }}
                                      disabled={uploadingMasterChecklist}
                                      style={{ display: 'none' }}
                                      id="master-checklist-upload"
                                    />
                                    {!selectedComplaint?.master_checklist_url && <Button
                                      variant={masterChecklistFile || selectedComplaint?.master_checklist_url ? 'contained' : 'outlined'}
                                      color="primary"
                                      size="small"
                                      startIcon={uploadingMasterChecklist ? <CircularProgress size={16} /> : <Upload fontSize={16} />}
                                      onClick={() => document.getElementById('master-checklist-upload')?.click()}
                                      disabled={uploadingMasterChecklist}
                                      fullWidth
                                    >
                                      {uploadingMasterChecklist ? 'Uploading...' : 'Upload'}
                                    </Button>}
                                  </Paper>
                                </Grid>

                                {/* Complaints 8D Report */}
                                <Grid item xs={12} sm={6} md={3}>
                                  <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 1.5, height: '100%', border: complaints8dFile || selectedComplaint?.complaints_8d_url ? '1px solid #023020' : '1px solid #E4EBE1' }}>
                                    <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', mb: 1 }}>
                                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                        <FileQuestion color="#023020" fontSize={20} />
                                        <Typography variant="body2" fontWeight={700} color="#023020">
                                          Complaints 8D
                                        </Typography>
                                      </Box>
                                      {selectedComplaint?.complaints_8d_url && !uploadingComplaints8d && (
                                        <Tooltip title="Delete document">
                                          <IconButton
                                            size="small"
                                            onClick={() => handleDeleteDocument('complaints_8d_url')}
                                            sx={{ color: '#ef4444', '&:hover': { bgcolor: '#fef2f2' } }}
                                          >
                                            <TrashIcon fontSize={14} />
                                          </IconButton>
                                        </Tooltip>
                                      )}
                                    </Box>
                                    {selectedComplaint?.complaints_8d_url && (
                                      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, mb: 1 }}>
                                        <Typography variant="caption" color="text.secondary" display="block">
                                          Uploaded: {selectedComplaint.complaints_8d_url.split('/').pop()}
                                        </Typography>
                                        <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
                                          <Button
                                            size="small"
                                            variant="outlined"
                                            startIcon={<Eye fontSize={12} />}
                                            onClick={() => window.open(selectedComplaint!.complaints_8d_url!, '_blank')}
                                            disabled={uploadingComplaints8d}
                                          >
                                            View
                                          </Button>
                                          <Button
                                            variant="contained"
                                            color="primary"
                                            size="small"
                                            startIcon={uploadingComplaints8d ? <CircularProgress size={14} color="inherit" /> : <Upload fontSize={14} />}
                                            onClick={() => document.getElementById('complaints-8d-upload')?.click()}
                                            disabled={uploadingComplaints8d}
                                            sx={{ flex: '1 1 88px', minWidth: 84, px: 1, whiteSpace: 'nowrap' }}
                                          >
                                            {uploadingComplaints8d ? 'Uploading...' : 'Replace'}
                                          </Button>
                                        </Box>
                                      </Box>
                                    )}
                                    <input
                                      type="file"
                                      accept=".pdf,.png,.jpg,.jpeg"
                                      onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        e.target.value = '';
                                        if (file) {
                                          setComplaints8dFile(file);
                                          handleComplaints8DUpload(file);
                                        }
                                      }}
                                      disabled={uploadingComplaints8d}
                                      style={{ display: 'none' }}
                                      id="complaints-8d-upload"
                                    />
                                    {!selectedComplaint?.complaints_8d_url && <Button
                                      variant={complaints8dFile || selectedComplaint?.complaints_8d_url ? 'contained' : 'outlined'}
                                      color="primary"
                                      size="small"
                                      startIcon={uploadingComplaints8d ? <CircularProgress size={16} /> : <Upload fontSize={16} />}
                                      onClick={() => document.getElementById('complaints-8d-upload')?.click()}
                                      disabled={uploadingComplaints8d}
                                      fullWidth
                                    >
                                      {uploadingComplaints8d ? 'Uploading...' : 'Upload'}
                                    </Button>}
                                  </Paper>
                                </Grid>

                                {/* Vehicle Images */}
                                <Grid item xs={12} sm={6} md={3}>
                                  <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 1.5, height: '100%', border: vehicleImagesFiles.length > 0 || (selectedComplaint?.vehicle_images && JSON.parse(selectedComplaint.vehicle_images).length > 0) ? '1px solid #023020' : '1px solid #E4EBE1' }}>
                                    <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', mb: 1 }}>
                                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                        <FileImage color="#023020" fontSize={20} />
                                        <Typography variant="body2" fontWeight={700} color="#023020">
                                          Vehicle Images
                                        </Typography>
                                      </Box>
                                    </Box>
                      
                                    {/* Existing Images */}
                                    {(() => {
                                      try {
                                        const images = selectedComplaint?.vehicle_images ? JSON.parse(selectedComplaint.vehicle_images) : [];
                                        if (images.length > 0) {
                                          return (
                                            <Box sx={{ mb: 1 }}>
                                              <Typography variant="caption" color="text.secondary" display="block" gutterBottom>
                                                Existing Images ({images.length})
                                              </Typography>
                                              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                                                {images.map((imgUrl: string, idx: number) => (
                                                  <Box key={idx} sx={{ position: 'relative', width: 80, height: 80, borderRadius: 1, overflow: 'hidden', border: '1px solid #E4EBE1' }}>
                                                    <img
                                                      src={imgUrl}
                                                      alt={`Vehicle image ${idx + 1}`}
                                                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                                      onClick={() => window.open(imgUrl, '_blank')}
                                                    />
                                                    <IconButton
                                                      size="small"
                                                      onClick={() => handleDeleteVehicleImage(imgUrl)}
                                                      sx={{
                                                        position: 'absolute',
                                                        top: 2,
                                                        right: 2,
                                                        bgcolor: 'rgba(239, 68, 68, 0.9)',
                                                        color: 'white',
                                                        '&:hover': { bgcolor: 'rgba(220, 38, 38, 1)' },
                                                      }}
                                                    >
                                                      <X fontSize={12} />
                                                    </IconButton>
                                                  </Box>
                                                ))}
                                              </Box>
                                            </Box>
                                          );
                                        }
                                        return null;
                                      } catch {
                                        return null;
                                      }
                                    })()}

                                    {/* New Images Preview */}
                                    {vehicleImagesFiles.length > 0 && (
                                      <Box sx={{ mb: 1 }}>
                                        <Typography variant="caption" color="text.secondary" display="block" gutterBottom>
                                          New Images ({vehicleImagesFiles.length})
                                        </Typography>
                                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                                          {vehicleImagesFiles.map((file, idx) => (
                                            <Box key={idx} sx={{ position: 'relative', width: 80, height: 80, borderRadius: 1, overflow: 'hidden', border: '1px solid #E4EBE1' }}>
                                              <img
                                                src={URL.createObjectURL(file)}
                                                alt={`New image ${idx + 1}`}
                                                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                              />
                                              <IconButton
                                                size="small"
                                                onClick={() => setVehicleImagesFiles(prev => prev.filter((_, i) => i !== idx))}
                                                sx={{
                                                  position: 'absolute',
                                                  top: 2,
                                                  right: 2,
                                                  bgcolor: 'rgba(239, 68, 68, 0.9)',
                                                  color: 'white',
                                                  '&:hover': { bgcolor: 'rgba(220, 38, 38, 1)' },
                                                }}
                                              >
                                                <X fontSize={12} />
                                              </IconButton>
                                            </Box>
                                          ))}
                                        </Box>
                                      </Box>
                                    )}

                                    <input
                                      type="file"
                                      accept=".jpg,.jpeg,.png"
                                      multiple
                                      onChange={(e) => {
                                        const files = Array.from(e.target.files || []);
                                        e.target.value = '';
                                        if (files.length > 0) {
                                          setVehicleImagesFiles(prev => [...prev, ...files]);
                                        }
                                      }}
                                      disabled={uploadingVehicleImages}
                                      style={{ display: 'none' }}
                                      id="vehicle-images-upload"
                                    />
                                    <Button
                                      variant={vehicleImagesFiles.length > 0 ? 'contained' : 'outlined'}
                                      color="primary"
                                      size="small"
                                      startIcon={uploadingVehicleImages ? <CircularProgress size={16} /> : <Upload fontSize={16} />}
                                      onClick={() => {
                                        if (vehicleImagesFiles.length > 0) {
                                          handleVehicleImagesUpload(vehicleImagesFiles);
                                        } else {
                                          document.getElementById('vehicle-images-upload')?.click();
                                        }
                                      }}
                                      disabled={uploadingVehicleImages}
                                      fullWidth
                                    >
                                      {uploadingVehicleImages
                                        ? 'Uploading...'
                                        : vehicleImagesFiles.length > 0
                                          ? `Upload ${vehicleImagesFiles.length} Image${vehicleImagesFiles.length === 1 ? '' : 's'}`
                                          : 'Choose Images'}
                                    </Button>
                                  </Paper>
                                </Grid>
                              </Grid>

              </Box>}
            />
              </Box>

            {/* RIGHT SIDE: Changelog & Activity Logs (~27%) */}
            {showManageChangelog && (
            <Paper
              variant="outlined"
              sx={{
                flex: { xs: '1 1 100%', md: '0 0 300px' },
                width: { xs: '100%', md: 300 },
                minWidth: { xs: '100%', md: 260 },
                maxWidth: { md: 300 },
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                borderRadius: '8px',
                borderColor: '#EEF2F0',
                backgroundColor: '#FAFBF9',
                p: 2,
                overflow: 'hidden',
                overscrollBehavior: 'contain',
              }}
            >
              {/* Header */}
              <Box sx={{ mb: 1.5 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.5 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
                    <Box
                      sx={{
                        width: 28,
                        height: 28,
                        borderRadius: '7px',
                        backgroundColor: '#E8F5E9',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#023020',
                      }}
                    >
                      <History size={15} />
                    </Box>
                    <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#023020', fontSize: 14 }}>
                      Changelog
                    </Typography>
                  </Box>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    <Chip
                      label={`${selectedComplaint.notes?.length || 0}`}
                      size="small"
                      sx={{
                        fontWeight: 700,
                        fontSize: 11.5,
                        backgroundColor: '#E8F5E9',
                        color: '#1B5E20',
                        border: '1px solid #C8E6C9',
                        height: 20,
                      }}
                    />
                    <Tooltip title="Hide Changelog">
                      <IconButton size="small" onClick={() => setShowManageChangelog(false)} sx={{ color: '#64748B' }}>
                        <ChevronRight size={16} />
                      </IconButton>
                    </Tooltip>
                  </Box>
                </Box>
                {complaintAddress && (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.5 }}>
                    <MapPin size={11} color="#2563EB" style={{ flexShrink: 0 }} />
                    <Typography
                      variant="caption"
                      sx={{
                        color: '#1D4ED8',
                        fontWeight: 600,
                        fontSize: 12.5,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {complaintAddress}
                    </Typography>
                  </Box>
                )}
              </Box>

              {/* Add Note / Quick Log Box */}
              <Box sx={{ mb: 1.5, p: 1, backgroundColor: '#FFFFFF', borderRadius: '8px', border: '1px solid #E4EBE1' }}>
                <TextField
                  placeholder="Add note or update..."
                  size="small"
                  multiline
                  rows={2}
                  fullWidth
                  value={newNoteText}
                  onChange={(e) => setNewNoteText(e.target.value)}
                  disabled={!selectedComplaint.assigned_to_id}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      fontSize: 13.5,
                      p: 0.8,
                      backgroundColor: '#F8FAF8',
                    },
                  }}
                />
                <Box sx={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', mt: 0.8 }}>
                  <Button
                    variant="contained"
                    size="small"
                    onClick={handleAddNote}
                    disabled={!selectedComplaint.assigned_to_id || isAddingNote || !newNoteText.trim()}
                    startIcon={<Send size={12} />}
                    sx={{
                      textTransform: 'none',
                      fontWeight: 600,
                      fontSize: 12.5,
                      backgroundColor: '#023020',
                      '&:hover': { backgroundColor: '#034732' },
                      px: 1.5,
                      py: 0.3,
                      borderRadius: '5px',
                    }}
                  >
                    Post Note
                  </Button>
                </Box>
              </Box>

              {/* Scrollable Logs Stream */}
              <Box
                sx={{
                  flex: 1,
                  overflowY: 'auto',
                  overscrollBehavior: 'contain',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 0.75,
                  pr: 0.5,
                  maxHeight: { xs: 350, md: 'none' },
                }}
              >
                {selectedComplaint.notes && selectedComplaint.notes.length > 0 ? (
                  [...selectedComplaint.notes]
                    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
                    .map((n) => (
                    <Box
                      key={n.id}
                      sx={{
                        p: 1,
                        borderRadius: 0,
                        backgroundColor: 'transparent',
                        border: 'none',
                        borderLeft: n.is_status_change ? '2px solid #2563EB' : '2px solid #023020',
                        borderBottom: '1px solid #EEF2F0',
                        boxShadow: 'none',
                      }}
                    >
                      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.5, flexWrap: 'wrap', gap: 0.3 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                          {n.is_status_change ? (
                            <Clock size={11} color="#2563EB" />
                          ) : (
                            <User size={11} color="#023020" />
                          )}
                          <Typography variant="caption" sx={{ fontWeight: 700, color: '#0F172A', fontSize: 12.5 }}>
                            {n.author_name}
                          </Typography>
                        </Box>
                        <Typography variant="caption" sx={{ color: '#64748B', fontSize: 11.5 }}>
                          {formatDateTime(n.created_at)}
                        </Typography>
                      </Box>
                      {n.is_status_change && (
                        <Box sx={{ mb: 0.5 }}>
                          <Chip
                            label="Status Change"
                            size="small"
                            sx={{
                              height: 16,
                              fontSize: 11,
                              fontWeight: 700,
                              backgroundColor: '#DBEAFE',
                              color: '#1D4ED8',
                              px: 0.3,
                            }}
                          />
                        </Box>
                      )}
                      <Typography variant="body2" sx={{ color: '#1E293B', fontSize: 12.5, whiteSpace: 'pre-wrap', lineHeight: 1.4 }}>
                        {formatNoteLocation(n.note, complaintAddress)}
                      </Typography>
                    </Box>
                  ))
                ) : (
                  <Box sx={{ textAlign: 'center', py: 4, color: '#667A6D' }}>
                    <MessageSquare size={24} color="#94A3B8" style={{ margin: '0 auto 6px' }} />
                    <Typography variant="body2" sx={{ fontSize: 13.5, fontWeight: 600 }}>
                      No logs recorded yet
                    </Typography>
                    <Typography variant="caption" sx={{ color: '#94A3B8', fontSize: 11.5 }}>
                      Status updates and remarks will appear here
                    </Typography>
                  </Box>
                )}
              </Box>
            </Paper>
            )}
          </DialogContent>

                    <DialogActions
                      sx={{
                        p: 1.5,
                        px: 3,
                        borderTop: '1px solid #EEF2F0',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 1.5,
                        flexShrink: 0,
                      }}
                    >
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                        <Typography variant="caption" role="status" sx={{ color: workflowAutoSaveStatus === 'error' ? '#b91c1c' : '#64748b' }}>
                          {workflowAutoSaveStatus === 'saving' ? 'Saving workflow...' :
                            workflowAutoSaveStatus === 'unsaved' ? 'Workflow changes will save automatically' :
                              workflowAutoSaveStatus === 'error' ? 'Workflow auto-save failed' : 'Workflow saved'}
                        </Typography>
                        {manageCustomFields.length > 0 && (
                          <Typography variant="caption" role="status" sx={{ color: customFieldsAutoSaveStatus === 'error' ? '#b91c1c' : '#64748b' }}>
                            {customFieldsAutoSaveStatus === 'saving' ? 'Saving custom fields...' :
                              customFieldsAutoSaveStatus === 'unsaved' ? 'Custom fields will save automatically' :
                                customFieldsAutoSaveStatus === 'error' ? 'Custom field auto-save failed' : 'Custom fields saved'}
                          </Typography>
                        )}
                      </Box>

                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                        {selectedComplaint.status === 'RESOLVED' && (
                          <>
                            {(timerRunning || (selectedComplaint.timer_started_at && !selectedComplaint.timer_ended_at)) && (
                              <Typography variant="caption" role="status" color="error">
                                Stop the timer before closing
                              </Typography>
                            )}
                            <Button
                              size="small"
                              variant="contained"
                              disabled={
                                !selectedComplaint.assigned_to_id ||
                                timerRunning ||
                                Boolean(selectedComplaint.timer_started_at && !selectedComplaint.timer_ended_at)
                              }
                              onClick={() => {
                                setCloseResolutionSummary(selectedComplaint.resolution_summary || '');
                                setIsCloseDialogOpen(true);
                              }}
                              sx={{
                                textTransform: 'none',
                                fontWeight: 700,
                                bgcolor: '#023020',
                                color: '#fff',
                                borderRadius: '8px',
                                '&:hover': { bgcolor: '#034732' },
                              }}
                            >
                              Close Work Order
                            </Button>
                          </>
                        )}

</Box>
                    </DialogActions>
        </Dialog>
      )}

      {/* =====================================================================
          CLOSE WORK ORDER & FEEDBACK MODAL
      ====================================================================== */}
      <Dialog open={isCloseDialogOpen} onClose={() => setIsCloseDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>Complete & Close Work Order</DialogTitle>
        <DialogContent dividers>
          {!isValidCustomerPhone(selectedComplaint?.reported_phone) && (
            <Alert severity="warning" sx={{ mb: 2, borderRadius: 1 }}>
              {isAdminUser
                ? 'No valid 10-digit customer contact number on file. SMS OTP will not be sent — you can close using Admin Bypass.'
                : 'No valid 10-digit customer contact number on file. Update Reporter Phone before closing.'}
            </Alert>
          )}
          <TextField
            label="Resolution Summary (Optional)"
            placeholder="Describe repairs conducted, components replaced, tests verified..."
            multiline
            rows={3}
            fullWidth
            value={closeResolutionSummary}
            onChange={(e) => setCloseResolutionSummary(e.target.value)}
            sx={{ mb: 3 }}
          />

          <Typography variant="subtitle2" fontWeight={700} gutterBottom>
            Customer Satisfaction Rating
          </Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 2 }}>
            <Rating
              value={closeRating}
              onChange={(_, val) => setCloseRating(val)}
              size="large"
            />
            <Typography variant="caption" color="text.secondary">
              ({closeRating} of 5 Stars)
            </Typography>
          </Box>

          <TextField
            label="Customer Feedback / Voice of Customer Remarks"
            multiline
            rows={2}
            fullWidth
            value={closeFeedbackComment}
            onChange={(e) => setCloseFeedbackComment(e.target.value)}
          />
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setIsCloseDialogOpen(false)} sx={{ textTransform: 'none' }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            color="success"
            onClick={handleCloseSubmit}
                    disabled={isClosing || isSendingOTP}
            sx={{ textTransform: 'none', fontWeight: 700 }}
          >
                    {isClosing ? 'Closing...' : isSendingOTP ? 'Sending OTP...' : 'Confirm Closure'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* =====================================================================
                  OTP VERIFICATION MODAL
      ====================================================================== */}
              <Dialog open={isOTPDialogOpen} onClose={() => { setIsOTPDialogOpen(false); setOtpCode(''); setOtpError(null); setOtpExpiresAt(null); setOtpBypassReason(''); setOtpSkippedNoPhone(false); }} maxWidth="xs" fullWidth>
                <DialogTitle sx={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: 1 }}>
                  <ShieldAlert size={20} color="#023020" />
                  {otpSkippedNoPhone ? 'Close Work Order (Admin Bypass)' : 'Verify OTP to Close Work Order'}
                </DialogTitle>
                <DialogContent dividers>
                  {otpSkippedNoPhone ? (
                    <Alert severity="warning" sx={{ mb: 2, borderRadius: 1 }}>
                      No valid 10-digit customer contact number on file — SMS OTP was not sent. Use Admin Bypass below to close this work order.
                    </Alert>
                  ) : (
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                      A 6-digit OTP has been sent to the customer's registered phone number ({selectedComplaint?.reported_phone}). Please enter it below to confirm work order closure.
                    </Typography>
                  )}
          
                  {otpError && (
                    <Alert severity="error" sx={{ mb: 2, borderRadius: 1 }}>
                      {otpError}
                    </Alert>
                  )}

                  {!otpSkippedNoPhone && (
                    <>
                      <Box sx={{ display: 'flex', gap: 1, mb: 2, justifyContent: 'center' }}>
                        {[...Array(6)].map((_, i) => (
                          <TextField
                            key={i}
                            value={otpCode[i] || ''}
                            onPaste={(e) => {
                              const paste = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
                              if (paste) {
                                setOtpCode(paste);
                                e.preventDefault();
                              }
                            }}
                            onChange={(e) => {
                              const val = e.target.value.replace(/\D/g, '');
                              if (val.length <= 1) {
                                setOtpCode(prev => prev.slice(0, i) + val + prev.slice(i + 1));
                                if (val && i < 5) {
                                  // Auto-focus next input
                                  const nextInput = document.querySelector(`input[data-otp-index="${i + 1}"]`);
                                  (nextInput as HTMLInputElement)?.focus();
                                }
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Backspace' && !otpCode[i] && i > 0) {
                                const prevInput = document.querySelector(`input[data-otp-index="${i - 1}"]`);
                                (prevInput as HTMLInputElement)?.focus();
                              }
                            }}
                            inputProps={{
                              maxLength: 1,
                              'data-otp-index': i,
                              style: { textAlign: 'center', fontSize: 24, fontWeight: 700 },
                            }}
                            size="small"
                            sx={{
                              width: 48,
                              height: 56,
                              '& .MuiOutlinedInput-root': {
                                padding: 0,
                                '& input': { textAlign: 'center' },
                              },
                            }}
                          />
                        ))}
                      </Box>

                      {otpExpiresAt && (
                        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1, mb: 2 }}>
                          <Clock size={16} color="#f59e0b" />
                          <Typography variant="caption" sx={{ fontWeight: 600, color: '#92400e' }}>
                            OTP expires in: <OTPCountdown expiresAt={otpExpiresAt} />
                          </Typography>
                        </Box>
                      )}
                    </>
                  )}

                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, alignItems: 'center' }}>
                    {!otpSkippedNoPhone && (
                      <>
                        <Button
                          variant="contained"
                          color="success"
                          fullWidth
                          onClick={handleOTPSubmit}
                          disabled={otpVerifying || otpCode.length !== 6}
                          sx={{ textTransform: 'none', fontWeight: 700, py: 1 }}
                        >
                          {otpVerifying ? 'Verifying...' : 'Verify & Close Work Order'}
                        </Button>
                        <Button
                          variant="outlined"
                          fullWidth
                          onClick={handleResendOTP}
                          disabled={otpSending}
                          sx={{ textTransform: 'none', fontWeight: 600 }}
                        >
                          {otpSending ? 'Sending...' : 'Resend OTP'}
                        </Button>
                      </>
                    )}
                    {isAdminUser && (
                      <>
                        <Divider sx={{ width: '100%', my: 1 }} />
                        <TextField
                          label="Admin Bypass Reason (Optional)"
                          size="small"
                          fullWidth
                          placeholder="e.g. Customer phone unreachable"
                          value={otpBypassReason}
                          onChange={(e) => setOtpBypassReason(e.target.value)}
                          disabled={otpVerifying}
                        />
                        <Button
                          variant="outlined"
                          color="warning"
                          fullWidth
                          onClick={handleAdminBypassOTPClose}
                          disabled={otpVerifying}
                          sx={{ textTransform: 'none', fontWeight: 700 }}
                        >
                          {otpVerifying ? 'Closing...' : 'Bypass OTP & Close (Admin)'}
                        </Button>
                      </>
                    )}
                  </Box>
                </DialogContent>
              </Dialog>

              {/* =====================================================================
                  REPLACE COMPONENT SERIAL MODAL
              ====================================================================== */}
      <Dialog open={isReplaceDialogOpen} onClose={() => setIsReplaceDialogOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>Replace Component Serial</DialogTitle>
        <DialogContent dividers>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Record the installation of a new component replacing the faulty part. The old serial will be archived in the component audit trail.
          </Typography>

          <TextField
            label="New Serial Number *"
            size="small"
            fullWidth
            required
            value={replaceNewSerial}
            onChange={(e) => setReplaceNewSerial(e.target.value)}
            sx={{ mb: 2 }}
          />

          <TextField
            label="Reason for Replacement"
            placeholder="e.g. Cell degradation, burnt mosfet, casing crack..."
            size="small"
            fullWidth
            value={replaceReason}
            onChange={(e) => setReplaceReason(e.target.value)}
          />
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setIsReplaceDialogOpen(false)} sx={{ textTransform: 'none' }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleReplaceComponentSubmit}
            disabled={isReplacing}
            sx={{ textTransform: 'none', fontWeight: 700 }}
          >
            {isReplacing ? 'Saving...' : 'Confirm Replacement'}
          </Button>
        </DialogActions>
      </Dialog>
    </div>
  );
}
