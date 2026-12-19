import { useMemo, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Grid,
  IconButton,
  InputAdornment,
  MenuItem,
  Paper,
  Stack,
  Switch,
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
  ArrowLeft,
  Copy,
  Edit2,
  FileSpreadsheet,
  Layers,
  Package,
  Plus,
  Search,
  Settings2,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  type KitBomLine,
  type KitBomTemplate,
  type KitProduct,
  useCreateKitBomMutation,
  useCreateKitProductMutation,
  useDeleteKitBomMutation,
  useDeleteKitProductMutation,
  useImportKitBomsMutation,
  useImportKitProductsMutation,
  useListKitBomsQuery,
  useListKitProductsQuery,
  useUpdateKitBomMutation,
  useUpdateKitProductMutation,
} from '@/api/kitInstallationApi';
import { useListItemsQuery, useListUnitsQuery } from '@/api/inventoryApi';
import type { InvItem } from '@/types/inventory';
import UniversalImportModal, { type ERPFieldOption } from '@/components/ui/UniversalImportModal';
import { useToast } from '@/components/ui/ToastHost';

interface EditableBomLine {
  key: string;
  product_id: number | null;
  part_number: string;
  product_name: string;
  serial_number: string;
  quantity: string;
  uom: string;
  is_serial_mandatory: boolean;
}

const makeEmptyLine = (defaultUom = ''): EditableBomLine => ({
  key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  product_id: null,
  part_number: '',
  product_name: '',
  serial_number: '',
  quantity: '1',
  uom: defaultUom,
  is_serial_mandatory: false,
});

const BOM_IMPORT_FIELDS: ERPFieldOption[] = [
  { key: 'part_number', label: 'Part Number', required: true },
  { key: 'product_name', label: 'Product Name', required: true },
  { key: 'serial_number', label: 'Serial Number', required: false },
  { key: 'quantity', label: 'Quantity', required: true },
  { key: 'uom', label: 'UoM', required: true },
  { key: 'is_serial_mandatory', label: 'Mandatory Serial Number', required: false },
  { key: 'bom_code', label: 'BOM Code (optional for multi-BOM)', required: false },
  { key: 'bom_name', label: 'BOM Name (optional for multi-BOM)', required: false },
];

const PRODUCT_IMPORT_FIELDS: ERPFieldOption[] = [
  { key: 'part_number', label: 'Part Number', required: true },
  { key: 'name', label: 'Product Name', required: true },
  { key: 'serial_number', label: 'Serial Number', required: false },
  { key: 'uom', label: 'UoM', required: true },
  { key: 'is_serial_mandatory', label: 'Mandatory Serial Number', required: false },
  { key: 'description', label: 'Description', required: false },
];

function extractErrorMessage(err: any, fallback: string): string {
  const detail = err?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg;
  return err?.message || fallback;
}

export function KitInstallationConfigView() {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<number>(0);

  // Queries
  const [bomSearch, setBomSearch] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const { data: boms = [], isLoading: bomsLoading } = useListKitBomsQuery(
    bomSearch.trim() ? { search: bomSearch.trim() } : undefined,
  );
  const { data: products = [], isLoading: productsLoading } = useListKitProductsQuery(
    productSearch.trim() ? { search: productSearch.trim() } : undefined,
  );
  const { data: allProducts = [] } = useListKitProductsQuery();
  const { data: invUnits = [] } = useListUnitsQuery();
  const { data: invItems = [] } = useListItemsQuery({ is_active: true });

  // Mutations
  const [createBom, { isLoading: isCreatingBom }] = useCreateKitBomMutation();
  const [updateBom, { isLoading: isUpdatingBom }] = useUpdateKitBomMutation();
  const [deleteBom] = useDeleteKitBomMutation();
  const [importBoms] = useImportKitBomsMutation();

  const [createProduct, { isLoading: isCreatingProduct }] = useCreateKitProductMutation();
  const [updateProduct, { isLoading: isUpdatingProduct }] = useUpdateKitProductMutation();
  const [deleteProduct] = useDeleteKitProductMutation();
  const [importProducts] = useImportKitProductsMutation();

  // UoM options strictly from Settings -> Masters -> Units of Measure (Name only)
  const uomOptions = useMemo(() => {
    const names = invUnits
      .filter((u) => u.is_active && u.name && u.name.trim())
      .map((u) => u.name.trim());
    return Array.from(new Set(names));
  }, [invUnits]);

  const invUnitMap = useMemo(() => {
    const map = new Map<number, string>();
    invUnits.forEach((u) => {
      if (u.name && u.name.trim()) {
        map.set(u.id, u.name.trim());
      }
    });
    return map;
  }, [invUnits]);

  // -------------------------------------------------------------------------
  // BOM Template Dialog State
  // -------------------------------------------------------------------------
  const [bomDialogOpen, setBomDialogOpen] = useState(false);
  const [editingBom, setEditingBom] = useState<KitBomTemplate | null>(null);
  const [bomCode, setBomCode] = useState('');
  const [bomName, setBomName] = useState('');
  const [bomUom, setBomUom] = useState('KIT');
  const [bomVersion, setBomVersion] = useState('1.0');
  const [bomDescription, setBomDescription] = useState('');
  const [bomIsActive, setBomIsActive] = useState(true);
  const [bomLines, setBomLines] = useState<EditableBomLine[]>([makeEmptyLine()]);

  const openCreateBomDialog = () => {
    const defaultUom = uomOptions[0] || '';
    setEditingBom(null);
    setBomCode('');
    setBomName('');
    setBomUom(defaultUom);
    setBomVersion('1.0');
    setBomDescription('');
    setBomIsActive(true);
    setBomLines([makeEmptyLine(defaultUom)]);
    setBomDialogOpen(true);
  };

  const openEditBomDialog = (bom: KitBomTemplate) => {
    setEditingBom(bom);
    setBomCode(bom.bom_code);
    setBomName(bom.name);
    setBomUom(bom.uom);
    setBomVersion(bom.version);
    setBomDescription(bom.description || '');
    setBomIsActive(bom.is_active);
    setBomLines(
      bom.lines.length > 0
        ? bom.lines.map((ln) => ({
            key: `${ln.id || Math.random()}`,
            product_id: ln.product_id ?? null,
            part_number: ln.part_number,
            product_name: ln.product_name,
            serial_number: ln.serial_number || '',
            quantity: String(ln.quantity),
            uom: ln.uom,
            is_serial_mandatory: ln.is_serial_mandatory,
          }))
        : [makeEmptyLine(uomOptions[0] || '')],
    );
    setBomDialogOpen(true);
  };

  const handleDuplicateBom = (bom: KitBomTemplate) => {
    setEditingBom(null);
    setBomCode(`${bom.bom_code}-COPY`);
    setBomName(`${bom.name} (Copy)`);
    setBomUom(bom.uom);
    setBomVersion(bom.version);
    setBomDescription(bom.description || '');
    setBomIsActive(true);
    setBomLines(
      bom.lines.length > 0
        ? bom.lines.map((ln, idx) => ({
            key: `dup-${idx}-${Date.now()}`,
            product_id: ln.product_id ?? null,
            part_number: ln.part_number,
            product_name: ln.product_name,
            serial_number: ln.serial_number || '',
            quantity: String(ln.quantity),
            uom: ln.uom,
            is_serial_mandatory: ln.is_serial_mandatory,
          }))
        : [makeEmptyLine()],
    );
    setBomDialogOpen(true);
  };

  const handleBomLineChange = (
    key: string,
    field: keyof EditableBomLine,
    value: string | boolean | number | null,
  ) => {
    setBomLines((prev) =>
      prev.map((row) => (row.key === key ? { ...row, [field]: value } : row)),
    );
  };

  const handleSelectProductForLine = (key: string, product: KitProduct | null) => {
    if (!product) {
      handleBomLineChange(key, 'product_id', null);
      return;
    }
    setBomLines((prev) =>
      prev.map((row) =>
        row.key === key
          ? {
              ...row,
              product_id: product.id,
              part_number: product.part_number,
              product_name: product.name,
              serial_number: product.serial_number || row.serial_number,
              uom: product.uom || row.uom,
              is_serial_mandatory: product.is_serial_mandatory,
            }
          : row,
      ),
    );
  };

  const handleSaveBom = async () => {
    if (!bomCode.trim() || !bomName.trim()) {
      showToast('BOM Code and BOM Name are required.', 'error');
      return;
    }
    const validLines: Omit<KitBomLine, 'id' | 'bom_id'>[] = [];
    for (let i = 0; i < bomLines.length; i += 1) {
      const ln = bomLines[i];
      if (!ln.part_number.trim() && !ln.product_name.trim()) continue;
      if (!ln.part_number.trim() || !ln.product_name.trim()) {
        showToast(`Line ${i + 1}: Part Number and Product Name are required.`, 'error');
        return;
      }
      const qty = Number(ln.quantity);
      if (!Number.isFinite(qty) || qty <= 0) {
        showToast(`Line ${i + 1}: Quantity must be greater than 0.`, 'error');
        return;
      }
      if (!ln.uom.trim()) {
        showToast(`Line ${i + 1}: UoM is required (select from Settings -> Masters -> Units of Measure).`, 'error');
        return;
      }
      validLines.push({
        product_id: ln.product_id,
        part_number: ln.part_number.trim(),
        product_name: ln.product_name.trim(),
        serial_number: ln.serial_number.trim() || null,
        quantity: qty,
        uom: ln.uom.trim(),
        is_serial_mandatory: ln.is_serial_mandatory,
        sort_order: i,
      });
    }

    if (!bomUom.trim()) {
      showToast('BOM UoM is required (select from Settings -> Masters -> Units of Measure).', 'error');
      return;
    }

    const payload = {
      bom_code: bomCode.trim(),
      name: bomName.trim(),
      uom: bomUom.trim(),
      version: bomVersion.trim() || '1.0',
      description: bomDescription.trim() || null,
      is_active: bomIsActive,
      lines: validLines,
    };

    try {
      if (editingBom) {
        await updateBom({ id: editingBom.id, body: payload }).unwrap();
        showToast('BOM template updated.', 'success');
      } else {
        await createBom(payload).unwrap();
        showToast('BOM template created.', 'success');
      }
      setBomDialogOpen(false);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to save BOM template'), 'error');
    }
  };

  const handleDeleteBom = async (bom: KitBomTemplate) => {
    try {
      await deleteBom(bom.id).unwrap();
      showToast(`Deleted BOM template "${bom.name}".`, 'success');
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to delete BOM template'), 'error');
    }
  };

  // -------------------------------------------------------------------------
  // BOM Import State (Setup Dialog -> UniversalImportModal)
  // -------------------------------------------------------------------------
  const [bomImportSetupOpen, setBomImportSetupOpen] = useState(false);
  const [bomImportModalOpen, setBomImportModalOpen] = useState(false);
  const [importBomCode, setImportBomCode] = useState('');
  const [importBomName, setImportBomName] = useState('');
  const [importBomUom, setImportBomUom] = useState('KIT');
  const [importAutoCreateProducts, setImportAutoCreateProducts] = useState(true);
  const [importReplaceLines, setImportReplaceLines] = useState(false);

  const handleStartBomImport = () => {
    setImportBomCode('');
    setImportBomName('');
    setImportBomUom(uomOptions[0] || '');
    setImportAutoCreateProducts(true);
    setImportReplaceLines(false);
    setBomImportSetupOpen(true);
  };

  const handleBomImportSubmit = async (mappedRows: Record<string, string>[]) => {
    try {
      const res = await importBoms({
        bom_code: importBomCode.trim() || undefined,
        bom_name: importBomName.trim() || undefined,
        bom_uom: importBomUom.trim() || undefined,
        auto_create_products: importAutoCreateProducts,
        replace_existing_lines: importReplaceLines,
        rows: mappedRows,
      }).unwrap();

      return res.lines_imported;
    } catch (err) {
      throw new Error(extractErrorMessage(err, 'Failed to import BOM'));
    }
  };

  // -------------------------------------------------------------------------
  // Product Dialog State
  // -------------------------------------------------------------------------
  const [productDialogOpen, setProductDialogOpen] = useState(false);
  const [productImportOpen, setProductImportOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<KitProduct | null>(null);
  const [prodPartNumber, setProdPartNumber] = useState('');
  const [prodName, setProdName] = useState('');
  const [prodSerialNumber, setProdSerialNumber] = useState('');
  const [prodUom, setProdUom] = useState('PCS');
  const [prodSerialMandatory, setProdSerialMandatory] = useState(false);
  const [prodDescription, setProdDescription] = useState('');
  const [prodInvItemId, setProdInvItemId] = useState<number | null>(null);
  const [prodIsActive, setProdIsActive] = useState(true);

  const openCreateProductDialog = () => {
    setEditingProduct(null);
    setProdPartNumber('');
    setProdName('');
    setProdSerialNumber('');
    setProdUom(uomOptions[0] || '');
    setProdSerialMandatory(false);
    setProdDescription('');
    setProdInvItemId(null);
    setProdIsActive(true);
    setProductDialogOpen(true);
  };

  const openEditProductDialog = (p: KitProduct) => {
    setEditingProduct(p);
    setProdPartNumber(p.part_number);
    setProdName(p.name);
    setProdSerialNumber(p.serial_number || '');
    setProdUom(p.uom);
    setProdSerialMandatory(p.is_serial_mandatory);
    setProdDescription(p.description || '');
    setProdInvItemId(p.inv_item_id ?? null);
    setProdIsActive(p.is_active);
    setProductDialogOpen(true);
  };

  const handlePickInventoryItem = (item: InvItem | null) => {
    if (!item) {
      setProdInvItemId(null);
      return;
    }
    setProdInvItemId(item.id);
    if (!prodPartNumber.trim()) {
      setProdPartNumber(item.sku || item.internal_reference || '');
    }
    if (!prodName.trim()) {
      setProdName(item.name);
    }
    if (item.unit_id && invUnitMap.has(item.unit_id)) {
      setProdUom(invUnitMap.get(item.unit_id) || prodUom);
    }
    if (item.tracking_mode === 'BY_SERIAL') {
      setProdSerialMandatory(true);
    }
  };

  const handleSaveProduct = async () => {
    if (!prodPartNumber.trim() || !prodName.trim()) {
      showToast('Part Number and Product Name are required.', 'error');
      return;
    }
    if (!prodUom.trim()) {
      showToast('UoM is required (select from Settings -> Masters -> Units of Measure).', 'error');
      return;
    }
    const payload = {
      part_number: prodPartNumber.trim(),
      name: prodName.trim(),
      serial_number: prodSerialNumber.trim() || null,
      uom: prodUom.trim(),
      is_serial_mandatory: prodSerialMandatory,
      description: prodDescription.trim() || null,
      inv_item_id: prodInvItemId,
      is_active: prodIsActive,
    };

    try {
      if (editingProduct) {
        await updateProduct({ id: editingProduct.id, body: payload }).unwrap();
        showToast('Product updated.', 'success');
      } else {
        await createProduct(payload).unwrap();
        showToast('Product created.', 'success');
      }
      setProductDialogOpen(false);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to save product'), 'error');
    }
  };

  const handleToggleProductSerialMandatory = async (p: KitProduct) => {
    try {
      await updateProduct({
        id: p.id,
        body: { is_serial_mandatory: !p.is_serial_mandatory },
      }).unwrap();
      showToast(
        `${p.part_number}: Mandatory Serial Number ${!p.is_serial_mandatory ? 'enabled' : 'disabled'}.`,
        'success',
      );
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to update product'), 'error');
    }
  };

  const handleDeleteProduct = async (p: KitProduct) => {
    try {
      await deleteProduct(p.id).unwrap();
      showToast(`Deleted product "${p.name}".`, 'success');
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to delete product'), 'error');
    }
  };

  const handleProductImportSubmit = async (mappedRows: Record<string, string>[]) => {
    try {
      const res = await importProducts({
        rows: mappedRows,
        duplicate_mode: 'UPDATE',
      }).unwrap();
      return res.created_count + res.updated_count;
    } catch (err) {
      throw new Error(extractErrorMessage(err, 'Failed to import Products'));
    }
  };

  const selectedInvItem = useMemo(
    () => invItems.find((i) => i.id === prodInvItemId) || null,
    [invItems, prodInvItemId],
  );

  if (bomDialogOpen) {
    return (
      <Box sx={{ width: '100%' }}>
        {/* Full-Width BOM Editor Top Bar */}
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
              onClick={() => setBomDialogOpen(false)}
            >
              Back to BOM Templates
            </Button>
            <Box>
              <Typography variant="h5" fontWeight={700}>
                {editingBom ? `Edit BOM Template: ${editingBom.bom_code}` : 'Create BOM Template'}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Configure BOM header details and component lines with mandatory serial number rules.
              </Typography>
            </Box>
          </Stack>

          <Stack direction="row" spacing={1.5}>
            <Button variant="outlined" onClick={() => setBomDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="contained"
              onClick={handleSaveBom}
              disabled={isCreatingBom || isUpdatingBom}
            >
              {editingBom ? 'Save Changes' : 'Create BOM Template'}
            </Button>
          </Stack>
        </Stack>

        {/* BOM Header Card */}
        <Paper sx={{ p: 2.5, mb: 2.5, width: '100%' }}>
          <Grid container spacing={2}>
            <Grid item xs={12} sm={3}>
              <TextField
                fullWidth
                size="small"
                label="BOM Code *"
                value={bomCode}
                onChange={(e) => setBomCode(e.target.value)}
                placeholder="e.g. BOM-EV-001"
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                size="small"
                label="BOM Name *"
                value={bomName}
                onChange={(e) => setBomName(e.target.value)}
                placeholder="e.g. 3W Retrofit Kit v1"
              />
            </Grid>
            <Grid item xs={6} sm={2}>
              <TextField
                select
                fullWidth
                size="small"
                label="UoM *"
                value={uomOptions.includes(bomUom) ? bomUom : ''}
                onChange={(e) => setBomUom(e.target.value)}
              >
                {uomOptions.map((u) => (
                  <MenuItem key={u} value={u}>
                    {u}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={6} sm={1.5}>
              <TextField
                fullWidth
                size="small"
                label="Version"
                value={bomVersion}
                onChange={(e) => setBomVersion(e.target.value)}
              />
            </Grid>
            <Grid item xs={12} sm={1.5} sx={{ display: 'flex', alignItems: 'center' }}>
              <FormControlLabel
                control={
                  <Switch checked={bomIsActive} onChange={(e) => setBomIsActive(e.target.checked)} />
                }
                label="Active"
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                fullWidth
                size="small"
                label="Description"
                value={bomDescription}
                onChange={(e) => setBomDescription(e.target.value)}
              />
            </Grid>
          </Grid>
        </Paper>

        {/* Full-Width BOM Components Table */}
        <Paper sx={{ p: 2.5, width: '100%' }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
            <Typography variant="subtitle1" fontWeight={600}>
              BOM Components ({bomLines.length})
            </Typography>
            <Button
              size="small"
              variant="outlined"
              startIcon={<Plus size={15} />}
              onClick={() => setBomLines((prev) => [...prev, makeEmptyLine(uomOptions[0] || '')])}
            >
              Add Component
            </Button>
          </Stack>

          <TableContainer className="table-scroll-wrap" component={Paper} variant="outlined">
            <Table size="small" sx={{ width: '100%' }}>
              <TableHead>
                <TableRow>
                  <TableCell sx={{ minWidth: 220 }}>Part Number *</TableCell>
                  <TableCell sx={{ minWidth: 260 }}>Product Name *</TableCell>
                  <TableCell sx={{ minWidth: 180 }}>Serial Number</TableCell>
                  <TableCell sx={{ width: 120 }}>Quantity *</TableCell>
                  <TableCell sx={{ width: 150 }}>UoM *</TableCell>
                  <TableCell align="center" sx={{ width: 180 }}>
                    Mandatory Serial Number
                  </TableCell>
                  <TableCell align="right" sx={{ width: 60 }} />
                </TableRow>
              </TableHead>
              <TableBody>
                {bomLines.map((ln) => (
                  <TableRow key={ln.key}>
                    <TableCell>
                      <Autocomplete
                        freeSolo
                        size="small"
                        options={allProducts}
                        getOptionLabel={(opt) =>
                          typeof opt === 'string' ? opt : `${opt.part_number} — ${opt.name}`
                        }
                        inputValue={ln.part_number}
                        onInputChange={(_, val, reason) => {
                          if (reason === 'input') {
                            handleBomLineChange(ln.key, 'part_number', val);
                          }
                        }}
                        onChange={(_, val) => {
                          if (typeof val === 'string') {
                            handleBomLineChange(ln.key, 'part_number', val);
                          } else {
                            handleSelectProductForLine(ln.key, val);
                          }
                        }}
                        renderInput={(params) => (
                          <TextField {...params} placeholder="Pick or enter part #" />
                        )}
                      />
                    </TableCell>
                    <TableCell>
                      <TextField
                        fullWidth
                        size="small"
                        value={ln.product_name}
                        onChange={(e) =>
                          handleBomLineChange(ln.key, 'product_name', e.target.value)
                        }
                        placeholder="Product Name"
                      />
                    </TableCell>
                    <TableCell>
                      <TextField
                        fullWidth
                        size="small"
                        value={ln.serial_number}
                        onChange={(e) =>
                          handleBomLineChange(ln.key, 'serial_number', e.target.value)
                        }
                        placeholder="Optional / prefix"
                      />
                    </TableCell>
                    <TableCell>
                      <TextField
                        fullWidth
                        size="small"
                        type="number"
                        inputProps={{ min: 0.001, step: 'any' }}
                        value={ln.quantity}
                        onChange={(e) => handleBomLineChange(ln.key, 'quantity', e.target.value)}
                      />
                    </TableCell>
                    <TableCell>
                      <TextField
                        select
                        fullWidth
                        size="small"
                        value={uomOptions.includes(ln.uom) ? ln.uom : ''}
                        onChange={(e) => handleBomLineChange(ln.key, 'uom', e.target.value)}
                      >
                        {uomOptions.map((u) => (
                          <MenuItem key={u} value={u}>
                            {u}
                          </MenuItem>
                        ))}
                      </TextField>
                    </TableCell>
                    <TableCell align="center">
                      <Stack direction="row" spacing={0.5} justifyContent="center" alignItems="center">
                        <Switch
                          size="small"
                          color="warning"
                          checked={ln.is_serial_mandatory}
                          onChange={(e) =>
                            handleBomLineChange(ln.key, 'is_serial_mandatory', e.target.checked)
                          }
                        />
                        {ln.is_serial_mandatory && (
                          <Tooltip title="Serial number is mandatory during installation">
                            <ShieldAlert size={15} color="#ed6c02" />
                          </Tooltip>
                        )}
                      </Stack>
                    </TableCell>
                    <TableCell align="right">
                      <IconButton
                        size="small"
                        color="error"
                        disabled={bomLines.length === 1}
                        onClick={() =>
                          setBomLines((prev) => prev.filter((r) => r.key !== ln.key))
                        }
                      >
                        <Trash2 size={15} />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
      </Box>
    );
  }

  return (
    <Box sx={{ width: '100%' }}>
      {/* Header */}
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
            <Settings2 size={22} />
          </Box>
          <Box>
            <Typography variant="h5" fontWeight={700}>
              KIT Installation Configuration
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Configure BOM templates, link inventory products, and mark components with mandatory serial numbers.
            </Typography>
          </Box>
        </Stack>

        <Stack direction="row" spacing={1.5}>
          {activeTab === 0 ? (
            <>
              <Button
                variant="outlined"
                startIcon={<Upload size={16} />}
                onClick={handleStartBomImport}
              >
                Import BOM
              </Button>
              <Button
                variant="contained"
                startIcon={<Plus size={16} />}
                onClick={openCreateBomDialog}
              >
                Create BOM Template
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="outlined"
                startIcon={<Upload size={16} />}
                onClick={() => setProductImportOpen(true)}
              >
                Import Products
              </Button>
              <Button
                variant="contained"
                startIcon={<Plus size={16} />}
                onClick={openCreateProductDialog}
              >
                Add Product
              </Button>
            </>
          )}
        </Stack>
      </Stack>

      {/* Tabs */}
      <Paper sx={{ mb: 3 }}>
        <Tabs
          value={activeTab}
          onChange={(_, v) => setActiveTab(v)}
          sx={{ borderBottom: 1, borderColor: 'divider', px: 2 }}
        >
          <Tab
            icon={<Layers size={16} />}
            iconPosition="start"
            label={`BOM Templates (${boms.length})`}
          />
          <Tab
            icon={<Package size={16} />}
            iconPosition="start"
            label={`Products (${products.length})`}
          />
        </Tabs>

        {/* Tab 0: BOM Templates */}
        {activeTab === 0 && (
          <Box sx={{ p: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
              <TextField
                size="small"
                placeholder="Search BOM code or name..."
                value={bomSearch}
                onChange={(e) => setBomSearch(e.target.value)}
                sx={{ width: 320 }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <Search size={16} />
                    </InputAdornment>
                  ),
                }}
              />
            </Stack>

            {!bomsLoading && boms.length === 0 ? (
              <Card
                variant="outlined"
                sx={{
                  p: 6,
                  textAlign: 'center',
                  borderStyle: 'dashed',
                  bgcolor: 'background.default',
                }}
              >
                <FileSpreadsheet size={40} style={{ opacity: 0.45, margin: '0 auto 12px' }} />
                <Typography variant="h6" gutterBottom>
                  No BOM templates configured yet
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
                  Create a BOM template manually or import one from Excel / CSV with Part Number, Product Name, Serial Number, Quantity, UoM, and Mandatory Serial Number.
                </Typography>
                <Stack direction="row" spacing={1.5} justifyContent="center">
                  <Button
                    variant="outlined"
                    startIcon={<Upload size={16} />}
                    onClick={handleStartBomImport}
                  >
                    Import BOM
                  </Button>
                  <Button
                    variant="contained"
                    startIcon={<Plus size={16} />}
                    onClick={openCreateBomDialog}
                  >
                    Create BOM Template
                  </Button>
                </Stack>
              </Card>
            ) : (
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>BOM Code</TableCell>
                      <TableCell>BOM Name</TableCell>
                      <TableCell>Version</TableCell>
                      <TableCell>UoM</TableCell>
                      <TableCell align="center">Components</TableCell>
                      <TableCell align="center">Mandatory Serials</TableCell>
                      <TableCell>Status</TableCell>
                      <TableCell align="right">Actions</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {boms.map((bom) => (
                      <TableRow key={bom.id} hover>
                        <TableCell sx={{ fontWeight: 600 }}>{bom.bom_code}</TableCell>
                        <TableCell>
                          <Typography variant="body2" fontWeight={500}>
                            {bom.name}
                          </Typography>
                          {bom.description && (
                            <Typography variant="caption" color="text.secondary">
                              {bom.description}
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell>{bom.version}</TableCell>
                        <TableCell>{bom.uom}</TableCell>
                        <TableCell align="center">
                          <Chip size="small" label={bom.line_count} variant="outlined" />
                        </TableCell>
                        <TableCell align="center">
                          <Chip
                            size="small"
                            color={bom.mandatory_serial_count > 0 ? 'warning' : 'default'}
                            label={`${bom.mandatory_serial_count} required`}
                          />
                        </TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            color={bom.is_active ? 'success' : 'default'}
                            label={bom.is_active ? 'Active' : 'Inactive'}
                          />
                        </TableCell>
                        <TableCell align="right">
                          <Tooltip title="Edit BOM">
                            <IconButton size="small" onClick={() => openEditBomDialog(bom)}>
                              <Edit2 size={16} />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Duplicate BOM">
                            <IconButton size="small" onClick={() => handleDuplicateBom(bom)}>
                              <Copy size={16} />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Delete BOM">
                            <IconButton
                              size="small"
                              color="error"
                              onClick={() => handleDeleteBom(bom)}
                            >
                              <Trash2 size={16} />
                            </IconButton>
                          </Tooltip>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Box>
        )}

        {/* Tab 1: Products */}
        {activeTab === 1 && (
          <Box sx={{ p: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
              <TextField
                size="small"
                placeholder="Search part number, product name, or serial..."
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                sx={{ width: 340 }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <Search size={16} />
                    </InputAdornment>
                  ),
                }}
              />
            </Stack>

            {!productsLoading && products.length === 0 ? (
              <Card
                variant="outlined"
                sx={{
                  p: 6,
                  textAlign: 'center',
                  borderStyle: 'dashed',
                  bgcolor: 'background.default',
                }}
              >
                <Package size={40} style={{ opacity: 0.45, margin: '0 auto 12px' }} />
                <Typography variant="h6" gutterBottom>
                  No kit products created yet
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
                  Create products or link them from Inventory to reuse across BOM templates.
                </Typography>
                <Stack direction="row" spacing={1.5} justifyContent="center">
                  <Button
                    variant="outlined"
                    startIcon={<Upload size={16} />}
                    onClick={() => setProductImportOpen(true)}
                  >
                    Import Products
                  </Button>
                  <Button
                    variant="contained"
                    startIcon={<Plus size={16} />}
                    onClick={openCreateProductDialog}
                  >
                    Add Product
                  </Button>
                </Stack>
              </Card>
            ) : (
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Part Number</TableCell>
                      <TableCell>Product Name</TableCell>
                      <TableCell>Serial Number</TableCell>
                      <TableCell>UoM</TableCell>
                      <TableCell>Inventory Link</TableCell>
                      <TableCell align="center">Mandatory Serial Number</TableCell>
                      <TableCell>Status</TableCell>
                      <TableCell align="right">Actions</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {products.map((p) => (
                      <TableRow key={p.id} hover>
                        <TableCell sx={{ fontWeight: 600 }}>{p.part_number}</TableCell>
                        <TableCell>{p.name}</TableCell>
                        <TableCell>{p.serial_number || '—'}</TableCell>
                        <TableCell>{p.uom}</TableCell>
                        <TableCell>
                          {p.inv_item_sku ? (
                            <Chip
                              size="small"
                              variant="outlined"
                              color="info"
                              label={`${p.inv_item_sku} · ${p.inv_item_name}`}
                            />
                          ) : (
                            <Typography variant="caption" color="text.secondary">
                              Standalone
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell align="center">
                          <Switch
                            size="small"
                            checked={p.is_serial_mandatory}
                            onChange={() => handleToggleProductSerialMandatory(p)}
                            color="warning"
                          />
                        </TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            color={p.is_active ? 'success' : 'default'}
                            label={p.is_active ? 'Active' : 'Inactive'}
                          />
                        </TableCell>
                        <TableCell align="right">
                          <Tooltip title="Edit Product">
                            <IconButton size="small" onClick={() => openEditProductDialog(p)}>
                              <Edit2 size={16} />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Delete Product">
                            <IconButton
                              size="small"
                              color="error"
                              onClick={() => handleDeleteProduct(p)}
                            >
                              <Trash2 size={16} />
                            </IconButton>
                          </Tooltip>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Box>
        )}
      </Paper>

      {/* =================================================================== */}
      {/* BOM Import Pre-Config Dialog                                         */}
      {/* =================================================================== */}
      <Dialog
        open={bomImportSetupOpen}
        onClose={() => setBomImportSetupOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>Import BOM Template</DialogTitle>
        <DialogContent dividers>
          <Alert severity="info" sx={{ mb: 2 }}>
            Provide a default BOM Code & Name below (or map <strong>BOM Code</strong> / <strong>BOM Name</strong> columns in your Excel/CSV to import multiple BOMs at once).
          </Alert>
          <Grid container spacing={2}>
            <Grid item xs={12} sm={5}>
              <TextField
                fullWidth
                size="small"
                label="Default BOM Code"
                value={importBomCode}
                onChange={(e) => setImportBomCode(e.target.value)}
                placeholder="e.g. BOM-EV-001"
              />
            </Grid>
            <Grid item xs={12} sm={5}>
              <TextField
                fullWidth
                size="small"
                label="Default BOM Name"
                value={importBomName}
                onChange={(e) => setImportBomName(e.target.value)}
                placeholder="e.g. Retrofit Kit v1"
              />
            </Grid>
            <Grid item xs={12} sm={2}>
              <TextField
                select
                fullWidth
                size="small"
                label="UoM *"
                value={uomOptions.includes(importBomUom) ? importBomUom : ''}
                onChange={(e) => setImportBomUom(e.target.value)}
              >
                {uomOptions.map((u) => (
                  <MenuItem key={u} value={u}>
                    {u}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={12}>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={importAutoCreateProducts}
                    onChange={(e) => setImportAutoCreateProducts(e.target.checked)}
                  />
                }
                label="Automatically add new Part Numbers to the Products catalog"
              />
              <FormControlLabel
                control={
                  <Checkbox
                    checked={importReplaceLines}
                    onChange={(e) => setImportReplaceLines(e.target.checked)}
                  />
                }
                label="Replace existing lines if BOM Code already exists"
              />
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setBomImportSetupOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            onClick={() => {
              setBomImportSetupOpen(false);
              setBomImportModalOpen(true);
            }}
          >
            Continue to File Upload
          </Button>
        </DialogActions>
      </Dialog>

      <UniversalImportModal
        open={bomImportModalOpen}
        onClose={() => setBomImportModalOpen(false)}
        title="Import BOM Components (Excel / CSV)"
        entityName="BOM Lines"
        erpFields={BOM_IMPORT_FIELDS}
        onImport={handleBomImportSubmit}
        showDuplicateOptions={false}
      />

      {/* =================================================================== */}
      {/* Product Create / Edit Dialog                                         */}
      {/* =================================================================== */}
      <Dialog
        open={productDialogOpen}
        onClose={() => setProductDialogOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>
          {editingProduct ? `Edit Product: ${editingProduct.part_number}` : 'Add Kit Product'}
        </DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2} sx={{ mt: 0.5 }}>
            <Autocomplete
              size="small"
              options={invItems}
              value={selectedInvItem}
              getOptionLabel={(opt) => `${opt.sku} — ${opt.name}`}
              onChange={(_, val) => handlePickInventoryItem(val)}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Link with Inventory Product (optional)"
                  placeholder="Search Inventory items by SKU or name..."
                  helperText="Pick an Inventory item to link and auto-fill Part Number, Name, and UoM."
                />
              )}
            />

            <Grid container spacing={2}>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  size="small"
                  label="Part Number *"
                  value={prodPartNumber}
                  onChange={(e) => setProdPartNumber(e.target.value)}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  size="small"
                  label="Product Name *"
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  size="small"
                  label="Serial Number"
                  value={prodSerialNumber}
                  onChange={(e) => setProdSerialNumber(e.target.value)}
                  placeholder="Optional default/reference"
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  select
                  fullWidth
                  size="small"
                  label="UoM *"
                  value={uomOptions.includes(prodUom) ? prodUom : ''}
                  onChange={(e) => setProdUom(e.target.value)}
                >
                  {uomOptions.map((u) => (
                    <MenuItem key={u} value={u}>
                      {u}
                    </MenuItem>
                  ))}
                </TextField>
              </Grid>
            </Grid>

            <TextField
              fullWidth
              size="small"
              multiline
              minRows={2}
              label="Description"
              value={prodDescription}
              onChange={(e) => setProdDescription(e.target.value)}
            />

            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <FormControlLabel
                control={
                  <Switch
                    color="warning"
                    checked={prodSerialMandatory}
                    onChange={(e) => setProdSerialMandatory(e.target.checked)}
                  />
                }
                label="Mandatory Serial Number"
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={prodIsActive}
                    onChange={(e) => setProdIsActive(e.target.checked)}
                  />
                }
                label="Active"
              />
            </Stack>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setProductDialogOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            onClick={handleSaveProduct}
            disabled={isCreatingProduct || isUpdatingProduct}
          >
            {editingProduct ? 'Save Changes' : 'Add Product'}
          </Button>
        </DialogActions>
      </Dialog>

      <UniversalImportModal
        open={productImportOpen}
        onClose={() => setProductImportOpen(false)}
        title="Import Kit Products (Excel / CSV)"
        entityName="Products"
        erpFields={PRODUCT_IMPORT_FIELDS}
        onImport={handleProductImportSubmit}
        showDuplicateOptions={false}
      />
    </Box>
  );
}
