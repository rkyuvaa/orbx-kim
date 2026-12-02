import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  FormControlLabel,
  Grid,
  Paper,
  TextField,
  Typography,
} from '@mui/material';
import { Plus } from 'lucide-react';
import { AppDropdown } from '@/components/ui/AppDropdown';
import EmptyState from '@/components/ui/EmptyState';
import { useToast } from '@/components/ui/ToastHost';
import { useBranchesQuery, useCreateBranchMutation } from '@/api/mastersApi';
import {
  useCreateVSSOPTemplateMutation,
  useGetVSSOPTemplatesQuery,
  useGetVSWorkflowSettingsQuery,
  useUpdateVSWorkflowSettingsMutation,
} from '@/api/vsWorkflowApi';
import type { VSSOPChecklistItem, VSWorkflowSettings } from '@/types/vsWorkflow';

export default function WorkflowAdminSettingsSection() {
  const { showToast } = useToast();
  const { data: settings } = useGetVSWorkflowSettingsQuery();
  const { data: sopTemplates = [] } = useGetVSSOPTemplatesQuery();
  const { data: branches = [] } = useBranchesQuery();
  const [updateSettings, { isLoading: savingSettings }] = useUpdateVSWorkflowSettingsMutation();
  const [createSop, { isLoading: creatingSop }] = useCreateVSSOPTemplateMutation();
  const [createBranch, { isLoading: creatingBranch }] = useCreateBranchMutation();

  const [form, setForm] = useState<Partial<VSWorkflowSettings>>({});
  const [sopCode, setSopCode] = useState('');
  const [sopName, setSopName] = useState('');
  const [sopScope, setSopScope] = useState<'P1' | 'P2' | 'ALL'>('P1');
  const [sopVersion, setSopVersion] = useState('1.0');
  const [checklistText, setChecklistText] = useState('');
  const [branchCode, setBranchCode] = useState('');
  const [branchName, setBranchName] = useState('');
  const [branchAddress, setBranchAddress] = useState('');

  useEffect(() => {
    if (settings) setForm(settings);
  }, [settings]);

  const handleSaveSettings = async () => {
    try {
      await updateSettings({
        sla_calendar_mode: form.sla_calendar_mode || 'CALENDAR',
        working_hours_start: form.working_hours_start || '09:00',
        working_hours_end: form.working_hours_end || '18:00',
        sla_pause_on_warranty_pending: form.sla_pause_on_warranty_pending ?? true,
        sla_pause_on_customer_consent: form.sla_pause_on_customer_consent ?? true,
        sla_pause_on_parts_wait: form.sla_pause_on_parts_wait ?? false,
        center_fir_target_minutes: Number(form.center_fir_target_minutes || 30),
        offsite_fir_target_minutes: Number(form.offsite_fir_target_minutes || 120),
        diagnosis_target_hours: Number(form.diagnosis_target_hours || 4),
        oem_rca_target_hours: Number(form.oem_rca_target_hours || 24),
        warranty_target_hours: Number(form.warranty_target_hours || 2),
        ho_approval_target_hours: Number(form.ho_approval_target_hours || 24),
        dispatch_min_hours: Number(form.dispatch_min_hours || 24),
        dispatch_max_hours: Number(form.dispatch_max_hours || 72),
        downtime_review_hours: Number(form.downtime_review_hours || 48),
        loaner_eligibility_days: form.loaner_eligibility_days ? Number(form.loaner_eligibility_days) : null,
        failed_part_return_days: Number(form.failed_part_return_days || 7),
        failed_part_return_day_type: form.failed_part_return_day_type || 'CALENDAR',
        oem_inspection_working_days: Number(form.oem_inspection_working_days || 7),
        rca_minor_days: Number(form.rca_minor_days || 2),
        rca_medium_days: Number(form.rca_medium_days || 7),
        rca_major_days: Number(form.rca_major_days || 15),
      }).unwrap();
      showToast('Breakdown workflow SLA & policy settings saved.', 'success');
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to save workflow settings.', 'error');
    }
  };

  const handleCreateSop = async () => {
    if (!sopCode.trim() || !sopName.trim()) {
      showToast('SOP code and name are required.', 'warning');
      return;
    }
    const items: VSSOPChecklistItem[] = checklistText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((label, idx) => ({
        key: `step_${idx + 1}`,
        label,
        required: true,
        evidence_required: false,
      }));
    try {
      await createSop({
        code: sopCode.trim(),
        name: sopName.trim(),
        priority_scope: sopScope,
        version: sopVersion.trim() || '1.0',
        checklist_schema: items,
        is_active: true,
      }).unwrap();
      setSopCode('');
      setSopName('');
      setChecklistText('');
      showToast('Diagnostic SOP template created.', 'success');
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to create SOP template.', 'error');
    }
  };

  const handleCreateBranch = async () => {
    if (!branchCode.trim() || !branchName.trim()) {
      showToast('Service Center code and name are required.', 'warning');
      return;
    }
    try {
      await createBranch({
        code: branchCode.trim(),
        name: branchName.trim(),
        address: branchAddress.trim() || undefined,
        is_active: true,
      }).unwrap();
      setBranchCode('');
      setBranchName('');
      setBranchAddress('');
      showToast('Dealer / Service Center added.', 'success');
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to add Service Center.', 'error');
    }
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <Alert severity="info">
        Configure client-confirmed SLA rules, business-day versus calendar-day rules, pause behavior, and the alternate-vehicle day threshold (currently TBD until client confirmation).
      </Alert>

      <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
        <Typography variant="subtitle2" fontWeight={800} color="#023020" sx={{ mb: 1.5 }}>
          SLA Timers, Pause Rules &amp; Loaner Threshold
        </Typography>
        <Grid container spacing={1.5}>
          <Grid item xs={12} sm={4}>
            <AppDropdown
              label="SLA Calendar Mode"
              value={form.sla_calendar_mode || 'CALENDAR'}
              options={[
                { value: 'CALENDAR', label: 'Calendar Hours (24x7)' },
                { value: 'BUSINESS_HOURS', label: 'Working Business Hours' },
              ]}
              onChange={(v) => setForm((p) => ({ ...p, sla_calendar_mode: v as any }))}
            />
          </Grid>
          <Grid item xs={6} sm={4}>
            <TextField label="Working Hours Start" size="small" fullWidth value={form.working_hours_start || '09:00'} onChange={(e) => setForm((p) => ({ ...p, working_hours_start: e.target.value }))} />
          </Grid>
          <Grid item xs={6} sm={4}>
            <TextField label="Working Hours End" size="small" fullWidth value={form.working_hours_end || '18:00'} onChange={(e) => setForm((p) => ({ ...p, working_hours_end: e.target.value }))} />
          </Grid>
          <Grid item xs={6} sm={3}>
            <TextField label="Center FIR Target (min)" type="number" size="small" fullWidth value={form.center_fir_target_minutes ?? 30} onChange={(e) => setForm((p) => ({ ...p, center_fir_target_minutes: Number(e.target.value) }))} />
          </Grid>
          <Grid item xs={6} sm={3}>
            <TextField label="Offsite FIR Target (min)" type="number" size="small" fullWidth value={form.offsite_fir_target_minutes ?? 120} onChange={(e) => setForm((p) => ({ ...p, offsite_fir_target_minutes: Number(e.target.value) }))} />
          </Grid>
          <Grid item xs={6} sm={3}>
            <TextField label="Diagnosis Target (hrs)" type="number" size="small" fullWidth value={form.diagnosis_target_hours ?? 4} onChange={(e) => setForm((p) => ({ ...p, diagnosis_target_hours: Number(e.target.value) }))} />
          </Grid>
          <Grid item xs={6} sm={3}>
            <TextField label="OEM Initial RCA (hrs)" type="number" size="small" fullWidth value={form.oem_rca_target_hours ?? 24} onChange={(e) => setForm((p) => ({ ...p, oem_rca_target_hours: Number(e.target.value) }))} />
          </Grid>
          <Grid item xs={6} sm={3}>
            <TextField label="Warranty Post-RCA (hrs)" type="number" size="small" fullWidth value={form.warranty_target_hours ?? 2} onChange={(e) => setForm((p) => ({ ...p, warranty_target_hours: Number(e.target.value) }))} />
          </Grid>
          <Grid item xs={6} sm={3}>
            <TextField label="HO Tech Approval (hrs)" type="number" size="small" fullWidth value={form.ho_approval_target_hours ?? 24} onChange={(e) => setForm((p) => ({ ...p, ho_approval_target_hours: Number(e.target.value) }))} />
          </Grid>
          <Grid item xs={6} sm={3}>
            <TextField label="Downtime Review Trigger (hrs)" type="number" size="small" fullWidth value={form.downtime_review_hours ?? 48} onChange={(e) => setForm((p) => ({ ...p, downtime_review_hours: Number(e.target.value) }))} />
          </Grid>
          <Grid item xs={6} sm={3}>
            <TextField label="Alternate Vehicle Days (TBD)" type="number" size="small" fullWidth placeholder="TBD" value={form.loaner_eligibility_days ?? ''} onChange={(e) => setForm((p) => ({ ...p, loaner_eligibility_days: e.target.value ? Number(e.target.value) : null }))} />
          </Grid>
          <Grid item xs={6} sm={3}>
            <TextField label="Failed-Part Return (days)" type="number" size="small" fullWidth value={form.failed_part_return_days ?? 7} onChange={(e) => setForm((p) => ({ ...p, failed_part_return_days: Number(e.target.value) }))} />
          </Grid>
          <Grid item xs={6} sm={3}>
            <AppDropdown
              label="Return Day Rule"
              value={form.failed_part_return_day_type || 'CALENDAR'}
              options={[{ value: 'CALENDAR', label: 'Calendar Days' }, { value: 'WORKING', label: 'Working Days' }]}
              onChange={(v) => setForm((p) => ({ ...p, failed_part_return_day_type: v as any }))}
            />
          </Grid>
          <Grid item xs={6} sm={3}>
            <TextField label="OEM Inspection (working days)" type="number" size="small" fullWidth value={form.oem_inspection_working_days ?? 7} onChange={(e) => setForm((p) => ({ ...p, oem_inspection_working_days: Number(e.target.value) }))} />
          </Grid>
          <Grid item xs={6} sm={3}>
            <TextField label="RCA/8D Minor / Med / Maj (days)" size="small" fullWidth disabled value={`${form.rca_minor_days ?? 2} / ${form.rca_medium_days ?? 7} / ${form.rca_major_days ?? 15}`} />
          </Grid>
          <Grid item xs={12} sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
            <FormControlLabel control={<Checkbox size="small" checked={Boolean(form.sla_pause_on_warranty_pending)} onChange={(e) => setForm((p) => ({ ...p, sla_pause_on_warranty_pending: e.target.checked }))} />} label="Pause SLA when Warranty Pending" />
            <FormControlLabel control={<Checkbox size="small" checked={Boolean(form.sla_pause_on_customer_consent)} onChange={(e) => setForm((p) => ({ ...p, sla_pause_on_customer_consent: e.target.checked }))} />} label="Pause SLA awaiting Customer Consent" />
            <FormControlLabel control={<Checkbox size="small" checked={Boolean(form.sla_pause_on_parts_wait)} onChange={(e) => setForm((p) => ({ ...p, sla_pause_on_parts_wait: e.target.checked }))} />} label="Pause SLA awaiting Parts Dispatch" />
          </Grid>
        </Grid>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 1 }}>
          <Button variant="contained" size="small" onClick={handleSaveSettings} disabled={savingSettings} sx={{ textTransform: 'none', bgcolor: '#023020' }}>
            Save Workflow Settings
          </Button>
        </Box>
      </Paper>

      <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
        <Typography variant="subtitle2" fontWeight={800} color="#023020" sx={{ mb: 1.5 }}>
          P1 / P2 Diagnostic SOP Templates
        </Typography>
        <Grid container spacing={1.5} sx={{ mb: 1.5 }}>
          <Grid item xs={12} sm={3}>
            <TextField label="SOP Code *" size="small" fullWidth value={sopCode} onChange={(e) => setSopCode(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={4}>
            <TextField label="SOP Title *" size="small" fullWidth value={sopName} onChange={(e) => setSopName(e.target.value)} />
          </Grid>
          <Grid item xs={6} sm={3}>
            <AppDropdown label="Priority Scope" value={sopScope} options={[{ value: 'P1', label: 'P1' }, { value: 'P2', label: 'P2' }, { value: 'ALL', label: 'All' }]} onChange={(v) => setSopScope(v as any)} />
          </Grid>
          <Grid item xs={6} sm={2}>
            <TextField label="Version" size="small" fullWidth value={sopVersion} onChange={(e) => setSopVersion(e.target.value)} />
          </Grid>
          <Grid item xs={12}>
            <TextField label="Checklist Steps (one item per line)" size="small" fullWidth multiline rows={3} value={checklistText} onChange={(e) => setChecklistText(e.target.value)} />
          </Grid>
        </Grid>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 1.5 }}>
          <Button size="small" variant="contained" startIcon={<Plus size={14} />} onClick={handleCreateSop} disabled={creatingSop} sx={{ textTransform: 'none', bgcolor: '#023020' }}>
            Add Diagnostic SOP
          </Button>
        </Box>

        {sopTemplates.length === 0 ? (
          <EmptyState title="No diagnostic SOP templates configured yet" hint="Add P1/P2 fault-specific diagnostic SOPs confirmed by the client." />
        ) : (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
            {sopTemplates.map((t) => (
              <Box key={t.id} sx={{ p: 1.25, border: '1px solid #E2E8F0', borderRadius: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Typography variant="body2">
                  <strong>{t.code}</strong> v{t.version} — {t.name} ({t.checklist_schema.length} checks)
                </Typography>
                <Chip size="small" label={t.priority_scope} />
              </Box>
            ))}
          </Box>
        )}
      </Paper>

      <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
        <Typography variant="subtitle2" fontWeight={800} color="#023020" sx={{ mb: 1.5 }}>
          Dealers / Service Centers (Branches)
        </Typography>
        <Grid container spacing={1.5} sx={{ mb: 1.5 }}>
          <Grid item xs={12} sm={3}>
            <TextField label="Center Code *" size="small" fullWidth value={branchCode} onChange={(e) => setBranchCode(e.target.value)} placeholder="e.g. SC-CHN-01" />
          </Grid>
          <Grid item xs={12} sm={4}>
            <TextField label="Service Center / Dealer Name *" size="small" fullWidth value={branchName} onChange={(e) => setBranchName(e.target.value)} placeholder="e.g. Chennai EV Hub" />
          </Grid>
          <Grid item xs={12} sm={5}>
            <TextField label="Address" size="small" fullWidth value={branchAddress} onChange={(e) => setBranchAddress(e.target.value)} />
          </Grid>
        </Grid>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 1.5 }}>
          <Button size="small" variant="contained" startIcon={<Plus size={14} />} onClick={handleCreateBranch} disabled={creatingBranch} sx={{ textTransform: 'none', bgcolor: '#023020' }}>
            Add Service Center
          </Button>
        </Box>
        {branches.length === 0 ? (
          <EmptyState title="No Dealers / Service Centers configured yet" hint="Add at least one Service Center above so it appears in Stage 1 Breakdown Intake." />
        ) : (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
            {branches.map((b) => (
              <Box key={b.id} sx={{ p: 1.25, border: '1px solid #E2E8F0', borderRadius: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Typography variant="body2">
                  <strong>{b.code}</strong> — {b.name}{b.address ? ` (${b.address})` : ''}
                </Typography>
                <Chip size="small" label={b.is_active ? 'Active' : 'Inactive'} color={b.is_active ? 'success' : 'default'} />
              </Box>
            ))}
          </Box>
        )}
      </Paper>
    </Box>
  );
}
