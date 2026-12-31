import { Fragment, useMemo, useState } from 'react';
import {
  Autocomplete,
  Box,
  Button,
  Card,
  Chip,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Grid,
  IconButton,
  InputAdornment,
  Stack,
  Switch,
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
  Car,
  ChevronDown,
  ChevronRight,
  Edit2,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import StandardDateInput from '@/components/common/StandardDateInput';
import { useToast } from '@/components/ui/ToastHost';
import {
  type KitBomTemplate,
  type KitInstallationComponent,
  type KitInstallationRecord,
  useCreateInstallationMutation,
  useDeleteInstallationMutation,
  useListInstallationsQuery,
  useListInstallationStagesQuery,
  useListKitBomsQuery,
  useListKitVehicleModelsQuery,
  useUpdateInstallationMutation,
} from '@/api/kitInstallationApi';

interface EditableComponentRow {
  bom_line_id?: number | null;
  part_number: string;
  product_name: string;
  serial_number: string;
  quantity: string;
  uom: string;
  is_serial_mandatory: boolean;
}

const emptyComponentRow = (): EditableComponentRow => ({
  bom_line_id: null,
  part_number: '',
  product_name: '',
  serial_number: '',
  quantity: '1',
  uom: 'PCS',
  is_serial_mandatory: false,
});

function extractErrorMessage(err: any, fallback: string): string {
  const detail = err?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg;
  return err?.message || fallback;
}

export function KitInstalledVehiclesPanel() {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [completedOnly, setCompletedOnly] = useState(true);
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});

  const { data: records = [], isLoading } = useListInstallationsQuery({
    search: search.trim() || undefined,
    completed_only: completedOnly,
  });
  const { data: stages = [] } = useListInstallationStagesQuery();
  const { data: boms = [] } = useListKitBomsQuery({ is_active: true });
  const { data: vehicleModels = [] } = useListKitVehicleModelsQuery({ is_active: true });

  const [createInstallation, { isLoading: isCreating }] = useCreateInstallationMutation();
  const [updateInstallation, { isLoading: isUpdating }] = useUpdateInstallationMutation();
  const [deleteInstallation] = useDeleteInstallationMutation();

  const completedStatusKey = useMemo(() => {
    const match = stages.find((s) => s.is_completed);
    return match?.key || 'COMPLETED';
  }, [stages]);

  const vehicleModelNames = useMemo(
    () =>
      Array.from(
        new Set(
          vehicleModels
            .filter((m) => m.is_active !== false && m.name)
            .map((m) => String(m.name).trim()),
        ),
      ),
    [vehicleModels],
  );

  // Dialog state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<KitInstallationRecord | null>(null);
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [chassisNumber, setChassisNumber] = useState('');
  const [engineNumber, setEngineNumber] = useState('');
  const [vehicleModel, setVehicleModel] = useState('');
  const [vehicleYear, setVehicleYear] = useState('');
  const [bomId, setBomId] = useState<number | null>(null);
  const [productName, setProductName] = useState('');
  const [kitNumber, setKitNumber] = useState('');
  const [retroFitmentCentre, setRetroFitmentCentre] = useState('');
  const [completedOn, setCompletedOn] = useState('');
  const [odometerReading, setOdometerReading] = useState('');
  const [notes, setNotes] = useState('');
  const [compRows, setCompRows] = useState<EditableComponentRow[]>([]);

  const toggleExpand = (id: number) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const openCreate = () => {
    setEditing(null);
    setVehicleNumber('');
    setCustomerName('');
    setContactNumber('');
    setInvoiceNumber('');
    setChassisNumber('');
    setEngineNumber('');
    setVehicleModel('');
    setVehicleYear('');
    setBomId(null);
    setProductName('');
    setKitNumber('');
    setRetroFitmentCentre('');
    setCompletedOn(new Date().toISOString().slice(0, 10));
    setOdometerReading('');
    setNotes('');
    setCompRows([]);
    setDialogOpen(true);
  };

  const openEdit = (rec: KitInstallationRecord) => {
    setEditing(rec);
    setVehicleNumber(rec.vehicle_number || '');
    setCustomerName(rec.customer_name || '');
    setContactNumber(rec.contact_number || '');
    setInvoiceNumber(rec.invoice_number || '');
    setChassisNumber(rec.chassis_number || '');
    setEngineNumber(rec.engine_number || '');
    setVehicleModel(rec.vehicle_model || '');
    setVehicleYear(rec.vehicle_year || '');
    setBomId(rec.bom_id ?? null);
    setProductName(rec.product_name || '');
    setKitNumber(rec.kit_number || '');
    setRetroFitmentCentre(rec.retro_fitment_centre || '');
    setCompletedOn(rec.installation_completed_on || '');
    setOdometerReading(rec.odometer_reading || '');
    setNotes(rec.notes || '');
    setCompRows(
      (rec.components || []).map((c: KitInstallationComponent) => ({
        bom_line_id: c.bom_line_id ?? null,
        part_number: c.part_number,
        product_name: c.product_name,
        serial_number: c.serial_number || '',
        quantity: String(c.quantity ?? 1),
        uom: c.uom || 'PCS',
        is_serial_mandatory: Boolean(c.is_serial_mandatory),
      })),
    );
    setDialogOpen(true);
  };

  const handleSelectBom = (bom: KitBomTemplate | null) => {
    if (!bom) {
      setBomId(null);
      return;
    }
    setBomId(bom.id);
    setProductName(bom.name);
    const expanded: EditableComponentRow[] = [];
    (bom.lines || []).forEach((ln) => {
      const qtyNum = Number(ln.quantity || 1);
      const isWhole = qtyNum >= 1 && Math.abs(qtyNum - Math.round(qtyNum)) < 1e-6;
      const count = ln.is_serial_mandatory && isWhole ? Math.round(qtyNum) : 1;
      for (let i = 0; i < count; i++) {
        expanded.push({
          bom_line_id: ln.id ?? null,
          part_number: ln.part_number,
          product_name: ln.product_name,
          serial_number: '',
          quantity: String(count > 1 ? 1 : ln.quantity),
          uom: ln.uom,
          is_serial_mandatory: Boolean(ln.is_serial_mandatory),
        });
      }
    });
    setCompRows(expanded);
  };

  const handleSave = async () => {
    if (!vehicleNumber.trim()) {
      showToast('Vehicle Number is required.', 'error');
      return;
    }
    if (!customerName.trim()) {
      showToast('Customer Name is required.', 'error');
      return;
    }
    for (let i = 0; i < compRows.length; i++) {
      const row = compRows[i];
      if (!row.part_number.trim() || !row.product_name.trim()) {
        showToast(`Component row ${i + 1}: Part Number and Component Name are required.`, 'error');
        return;
      }
    }

    const payload = {
      status: editing?.status || completedStatusKey,
      bom_id: bomId,
      vehicle_number: vehicleNumber.trim(),
      invoice_number: invoiceNumber.trim() || null,
      customer_name: customerName.trim(),
      contact_number: contactNumber.trim() || null,
      product_name: productName.trim() || null,
      vehicle_model: vehicleModel.trim() || null,
      vehicle_year: vehicleYear.trim() || null,
      chassis_number: chassisNumber.trim() || null,
      engine_number: engineNumber.trim() || null,
      kit_number: kitNumber.trim() || null,
      retro_fitment_centre: retroFitmentCentre.trim() || null,
      installation_completed_on: completedOn || null,
      odometer_reading: odometerReading.trim() || null,
      notes: notes.trim() || null,
      components: compRows.map((r, idx) => ({
        bom_line_id: r.bom_line_id ?? null,
        part_number: r.part_number.trim(),
        product_name: r.product_name.trim(),
        serial_number: r.serial_number.trim() || null,
        quantity: Number(r.quantity || 1) || 1,
        uom: r.uom.trim() || 'PCS',
        is_serial_mandatory: r.is_serial_mandatory,
        sort_order: idx,
      })),
    };

    try {
      if (editing) {
        await updateInstallation({ id: editing.id, body: payload }).unwrap();
        showToast('Installed vehicle record updated.', 'success');
      } else {
        await createInstallation(payload).unwrap();
        showToast('Installed vehicle added to master.', 'success');
      }
      setDialogOpen(false);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to save installed vehicle'), 'error');
    }
  };

  const handleDelete = async (rec: KitInstallationRecord) => {
    try {
      await deleteInstallation(rec.id).unwrap();
      showToast(`Removed ${rec.vehicle_number || rec.installation_number}.`, 'success');
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to delete record'), 'error');
    }
  };

  return (
    <Box>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'stretch', sm: 'center' }}
        spacing={1.5}
        sx={{ mb: 2 }}
      >
        <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
          <TextField
            size="small"
            placeholder="Search vehicle #, chassis #, KIT #, or component serial #..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            sx={{ width: { xs: '100%', sm: 360 } }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <Search size={16} />
                </InputAdornment>
              ),
              endAdornment: search ? (
                <InputAdornment position="end">
                  <IconButton size="small" onClick={() => setSearch('')}>
                    <X size={14} />
                  </IconButton>
                </InputAdornment>
              ) : null,
            }}
          />
          <FormControlLabel
            control={
              <Switch
                size="small"
                checked={completedOnly}
                onChange={(e) => setCompletedOnly(e.target.checked)}
              />
            }
            label="Completed Only"
          />
        </Stack>

        <Button
          variant="contained"
          startIcon={<Plus size={16} />}
          onClick={openCreate}
        >
          Add Installed Vehicle
        </Button>
      </Stack>

      {!isLoading && records.length === 0 ? (
        <Card
          variant="outlined"
          sx={{
            p: 6,
            textAlign: 'center',
            borderStyle: 'dashed',
            bgcolor: 'background.default',
          }}
        >
          <Car size={40} style={{ opacity: 0.45, margin: '0 auto 12px' }} />
          <Typography variant="h6" gutterBottom>
            No installed vehicles recorded yet
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
            Completed KIT Installations appear here automatically, or click &quot;Add Installed Vehicle&quot; to record an installed vehicle with its component serial numbers.
          </Typography>
          <Button variant="contained" startIcon={<Plus size={16} />} onClick={openCreate}>
            Add Installed Vehicle
          </Button>
        </Card>
      ) : (
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={{ width: 36 }} />
                <TableCell>Vehicle #</TableCell>
                <TableCell>Customer</TableCell>
                <TableCell>Model / Year</TableCell>
                <TableCell>Chassis / Engine #</TableCell>
                <TableCell>Product / BOM</TableCell>
                <TableCell>KIT Serial #</TableCell>
                <TableCell>Installed On</TableCell>
                <TableCell align="center">Components</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {records.map((rec) => {
                const isOpen = Boolean(expandedIds[rec.id]);
                const compCount = rec.components?.length || 0;
                return (
                  <Fragment key={rec.id}>
                    <TableRow hover>
                      <TableCell>
                        <IconButton size="small" onClick={() => toggleExpand(rec.id)}>
                          {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                        </IconButton>
                      </TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>
                        {rec.vehicle_number || '—'}
                        <Typography variant="caption" display="block" color="text.secondary">
                          {rec.installation_number}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={500}>
                          {rec.customer_name}
                        </Typography>
                        {rec.contact_number && (
                          <Typography variant="caption" color="text.secondary">
                            {rec.contact_number}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell>
                        {rec.vehicle_model || '—'}
                        {rec.vehicle_year ? ` (${rec.vehicle_year})` : ''}
                      </TableCell>
                      <TableCell>
                        <Typography variant="caption" display="block">
                          C: {rec.chassis_number || '—'}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" display="block">
                          E: {rec.engine_number || '—'}
                        </Typography>
                      </TableCell>
                      <TableCell>{rec.product_name || rec.bom_name || '—'}</TableCell>
                      <TableCell>
                        {rec.kit_number ? (
                          <Chip size="small" variant="outlined" color="primary" label={rec.kit_number} />
                        ) : (
                          '—'
                        )}
                      </TableCell>
                      <TableCell>
                        {rec.installation_completed_on || '—'}
                        {rec.retro_fitment_centre && (
                          <Typography variant="caption" color="text.secondary" display="block">
                            {rec.retro_fitment_centre}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell align="center">
                        <Chip
                          size="small"
                          label={`${compCount} component(s)`}
                          onClick={() => toggleExpand(rec.id)}
                          sx={{ cursor: 'pointer' }}
                        />
                      </TableCell>
                      <TableCell align="right">
                        <Tooltip title="Edit Vehicle & Components">
                          <IconButton size="small" onClick={() => openEdit(rec)}>
                            <Edit2 size={16} />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Delete Record">
                          <IconButton size="small" color="error" onClick={() => handleDelete(rec)}>
                            <Trash2 size={16} />
                          </IconButton>
                        </Tooltip>
                      </TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell colSpan={10} sx={{ py: 0, border: 0 }}>
                        <Collapse in={isOpen} timeout="auto" unmountOnExit>
                          <Box sx={{ my: 1, mx: 4, p: 1.5, bgcolor: '#F8FAFC', borderRadius: 1.5, border: '1px solid #E2E8F0' }}>
                            <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ mb: 1, display: 'block' }}>
                              INSTALLED BOM COMPONENTS ({compCount})
                            </Typography>
                            {compCount === 0 ? (
                              <Typography variant="caption" color="text.secondary">
                                No components recorded for this vehicle.
                              </Typography>
                            ) : (
                              <Table size="small">
                                <TableHead>
                                  <TableRow>
                                    <TableCell>Part Number</TableCell>
                                    <TableCell>Component Name</TableCell>
                                    <TableCell>Serial Number</TableCell>
                                    <TableCell>Qty</TableCell>
                                    <TableCell>UoM</TableCell>
                                  </TableRow>
                                </TableHead>
                                <TableBody>
                                  {rec.components.map((c, cIdx) => (
                                    <TableRow key={`${c.part_number}-${cIdx}`}>
                                      <TableCell sx={{ fontWeight: 600 }}>{c.part_number}</TableCell>
                                      <TableCell>{c.product_name}</TableCell>
                                      <TableCell>
                                        {c.serial_number ? (
                                          <Chip size="small" color="success" variant="outlined" label={c.serial_number} />
                                        ) : (
                                          '—'
                                        )}
                                      </TableCell>
                                      <TableCell>{c.quantity}</TableCell>
                                      <TableCell>{c.uom}</TableCell>
                                    </TableRow>
                                  ))}
                                </TableBody>
                              </Table>
                            )}
                          </Box>
                        </Collapse>
                      </TableCell>
                    </TableRow>
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {/* Add / Edit Installed Vehicle Dialog */}
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>
          {editing ? `Edit Installed Vehicle (${editing.vehicle_number || editing.installation_number})` : 'Add Installed Vehicle'}
        </DialogTitle>
        <DialogContent dividers>
          <Grid container spacing={2} sx={{ pt: 0.5 }}>
            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                required
                size="small"
                label="Vehicle Number"
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value)}
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                required
                size="small"
                label="Customer Name"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                size="small"
                label="Contact Number"
                value={contactNumber}
                onChange={(e) => setContactNumber(e.target.value)}
              />
            </Grid>

            <Grid item xs={12} sm={4}>
              <Autocomplete
                freeSolo
                size="small"
                options={vehicleModelNames}
                inputValue={vehicleModel}
                onInputChange={(_, val) => setVehicleModel(val)}
                renderInput={(params) => <TextField {...params} label="Vehicle Model" />}
              />
            </Grid>
            <Grid item xs={12} sm={2}>
              <TextField
                fullWidth
                size="small"
                label="Year"
                value={vehicleYear}
                onChange={(e) => setVehicleYear(e.target.value)}
              />
            </Grid>
            <Grid item xs={12} sm={3}>
              <TextField
                fullWidth
                size="small"
                label="Chassis Number"
                value={chassisNumber}
                onChange={(e) => setChassisNumber(e.target.value)}
              />
            </Grid>
            <Grid item xs={12} sm={3}>
              <TextField
                fullWidth
                size="small"
                label="Engine Number"
                value={engineNumber}
                onChange={(e) => setEngineNumber(e.target.value)}
              />
            </Grid>

            <Grid item xs={12} sm={5}>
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
                    handleSelectBom(val);
                  }
                }}
                renderInput={(params) => <TextField {...params} label="Product / BOM" />}
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                size="small"
                label="KIT Serial Number"
                value={kitNumber}
                onChange={(e) => setKitNumber(e.target.value)}
              />
            </Grid>
            <Grid item xs={12} sm={3}>
              <StandardDateInput
                fullWidth
                size="small"
                label="Installed On"
                value={completedOn}
                onChange={(val) => setCompletedOn(val)}
              />
            </Grid>

            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                size="small"
                label="Invoice Number"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                size="small"
                label="Retro Fitment Centre"
                value={retroFitmentCentre}
                onChange={(e) => setRetroFitmentCentre(e.target.value)}
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                size="small"
                label="Odometer Reading"
                value={odometerReading}
                onChange={(e) => setOdometerReading(e.target.value)}
              />
            </Grid>

            <Grid item xs={12}>
              <TextField
                fullWidth
                size="small"
                label="Notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </Grid>
          </Grid>

          {/* Component Details */}
          <Box sx={{ mt: 3 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
              <Typography variant="subtitle2" fontWeight={700}>
                Installed Component Details ({compRows.length})
              </Typography>
              <Button
                size="small"
                startIcon={<Plus size={14} />}
                onClick={() => setCompRows((prev) => [...prev, emptyComponentRow()])}
              >
                Add Component
              </Button>
            </Stack>

            {compRows.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                Select a Product / BOM above to load component rows or click &quot;Add Component&quot;.
              </Typography>
            ) : (
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Part Number</TableCell>
                    <TableCell>Component Name</TableCell>
                    <TableCell>Serial Number</TableCell>
                    <TableCell sx={{ width: 80 }}>Qty</TableCell>
                    <TableCell sx={{ width: 80 }}>UoM</TableCell>
                    <TableCell sx={{ width: 48 }} />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {compRows.map((row, idx) => (
                    <TableRow key={idx}>
                      <TableCell>
                        <TextField
                          size="small"
                          fullWidth
                          value={row.part_number}
                          onChange={(e) =>
                            setCompRows((prev) =>
                              prev.map((r, rIdx) => (rIdx === idx ? { ...r, part_number: e.target.value } : r)),
                            )
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <TextField
                          size="small"
                          fullWidth
                          value={row.product_name}
                          onChange={(e) =>
                            setCompRows((prev) =>
                              prev.map((r, rIdx) => (rIdx === idx ? { ...r, product_name: e.target.value } : r)),
                            )
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <TextField
                          size="small"
                          fullWidth
                          value={row.serial_number}
                          onChange={(e) =>
                            setCompRows((prev) =>
                              prev.map((r, rIdx) => (rIdx === idx ? { ...r, serial_number: e.target.value } : r)),
                            )
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <TextField
                          size="small"
                          type="number"
                          value={row.quantity}
                          onChange={(e) =>
                            setCompRows((prev) =>
                              prev.map((r, rIdx) => (rIdx === idx ? { ...r, quantity: e.target.value } : r)),
                            )
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <TextField
                          size="small"
                          value={row.uom}
                          onChange={(e) =>
                            setCompRows((prev) =>
                              prev.map((r, rIdx) => (rIdx === idx ? { ...r, uom: e.target.value } : r)),
                            )
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <IconButton
                          size="small"
                          color="error"
                          onClick={() => setCompRows((prev) => prev.filter((_, rIdx) => rIdx !== idx))}
                        >
                          <Trash2 size={15} />
                        </IconButton>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={isCreating || isUpdating}
            onClick={handleSave}
          >
            {editing ? 'Save Changes' : 'Save Vehicle'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
