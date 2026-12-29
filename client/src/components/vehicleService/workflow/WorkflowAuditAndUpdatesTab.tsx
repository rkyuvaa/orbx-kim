import React, { useState } from 'react';
import { Box, Button, Chip, Grid, Paper, TextField, Typography } from '@mui/material';
import { AppDropdown } from '@/components/ui/AppDropdown';
import EmptyState from '@/components/ui/EmptyState';
import { useToast } from '@/components/ui/ToastHost';
import { formatDateTime } from '@/utils/format';
import StandardDateInput from '@/components/common/StandardDateInput';
import { useAcknowledgeVSSLAAlertMutation, useLogVSCustomerUpdateMutation } from '@/api/vsWorkflowApi';
import type { VSWorkflowCase } from '@/types/vsWorkflow';

export default function WorkflowAuditAndUpdatesTab({ wf }: { wf: VSWorkflowCase }) {
  const { showToast } = useToast();
  const [logUpdate, { isLoading }] = useLogVSCustomerUpdateMutation();
  const [ackAlert] = useAcknowledgeVSSLAAlertMutation();

  const [channel, setChannel] = useState<'PHONE' | 'EMAIL' | 'IN_PERSON' | 'PORTAL'>('PHONE');
  const [text, setText] = useState('');
  const [nextDue, setNextDue] = useState('');

  const handleLog = async () => {
    if (!text.trim()) return;
    try {
      await logUpdate({
        complaintId: wf.complaint_id,
        body: {
          channel,
          update_text: text.trim(),
          next_update_due_at: nextDue ? new Date(nextDue).toISOString() : undefined,
        },
      }).unwrap();
      setText('');
      setNextDue('');
      showToast('Customer update logged.', 'success');
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to log update.', 'error');
    }
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {/* Customer Update Logger */}
      <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
        <Typography variant="subtitle2" fontWeight={800} color="#023020" sx={{ mb: 1.5 }}>
          Log Customer Update
        </Typography>
        <Grid container spacing={1.5}>
          <Grid item xs={12} sm={3}>
            <AppDropdown
              label="Channel"
              value={channel}
              options={[
                { value: 'PHONE', label: 'Phone Call' },
                { value: 'EMAIL', label: 'Email' },
                { value: 'IN_PERSON', label: 'In Person' },
                { value: 'PORTAL', label: 'Customer Portal' },
              ]}
              onChange={(v) => setChannel(v as any)}
            />
          </Grid>
          <Grid item xs={12} sm={5}>
            <TextField label="Update Summary *" size="small" fullWidth value={text} onChange={(e) => setText(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={4}>
            <StandardDateInput label="Next Update Due" showTime size="small" fullWidth value={nextDue} onChange={(val) => setNextDue(val)} />
          </Grid>
        </Grid>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 1 }}>
          <Button variant="contained" size="small" onClick={handleLog} disabled={isLoading || !text.trim()} sx={{ textTransform: 'none', bgcolor: '#023020' }}>
            Record Customer Update
          </Button>
        </Box>
      </Paper>

      {/* SLA Alerts */}
      {wf.sla_alerts.length > 0 && (
        <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
          <Typography variant="subtitle2" fontWeight={800} color="error" sx={{ mb: 1 }}>
            SLA Alerts
          </Typography>
          {wf.sla_alerts.map((al) => (
            <Box key={al.id} sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', py: 0.75, borderBottom: '1px solid #F1F5F9' }}>
              <Typography variant="body2">
                <Chip size="small" label={al.level} color={al.level === 'BREACHED' || al.level === 'DOWNTIME_48H' ? 'error' : 'warning'} sx={{ mr: 1 }} />
                {al.message} ({formatDateTime(al.triggered_at)})
              </Typography>
              {!al.acknowledged_at && (
                <Button size="small" onClick={() => ackAlert({ alertId: al.id, complaintId: wf.complaint_id })} sx={{ textTransform: 'none' }}>
                  Acknowledge
                </Button>
              )}
            </Box>
          ))}
        </Paper>
      )}

      {/* Customer Update History */}
      <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
        <Typography variant="subtitle2" fontWeight={800} color="#023020" sx={{ mb: 1 }}>
          Customer Update History ({wf.customer_updates.length})
        </Typography>
        {wf.customer_updates.length === 0 ? (
          <EmptyState title="No customer updates logged yet" />
        ) : (
          wf.customer_updates.map((u) => (
            <Box key={u.id} sx={{ py: 0.75, borderBottom: '1px solid #F1F5F9' }}>
              <Typography variant="body2">{u.update_text}</Typography>
              <Typography variant="caption" color="text.secondary">
                {u.channel} • {u.logged_by_name || 'System'} • {formatDateTime(u.created_at)}
                {u.next_update_due_at ? ` • Next Due: ${formatDateTime(u.next_update_due_at)}` : ''}
              </Typography>
            </Box>
          ))
        )}
      </Paper>

      {/* Immutable Workflow Audit Trail */}
      <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
        <Typography variant="subtitle2" fontWeight={800} color="#023020" sx={{ mb: 1 }}>
          Decisions, Approvals &amp; Workflow Audit Trail ({wf.audit_logs.length})
        </Typography>
        {wf.audit_logs.length === 0 ? (
          <EmptyState title="No audit events yet" />
        ) : (
          wf.audit_logs.map((a) => (
            <Box key={a.id} sx={{ py: 0.75, borderBottom: '1px solid #F1F5F9' }}>
              <Typography variant="body2" fontWeight={600}>
                {a.action} {a.from_value || a.to_value ? `(${a.from_value || '—'} → ${a.to_value || '—'})` : ''}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {a.actor_name} • {formatDateTime(a.created_at)} {a.notes ? `• ${a.notes}` : ''}
              </Typography>
            </Box>
          ))
        )}
      </Paper>
    </Box>
  );
}
