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
  Grid,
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
import { Edit2, Plus, Tag, Trash2 } from 'lucide-react';
import {
  type KitInstallationStage,
  useCreateInstallationStageMutation,
  useDeleteInstallationStageMutation,
  useListInstallationStagesQuery,
  useUpdateInstallationStageMutation,
} from '@/api/kitInstallationApi';
import Pipeline from '@/components/ui/Pipeline';
import { useToast } from '@/components/ui/ToastHost';

const PRESET_COLORS = [
  { name: 'Blue', hex: '#2563EB' },
  { name: 'Emerald', hex: '#059669' },
  { name: 'Cyan', hex: '#0891B2' },
  { name: 'Purple', hex: '#7C3AED' },
  { name: 'Amber', hex: '#D97706' },
  { name: 'Rose', hex: '#E11D48' },
  { name: 'Sky', hex: '#0284C7' },
  { name: 'Orange', hex: '#EA580C' },
];

function extractErrorMessage(err: any, fallback: string): string {
  const detail = err?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg;
  return err?.message || fallback;
}

export function KitInstallationStagesPanel() {
  const { showToast } = useToast();
  const { data: stages = [], isLoading } = useListInstallationStagesQuery();
  const [createStage, { isLoading: isCreating }] = useCreateInstallationStageMutation();
  const [updateStage, { isLoading: isUpdating }] = useUpdateInstallationStageMutation();
  const [deleteStage] = useDeleteInstallationStageMutation();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<KitInstallationStage | null>(null);
  const [keyVal, setKeyVal] = useState('');
  const [label, setLabel] = useState('');
  const [orderIndex, setOrderIndex] = useState('0');
  const [color, setColor] = useState('#2563EB');
  const [enabled, setEnabled] = useState(true);
  const [isCompleted, setIsCompleted] = useState(false);

  const openCreate = () => {
    setEditing(null);
    setKeyVal('');
    setLabel('');
    setOrderIndex(String(stages.length));
    setColor(PRESET_COLORS[stages.length % PRESET_COLORS.length].hex);
    setEnabled(true);
    setIsCompleted(false);
    setDialogOpen(true);
  };

  const openEdit = (st: KitInstallationStage) => {
    setEditing(st);
    setKeyVal(st.key);
    setLabel(st.label);
    setOrderIndex(String(st.order_index));
    setColor(st.color || '#2563EB');
    setEnabled(st.enabled);
    setIsCompleted(st.is_completed);
    setDialogOpen(true);
  };

  const handleLabelChange = (nextLabel: string) => {
    setLabel(nextLabel);
    if (!editing && !keyVal.trim()) {
      const slug = nextLabel
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
      setKeyVal(slug);
    }
  };

  const handleSave = async () => {
    if (!label.trim()) {
      showToast('Status Label is required.', 'error');
      return;
    }
    const cleanedKey = keyVal.trim().toLowerCase();
    if (!editing && !/^[a-z0-9_-]+$/.test(cleanedKey)) {
      showToast('Key must use lowercase letters, numbers, _ or -.', 'error');
      return;
    }
    const orderNum = Number(orderIndex);
    if (!Number.isInteger(orderNum) || orderNum < 0) {
      showToast('Order must be a non-negative integer.', 'error');
      return;
    }

    try {
      if (editing) {
        await updateStage({
          id: editing.id,
          body: {
            label: label.trim(),
            color: color || null,
            order_index: orderNum,
            enabled,
            is_completed: isCompleted,
          },
        }).unwrap();
        showToast('Status pill updated.', 'success');
      } else {
        await createStage({
          key: cleanedKey,
          label: label.trim(),
          color: color || null,
          order_index: orderNum,
          enabled,
          is_completed: isCompleted,
        }).unwrap();
        showToast('Status pill created.', 'success');
      }
      setDialogOpen(false);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to save status pill'), 'error');
    }
  };

  const handleToggleEnabled = async (st: KitInstallationStage) => {
    try {
      await updateStage({ id: st.id, body: { enabled: !st.enabled } }).unwrap();
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to update status'), 'error');
    }
  };

  const handleDelete = async (st: KitInstallationStage) => {
    try {
      await deleteStage(st.id).unwrap();
      showToast(`Deleted status "${st.label}".`, 'success');
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to delete status'), 'error');
    }
  };

  const enabledPreviewStages = stages
    .filter((s) => s.enabled)
    .map((s) => ({
      key: s.key,
      status: 'LEAD' as const,
      label: s.label,
      count: s.count,
      tip: `${s.label} (${s.count})`,
      color: s.color || undefined,
    }));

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
            Installation Status Pills
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Configure CRM-style status pills shown at the top of KIT Installation and in the Installation form.
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<Plus size={16} />} onClick={openCreate}>
          Add Status Pill
        </Button>
      </Stack>

      {enabledPreviewStages.length > 0 && (
        <Paper variant="outlined" sx={{ mb: 2.5, bgcolor: '#FAFAFA', borderRadius: 2 }}>
          <Typography
            variant="caption"
            sx={{ px: 2, pt: 1.25, display: 'block', fontWeight: 700, color: 'text.secondary' }}
          >
            LIVE STATUS PILLS PREVIEW
          </Typography>
          <Pipeline stages={enabledPreviewStages} />
        </Paper>
      )}

      {!isLoading && stages.length === 0 ? (
        <Card
          variant="outlined"
          sx={{
            p: 6,
            textAlign: 'center',
            borderStyle: 'dashed',
            bgcolor: 'background.default',
          }}
        >
          <Tag size={40} style={{ opacity: 0.45, margin: '0 auto 12px' }} />
          <Typography variant="h6" gutterBottom>
            No status pills configured yet
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
            Add status pills (e.g. Scheduled, In Progress, QC Pending, Completed) to display CRM-style pipeline pills in KIT Installation.
          </Typography>
          <Button variant="contained" startIcon={<Plus size={16} />} onClick={openCreate}>
            Add Status Pill
          </Button>
        </Card>
      ) : (
        <TableContainer component={Paper} variant="outlined">
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Order</TableCell>
                <TableCell>Key</TableCell>
                <TableCell>Label</TableCell>
                <TableCell>Color</TableCell>
                <TableCell align="center">Count</TableCell>
                <TableCell align="center">Mandatory Serials Check</TableCell>
                <TableCell align="center">Enabled</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {stages.map((st) => (
                <TableRow key={st.id} hover>
                  <TableCell>{st.order_index}</TableCell>
                  <TableCell sx={{ fontFamily: 'monospace', fontWeight: 600 }}>{st.key}</TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      label={st.label}
                      sx={{
                        bgcolor: st.color ? `${st.color}18` : undefined,
                        color: st.color || undefined,
                        borderColor: st.color ? `${st.color}55` : undefined,
                        fontWeight: 700,
                      }}
                      variant="outlined"
                    />
                  </TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Box
                        sx={{
                          width: 16,
                          height: 16,
                          borderRadius: '4px',
                          bgcolor: st.color || '#2563EB',
                          border: '1px solid rgba(0,0,0,0.12)',
                        }}
                      />
                      <Typography variant="caption" color="text.secondary">
                        {st.color || 'Auto'}
                      </Typography>
                    </Stack>
                  </TableCell>
                  <TableCell align="center">{st.count}</TableCell>
                  <TableCell align="center">
                    <Chip
                      size="small"
                      color={st.is_completed ? 'warning' : 'default'}
                      label={st.is_completed ? 'Enforced' : 'No'}
                    />
                  </TableCell>
                  <TableCell align="center">
                    <Switch
                      size="small"
                      checked={st.enabled}
                      onChange={() => handleToggleEnabled(st)}
                    />
                  </TableCell>
                  <TableCell align="right">
                    <Tooltip title="Edit Status Pill">
                      <IconButton size="small" onClick={() => openEdit(st)}>
                        <Edit2 size={16} />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Delete Status Pill">
                      <IconButton size="small" color="error" onClick={() => handleDelete(st)}>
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
        <DialogTitle>{editing ? `Edit Status Pill: ${editing.label}` : 'Add Status Pill'}</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2} sx={{ mt: 0.5 }}>
            <TextField
              fullWidth
              size="small"
              label="Label *"
              value={label}
              onChange={(e) => handleLabelChange(e.target.value)}
              placeholder="e.g. Scheduled"
            />
            <TextField
              fullWidth
              size="small"
              label="Key *"
              value={keyVal}
              disabled={Boolean(editing)}
              onChange={(e) => setKeyVal(e.target.value.toLowerCase())}
              placeholder="e.g. scheduled"
              helperText="Lowercase letters, numbers, _ or -"
            />
            <Grid container spacing={2}>
              <Grid item xs={6}>
                <TextField
                  fullWidth
                  size="small"
                  type="number"
                  label="Order Index"
                  value={orderIndex}
                  onChange={(e) => setOrderIndex(e.target.value)}
                />
              </Grid>
              <Grid item xs={6}>
                <TextField
                  fullWidth
                  size="small"
                  label="Color Hex"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                />
              </Grid>
            </Grid>

            <Stack direction="row" spacing={1} flexWrap="wrap">
              {PRESET_COLORS.map((c) => (
                <Tooltip key={c.hex} title={c.name}>
                  <Box
                    onClick={() => setColor(c.hex)}
                    sx={{
                      width: 24,
                      height: 24,
                      borderRadius: '6px',
                      bgcolor: c.hex,
                      cursor: 'pointer',
                      border: color === c.hex ? '2px solid #0F172A' : '1px solid rgba(0,0,0,0.15)',
                    }}
                  />
                </Tooltip>
              ))}
            </Stack>

            <FormControlLabel
              control={
                <Switch
                  color="warning"
                  checked={isCompleted}
                  onChange={(e) => setIsCompleted(e.target.checked)}
                />
              }
              label="Enforce Mandatory Serial Numbers (Completed stage)"
            />
            <FormControlLabel
              control={<Switch checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />}
              label="Enabled"
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            onClick={handleSave}
            disabled={isCreating || isUpdating}
          >
            {editing ? 'Save Changes' : 'Add Status Pill'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
