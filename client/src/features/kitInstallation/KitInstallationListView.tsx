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
  ArrowLeft,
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
  useListKitBomsQuery,
  useUpdateInstallationMutation,
  useUploadInstallationFileMutation,
} from '@/api/kitInstallationApi';
import { useVehicleModelsQuery } from '@/api/mastersApi';
import { useToast } from '@/components/ui/ToastHost';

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

const STATUS_META: Record<
  KitInstallationStatus,
  { label: string; color: 'default' | 'info' | 'warning' | 'success' | 'error' }
> = {
  SCHEDULED: { label: 'Scheduled', color: 'info' },
  IN_PROGRESS: { label: 'In Progress', color: 'warning' },
  COMPLETED: { label: 'Completed', color: 'success' },
  CANCELLED: { label: 'Cancelled', color: 'error' },
};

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
  const { data: boms = [] } = useListKitBomsQuery({ is_active: true });
  const { data: vehicleModels = [] } = useVehicleModelsQuery();

  // Mutations
  const [createInstallation, { isLoading: isCreating }] = useCreateInstallationMutation();
  const [updateInstallation, { isLoading: isUpdating }] = useUpdateInstallationMutation();
  const [deleteInstallation] = useDeleteInstallationMutation();
  const [uploadFile, { isLoading: isUploading }] = useUploadInstallationFileMutation();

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
    setStatus('SCHEDULED');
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
  // Full-Width Create / Edit Installation Form
  // =========================================================================
  if (editorOpen) {
    return (
      <Box sx={{ width: '100%' }}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          spacing={2}
          sx={{ mb: 2.5 }}
        >
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Button
              variant="outlined"
              size="small"
              startIcon={<ArrowLeft size={16} />}
              onClick={() => setEditorOpen(false)}
            >
              Back to Installations
            </Button>
            <Box>
              <Typography variant="h5" fontWeight={700}>
                {editingRecord
                  ? `Edit Installation: ${editingRecord.installation_number}`
                  : 'New Installation Record'}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Enter customer details, vehicle details, and upload PRIR & Final Quality Check List documents.
              </Typography>
            </Box>
          </Stack>

          <Stack direction="row" spacing={1.5} alignItems="center">
            <TextField
              select
              size="small"
              label="Status"
              value={status}
              onChange={(e) => setStatus(e.target.value as KitInstallationStatus)}
              sx={{ minWidth: 150 }}
            >
              <MenuItem value="SCHEDULED">Scheduled</MenuItem>
              <MenuItem value="IN_PROGRESS">In Progress</MenuItem>
              <MenuItem value="COMPLETED">Completed</MenuItem>
              <MenuItem value="CANCELLED">Cancelled</MenuItem>
            </TextField>
            <Button variant="outlined" onClick={() => setEditorOpen(false)}>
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
              }}
            >
              {editingRecord ? 'Save Changes' : 'Create Installation'}
            </Button>
          </Stack>
        </Stack>

        {/* Section 1: Customer Details */}
        <Paper sx={{ p: 2.5, mb: 2.5, width: '100%' }}>
          <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 2 }}>
            Customer Details
          </Typography>
          <Grid container spacing={2}>
            <Grid item xs={12} sm={4} md={3}>
              <TextField
                fullWidth
                size="small"
                label="Invoice Number"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                placeholder="e.g. INV-2026-001"
              />
            </Grid>
            <Grid item xs={12} sm={4} md={3}>
              <TextField
                fullWidth
                size="small"
                label="Customer Name *"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Enter customer name"
              />
            </Grid>
            <Grid item xs={12} sm={4} md={3}>
              <TextField
                fullWidth
                size="small"
                label="Contact Number"
                value={contactNumber}
                onChange={(e) => setContactNumber(e.target.value)}
                placeholder="Phone / Mobile"
              />
            </Grid>
            <Grid item xs={12} sm={4} md={3}>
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
                    label="Product Name"
                    placeholder="Select BOM product or type..."
                  />
                )}
              />
            </Grid>
            <Grid item xs={12} sm={4} md={3}>
              <Autocomplete
                freeSolo
                size="small"
                options={vehicleModelNames}
                inputValue={vehicleModel}
                onInputChange={(_, val) => setVehicleModel(val)}
                renderInput={(params) => (
                  <TextField {...params} label="Vehicle Model" placeholder="Select or type model" />
                )}
              />
            </Grid>
            <Grid item xs={12} sm={4} md={3}>
              <TextField
                fullWidth
                size="small"
                label="Vehicle Year"
                value={vehicleYear}
                onChange={(e) => setVehicleYear(e.target.value)}
                placeholder="e.g. 2025"
              />
            </Grid>
            <Grid item xs={12} sm={4} md={3}>
              <TextField
                fullWidth
                size="small"
                type="date"
                label="Installation Scheduled"
                InputLabelProps={{ shrink: true }}
                value={installationScheduled}
                onChange={(e) => setInstallationScheduled(e.target.value)}
                helperText={
                  installationScheduled ? `Formatted: ${formatDdMmmYyyy(installationScheduled)}` : undefined
                }
              />
            </Grid>
          </Grid>
        </Paper>

        {/* Section 2: Vehicle Details */}
        <Paper sx={{ p: 2.5, mb: 2.5, width: '100%' }}>
          <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 2 }}>
            Vehicle Details
          </Typography>
          <Grid container spacing={2}>
            <Grid item xs={12} sm={4} md={3}>
              <TextField
                fullWidth
                size="small"
                label="Chassis Number"
                value={chassisNumber}
                onChange={(e) => setChassisNumber(e.target.value)}
              />
            </Grid>
            <Grid item xs={12} sm={4} md={3}>
              <TextField
                fullWidth
                size="small"
                label="Engine Number"
                value={engineNumber}
                onChange={(e) => setEngineNumber(e.target.value)}
              />
            </Grid>
            <Grid item xs={12} sm={4} md={3}>
              <TextField
                fullWidth
                size="small"
                label="KIT Number"
                value={kitNumber}
                onChange={(e) => setKitNumber(e.target.value)}
              />
            </Grid>
            <Grid item xs={12} sm={4} md={3}>
              <TextField
                fullWidth
                size="small"
                label="Retro Fitment Centre"
                value={retroFitmentCentre}
                onChange={(e) => setRetroFitmentCentre(e.target.value)}
              />
            </Grid>
            <Grid item xs={12} sm={4} md={3}>
              <TextField
                fullWidth
                size="small"
                type="date"
                label="Installation Completed on (dd-mmm-yyyy)"
                InputLabelProps={{ shrink: true }}
                value={installationCompletedOn}
                onChange={(e) => setInstallationCompletedOn(e.target.value)}
                helperText={
                  installationCompletedOn
                    ? `Date: ${formatDdMmmYyyy(installationCompletedOn)}`
                    : 'Format: dd-mmm-yyyy'
                }
              />
            </Grid>
            <Grid item xs={12} sm={4} md={3}>
              <TextField
                fullWidth
                size="small"
                label="OdoMeter Reading"
                value={odometerReading}
                onChange={(e) => setOdometerReading(e.target.value)}
                placeholder="e.g. 12450 km"
              />
            </Grid>

            {/* PRIR Form Upload */}
            <Grid item xs={12} sm={6} md={3}>
              <input
                ref={prirInputRef}
                type="file"
                hidden
                accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xlsx,.xls,.csv"
                onChange={(e) => handleUploadDoc(e, 'prir_form')}
              />
              <Box
                sx={{
                  border: '1px dashed',
                  borderColor: 'divider',
                  borderRadius: 1.5,
                  p: 1.5,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 1,
                }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="caption" color="text.secondary" display="block">
                    PRIR Form
                  </Typography>
                  {prirFormName ? (
                    <Stack direction="row" spacing={0.5} alignItems="center">
                      <FileText size={14} />
                      <Typography
                        variant="body2"
                        noWrap
                        component="a"
                        href={prirFormUrl}
                        target="_blank"
                        rel="noreferrer"
                        sx={{ color: 'primary.main', textDecoration: 'none' }}
                      >
                        {prirFormName}
                      </Typography>
                    </Stack>
                  ) : (
                    <Typography variant="body2" color="text.secondary">
                      No file uploaded
                    </Typography>
                  )}
                </Box>
                <Stack direction="row" spacing={0.5}>
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<Upload size={14} />}
                    disabled={isUploading}
                    onClick={() => prirInputRef.current?.click()}
                  >
                    Upload
                  </Button>
                  {prirFormUrl && (
                    <IconButton
                      size="small"
                      color="error"
                      onClick={() => {
                        setPrirFormUrl('');
                        setPrirFormName('');
                      }}
                    >
                      <X size={14} />
                    </IconButton>
                  )}
                </Stack>
              </Box>
            </Grid>

            {/* Final Quality Check List Upload */}
            <Grid item xs={12} sm={6} md={3}>
              <input
                ref={finalQcInputRef}
                type="file"
                hidden
                accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xlsx,.xls,.csv"
                onChange={(e) => handleUploadDoc(e, 'final_qc')}
              />
              <Box
                sx={{
                  border: '1px dashed',
                  borderColor: 'divider',
                  borderRadius: 1.5,
                  p: 1.5,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 1,
                }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="caption" color="text.secondary" display="block">
                    Final Quality Check List
                  </Typography>
                  {finalQcName ? (
                    <Stack direction="row" spacing={0.5} alignItems="center">
                      <FileText size={14} />
                      <Typography
                        variant="body2"
                        noWrap
                        component="a"
                        href={finalQcUrl}
                        target="_blank"
                        rel="noreferrer"
                        sx={{ color: 'primary.main', textDecoration: 'none' }}
                      >
                        {finalQcName}
                      </Typography>
                    </Stack>
                  ) : (
                    <Typography variant="body2" color="text.secondary">
                      No file uploaded
                    </Typography>
                  )}
                </Box>
                <Stack direction="row" spacing={0.5}>
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<Upload size={14} />}
                    disabled={isUploading}
                    onClick={() => finalQcInputRef.current?.click()}
                  >
                    Upload
                  </Button>
                  {finalQcUrl && (
                    <IconButton
                      size="small"
                      color="error"
                      onClick={() => {
                        setFinalQcUrl('');
                        setFinalQcName('');
                      }}
                    >
                      <X size={14} />
                    </IconButton>
                  )}
                </Stack>
              </Box>
            </Grid>
          </Grid>
        </Paper>

        {/* Section 3: BOM Component Serial Numbers (shown if BOM selected) */}
        {components.length > 0 && (
          <Paper sx={{ p: 2.5, width: '100%' }}>
            <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1.5 }}>
              BOM Components & Serial Numbers ({components.length})
            </Typography>
            <TableContainer className="table-scroll-wrap" component={Paper} variant="outlined">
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
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        )}
      </Box>
    );
  }

  // =========================================================================
  // Installation Records List View
  // =========================================================================
  return (
    <Box sx={{ width: '100%' }}>
      {/* Top Header with Create Installation button (Work Order style) */}
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'flex-start', sm: 'center' }}
        spacing={2}
        sx={{ mb: 3 }}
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
            <MenuItem value="SCHEDULED">Scheduled</MenuItem>
            <MenuItem value="IN_PROGRESS">In Progress</MenuItem>
            <MenuItem value="COMPLETED">Completed</MenuItem>
            <MenuItem value="CANCELLED">Cancelled</MenuItem>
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
                  const meta = STATUS_META[rec.status] || { label: rec.status, color: 'default' };
                  return (
                    <TableRow key={rec.id} hover>
                      <TableCell sx={{ fontWeight: 600 }}>{rec.installation_number}</TableCell>
                      <TableCell>
                        <Chip size="small" color={meta.color} label={meta.label} />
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
