import { useState } from 'react';
import {
  Box,
  Button,
  Card,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  Paper,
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
import { Car, Edit2, Plus, Trash2 } from 'lucide-react';
import {
  type KitVehicleModel,
  useCreateKitVehicleModelMutation,
  useDeleteKitVehicleModelMutation,
  useListKitVehicleModelsQuery,
  useUpdateKitVehicleModelMutation,
} from '@/api/kitInstallationApi';
import { useToast } from '@/components/ui/ToastHost';

function extractErrorMessage(err: any, fallback: string): string {
  const detail = err?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg;
  return err?.message || fallback;
}

export function KitVehicleModelsPanel() {
  const { showToast } = useToast();
  const { data: models = [], isLoading } = useListKitVehicleModelsQuery();
  const [createModel, { isLoading: isCreating }] = useCreateKitVehicleModelMutation();
  const [updateModel, { isLoading: isUpdating }] = useUpdateKitVehicleModelMutation();
  const [deleteModel] = useDeleteKitVehicleModelMutation();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<KitVehicleModel | null>(null);
  const [name, setName] = useState('');
  const [make, setMake] = useState('');
  const [isActive, setIsActive] = useState(true);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setMake('');
    setIsActive(true);
    setDialogOpen(true);
  };

  const openEdit = (m: KitVehicleModel) => {
    setEditing(m);
    setName(m.name);
    setMake(m.make || '');
    setIsActive(m.is_active);
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      showToast('Vehicle Model name is required.', 'error');
      return;
    }
    try {
      if (editing) {
        await updateModel({
          id: editing.id,
          body: { name: name.trim(), make: make.trim() || null, is_active: isActive },
        }).unwrap();
        showToast('Vehicle model updated.', 'success');
      } else {
        await createModel({
          name: name.trim(),
          make: make.trim() || null,
          is_active: isActive,
        }).unwrap();
        showToast('Vehicle model added.', 'success');
      }
      setDialogOpen(false);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to save vehicle model'), 'error');
    }
  };

  const handleToggleActive = async (m: KitVehicleModel) => {
    try {
      await updateModel({ id: m.id, body: { is_active: !m.is_active } }).unwrap();
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to update vehicle model'), 'error');
    }
  };

  const handleDelete = async (m: KitVehicleModel) => {
    try {
      await deleteModel(m.id).unwrap();
      showToast(`Deleted "${m.name}".`, 'success');
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to delete vehicle model'), 'error');
    }
  };

  return (
    <Box sx={{ width: '100%' }}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'flex-start', sm: 'center' }}
        spacing={2}
        sx={{ mb: 2 }}
      >
        <Box>
          <Typography variant="subtitle1" fontWeight={700}>
            Vehicle Models
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Configure vehicle models available in the New Installation form dropdown.
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<Plus size={16} />} onClick={openCreate}>
          Add Vehicle Model
        </Button>
      </Stack>

      {!isLoading && models.length === 0 ? (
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
            No vehicle models configured yet
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
            Add vehicle models (e.g. Piaggio Ape, Bajaj RE, Mahindra Alfa) to pick them during kit installation.
          </Typography>
          <Button variant="contained" startIcon={<Plus size={16} />} onClick={openCreate}>
            Add Vehicle Model
          </Button>
        </Card>
      ) : (
        <TableContainer component={Paper} variant="outlined">
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Vehicle Model</TableCell>
                <TableCell>Make / OEM</TableCell>
                <TableCell align="center">Status</TableCell>
                <TableCell align="center">Active</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {models.map((m) => (
                <TableRow key={m.id} hover>
                  <TableCell sx={{ fontWeight: 600 }}>{m.name}</TableCell>
                  <TableCell>{m.make || '—'}</TableCell>
                  <TableCell align="center">
                    <Chip
                      size="small"
                      color={m.is_active ? 'success' : 'default'}
                      label={m.is_active ? 'Active' : 'Inactive'}
                    />
                  </TableCell>
                  <TableCell align="center">
                    <Switch
                      size="small"
                      checked={m.is_active}
                      onChange={() => handleToggleActive(m)}
                    />
                  </TableCell>
                  <TableCell align="right">
                    <Tooltip title="Edit Vehicle Model">
                      <IconButton size="small" onClick={() => openEdit(m)}>
                        <Edit2 size={16} />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Delete Vehicle Model">
                      <IconButton size="small" color="error" onClick={() => handleDelete(m)}>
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

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>
          {editing ? `Edit Vehicle Model: ${editing.name}` : 'Add Vehicle Model'}
        </DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2} sx={{ mt: 0.5 }}>
            <TextField
              fullWidth
              size="small"
              label="Vehicle Model *"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Piaggio Ape Xtra"
            />
            <TextField
              fullWidth
              size="small"
              label="Make / OEM"
              value={make}
              onChange={(e) => setMake(e.target.value)}
              placeholder="e.g. Piaggio"
            />
            <FormControlLabel
              control={<Switch checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />}
              label="Active"
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleSave} disabled={isCreating || isUpdating}>
            {editing ? 'Save Changes' : 'Add Vehicle Model'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
