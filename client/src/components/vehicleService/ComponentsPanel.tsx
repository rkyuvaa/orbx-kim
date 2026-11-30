import { useMemo, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  MenuItem,
  Paper,
  TextField,
  Typography,
} from '@mui/material';
import { Package, Plus, Trash2 } from 'lucide-react';

import EmptyState from '@/components/ui/EmptyState';
import { useToast } from '@/components/ui/ToastHost';
import {
  useCreateIssueMutation,
  useListItemsQuery,
  useListIssuesQuery,
  useSubmitIssueMutation,
} from '@/api/inventoryApi';
import type { InvIssue } from '@/types/inventory';

const money = (v: number) => `₹${v.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

type DraftLine = { item_id: number | ''; qty: number };

export default function ComponentsPanel({ complaintId }: { complaintId: number }) {
  const { showToast } = useToast();
  const { data: issues = [], isLoading } = useListIssuesQuery({ complaint_id: complaintId });
  const { data: items = [] } = useListItemsQuery({ is_active: true });
  const [createIssue] = useCreateIssueMutation();
  const [submitIssue] = useSubmitIssueMutation();

  const itemMap = useMemo(
    () => Object.fromEntries(items.map((i) => [i.id, i])),
    [items],
  );

  const [drafts, setDrafts] = useState<DraftLine[]>([{ item_id: '', qty: 1 }]);
  const [saving, setSaving] = useState(false);

  const draftTotal = drafts.reduce((sum, d) => {
    const price = d.item_id ? Number(itemMap[d.item_id as number]?.purchase_price ?? 0) : 0;
    return sum + price * Number(d.qty || 0);
  }, 0);

  const addDraft = () => setDrafts((prev) => [...prev, { item_id: '', qty: 1 }]);
  const updateDraft = (idx: number, patch: Partial<DraftLine>) =>
    setDrafts((prev) => prev.map((d, i) => (i === idx ? { ...d, ...patch } : d)));
  const removeDraft = (idx: number) =>
    setDrafts((prev) => (prev.length === 1 ? prev : prev.filter((_, i) => i !== idx)));

  const indent = async () => {
    const valid = drafts.filter((d) => d.item_id !== '' && Number(d.qty) > 0);
    if (valid.length === 0) {
      showToast('Add at least one component.', 'error');
      return;
    }
    setSaving(true);
    try {
      const created = await createIssue({
        complaint_id: complaintId,
        issue_date: new Date().toISOString().slice(0, 10),
        lines: valid.map((d) => {
          const item = itemMap[d.item_id as number];
          return {
            item_id: Number(d.item_id),
            qty: Number(d.qty),
            unit_cost: Number(item?.purchase_price ?? 0),
            batch_no: '',
            serial_no: '',
          };
        }),
      }).unwrap();
      await submitIssue(created.id).unwrap();
      showToast('Indent sent to inventory.', 'success');
      setDrafts([{ item_id: '', qty: 1 }]);
    } catch (e: any) {
      showToast(e?.data?.detail || 'Failed to indent components.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) return null;

  const activeIssues = issues.filter((i) => i.status !== 'CANCELLED');

  return (
    <Paper variant="outlined" sx={{ p: 2, borderRadius: 2, border: '1px solid #E4EBE1' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Package size={16} color="#023020" />
          <Typography variant="subtitle2" fontWeight={800} color="#023020">
            COMPONENTS
          </Typography>
        </Box>
        <Typography variant="caption" color="text.secondary">
          Indent total: {money(draftTotal)}
        </Typography>
      </Box>

      {activeIssues.length === 0 ? (
        <EmptyState
          title="No component requests yet"
          hint="Add components below and indent them to inventory."
        />
      ) : (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mb: 2 }}>
          {activeIssues.map((issue) => (
            <IssueBlock key={issue.id} issue={issue} itemMap={itemMap} />
          ))}
        </Box>
      )}

      <Box sx={{ borderTop: '1px solid #EEF2F0', pt: 2 }}>
        <Typography variant="caption" fontWeight={700} color="text.secondary" display="block" gutterBottom>
          ADD COMPONENTS
        </Typography>
        {drafts.map((d, idx) => {
          const price = d.item_id ? Number(itemMap[d.item_id as number]?.purchase_price ?? 0) : 0;
          return (
            <Box key={idx} sx={{ display: 'grid', gridTemplateColumns: '3fr 1fr 1.2fr 1.2fr auto', gap: 1.5, alignItems: 'center', mb: 1.5 }}>
              <TextField
                select
                size="small"
                label="Component"
                value={d.item_id}
                onChange={(e) => updateDraft(idx, { item_id: e.target.value === '' ? '' : Number(e.target.value) })}
              >
                <MenuItem value="">Select component</MenuItem>
                {items.map((i) => (
                  <MenuItem key={i.id} value={i.id}>
                    {i.name} ({i.sku})
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                size="small"
                label="Qty"
                type="number"
                value={d.qty}
                onChange={(e) => updateDraft(idx, { qty: Number(e.target.value) })}
              />
              <TextField size="small" label="Unit Cost" value={money(price)} disabled />
              <TextField size="small" label="Line Total" value={money(price * Number(d.qty || 0))} disabled />
              <Button size="small" color="error" onClick={() => removeDraft(idx)}>
                <Trash2 size={15} />
              </Button>
            </Box>
          );
        })}
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 1 }}>
          <Button size="small" startIcon={<Plus size={14} />} onClick={addDraft}>
            Add Line
          </Button>
          <Button
            variant="contained"
            disabled={saving}
            onClick={indent}
            sx={{ textTransform: 'none', fontWeight: 700, bgcolor: '#023020' }}
          >
            {saving ? 'Sending...' : 'Indent to Inventory'}
          </Button>
        </Box>
      </Box>
    </Paper>
  );
}

function IssueBlock({
  issue,
  itemMap,
}: {
  issue: InvIssue;
  itemMap: Record<number, { name: string; sku: string }>;
}) {
  const total = issue.lines.reduce((s, l) => s + Number(l.unit_cost) * Number(l.qty), 0);
  return (
    <Box sx={{ border: '1px solid #EEF2F0', borderRadius: 2, p: 1.5 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
        <Typography variant="subtitle2" fontWeight={700}>
          {issue.issue_number}
        </Typography>
        <Chip
          size="small"
          label={issue.status.replace('_', ' ')}
          sx={{
            height: 20,
            fontSize: 11,
            fontWeight: 700,
            bgcolor:
              issue.status === 'APPROVED' ? '#E7F7EF' : issue.status === 'PENDING_APPROVAL' ? '#FEF3E7' : '#EEF2F0',
            color:
              issue.status === 'APPROVED' ? '#067647' : issue.status === 'PENDING_APPROVAL' ? '#B54708' : '#667085',
          }}
        />
      </Box>
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
        {issue.lines.map((l) => (
          <Box key={l.id} sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Typography variant="body2" sx={{ fontSize: 12.5 }}>
              {itemMap[l.item_id]?.name ?? l.item_id}
              <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 1 }}>
                × {l.qty}
              </Typography>
            </Typography>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              {l.is_done && (
                <Chip size="small" label="Done" sx={{ height: 16, fontSize: 10, bgcolor: '#E7F7EF', color: '#067647' }} />
              )}
              <Typography variant="body2" sx={{ fontSize: 12.5, fontWeight: 600 }}>
                {money(Number(l.unit_cost) * Number(l.qty))}
              </Typography>
            </Box>
          </Box>
        ))}
      </Box>
      <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 1 }}>
        <Typography variant="caption" fontWeight={700}>
          Total: {money(total)}
        </Typography>
      </Box>
    </Box>
  );
}