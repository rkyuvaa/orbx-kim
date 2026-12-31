import { useState } from 'react';
import {
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Paper,
  TextField,
} from '@mui/material';

import EmptyState from '@/components/ui/EmptyState';
import { ErrorState, PageLoader } from '@/components/ui/PageState';
import { useToast } from '@/components/ui/ToastHost';

export type MasterField = {
  key: string;
  label: string;
  type?: string;
  options?: { value: number | string; label: string }[];
};

interface InventoryMasterPanelProps {
  title: string;
  singularTitle?: string;
  query: any;
  create: any;
  update: any;
  fields: MasterField[];
  columns: string[];
  row: (item: any) => (string | number)[];
}

export default function InventoryMasterPanel({
  title,
  singularTitle,
  query,
  create,
  update,
  fields,
  columns,
  row,
}: InventoryMasterPanelProps) {
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<any>({});

  const data: any[] = query.data ?? [];
  const itemLabel = singularTitle || title.replace(/s$/, '');

  const save = async () => {
    try {
      const body: any = { ...form };
      if ('rate' in body) body.rate = Number(body.rate);
      if ('min_amount' in body) body.min_amount = Number(body.min_amount || 0);
      if ('max_amount' in body) {
        body.max_amount = body.max_amount === '' || body.max_amount == null ? null : Number(body.max_amount);
      }
      if ('approver_role_id' in body) {
        body.approver_role_id = body.approver_role_id ? Number(body.approver_role_id) : null;
      }
      if ('auto_approve' in body) body.auto_approve = Boolean(body.auto_approve);
      if ('store_id' in body) body.store_id = Number(body.store_id);
      if ('location_id' in body) body.location_id = Number(body.location_id);
      if ('code' in body && !String(body.code || '').trim()) {
        const base =
          String(body.name || title || 'ITEM')
            .toUpperCase()
            .replace(/[^A-Z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 30) || 'ITEM';
        body.code = `${base}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      }
      if (editing) {
        await update[0]({ id: editing.id, body }).unwrap();
        showToast(`${title} updated.`, 'success');
      } else {
        await create[0](body).unwrap();
        showToast(`${title} saved.`, 'success');
      }
      setOpen(false);
      setEditing(null);
      setForm({});
    } catch (e: any) {
      showToast(errorMessage(e), 'error');
    }
  };

  const toggleActive = async (d: any) => {
    try {
      await update[0]({ id: d.id, body: { is_active: !d.is_active } }).unwrap();
      showToast(`${d.name || title} ${d.is_active ? 'deactivated' : 'activated'}.`, 'success');
    } catch (e: any) {
      showToast(errorMessage(e), 'error');
    }
  };

  const openAdd = () => {
    setEditing(null);
    setForm({});
    setOpen(true);
  };

  const openEdit = (d: any) => {
    setEditing(d);
    const initial: any = {};
    fields.forEach((f) => {
      initial[f.key] = d[f.key] ?? (f.type === 'checkbox' ? false : '');
    });
    setForm(initial);
    setOpen(true);
  };

  return (
    <Paper variant="outlined" sx={{ borderColor: '#E4EBE1', borderRadius: 2 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '12px 16px',
          borderBottom: '1px solid #E4EBE1',
        }}
      >
        <span style={{ fontSize: 13.5, fontWeight: 700, color: '#7A8B80', textTransform: 'uppercase', letterSpacing: 0.6 }}>
          {title}
        </span>
        <Button size="small" variant="contained" onClick={openAdd}>
          Add
        </Button>
      </div>
      {query.isLoading ? (
        <PageLoader />
      ) : query.isError ? (
        <ErrorState onRetry={query.refetch} />
      ) : data.length === 0 ? (
        <EmptyState title={`No ${title.toLowerCase()} yet`} hint={`Add your first ${itemLabel.toLowerCase()}.`} />
      ) : (
        <Box sx={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: '#F7FAF6' }}>
                {columns.map((c) => (
                  <th key={c} style={{ textAlign: 'left', padding: '10px 16px', fontSize: 12.5, color: '#7A8B80', textTransform: 'uppercase' }}>
                    {c}
                  </th>
                ))}
                <th style={{ textAlign: 'left', padding: '10px 16px', fontSize: 12.5, color: '#7A8B80', textTransform: 'uppercase' }}>
                  Status
                </th>
                <th style={{ textAlign: 'right', padding: '10px 16px', fontSize: 12.5, color: '#7A8B80', textTransform: 'uppercase' }}>
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.id} style={{ borderTop: '1px solid #F0F4EE', opacity: d.is_active === false ? 0.55 : 1 }}>
                  {row(d).map((c, i) => (
                    <td key={i} style={{ padding: '10px 16px', fontSize: 14 }}>
                      {c}
                    </td>
                  ))}
                  <td style={{ padding: '10px 16px', fontSize: 13.5 }}>
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: 10,
                        fontWeight: 700,
                        background: d.is_active === false ? '#FDECEC' : '#E7F7EF',
                        color: d.is_active === false ? '#B42318' : '#067647',
                      }}
                    >
                      {d.is_active === false ? 'Inactive' : 'Active'}
                    </span>
                  </td>
                  <td style={{ padding: '10px 16px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <Button size="small" onClick={() => openEdit(d)}>
                      Edit
                    </Button>
                    <Button size="small" color={d.is_active === false ? 'success' : 'warning'} onClick={() => toggleActive(d)}>
                      {d.is_active === false ? 'Activate' : 'Deactivate'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Box>
      )}

      <Dialog open={open} onClose={() => { setOpen(false); setEditing(null); }} fullWidth maxWidth="xs">
        <DialogTitle>
          {editing ? 'Edit' : 'Add'} {itemLabel}
        </DialogTitle>
        <DialogContent dividers>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
            {fields.map((f) =>
              f.type === 'checkbox' ? (
                <FormControlLabel
                  key={f.key}
                  control={
                    <Checkbox
                      checked={Boolean(form[f.key])}
                      onChange={(e) => setForm({ ...form, [f.key]: e.target.checked })}
                    />
                  }
                  label={f.label}
                />
              ) : f.options ? (
                <TextField
                  key={f.key}
                  select
                  label={f.label}
                  value={form[f.key] ?? ''}
                  onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                >
                  {f.options.map((opt) => (
                    <MenuItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </MenuItem>
                  ))}
                </TextField>
              ) : (
                <TextField
                  key={f.key}
                  label={f.label}
                  type={f.type || 'text'}
                  value={form[f.key] ?? ''}
                  onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                />
              )
            )}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="contained" disabled={create[1].isLoading || update[1].isLoading} onClick={save}>
            Save
          </Button>
        </DialogActions>
      </Dialog>
    </Paper>
  );
}

function errorMessage(e: any): string {
  const detail = e?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((d: any) => (d && typeof d === 'object' ? d.msg || JSON.stringify(d) : String(d)))
      .join(', ');
  }
  return 'Failed to save.';
}
