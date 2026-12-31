import { useState } from 'react';
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Paper,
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
import { Pencil, Plus, Trash2 } from 'lucide-react';

import EmptyState from '@/components/ui/EmptyState';
import { useToast } from '@/components/ui/ToastHost';
import {
  useCreateVSServiceMutation,
  useDeleteVSServiceMutation,
  useGetVSServicesQuery,
  useUpdateVSServiceMutation,
} from '@/api/vehicleServiceApi';
import type { VSServiceCatalogItem } from '@/types/vehicleService';

export default function VSServicesConfigPanel() {
  const { showToast } = useToast();
  const { data: services = [], isLoading } = useGetVSServicesQuery();
  const [createService, { isLoading: isCreating }] = useCreateVSServiceMutation();
  const [updateService, { isLoading: isUpdating }] = useUpdateVSServiceMutation();
  const [deleteService, { isLoading: isDeleting }] = useDeleteVSServiceMutation();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<VSServiceCatalogItem | null>(null);
  const [name, setName] = useState('');
  const [rate, setRate] = useState<string>('0');
  const [taxPct, setTaxPct] = useState<string>('0');
  const [deleteTarget, setDeleteTarget] = useState<VSServiceCatalogItem | null>(null);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setRate('0');
    setTaxPct('0');
    setDialogOpen(true);
  };

  const openEdit = (svc: VSServiceCatalogItem) => {
    setEditing(svc);
    setName(svc.name);
    setRate(String(svc.rate));
    setTaxPct(String(svc.tax_pct));
    setDialogOpen(true);
  };

  const handleSave = async () => {
    const cleanName = name.trim();
    if (!cleanName) {
      showToast('Service name is required.', 'error');
      return;
    }
    const parsedRate = Number(rate) || 0;
    const parsedTax = Number(taxPct) || 0;
    if (parsedRate < 0 || parsedTax < 0 || parsedTax > 100) {
      showToast('Enter valid Rate (>= 0) and Tax % (0 - 100).', 'error');
      return;
    }
    try {
      if (editing) {
        await updateService({
          id: editing.id,
          body: { name: cleanName, rate: parsedRate, tax_pct: parsedTax },
        }).unwrap();
        showToast('Service updated.', 'success');
      } else {
        await createService({
          name: cleanName,
          rate: parsedRate,
          tax_pct: parsedTax,
          is_active: true,
        }).unwrap();
        showToast('Service added.', 'success');
      }
      setDialogOpen(false);
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to save service.', 'error');
    }
  };

  const handleToggleActive = async (svc: VSServiceCatalogItem) => {
    try {
      await updateService({
        id: svc.id,
        body: { is_active: !svc.is_active },
      }).unwrap();
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to update status.', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteService(deleteTarget.id).unwrap();
      showToast('Service deleted.', 'success');
      setDeleteTarget(null);
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to delete service.', 'error');
    }
  };

  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
        <Box>
          <Typography variant="subtitle1" fontWeight={800}>
            Service Charges &amp; Dropdown Options
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Configure Services with default Rate and Tax % for Work Order billing.
          </Typography>
        </Box>
        <Button
          variant="contained"
          size="small"
          startIcon={<Plus size={15} />}
          onClick={openCreate}
          sx={{ textTransform: 'none', fontWeight: 700, bgcolor: '#023020', '&:hover': { bgcolor: '#034530' } }}
        >
          Add Service
        </Button>
      </Box>

      <Paper variant="outlined" sx={{ borderRadius: 2, overflow: 'hidden' }}>
        {isLoading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 5 }}>
            <CircularProgress size={26} />
          </Box>
        ) : services.length === 0 ? (
          <EmptyState
            title="No services configured"
            hint="Click 'Add Service' to configure Service names, Rates, and Tax %."
          />
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow sx={{ bgcolor: '#F8FAF8' }}>
                  <TableCell sx={{ fontWeight: 700 }}>Service</TableCell>
                  <TableCell sx={{ fontWeight: 700 }} align="right">Rate (₹)</TableCell>
                  <TableCell sx={{ fontWeight: 700 }} align="right">Tax (%)</TableCell>
                  <TableCell sx={{ fontWeight: 700 }} align="center">Active</TableCell>
                  <TableCell sx={{ fontWeight: 700 }} align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {services.map((svc) => (
                  <TableRow key={svc.id} hover>
                    <TableCell sx={{ fontWeight: 600 }}>{svc.name}</TableCell>
                    <TableCell align="right">₹{Number(svc.rate).toLocaleString('en-IN')}</TableCell>
                    <TableCell align="right">
                      <Chip label={`${svc.tax_pct}%`} size="small" variant="outlined" sx={{ height: 22, fontSize: 12.5 }} />
                    </TableCell>
                    <TableCell align="center">
                      <Switch
                        size="small"
                        checked={svc.is_active}
                        onChange={() => void handleToggleActive(svc)}
                      />
                    </TableCell>
                    <TableCell align="right">
                      <Tooltip title="Edit">
                        <IconButton size="small" onClick={() => openEdit(svc)}>
                          <Pencil size={15} />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Delete">
                        <IconButton size="small" color="error" onClick={() => setDeleteTarget(svc)}>
                          <Trash2 size={15} />
                        </IconButton>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>{editing ? 'Edit Service' : 'Add Service'}</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '12px !important' }}>
          <TextField
            label="Service Name"
            size="small"
            fullWidth
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. General Inspection"
          />
          <TextField
            label="Rate (₹)"
            size="small"
            type="number"
            fullWidth
            value={rate}
            onChange={(e) => setRate(e.target.value)}
            inputProps={{ min: 0, step: 'any' }}
          />
          <TextField
            label="Tax (%)"
            size="small"
            type="number"
            fullWidth
            value={taxPct}
            onChange={(e) => setTaxPct(e.target.value)}
            inputProps={{ min: 0, max: 100, step: 'any' }}
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button size="small" onClick={() => setDialogOpen(false)} sx={{ textTransform: 'none' }}>
            Cancel
          </Button>
          <Button
            size="small"
            variant="contained"
            onClick={() => void handleSave()}
            disabled={isCreating || isUpdating}
            sx={{ textTransform: 'none', fontWeight: 700, bgcolor: '#023020' }}
          >
            {isCreating || isUpdating ? 'Saving...' : 'Save'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>Delete Service?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            Delete &ldquo;{deleteTarget?.name}&rdquo; from Services configuration?
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button size="small" onClick={() => setDeleteTarget(null)} sx={{ textTransform: 'none' }}>
            Cancel
          </Button>
          <Button
            size="small"
            variant="contained"
            color="error"
            onClick={() => void handleDelete()}
            disabled={isDeleting}
            sx={{ textTransform: 'none', fontWeight: 700 }}
          >
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
