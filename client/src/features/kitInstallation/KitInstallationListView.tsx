import { ChangeEvent, useMemo, useRef, useState } from 'react';
import StandardDateInput from '@/components/common/StandardDateInput';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  Chip,
  Grid,
  IconButton,
  InputAdornment,
  Menu,
  MenuItem,
  Paper,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit2,
  ExternalLink,
  FileText,
  LayoutGrid,
  List,
  MoreVertical,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  type KitBomTemplate,
  type KitInstallationComponent,
  type KitInstallationRecord,
  type KitInstallationStatus,
  type KitSalesOrderVehicle,
  useCreateInstallationMutation,
  useDeleteInstallationMutation,
  useLazyGetKitSerialComponentsQuery,
  useListInstallationsQuery,
  useListInstallationStagesQuery,
  useListKitBomsQuery,
  useListKitVehicleModelsQuery,
  useListSalesOrderVehiclesQuery,
  useUpdateInstallationMutation,
  useUploadInstallationFileMutation,
  useVerifyKitComponentSerialMutation,
} from '@/api/kitInstallationApi';
import Pipeline from '@/components/ui/Pipeline';
import EmptyState from '@/components/ui/EmptyState';
import ErpSortHeaderCell from '@/components/ui/ErpSortHeaderCell';
import { useTableSort } from '@/hooks/useTableSort';
import { useToast } from '@/components/ui/ToastHost';
import {
  OdooFieldRow,
  OdooSectionHeader,
  odooStandardInputSx,
} from '@/components/vehicleService/WorkOrderForm';

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatDdMmmYyyy(isoDate?: string | null): string {
  if (!isoDate) return '—';
  const parts = isoDate.split('T')[0].split('-');
  if (parts.length !== 3) return isoDate;
  const [yyyy, mm, dd] = parts;
  const monthIdx = Number(mm) - 1;
  const mmm = MONTHS_SHORT[monthIdx] || mm;
  return `${dd}-${mmm}-${yyyy}`;
}

const FALLBACK_STATUS_OPTIONS = [
  { key: 'SCHEDULED', label: 'Scheduled', color: '#2563EB' },
  { key: 'IN_PROGRESS', label: 'In Progress', color: '#D97706' },
  { key: 'COMPLETED', label: 'Completed', color: '#059669' },
  { key: 'CANCELLED', label: 'Cancelled', color: '#E11D48' },
];

function extractErrorMessage(err: any, fallback: string): string {
  const detail = err?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg;
  return err?.message || fallback;
}

export function KitInstallationListView() {
  const { showToast } = useToast();
  const isSmallMobile = useMediaQuery('(max-width:600px)');

  // Filters & View Mode (matching CRM LeadsPage)
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [viewMode, setViewMode] = useState<'list' | 'kanban'>('list');
  const [page, setPage] = useState(0);
  const rowsPerPage = 20;
  const [menuAnchor, setMenuAnchor] = useState<null | HTMLElement>(null);
  const [menuRec, setMenuRec] = useState<KitInstallationRecord | null>(null);

  // Queries
  const { data: installations = [], isLoading } = useListInstallationsQuery({
    search: search.trim() || undefined,
    status: statusFilter || undefined,
  });
  const { sortState, handleSort, sortData } = useTableSort<KitInstallationRecord>();
  const sortedInstallations = useMemo(() => sortData(installations), [installations, sortData]);
  const totalPages = Math.max(1, Math.ceil(sortedInstallations.length / rowsPerPage));
  const pagedInstallations = useMemo(
    () => sortedInstallations.slice(page * rowsPerPage, (page + 1) * rowsPerPage),
    [sortedInstallations, page],
  );
  const { data: stages = [] } = useListInstallationStagesQuery({ enabled_only: true });
  const { data: boms = [] } = useListKitBomsQuery({ is_active: true });
  const { data: salesOrderVehicles = [] } = useListSalesOrderVehiclesQuery();
  const { data: vehicleModels = [] } = useListKitVehicleModelsQuery({ is_active: true });

  // Mutations
  const [createInstallation, { isLoading: isCreating }] = useCreateInstallationMutation();
  const [updateInstallation, { isLoading: isUpdating }] = useUpdateInstallationMutation();
  const [deleteInstallation] = useDeleteInstallationMutation();
  const [uploadFile, { isLoading: isUploading }] = useUploadInstallationFileMutation();
  const [fetchKitSerialComponents] = useLazyGetKitSerialComponentsQuery();
  const [verifyKitComponentSerial] = useVerifyKitComponentSerialMutation();

  const statusOptions = useMemo(
    () =>
      stages.length > 0
        ? stages.map((s) => ({ key: s.key, label: s.label, color: s.color || '#2563EB' }))
        : FALLBACK_STATUS_OPTIONS,
    [stages],
  );

  const statusMap = useMemo(() => {
    const map = new Map<string, { label: string; color: string }>();
    statusOptions.forEach((s) => map.set(s.key.toLowerCase(), { label: s.label, color: s.color }));
    return map;
  }, [statusOptions]);

  const pipelineStages = useMemo(
    () =>
      stages.map((s) => ({
        key: s.key,
        status: 'LEAD' as const,
        label: s.label,
        count: s.count,
        tip: `${s.label} (${s.count})`,
        color: s.color || undefined,
      })),
    [stages],
  );

  const vehicleModelNames = useMemo(
    () =>
      Array.from(
        new Set(
          vehicleModels
            .filter((m: any) => m.is_active !== false && m.name)
            .map((m: any) => String(m.name).trim()),
        ),
      ),
    [vehicleModels],
  );

  // Editor state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<KitInstallationRecord | null>(null);
  const [notebookTab, setNotebookTab] = useState<number>(0);
  const [status, setStatus] = useState<KitInstallationStatus>('SCHEDULED');
  const [bomId, setBomId] = useState<number | null>(null);
  const [salesOrderId, setSalesOrderId] = useState<number | null>(null);

  // Customer Details
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [productName, setProductName] = useState('');
  const [vehicleModel, setVehicleModel] = useState('');
  const [vehicleYear, setVehicleYear] = useState('');
  const [installationScheduled, setInstallationScheduled] = useState('');

  // Vehicle Details
  const [chassisNumber, setChassisNumber] = useState('');
  const [engineNumber, setEngineNumber] = useState('');
  const [kitNumber, setKitNumber] = useState('');
  const [retroFitmentCentre, setRetroFitmentCentre] = useState('');
  const [installationCompletedOn, setInstallationCompletedOn] = useState('');
  const [odometerReading, setOdometerReading] = useState('');
  const [prirFormUrl, setPrirFormUrl] = useState('');
  const [prirFormName, setPrirFormName] = useState('');
  const [finalQcUrl, setFinalQcUrl] = useState('');
  const [finalQcName, setFinalQcName] = useState('');
  const [notes, setNotes] = useState('');
  const [components, setComponents] = useState<KitInstallationComponent[]>([]);
  const [hasLinkedSerials, setHasLinkedSerials] = useState(false);
  const [verifyMap, setVerifyMap] = useState<
    Record<number, { status: 'matched' | 'mismatch'; message: string }>
  >({});

  const prirInputRef = useRef<HTMLInputElement>(null);
  const finalQcInputRef = useRef<HTMLInputElement>(null);
  const loadedKitRef = useRef<string>('');

  // Item-wise allocated serial numbers from the selected Sales Order
  const selectedSalesOrder = useMemo(() => {
    if (salesOrderId) {
      return salesOrderVehicles.find((v) => v.sales_order_id === salesOrderId) || null;
    }
    const vn = vehicleNumber.trim().toLowerCase();
    if (vn) {
      return salesOrderVehicles.find((v) => v.vehicle_number.toLowerCase() === vn) || null;
    }
    return null;
  }, [salesOrderVehicles, salesOrderId, vehicleNumber]);

  const allocatedKitSerials = useMemo(() => {
    if (!selectedSalesOrder) return [];
    const items = selectedSalesOrder.items || [];
    const pName = productName.trim().toLowerCase();
    if (items.length > 0) {
      const matched = items.find(
        (it) =>
          (bomId != null && it.bom_id === bomId) ||
          (pName && it.product_name.trim().toLowerCase() === pName),
      );
      if (matched) {
        return matched.serial_numbers || [];
      }
      if (!pName) {
        const all = new Set<string>();
        items.forEach((it) => (it.serial_numbers || []).forEach((s) => all.add(s)));
        return Array.from(all);
      }
      return [];
    }
    return selectedSalesOrder.kit_number ? [selectedSalesOrder.kit_number] : [];
  }, [selectedSalesOrder, bomId, productName]);

  const expandBomLinesForForm = (bom: KitBomTemplate): KitInstallationComponent[] => {
    const rows: KitInstallationComponent[] = [];
    (bom.lines || []).forEach((ln) => {
      const qtyNum = Number(ln.quantity || 1);
      const isWhole = qtyNum >= 1 && Math.abs(qtyNum - Math.round(qtyNum)) < 1e-6;
      const count = ln.is_serial_mandatory && isWhole ? Math.round(qtyNum) : 1;
      for (let u = 1; u <= count; u++) {
        rows.push({
          bom_line_id: ln.id ?? null,
          part_number: ln.part_number,
          product_name: ln.product_name,
          serial_number: '',
          quantity: count > 1 ? 1 : ln.quantity,
          uom: ln.uom,
          is_serial_mandatory: ln.is_serial_mandatory,
          sort_order: rows.length,
        });
      }
    });
    return rows;
  };

  const loadLinkedKitComponents = async (
    kitNo: string,
    activeBomId: number | null,
    options?: { preserveExisting?: boolean; fallbackBom?: KitBomTemplate | null },
  ) => {
    const cleaned = kitNo.trim();
    if (!cleaned) {
      loadedKitRef.current = '';
      setHasLinkedSerials(false);
      setVerifyMap({});
      return;
    }
    try {
      const res = await fetchKitSerialComponents(
        { kitNumber: cleaned, bomId: activeBomId },
        false,
      ).unwrap();
      loadedKitRef.current = cleaned;
      if (res.has_linked_components && res.slots.length > 0) {
        setHasLinkedSerials(true);
        if (!options?.preserveExisting) {
          setComponents(
            res.slots.map((s, idx) => ({
              bom_line_id: s.bom_line_id ?? null,
              part_number: s.part_number,
              product_name: s.product_name,
              serial_number: s.serial_no || '',
              quantity: 1,
              uom: s.uom,
              is_serial_mandatory: Boolean(s.is_serial_mandatory || s.has_linked_serial),
              sort_order: idx,
            })),
          );
          const autoVerified: Record<number, { status: 'matched' | 'mismatch'; message?: string }> = {};
          res.slots.forEach((s, idx) => {
            if (s.serial_no) {
              autoVerified[idx] = { status: 'matched', message: 'Loaded from KIT' };
            }
          });
          setVerifyMap(autoVerified);
          if (res.bom_id && !activeBomId) {
            setBomId(res.bom_id);
          }
          if (res.bom_name && !productName) {
            setProductName(res.bom_name);
          }
          showToast(
            `Loaded ${res.slots.length} component serial(s) for KIT "${res.kit_number}" (read-only).`,
            'info',
          );
        }
        return;
      }
      setHasLinkedSerials(false);
      setVerifyMap({});
    } catch {
      setHasLinkedSerials(false);
    }
    if (!options?.preserveExisting && options?.fallbackBom) {
      setComponents(expandBomLinesForForm(options.fallbackBom));
    }
  };

  const verifyComponentRow = async (
    idx: number,
    rawVal: string,
    kitNoOverride?: string,
    compsOverride?: KitInstallationComponent[],
  ): Promise<{ matched: boolean; message: string } | null> => {
    const activeKit = (kitNoOverride ?? kitNumber).trim();
    const list = compsOverride ?? components;
    const comp = list[idx];
    const cleaned = rawVal.trim();
    if (!activeKit || !hasLinkedSerials || !comp || !cleaned) {
      setVerifyMap((prev) => {
        const next = { ...prev };
        delete next[idx];
        return next;
      });
      return null;
    }
    const alreadyScanned = list
      .filter((_, rIdx) => rIdx !== idx)
      .map((r) => (r.serial_number || '').trim())
      .filter(Boolean);
    try {
      const res = await verifyKitComponentSerial({
        kitNumber: activeKit,
        bomId,
        body: {
          part_number: comp.part_number,
          serial_number: cleaned,
          already_scanned: alreadyScanned,
        },
      }).unwrap();
      setVerifyMap((prev) => ({
        ...prev,
        [idx]: { status: res.matched ? 'matched' : 'mismatch', message: res.message },
      }));
      if (!res.matched) {
        showToast(`${comp.product_name}: ${res.message}`, 'error');
      }
      return res;
    } catch (err) {
      const msg = extractErrorMessage(err, 'Not matched — please scan the linked components');
      setVerifyMap((prev) => ({
        ...prev,
        [idx]: { status: 'mismatch', message: msg },
      }));
      return { matched: false, message: msg };
    }
  };

  const openCreateForm = () => {
    setEditingRecord(null);
    setNotebookTab(0);
    setStatus(statusOptions[0]?.key || 'SCHEDULED');
    setBomId(null);
    setSalesOrderId(null);
    setVehicleNumber('');
    setInvoiceNumber('');
    setCustomerName('');
    setContactNumber('');
    setProductName('');
    setVehicleModel('');
    setVehicleYear('');
    setInstallationScheduled('');
    setChassisNumber('');
    setEngineNumber('');
    setKitNumber('');
    setRetroFitmentCentre('');
    setInstallationCompletedOn('');
    setOdometerReading('');
    setPrirFormUrl('');
    setPrirFormName('');
    setFinalQcUrl('');
    setFinalQcName('');
    setNotes('');
    setComponents([]);
    setHasLinkedSerials(false);
    setVerifyMap({});
    loadedKitRef.current = '';
    setEditorOpen(true);
  };

  const openEditForm = (rec: KitInstallationRecord) => {
    setEditingRecord(rec);
    setNotebookTab(0);
    setStatus(rec.status);
    setBomId(rec.bom_id ?? null);
    setSalesOrderId(rec.sales_order_id ?? null);
    setVehicleNumber(rec.vehicle_number || '');
    setInvoiceNumber(rec.invoice_number || '');
    setCustomerName(rec.customer_name || '');
    setContactNumber(rec.contact_number || '');
    setProductName(rec.product_name || '');
    setVehicleModel(rec.vehicle_model || '');
    setVehicleYear(rec.vehicle_year || '');
    setInstallationScheduled(rec.installation_scheduled || '');
    setChassisNumber(rec.chassis_number || '');
    setEngineNumber(rec.engine_number || '');
    setKitNumber(rec.kit_number || '');
    setRetroFitmentCentre(rec.retro_fitment_centre || '');
    setInstallationCompletedOn(rec.installation_completed_on || '');
    setOdometerReading(rec.odometer_reading || '');
    setPrirFormUrl(rec.prir_form_url || '');
    setPrirFormName(rec.prir_form_name || '');
    setFinalQcUrl(rec.final_qc_url || '');
    setFinalQcName(rec.final_qc_name || '');
    setNotes(rec.notes || '');
    setComponents(rec.components || []);
    setHasLinkedSerials(false);
    setVerifyMap({});
    loadedKitRef.current = rec.kit_number || '';
    setEditorOpen(true);
    if (rec.kit_number) {
      void loadLinkedKitComponents(rec.kit_number, rec.bom_id ?? null, {
        preserveExisting: true,
      });
    }
  };

  const handleSelectSalesOrderVehicle = (so: KitSalesOrderVehicle | null) => {
    if (!so) {
      setSalesOrderId(null);
      return;
    }
    setSalesOrderId(so.sales_order_id);
    setVehicleNumber(so.vehicle_number);
    setInvoiceNumber(so.invoice_no || so.order_no || '');
    setCustomerName(so.customer_name || '');
    setContactNumber(so.contact_number || '');
    setVehicleYear(so.vehicle_year || '');
    setChassisNumber(so.chassis_number || '');
    const matchedBom = so.bom_id ? boms.find((b) => b.id === so.bom_id) || null : null;
    if (matchedBom) {
      setBomId(matchedBom.id);
      setProductName(matchedBom.name);
    } else if (so.product_name) {
      setProductName(so.product_name);
    }

    const allocatedKit = (so.kit_number || '').trim();
    if (allocatedKit) {
      setKitNumber(allocatedKit);
      void loadLinkedKitComponents(allocatedKit, matchedBom?.id ?? so.bom_id ?? null, {
        preserveExisting: false,
        fallbackBom: matchedBom,
      });
    } else if (matchedBom) {
      handleSelectBomProduct(matchedBom);
    }
  };

  const handleSelectBomProduct = (bom: KitBomTemplate | null) => {
    if (!bom) {
      setBomId(null);
      setComponents([]);
      setHasLinkedSerials(false);
      setVerifyMap({});
      return;
    }
    setBomId(bom.id);
    setProductName(bom.name);
    if (kitNumber.trim()) {
      void loadLinkedKitComponents(kitNumber.trim(), bom.id, {
        preserveExisting: false,
        fallbackBom: bom,
      });
      return;
    }
    setComponents(expandBomLinesForForm(bom));
    setVerifyMap({});
  };

  const handleUploadDoc = async (
    e: ChangeEvent<HTMLInputElement>,
    docType: 'prir_form' | 'final_qc',
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const res = await uploadFile({ docType, file }).unwrap();
      if (docType === 'prir_form') {
        setPrirFormUrl(res.url);
        setPrirFormName(res.filename);
      } else {
        setFinalQcUrl(res.url);
        setFinalQcName(res.filename);
      }
      showToast(`Uploaded "${res.filename}".`, 'success');
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to upload file'), 'error');
    }
  };

  const handleSave = async () => {
    if (!customerName.trim()) {
      showToast('Customer Name is required.', 'error');
      return;
    }

    if (hasLinkedSerials && kitNumber.trim()) {
      for (let i = 0; i < components.length; i++) {
        const sn = (components[i].serial_number || '').trim();
        if (!sn) continue;
        const res = await verifyComponentRow(i, sn);
        if (res && !res.matched) {
          setNotebookTab(2);
          showToast(res.message || 'Not matched — please scan the linked components', 'error');
          return;
        }
      }
    }

    const payload = {
      status,
      bom_id: bomId,
      sales_order_id: salesOrderId,
      vehicle_number: vehicleNumber.trim() || null,
      invoice_number: invoiceNumber.trim() || null,
      customer_name: customerName.trim(),
      contact_number: contactNumber.trim() || null,
      product_name: productName.trim() || null,
      vehicle_model: vehicleModel.trim() || null,
      vehicle_year: vehicleYear.trim() || null,
      installation_scheduled: installationScheduled || null,
      chassis_number: chassisNumber.trim() || null,
      engine_number: engineNumber.trim() || null,
      kit_number: kitNumber.trim() || null,
      retro_fitment_centre: retroFitmentCentre.trim() || null,
      installation_completed_on: installationCompletedOn || null,
      odometer_reading: odometerReading.trim() || null,
      prir_form_url: prirFormUrl || null,
      prir_form_name: prirFormName || null,
      final_qc_url: finalQcUrl || null,
      final_qc_name: finalQcName || null,
      notes: notes.trim() || null,
      components: components.map((c, idx) => ({
        bom_line_id: c.bom_line_id ?? null,
        part_number: c.part_number,
        product_name: c.product_name,
        serial_number: (c.serial_number || '').trim() || null,
        quantity: c.quantity,
        uom: c.uom,
        is_serial_mandatory: c.is_serial_mandatory,
        sort_order: idx,
      })),
    };

    try {
      if (editingRecord) {
        await updateInstallation({ id: editingRecord.id, body: payload }).unwrap();
        showToast('Installation record updated.', 'success');
      } else {
        await createInstallation(payload).unwrap();
        showToast('Installation record created.', 'success');
      }
      setEditorOpen(false);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to save installation record'), 'error');
    }
  };

  const handleDelete = async (rec: KitInstallationRecord) => {
    try {
      await deleteInstallation(rec.id).unwrap();
      showToast(`Deleted ${rec.installation_number}.`, 'success');
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to delete installation record'), 'error');
    }
  };

  // =========================================================================
  // Work-Order-Style Full-Width Create / Edit Installation Form
  // =========================================================================
  if (editorOpen) {
    const activeStatusMeta = statusMap.get(status.toLowerCase()) || {
      label: status,
      color: '#059669',
    };

    return (
      <Box sx={{ width: '100%' }}>
        {/* Work-Order-Style Top Header */}
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="center"
          sx={{ mb: 2 }}
        >
          <Typography variant="h6" fontWeight={700} color="#0F172A">
            {editingRecord
              ? `Installation: ${editingRecord.installation_number}`
              : 'Create New Installation'}
          </Typography>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Chip
              size="small"
              label={editingRecord ? activeStatusMeta.label.toUpperCase() : 'NEW'}
              sx={{
                bgcolor: `${activeStatusMeta.color}1F`,
                color: activeStatusMeta.color,
                fontWeight: 800,
                fontSize: 12.5,
                borderRadius: 1.5,
              }}
            />
            <IconButton size="small" onClick={() => setEditorOpen(false)} aria-label="Close">
              <X size={18} />
            </IconButton>
          </Stack>
        </Stack>

        {/* Main Odoo / WorkOrderForm Card */}
        <Paper
          elevation={0}
          sx={{
            border: '1px solid #DCE3DC',
            borderRadius: '14px',
            bgcolor: '#FFFFFF',
            overflow: 'hidden',
          }}
        >
          <Box sx={{ p: { xs: 2, sm: 3 } }}>
            <Grid container spacing={{ xs: 2.5, md: 4 }}>
              {/* Left Column: CUSTOMER DETAILS */}
              <Grid item xs={12} md={6}>
                <OdooSectionHeader title="Customer Details" />

                <OdooFieldRow label="Vehicle Number" labelWidth={175}>
                  <Autocomplete
                    freeSolo
                    size="small"
                    options={salesOrderVehicles}
                    value={
                      salesOrderVehicles.find((v) => v.vehicle_number === vehicleNumber) ||
                      vehicleNumber
                    }
                    getOptionLabel={(opt) =>
                      typeof opt === 'string'
                        ? opt
                        : `${opt.vehicle_number}${opt.order_no ? ` (${opt.order_no})` : ''} — ${opt.customer_name}`
                    }
                    inputValue={vehicleNumber}
                    onInputChange={(_, val, reason) => {
                      if (reason === 'input') {
                        setVehicleNumber(val);
                        setSalesOrderId(null);
                      }
                    }}
                    onChange={(_, val) => {
                      if (typeof val === 'string') {
                        setVehicleNumber(val);
                        setSalesOrderId(null);
                      } else {
                        handleSelectSalesOrderVehicle(val);
                      }
                    }}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        variant="standard"
                        placeholder="Select vehicle from Sales Order..."
                        sx={odooStandardInputSx}
                      />
                    )}
                  />
                </OdooFieldRow>

                <OdooFieldRow label="Invoice Number" labelWidth={175}>
                  <TextField
                    fullWidth
                    variant="standard"
                    size="small"
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    placeholder="Enter invoice number..."
                    sx={odooStandardInputSx}
                  />
                </OdooFieldRow>

                <OdooFieldRow label="Customer Name" required labelWidth={175}>
                  <TextField
                    fullWidth
                    variant="standard"
                    size="small"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Enter customer name..."
                    sx={odooStandardInputSx}
                  />
                </OdooFieldRow>

                <OdooFieldRow label="Contact Number" labelWidth={175}>
                  <TextField
                    fullWidth
                    variant="standard"
                    size="small"
                    value={contactNumber}
                    onChange={(e) => setContactNumber(e.target.value)}
                    placeholder="Enter contact phone..."
                    sx={odooStandardInputSx}
                  />
                </OdooFieldRow>

                <OdooFieldRow label="Installation Scheduled" labelWidth={175}>
                  <StandardDateInput
                    fullWidth
                    variant="standard"
                    size="small"
                    value={installationScheduled}
                    onChange={(val) => setInstallationScheduled(val)}
                    sx={odooStandardInputSx}
                  />
                </OdooFieldRow>
              </Grid>

              {/* Right Column: FITMENT DETAILS */}
              <Grid item xs={12} md={6}>
                <OdooSectionHeader title="Fitment Details" />

                {/* 50% / 50% Row 1: Product Name & KIT Number */}
                <Grid container spacing={2}>
                  <Grid item xs={12} sm={6}>
                    <OdooFieldRow label="Product Name" labelWidth={115}>
                      <Autocomplete
                        freeSolo
                        size="small"
                        options={boms}
                        value={boms.find((b) => b.id === bomId) || productName}
                        getOptionLabel={(opt) =>
                          typeof opt === 'string' ? opt : `${opt.name} (${opt.bom_code})`
                        }
                        inputValue={productName}
                        onInputChange={(_, val, reason) => {
                          if (reason === 'input') {
                            setProductName(val);
                            setBomId(null);
                          }
                        }}
                        onChange={(_, val) => {
                          if (typeof val === 'string') {
                            setProductName(val);
                            setBomId(null);
                          } else {
                            handleSelectBomProduct(val);
                          }
                        }}
                        renderInput={(params) => (
                          <TextField
                            {...params}
                            variant="standard"
                            placeholder="Select BOM product..."
                            sx={odooStandardInputSx}
                          />
                        )}
                      />
                    </OdooFieldRow>
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <OdooFieldRow label="KIT Number" labelWidth={105}>
                      <Autocomplete
                        freeSolo
                        size="small"
                        options={allocatedKitSerials}
                        value={kitNumber}
                        inputValue={kitNumber}
                        onInputChange={(_, val, reason) => {
                          if (reason === 'input' || reason === 'clear') {
                            setKitNumber(val);
                          }
                        }}
                        onChange={(_, val) => {
                          const nextVal = typeof val === 'string' ? val.trim() : '';
                          setKitNumber(nextVal);
                          if (nextVal && nextVal !== loadedKitRef.current) {
                            const matchedBom = bomId ? boms.find((b) => b.id === bomId) || null : null;
                            void loadLinkedKitComponents(nextVal, bomId, {
                              preserveExisting: false,
                              fallbackBom: matchedBom,
                            });
                          }
                        }}
                        renderInput={(params) => (
                          <TextField
                            {...params}
                            variant="standard"
                            onBlur={() => {
                              const cleaned = kitNumber.trim();
                              if (cleaned !== loadedKitRef.current) {
                                const matchedBom = bomId ? boms.find((b) => b.id === bomId) || null : null;
                                void loadLinkedKitComponents(cleaned, bomId, {
                                  preserveExisting: false,
                                  fallbackBom: matchedBom,
                                });
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                const cleaned = kitNumber.trim();
                                if (cleaned !== loadedKitRef.current) {
                                  const matchedBom = bomId ? boms.find((b) => b.id === bomId) || null : null;
                                  void loadLinkedKitComponents(cleaned, bomId, {
                                    preserveExisting: false,
                                    fallbackBom: matchedBom,
                                  });
                                }
                              }
                            }}
                            placeholder={
                              allocatedKitSerials.length > 0
                                ? 'Select allocated serial or enter...'
                                : 'Enter or auto-load KIT #...'
                            }
                            sx={odooStandardInputSx}
                          />
                        )}
                      />
                    </OdooFieldRow>
                  </Grid>
                </Grid>

                {/* 50% / 50% Row 2: Vehicle Model & Vehicle Year */}
                <Grid container spacing={2}>
                  <Grid item xs={12} sm={6}>
                    <OdooFieldRow label="Vehicle Model" labelWidth={115}>
                      <Autocomplete
                        freeSolo
                        size="small"
                        options={vehicleModelNames}
                        inputValue={vehicleModel}
                        onInputChange={(_, val) => setVehicleModel(val)}
                        renderInput={(params) => (
                          <TextField
                            {...params}
                            variant="standard"
                            placeholder="Select model..."
                            sx={odooStandardInputSx}
                          />
                        )}
                      />
                    </OdooFieldRow>
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <OdooFieldRow label="Vehicle Year" labelWidth={105}>
                      <TextField
                        fullWidth
                        variant="standard"
                        size="small"
                        value={vehicleYear}
                        onChange={(e) => setVehicleYear(e.target.value)}
                        placeholder="e.g. 2025"
                        sx={odooStandardInputSx}
                      />
                    </OdooFieldRow>
                  </Grid>
                </Grid>

                <OdooFieldRow label="Retro Fitment Centre" labelWidth={175}>
                  <TextField
                    fullWidth
                    variant="standard"
                    size="small"
                    value={retroFitmentCentre}
                    onChange={(e) => setRetroFitmentCentre(e.target.value)}
                    placeholder="Enter fitment centre..."
                    sx={odooStandardInputSx}
                  />
                </OdooFieldRow>

                <OdooFieldRow label="OdoMeter Reading" labelWidth={175}>
                  <TextField
                    fullWidth
                    variant="standard"
                    size="small"
                    value={odometerReading}
                    onChange={(e) => setOdometerReading(e.target.value)}
                    placeholder="Enter reading..."
                    sx={odooStandardInputSx}
                  />
                </OdooFieldRow>

                <OdooFieldRow label="Final Quality Check List" labelWidth={175}>
                  <input
                    ref={finalQcInputRef}
                    type="file"
                    hidden
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xlsx,.xls,.csv"
                    onChange={(e) => handleUploadDoc(e, 'final_qc')}
                  />
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Tooltip title="Upload Final Quality Check List">
                      <IconButton
                        size="small"
                        disabled={isUploading}
                        onClick={() => finalQcInputRef.current?.click()}
                        sx={{ color: '#475569' }}
                      >
                        <Upload size={16} />
                      </IconButton>
                    </Tooltip>
                    {finalQcName && (
                      <Chip
                        size="small"
                        variant="outlined"
                        icon={<FileText size={13} />}
                        label={finalQcName}
                        component="a"
                        href={finalQcUrl}
                        target="_blank"
                        clickable
                        onDelete={() => {
                          setFinalQcUrl('');
                          setFinalQcName('');
                        }}
                      />
                    )}
                  </Stack>
                </OdooFieldRow>

                <OdooFieldRow label="Installation Completed on" labelWidth={175}>
                  <StandardDateInput
                    fullWidth
                    variant="standard"
                    size="small"
                    value={installationCompletedOn}
                    onChange={(val) => setInstallationCompletedOn(val)}
                    sx={odooStandardInputSx}
                  />
                </OdooFieldRow>
              </Grid>
            </Grid>
          </Box>

          {/* Bottom Notebook Tabs (matching WorkOrderForm) */}
          <Box sx={{ borderTop: '1px solid #DCE3DC' }}>
            <Tabs
              value={notebookTab}
              onChange={(_, v) => setNotebookTab(v)}
              sx={{
                px: 2.5,
                borderBottom: '1px solid #E2E8F0',
                minHeight: 40,
                '& .MuiTab-root': {
                  textTransform: 'none',
                  fontWeight: 600,
                  fontSize: 14,
                  minHeight: 40,
                },
              }}
            >
              <Tab label="Vehicle Details" />
              <Tab label="PRIR" />
              <Tab label={`BOM Components (${components.length})`} />
              <Tab label="Notes" />
            </Tabs>

            <Box sx={{ p: 2.5 }}>
              {notebookTab === 0 && (
                <Grid container spacing={{ xs: 2, md: 4 }}>
                  <Grid item xs={12} md={6}>
                    <OdooFieldRow label="Chassis Number" labelWidth={175}>
                      <TextField
                        fullWidth
                        variant="standard"
                        size="small"
                        value={chassisNumber}
                        onChange={(e) => setChassisNumber(e.target.value)}
                        placeholder="Enter chassis number..."
                        sx={odooStandardInputSx}
                      />
                    </OdooFieldRow>
                  </Grid>
                  <Grid item xs={12} md={6}>
                    <OdooFieldRow label="Engine Number" labelWidth={175}>
                      <TextField
                        fullWidth
                        variant="standard"
                        size="small"
                        value={engineNumber}
                        onChange={(e) => setEngineNumber(e.target.value)}
                        placeholder="Enter engine number..."
                        sx={odooStandardInputSx}
                      />
                    </OdooFieldRow>
                  </Grid>
                </Grid>
              )}

              {notebookTab === 1 && (
                <Grid container spacing={{ xs: 2, md: 4 }}>
                  <Grid item xs={12} md={6}>
                    <OdooFieldRow label="PRIR Form" labelWidth={175}>
                      <input
                        ref={prirInputRef}
                        type="file"
                        hidden
                        accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xlsx,.xls,.csv"
                        onChange={(e) => handleUploadDoc(e, 'prir_form')}
                      />
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Tooltip title="Upload PRIR Form">
                          <IconButton
                            size="small"
                            disabled={isUploading}
                            onClick={() => prirInputRef.current?.click()}
                            sx={{ color: '#475569' }}
                          >
                            <Upload size={16} />
                          </IconButton>
                        </Tooltip>
                        {prirFormName ? (
                          <Chip
                            size="small"
                            variant="outlined"
                            icon={<FileText size={13} />}
                            label={prirFormName}
                            component="a"
                            href={prirFormUrl}
                            target="_blank"
                            clickable
                            onDelete={() => {
                              setPrirFormUrl('');
                              setPrirFormName('');
                            }}
                          />
                        ) : (
                          <Typography variant="caption" color="text.secondary">
                            Click upload icon to attach PRIR Form
                          </Typography>
                        )}
                      </Stack>
                    </OdooFieldRow>
                  </Grid>
                </Grid>
              )}

              {notebookTab === 2 && (
                components.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    No BOM components linked. Select a BOM template in Product Name (or select a Sales Order with an allocated KIT #) to capture component serial numbers.
                  </Typography>
                ) : (
                  <Stack spacing={1.5}>
                    {hasLinkedSerials && (
                      <Alert severity="info" sx={{ py: 0.5 }}>
                        Linked inwarded components loaded for KIT <strong>{kitNumber}</strong>. Scan each component&apos;s physical serial number to match (copy/paste is disabled).
                      </Alert>
                    )}
                    <TableContainer className="table-scroll-wrap">
                      <Table size="small" sx={{ width: '100%' }}>
                        <TableHead>
                          <TableRow>
                            <TableCell>Part Number</TableCell>
                            <TableCell>Product Name</TableCell>
                            <TableCell>Quantity</TableCell>
                            <TableCell>UoM</TableCell>
                            <TableCell sx={{ minWidth: 280 }}>
                              {hasLinkedSerials ? 'Scan Component Serial #' : 'Serial Number'}
                            </TableCell>
                            {hasLinkedSerials && <TableCell sx={{ minWidth: 160 }}>Verification</TableCell>}
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {components.map((comp, idx) => {
                            const vState = verifyMap[idx];
                            const isMismatch = vState?.status === 'mismatch';
                            const isMatched = vState?.status === 'matched';
                            return (
                              <TableRow key={`${comp.part_number}-${idx}`}>
                                <TableCell sx={{ fontWeight: 600 }}>{comp.part_number}</TableCell>
                                <TableCell>
                                  <Stack direction="row" spacing={1} alignItems="center">
                                    <span>{comp.product_name}</span>
                                    {comp.is_serial_mandatory && (
                                      <Chip
                                        size="small"
                                        color="warning"
                                        icon={<ShieldAlert size={13} />}
                                        label="Mandatory Serial"
                                      />
                                    )}
                                  </Stack>
                                </TableCell>
                                <TableCell>{comp.quantity}</TableCell>
                                <TableCell>{comp.uom}</TableCell>
                                <TableCell>
                                  <TextField
                                    fullWidth
                                    variant="standard"
                                    size="small"
                                    required={comp.is_serial_mandatory}
                                    error={isMismatch}
                                    helperText={isMismatch ? vState.message : undefined}
                                    autoComplete="off"
                                    value={comp.serial_number || ''}
                                    InputProps={{
                                      readOnly: hasLinkedSerials,
                                    }}
                                    disabled={hasLinkedSerials}
                                    onPaste={(e) => {
                                      if (hasLinkedSerials) {
                                        e.preventDefault();
                                        showToast(
                                          'Copy/paste is disabled — please scan the linked component serial number.',
                                          'warning',
                                        );
                                      }
                                    }}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setComponents((prev) =>
                                        prev.map((row, rIdx) =>
                                          rIdx === idx ? { ...row, serial_number: val } : row,
                                        ),
                                      );
                                      setVerifyMap((prev) => {
                                        const next = { ...prev };
                                        delete next[idx];
                                        return next;
                                      });
                                    }}
                                    onBlur={(e) => {
                                      if (hasLinkedSerials) {
                                        void verifyComponentRow(idx, e.target.value);
                                      }
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' && hasLinkedSerials) {
                                        e.preventDefault();
                                        void verifyComponentRow(
                                          idx,
                                          (e.target as HTMLInputElement).value,
                                        );
                                      }
                                    }}
                                    placeholder={
                                      hasLinkedSerials
                                        ? 'Scan component serial #...'
                                        : comp.is_serial_mandatory
                                          ? 'Required before Completed *'
                                          : 'Optional serial number'
                                    }
                                    sx={odooStandardInputSx}
                                  />
                                </TableCell>
                                {hasLinkedSerials && (
                                  <TableCell>
                                    {isMatched ? (
                                      <Chip
                                        size="small"
                                        color="success"
                                        icon={<CheckCircle2 size={14} />}
                                        label="Matched"
                                      />
                                    ) : isMismatch ? (
                                      <Chip
                                        size="small"
                                        color="error"
                                        icon={<AlertTriangle size={14} />}
                                        label="Not Matched"
                                      />
                                    ) : (
                                      <Chip size="small" variant="outlined" label="Pending Scan" />
                                    )}
                                  </TableCell>
                                )}
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </TableContainer>
                  </Stack>
                )
              )}

              {notebookTab === 3 && (
                <TextField
                  fullWidth
                  variant="standard"
                  multiline
                  minRows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Enter installation notes or technician observations..."
                  sx={odooStandardInputSx}
                />
              )}
            </Box>
          </Box>
        </Paper>

        {/* Bottom Action Bar (matching WorkOrderForm screenshot) */}
        <Stack direction="row" justifyContent="flex-end" spacing={1.5} sx={{ mt: 2 }}>
          <Button
            variant="text"
            onClick={() => setEditorOpen(false)}
            sx={{ textTransform: 'none', fontWeight: 600, color: '#334155' }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleSave}
            disabled={isCreating || isUpdating || isUploading}
            sx={{
              bgcolor: '#2563eb',
              '&:hover': { bgcolor: '#1d4ed8' },
              textTransform: 'none',
              fontWeight: 700,
              borderRadius: 2,
              px: 2.5,
            }}
          >
            {editingRecord ? 'Save Changes' : 'Create Installation'}
          </Button>
        </Stack>
      </Box>
    );
  }

  // =========================================================================
  // Installation Records List / Kanban View (matching CRM LeadsPage UI)
  // =========================================================================
  return (
    <div>
      {/* 1. Full-width Stage Pills row */}
      {pipelineStages.length > 0 && (
        <div style={{ marginBottom: 12 }}>
          <Pipeline
            stages={pipelineStages}
            selectedStageKey={statusFilter || undefined}
            onStageClick={(stage) => {
              setStatusFilter((prev) => (prev === stage.key ? '' : stage.key));
              setPage(0);
            }}
          />
        </div>
      )}

      {/* 2. Action row below stage pills */}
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
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            flex: 1,
            flexWrap: 'wrap',
            minWidth: isSmallMobile ? '100%' : 260,
            width: isSmallMobile ? '100%' : undefined,
          }}
        >
          <TextField
            size="small"
            placeholder="Search Installations (invoice, customer, chassis, KIT #)..."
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

          {statusFilter && (
            <Chip
              label={`Filtered by: ${statusMap.get(statusFilter.toLowerCase())?.label ?? statusFilter}`}
              size="small"
              onDelete={() => {
                setStatusFilter('');
                setPage(0);
              }}
              color="primary"
              variant="outlined"
              sx={{ fontSize: 12.5, fontWeight: 600, borderRadius: '6px' }}
            />
          )}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
            justifyContent: isSmallMobile ? 'space-between' : 'flex-end',
          }}
        >
          <ToggleButtonGroup
            value={viewMode}
            exclusive
            onChange={(_, val) => {
              if (val) setViewMode(val);
            }}
            size="small"
            sx={{
              height: 38,
              bgcolor: '#ffffff',
              borderRadius: '10px',
              '& .MuiToggleButton-root': {
                textTransform: 'none',
                fontWeight: 600,
                fontSize: 13.5,
                px: 1.5,
                gap: 0.75,
                borderColor: '#cbd5e1',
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

          <Button
            variant="contained"
            startIcon={<Plus size={16} />}
            onClick={openCreateForm}
            sx={{ height: 38, borderRadius: '10px', px: 2.5 }}
          >
            Create Installation
          </Button>
        </div>
      </div>

      {/* 3. Main List or Kanban Card */}
      {viewMode === 'list' ? (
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
              All Installations ({sortedInstallations.length})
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

          {!isLoading && sortedInstallations.length === 0 ? (
            <Box sx={{ p: 4 }}>
              <EmptyState
                title="No kit installations found"
                hint="Click 'Create Installation' to record a new customer & vehicle kit installation."
              />
            </Box>
          ) : (
            <TableContainer className="table-scroll-wrap">
              <Table size="small" sx={{ width: '100%' }}>
                <TableHead>
                  <TableRow>
                    <ErpSortHeaderCell
                      field="installation_number"
                      label="Installation #"
                      sortState={sortState}
                      onSort={handleSort}
                    />
                    <ErpSortHeaderCell
                      field="vehicle_number"
                      label="Vehicle #"
                      sortState={sortState}
                      onSort={handleSort}
                    />
                    <ErpSortHeaderCell
                      field="invoice_number"
                      label="Invoice #"
                      sortState={sortState}
                      onSort={handleSort}
                    />
                    <ErpSortHeaderCell
                      field="customer_name"
                      label="Customer"
                      sortState={sortState}
                      onSort={handleSort}
                    />
                    <ErpSortHeaderCell
                      field="contact_number"
                      label="Phone Number"
                      sortState={sortState}
                      onSort={handleSort}
                    />
                    <ErpSortHeaderCell
                      field="product_name"
                      label="Product"
                      sortState={sortState}
                      onSort={handleSort}
                    />
                    <ErpSortHeaderCell
                      field="vehicle_model"
                      label="Vehicle"
                      sortState={sortState}
                      onSort={handleSort}
                    />
                    <ErpSortHeaderCell
                      field="chassis_number"
                      label="Chassis / KIT #"
                      sortState={sortState}
                      onSort={handleSort}
                    />
                    <ErpSortHeaderCell
                      field="status"
                      label="Stage"
                      sortState={sortState}
                      onSort={handleSort}
                    />
                    <ErpSortHeaderCell
                      field="installation_scheduled"
                      label="Scheduled"
                      sortState={sortState}
                      onSort={handleSort}
                    />
                    <ErpSortHeaderCell
                      field="installation_completed_on"
                      label="Completed On"
                      sortState={sortState}
                      onSort={handleSort}
                    />
                    <TableCell sx={{ fontSize: 12.5, fontWeight: 700, textTransform: 'uppercase', color: '#64748B' }}>
                      Documents
                    </TableCell>
                    <TableCell align="right" sx={{ fontSize: 12.5, fontWeight: 700, textTransform: 'uppercase', color: '#64748B' }}>
                      Actions
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {pagedInstallations.map((rec) => {
                    const meta = statusMap.get(rec.status.toLowerCase()) || {
                      label: rec.status,
                      color: '#64748B',
                    };
                    return (
                      <TableRow
                        key={rec.id}
                        hover
                        onClick={() => openEditForm(rec)}
                        sx={{ cursor: 'pointer' }}
                      >
                        <TableCell sx={{ fontWeight: 700 }}>{rec.installation_number}</TableCell>
                        <TableCell sx={{ fontWeight: 600 }}>{rec.vehicle_number || '—'}</TableCell>
                        <TableCell>{rec.invoice_number || '—'}</TableCell>
                        <TableCell sx={{ fontWeight: 600 }}>{rec.customer_name}</TableCell>
                        <TableCell>{rec.contact_number || '—'}</TableCell>
                        <TableCell>{rec.product_name || '—'}</TableCell>
                        <TableCell>
                          {rec.vehicle_model
                            ? `${rec.vehicle_model}${rec.vehicle_year ? ` (${rec.vehicle_year})` : ''}`
                            : '—'}
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2">{rec.chassis_number || '—'}</Typography>
                          {rec.kit_number && (
                            <Typography variant="caption" color="text.secondary">
                              KIT: {rec.kit_number}
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            label={meta.label}
                            variant="outlined"
                            sx={{
                              bgcolor: `${meta.color}18`,
                              color: meta.color,
                              borderColor: `${meta.color}55`,
                              fontWeight: 700,
                            }}
                          />
                        </TableCell>
                        <TableCell>{formatDdMmmYyyy(rec.installation_scheduled)}</TableCell>
                        <TableCell>{formatDdMmmYyyy(rec.installation_completed_on)}</TableCell>
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          <Stack direction="row" spacing={0.5}>
                            {rec.prir_form_url && (
                              <Tooltip title={`PRIR Form: ${rec.prir_form_name || 'View'}`}>
                                <Chip
                                  size="small"
                                  variant="outlined"
                                  label="PRIR"
                                  icon={<ExternalLink size={12} />}
                                  component="a"
                                  href={rec.prir_form_url}
                                  target="_blank"
                                  clickable
                                />
                              </Tooltip>
                            )}
                            {rec.final_qc_url && (
                              <Tooltip title={`Final QC: ${rec.final_qc_name || 'View'}`}>
                                <Chip
                                  size="small"
                                  variant="outlined"
                                  label="Final QC"
                                  icon={<ExternalLink size={12} />}
                                  component="a"
                                  href={rec.final_qc_url}
                                  target="_blank"
                                  clickable
                                />
                              </Tooltip>
                            )}
                            {!rec.prir_form_url && !rec.final_qc_url && '—'}
                          </Stack>
                        </TableCell>
                        <TableCell align="right" onClick={(e) => e.stopPropagation()}>
                          <IconButton
                            size="small"
                            onClick={(e) => {
                              setMenuAnchor(e.currentTarget);
                              setMenuRec(rec);
                            }}
                          >
                            <MoreVertical size={16} />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Paper>
      ) : (
        /* Kanban View grouped by Status Pills */
        <div
          className="table-scroll-wrap scroll-touch"
          style={{ display: 'flex', gap: 14, overflowX: 'auto', paddingBottom: 8 }}
        >
          {statusOptions.map((col) => {
            const colItems = sortedInstallations.filter(
              (r) => r.status.toLowerCase() === col.key.toLowerCase(),
            );
            return (
              <div
                key={col.key}
                style={{
                  width: 280,
                  flexShrink: 0,
                  background: '#F8FAFC',
                  borderRadius: 14,
                  border: '1px solid #E4EBE1',
                  borderTop: `4px solid ${col.color}`,
                  display: 'flex',
                  flexDirection: 'column',
                  maxHeight: 'calc(100dvh - 220px)',
                  minHeight: 420,
                }}
              >
                <div
                  style={{
                    padding: '12px 14px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    borderBottom: '1px solid #E2E8F0',
                  }}
                >
                  <span style={{ fontWeight: 700, fontSize: 14, color: '#0F172A' }}>
                    {col.label}
                  </span>
                  <Chip size="small" label={colItems.length} />
                </div>
                <div style={{ padding: 10, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {colItems.length === 0 ? (
                    <Typography variant="caption" color="text.secondary" sx={{ p: 1, textAlign: 'center' }}>
                      No installations
                    </Typography>
                  ) : (
                    colItems.map((rec) => (
                      <Card
                        key={rec.id}
                        variant="outlined"
                        onClick={() => openEditForm(rec)}
                        sx={{
                          p: 1.5,
                          borderRadius: 2,
                          cursor: 'pointer',
                          '&:hover': { borderColor: col.color, boxShadow: 1 },
                        }}
                      >
                        <Typography variant="caption" fontWeight={700} color="primary">
                          {rec.installation_number}
                        </Typography>
                        <Typography variant="body2" fontWeight={700} noWrap>
                          {rec.customer_name}
                        </Typography>
                        {rec.product_name && (
                          <Typography variant="caption" color="text.secondary" display="block" noWrap>
                            {rec.product_name}
                          </Typography>
                        )}
                        <Stack direction="row" justifyContent="space-between" sx={{ mt: 1 }}>
                          <Typography variant="caption" color="text.secondary">
                            {rec.chassis_number || rec.kit_number || '—'}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {formatDdMmmYyyy(rec.installation_scheduled)}
                          </Typography>
                        </Stack>
                      </Card>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Menu
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor)}
        onClose={() => {
          setMenuAnchor(null);
          setMenuRec(null);
        }}
      >
        <MenuItem
          onClick={() => {
            if (menuRec) openEditForm(menuRec);
            setMenuAnchor(null);
          }}
        >
          <Edit2 size={15} style={{ marginRight: 8 }} /> Edit
        </MenuItem>
        <MenuItem
          sx={{ color: 'error.main' }}
          onClick={() => {
            if (menuRec) handleDelete(menuRec);
            setMenuAnchor(null);
          }}
        >
          <Trash2 size={15} style={{ marginRight: 8 }} /> Delete
        </MenuItem>
      </Menu>
    </div>
  );
}
