import { ChangeEvent, useMemo, useRef, useState } from 'react';
import {
  Autocomplete,
  Box,
  Button,
  Card,
  Chip,
  Grid,
  IconButton,
  InputAdornment,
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
  Tooltip,
  Typography,
} from '@mui/material';
import {
  ClipboardCheck,
  Edit2,
  ExternalLink,
  FileText,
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
  useCreateInstallationMutation,
  useDeleteInstallationMutation,
  useListInstallationsQuery,
  useListInstallationStagesQuery,
  useListKitBomsQuery,
  useUpdateInstallationMutation,
  useUploadInstallationFileMutation,
} from '@/api/kitInstallationApi';
import { useVehicleModelsQuery } from '@/api/mastersApi';
import Pipeline from '@/components/ui/Pipeline';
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

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');

  // Queries
  const { data: installations = [], isLoading } = useListInstallationsQuery({
    search: search.trim() || undefined,
    status: statusFilter || undefined,
  });
  const { data: stages = [] } = useListInstallationStagesQuery({ enabled_only: true });
  const { data: boms = [] } = useListKitBomsQuery({ is_active: true });
  const { data: vehicleModels = [] } = useVehicleModelsQuery();

  // Mutations
  const [createInstallation, { isLoading: isCreating }] = useCreateInstallationMutation();
  const [updateInstallation, { isLoading: isUpdating }] = useUpdateInstallationMutation();
  const [deleteInstallation] = useDeleteInstallationMutation();
  const [uploadFile, { isLoading: isUploading }] = useUploadInstallationFileMutation();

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

  // Customer Details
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

  const prirInputRef = useRef<HTMLInputElement>(null);
  const finalQcInputRef = useRef<HTMLInputElement>(null);

  const openCreateForm = () => {
    setEditingRecord(null);
    setNotebookTab(0);
    setStatus(statusOptions[0]?.key || 'SCHEDULED');
    setBomId(null);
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
    setEditorOpen(true);
  };

  const openEditForm = (rec: KitInstallationRecord) => {
    setEditingRecord(rec);
    setNotebookTab(0);
    setStatus(rec.status);
    setBomId(rec.bom_id ?? null);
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
    setEditorOpen(true);
  };

  const handleSelectBomProduct = (bom: KitBomTemplate | null) => {
    if (!bom) {
      setBomId(null);
      setComponents([]);
      return;
    }
    setBomId(bom.id);
    setProductName(bom.name);
    setComponents(
      (bom.lines || []).map((ln, idx) => ({
        bom_line_id: ln.id ?? null,
        part_number: ln.part_number,
        product_name: ln.product_name,
        serial_number: ln.serial_number || '',
        quantity: ln.quantity,
        uom: ln.uom,
        is_serial_mandatory: ln.is_serial_mandatory,
        sort_order: idx,
      })),
    );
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

    const payload = {
      status,
      bom_id: bomId,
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
                fontSize: 11,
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

                <OdooFieldRow label="Invoice Number">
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

                <OdooFieldRow label="Customer Name" required>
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

                <OdooFieldRow label="Contact Number">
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

                <OdooFieldRow label="Product Name">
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
                        placeholder="Select BOM product or type..."
                        sx={odooStandardInputSx}
                      />
                    )}
                  />
                </OdooFieldRow>

                <OdooFieldRow label="Vehicle Model">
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
                        placeholder="Select or enter vehicle model..."
                        sx={odooStandardInputSx}
                      />
                    )}
                  />
                </OdooFieldRow>

                <OdooFieldRow label="Vehicle Year">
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

                <OdooFieldRow label="Installation Scheduled">
                  <TextField
                    fullWidth
                    variant="standard"
                    size="small"
                    type="date"
                    value={installationScheduled}
                    onChange={(e) => setInstallationScheduled(e.target.value)}
                    sx={odooStandardInputSx}
                  />
                </OdooFieldRow>
              </Grid>

              {/* Right Column: VEHICLE DETAILS */}
              <Grid item xs={12} md={6}>
                <OdooSectionHeader title="Vehicle Details" />

                <OdooFieldRow label="Status">
                  <TextField
                    select
                    fullWidth
                    variant="standard"
                    size="small"
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    sx={odooStandardInputSx}
                  >
                    {statusOptions.map((opt) => (
                      <MenuItem key={opt.key} value={opt.key}>
                        {opt.label}
                      </MenuItem>
                    ))}
                  </TextField>
                </OdooFieldRow>

                <OdooFieldRow label="Chassis Number">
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

                <OdooFieldRow label="Engine Number">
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

                <OdooFieldRow label="KIT Number">
                  <TextField
                    fullWidth
                    variant="standard"
                    size="small"
                    value={kitNumber}
                    onChange={(e) => setKitNumber(e.target.value)}
                    placeholder="Enter KIT number..."
                    sx={odooStandardInputSx}
                  />
                </OdooFieldRow>

                <OdooFieldRow label="Retro Fitment Centre">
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

                <OdooFieldRow label="Installation Completed on">
                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <TextField
                      fullWidth
                      variant="standard"
                      size="small"
                      type="date"
                      value={installationCompletedOn}
                      onChange={(e) => setInstallationCompletedOn(e.target.value)}
                      sx={odooStandardInputSx}
                    />
                    {installationCompletedOn && (
                      <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
                        {formatDdMmmYyyy(installationCompletedOn)}
                      </Typography>
                    )}
                  </Stack>
                </OdooFieldRow>

                <OdooFieldRow label="OdoMeter Reading">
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

                <OdooFieldRow label="PRIR Form">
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
                    {prirFormName && (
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
                    )}
                  </Stack>
                </OdooFieldRow>

                <OdooFieldRow label="Final Quality Check List">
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
                  fontSize: 13,
                  minHeight: 40,
                },
              }}
            >
              <Tab label={`BOM Components (${components.length})`} />
              <Tab label="Notes" />
            </Tabs>

            <Box sx={{ p: 2.5 }}>
              {notebookTab === 0 && (
                components.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    No BOM components linked. Select a BOM template in Product Name above to capture component serial numbers.
                  </Typography>
                ) : (
                  <TableContainer className="table-scroll-wrap">
                    <Table size="small" sx={{ width: '100%' }}>
                      <TableHead>
                        <TableRow>
                          <TableCell>Part Number</TableCell>
                          <TableCell>Product Name</TableCell>
                          <TableCell>Quantity</TableCell>
                          <TableCell>UoM</TableCell>
                          <TableCell sx={{ minWidth: 240 }}>Serial Number</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {components.map((comp, idx) => (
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
                                value={comp.serial_number || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setComponents((prev) =>
                                    prev.map((row, rIdx) =>
                                      rIdx === idx ? { ...row, serial_number: val } : row,
                                    ),
                                  );
                                }}
                                placeholder={
                                  comp.is_serial_mandatory
                                    ? 'Required before Completed *'
                                    : 'Optional serial number'
                                }
                                sx={odooStandardInputSx}
                              />
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                )
              )}

              {notebookTab === 1 && (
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
  // Installation Records List View (with CRM-style Status Pills)
  // =========================================================================
  return (
    <Box sx={{ width: '100%' }}>
      {/* Top Header with Create Installation button */}
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'flex-start', sm: 'center' }}
        spacing={2}
        sx={{ mb: 2 }}
      >
        <Stack direction="row" spacing={1.5} alignItems="center">
          <Box
            sx={{
              width: 42,
              height: 42,
              borderRadius: 2,
              bgcolor: 'primary.main',
              color: 'primary.contrastText',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <ClipboardCheck size={22} />
          </Box>
          <Box>
            <Typography variant="h5" fontWeight={700}>
              KIT Installation
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Manage and track kit installation records, vehicle details, and QC forms.
            </Typography>
          </Box>
        </Stack>

        <Button
          variant="contained"
          startIcon={<Plus size={16} />}
          onClick={openCreateForm}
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
          Create Installation
        </Button>
      </Stack>

      {/* CRM-Style Configurable Status Pills */}
      {pipelineStages.length > 0 && (
        <Box sx={{ mb: 1.5 }}>
          <Pipeline
            stages={pipelineStages}
            selectedStageKey={statusFilter || undefined}
            onStageClick={(stage) =>
              setStatusFilter((prev) => (prev === stage.key ? '' : stage.key))
            }
          />
        </Box>
      )}

      <Paper sx={{ p: 2.5, width: '100%' }}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'stretch', sm: 'center' }}
          spacing={1.5}
          sx={{ mb: 2 }}
        >
          <TextField
            size="small"
            placeholder="Search installation #, invoice #, customer, chassis, or KIT #..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            sx={{ width: { xs: '100%', sm: 380 } }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <Search size={16} />
                </InputAdornment>
              ),
            }}
          />
          <TextField
            select
            size="small"
            label="Status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            sx={{ minWidth: 170 }}
          >
            <MenuItem value="">All Statuses</MenuItem>
            {statusOptions.map((opt) => (
              <MenuItem key={opt.key} value={opt.key}>
                {opt.label}
              </MenuItem>
            ))}
          </TextField>
        </Stack>

        {!isLoading && installations.length === 0 ? (
          <Card
            variant="outlined"
            sx={{
              p: 6,
              textAlign: 'center',
              borderStyle: 'dashed',
              bgcolor: 'background.default',
            }}
          >
            <ClipboardCheck size={40} style={{ opacity: 0.45, margin: '0 auto 12px' }} />
            <Typography variant="h6" gutterBottom>
              No kit installations found
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
              Click &ldquo;Create Installation&rdquo; to record a new customer &amp; vehicle kit installation.
            </Typography>
            <Button
              variant="contained"
              startIcon={<Plus size={16} />}
              onClick={openCreateForm}
              sx={{
                borderRadius: 2,
                textTransform: 'none',
                fontWeight: 700,
                bgcolor: '#2563eb',
                '&:hover': { bgcolor: '#1d4ed8' },
              }}
            >
              Create Installation
            </Button>
          </Card>
        ) : (
          <TableContainer className="table-scroll-wrap">
            <Table size="small" sx={{ width: '100%' }}>
              <TableHead>
                <TableRow>
                  <TableCell>Installation #</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Invoice #</TableCell>
                  <TableCell>Customer</TableCell>
                  <TableCell>Contact</TableCell>
                  <TableCell>Product</TableCell>
                  <TableCell>Vehicle</TableCell>
                  <TableCell>Chassis / KIT #</TableCell>
                  <TableCell>Scheduled</TableCell>
                  <TableCell>Completed On</TableCell>
                  <TableCell>Documents</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {installations.map((rec) => {
                  const meta = statusMap.get(rec.status.toLowerCase()) || {
                    label: rec.status,
                    color: '#64748B',
                  };
                  return (
                    <TableRow key={rec.id} hover>
                      <TableCell sx={{ fontWeight: 600 }}>{rec.installation_number}</TableCell>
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
                      <TableCell>{rec.invoice_number || '—'}</TableCell>
                      <TableCell>{rec.customer_name}</TableCell>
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
                      <TableCell>{formatDdMmmYyyy(rec.installation_scheduled)}</TableCell>
                      <TableCell>{formatDdMmmYyyy(rec.installation_completed_on)}</TableCell>
                      <TableCell>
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
                      <TableCell align="right">
                        <Tooltip title="Edit Installation">
                          <IconButton size="small" onClick={() => openEditForm(rec)}>
                            <Edit2 size={16} />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Delete Installation">
                          <IconButton size="small" color="error" onClick={() => handleDelete(rec)}>
                            <Trash2 size={16} />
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
