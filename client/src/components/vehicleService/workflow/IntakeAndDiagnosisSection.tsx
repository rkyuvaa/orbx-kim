import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Divider,
  FormControlLabel,
  Grid,
  Paper,
  TextField,
  Typography,
} from '@mui/material';
import { AppDropdown } from '@/components/ui/AppDropdown';
import { useToast } from '@/components/ui/ToastHost';
import { formatDateTime } from '@/utils/format';
import {
  useDecideVSDiagnosisMutation,
  useGetVSSOPTemplatesQuery,
  useSaveVSDiagnosisMutation,
  useSaveVSOEMEscalationMutation,
  useUpsertVSFIRMutation,
} from '@/api/vsWorkflowApi';
import type { ServiceMode, VSWorkflowCase } from '@/types/vsWorkflow';
import StageEvidenceField from './StageEvidenceField';

interface Props {
  wf: VSWorkflowCase;
  users: { id: number; full_name: string }[];
}

export default function IntakeAndDiagnosisSection({ wf, users }: Props) {
  const { showToast } = useToast();
  const { data: sopTemplates = [] } = useGetVSSOPTemplatesQuery({ active_only: true });
  const [upsertFIR, { isLoading: savingFir }] = useUpsertVSFIRMutation();
  const [saveDiagnosis, { isLoading: savingDiag }] = useSaveVSDiagnosisMutation();
  const [decideDiagnosis, { isLoading: decidingDiag }] = useDecideVSDiagnosisMutation();
  const [saveOem, { isLoading: savingOem }] = useSaveVSOEMEscalationMutation();

  const latestDiag = wf.diagnosis_runs[0];
  const latestOem = wf.oem_escalations[0];

  // Stage 2: FIR state
  const [firTechId, setFirTechId] = useState<number | ''>(wf.fir?.technician_id || '');
  const [serviceMode, setServiceMode] = useState<ServiceMode>(wf.fir?.service_mode || 'CENTER');
  const [firObs, setFirObs] = useState(wf.fir?.initial_observations || '');
  const [firOdo, setFirOdo] = useState<string>(wf.fir?.odometer_km?.toString() || '');
  const [firSoc, setFirSoc] = useState<string>(wf.fir?.battery_soc_pct?.toString() || '');
  const [faultCodesText, setFaultCodesText] = useState((wf.fir?.fault_codes || []).join(', '));
  const [firEvidence, setFirEvidence] = useState<string[]>(wf.fir?.evidence_urls || []);

  // Stage 3: Diagnosis SOP state
  const [templateId, setTemplateId] = useState<number | ''>(latestDiag?.template_id || '');
  const [sopCode, setSopCode] = useState(latestDiag?.sop_code || '');
  const [sopVersion, setSopVersion] = useState(latestDiag?.sop_version || '1.0');
  const [diagTechId, setDiagTechId] = useState<number | ''>(latestDiag?.technician_id || '');
  const [checklistAnswers, setChecklistAnswers] = useState<Record<string, any>>(latestDiag?.checklist_answers || {});
  const [testResults, setTestResults] = useState(latestDiag?.test_results || '');
  const [diagObs, setDiagObs] = useState(latestDiag?.observations || '');
  const [diagEvidence, setDiagEvidence] = useState<string[]>(latestDiag?.evidence_urls || []);

  // Stage 4: OEM Escalation state
  const [oemOwnerId, setOemOwnerId] = useState<number | ''>(latestOem?.oem_owner_id || '');
  const [oemContactName, setOemContactName] = useState(latestOem?.oem_contact_name || '');
  const [oemContactEmail, setOemContactEmail] = useState(latestOem?.oem_contact_email || '');
  const [oemStatus, setOemStatus] = useState<'OPEN' | 'IN_REVIEW' | 'RCA_RECEIVED' | 'CLOSED'>(latestOem?.status || 'OPEN');
  const [prelimCause, setPrelimCause] = useState(latestOem?.preliminary_cause || '');
  const [initialRca, setInitialRca] = useState(latestOem?.initial_rca_summary || '');
  const [oemNextDecision, setOemNextDecision] = useState(latestOem?.next_decision_note || '');
  const [oemEvidence, setOemEvidence] = useState<string[]>(latestOem?.investigation_evidence || []);

  useEffect(() => {
    if (wf.fir) {
      setFirTechId(wf.fir.technician_id || '');
      setServiceMode(wf.fir.service_mode);
      setFirObs(wf.fir.initial_observations);
      setFirOdo(wf.fir.odometer_km?.toString() || '');
      setFirSoc(wf.fir.battery_soc_pct?.toString() || '');
      setFaultCodesText((wf.fir.fault_codes || []).join(', '));
      setFirEvidence(wf.fir.evidence_urls || []);
    }
  }, [wf.fir]);

  useEffect(() => {
    if (latestDiag) {
      setTemplateId(latestDiag.template_id || '');
      setSopCode(latestDiag.sop_code);
      setSopVersion(latestDiag.sop_version);
      setDiagTechId(latestDiag.technician_id || '');
      setChecklistAnswers(latestDiag.checklist_answers || {});
      setTestResults(latestDiag.test_results || '');
      setDiagObs(latestDiag.observations || '');
      setDiagEvidence(latestDiag.evidence_urls || []);
    }
  }, [latestDiag]);

  useEffect(() => {
    if (latestOem) {
      setOemOwnerId(latestOem.oem_owner_id || '');
      setOemContactName(latestOem.oem_contact_name || '');
      setOemContactEmail(latestOem.oem_contact_email || '');
      setOemStatus(latestOem.status || 'OPEN');
      setPrelimCause(latestOem.preliminary_cause || '');
      setInitialRca(latestOem.initial_rca_summary || '');
      setOemNextDecision(latestOem.next_decision_note || '');
      setOemEvidence(latestOem.investigation_evidence || []);
    }
  }, [latestOem]);

  const activeTemplate = sopTemplates.find((t) => t.id === Number(templateId));

  const handleSaveFIR = async () => {
    if (!firObs.trim()) {
      showToast('Initial observations are required for FIR.', 'warning');
      return;
    }
    try {
      await upsertFIR({
        complaintId: wf.complaint_id,
        body: {
          technician_id: firTechId ? Number(firTechId) : undefined,
          service_mode: serviceMode,
          initial_observations: firObs.trim(),
          odometer_km: firOdo ? Number(firOdo) : undefined,
          battery_soc_pct: firSoc ? Number(firSoc) : undefined,
          fault_codes: faultCodesText.split(',').map((s) => s.trim()).filter(Boolean),
          evidence_urls: firEvidence,
          mark_completed: true,
        },
      }).unwrap();
      showToast('FIR saved.', 'success');
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to save FIR.', 'error');
    }
  };

  const handleSaveDiag = async () => {
    const code = sopCode.trim() || activeTemplate?.code || '';
    if (!code) {
      showToast('Select an SOP template or enter SOP code.', 'warning');
      return;
    }
    try {
      await saveDiagnosis({
        complaintId: wf.complaint_id,
        body: {
          template_id: templateId ? Number(templateId) : undefined,
          sop_code: code,
          sop_version: activeTemplate?.version || sopVersion || '1.0',
          technician_id: diagTechId ? Number(diagTechId) : undefined,
          checklist_answers: checklistAnswers,
          test_results: testResults,
          observations: diagObs,
          evidence_urls: diagEvidence,
        },
      }).unwrap();
      showToast('Diagnostic SOP progress saved.', 'success');
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to save diagnosis.', 'error');
    }
  };

  const handleDecideDiag = async (outcome: 'RESOLVED' | 'UNRESOLVED') => {
    try {
      await decideDiagnosis({
        complaintId: wf.complaint_id,
        body: {
          outcome,
          oem_owner_id: oemOwnerId ? Number(oemOwnerId) : undefined,
          oem_contact_name: oemContactName || undefined,
          oem_contact_email: oemContactEmail || undefined,
          preliminary_cause: prelimCause || undefined,
          investigation_evidence: diagEvidence,
        },
      }).unwrap();
      showToast(
        outcome === 'RESOLVED'
          ? 'Diagnosis resolved — Job Card routed to PDIR & safe release.'
          : 'Unresolved case escalated to OEM Engineering (24h RCA target).',
        'success',
      );
    } catch (err: any) {
      showToast(err?.data?.detail || 'Could not record diagnosis outcome.', 'error');
    }
  };

  const handleSaveOem = async () => {
    try {
      await saveOem({
        complaintId: wf.complaint_id,
        body: {
          oem_owner_id: oemOwnerId ? Number(oemOwnerId) : undefined,
          oem_contact_name: oemContactName || undefined,
          oem_contact_email: oemContactEmail || undefined,
          preliminary_cause: prelimCause || undefined,
          initial_rca_summary: initialRca || undefined,
          next_decision_note: oemNextDecision || undefined,
          investigation_evidence: oemEvidence,
          status: initialRca.trim() && oemStatus === 'OPEN' ? 'RCA_RECEIVED' : oemStatus,
        },
      }).unwrap();
      showToast('OEM Escalation updated.', 'success');
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to update OEM escalation.', 'error');
    }
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {/* Stage 2: FIR */}
      <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5, flexWrap: 'wrap', gap: 1 }}>
          <Typography variant="subtitle2" fontWeight={800} color="#023020">
            Stage 2: First Information Report (FIR) — {wf.fir ? `SLA: ${wf.fir.sla_status}` : '30m Center / 2h Offsite'}
          </Typography>
          {wf.fir?.target_due_at && (
            <Chip size="small" label={`Target: ${formatDateTime(wf.fir.target_due_at)}`} color={wf.fir.sla_status === 'BREACHED' ? 'error' : 'default'} />
          )}
        </Box>
        <Grid container spacing={1.5}>
          <Grid item xs={12} sm={4}>
            <AppDropdown
              label="FIR Technician"
              value={firTechId}
              allowEmpty
              emptyLabel="Select Technician"
              options={users.map((u) => ({ value: u.id, label: u.full_name }))}
              onChange={(v) => setFirTechId(v as number | '')}
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <AppDropdown
              label="Service Mode"
              value={serviceMode}
              options={[
                { value: 'CENTER', label: 'Service Center (30m SLA)' },
                { value: 'OFFSITE', label: 'Offsite Service (2h SLA)' },
              ]}
              onChange={(v) => setServiceMode(v as ServiceMode)}
            />
          </Grid>
          <Grid item xs={6} sm={2}>
            <TextField label="Odometer (km)" type="number" size="small" fullWidth value={firOdo} onChange={(e) => setFirOdo(e.target.value)} />
          </Grid>
          <Grid item xs={6} sm={2}>
            <TextField label="SOC %" type="number" size="small" fullWidth value={firSoc} onChange={(e) => setFirSoc(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Fault Codes (comma separated)" size="small" fullWidth value={faultCodesText} onChange={(e) => setFaultCodesText(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Initial Observations *" size="small" fullWidth multiline rows={2} value={firObs} onChange={(e) => setFirObs(e.target.value)} />
          </Grid>
          <Grid item xs={12}>
            <StageEvidenceField label="FIR Photos & Evidence" urls={firEvidence} onChange={setFirEvidence} />
          </Grid>
        </Grid>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 1 }}>
          <Button variant="contained" size="small" onClick={handleSaveFIR} disabled={savingFir} sx={{ textTransform: 'none', bgcolor: '#023020' }}>
            {savingFir ? 'Saving...' : 'Save & Complete FIR'}
          </Button>
        </Box>
      </Paper>

      {/* Stage 3: Diagnostic SOP */}
      <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5, flexWrap: 'wrap', gap: 1 }}>
          <Typography variant="subtitle2" fontWeight={800} color="#023020">
            Stage 3: Approved Diagnostic SOP (4h Target)
          </Typography>
          {latestDiag && <Chip size="small" label={`Outcome: ${latestDiag.outcome}`} color={latestDiag.outcome === 'RESOLVED' ? 'success' : latestDiag.outcome === 'UNRESOLVED' ? 'warning' : 'default'} />}
        </Box>
        <Grid container spacing={1.5}>
          <Grid item xs={12} sm={4}>
            <AppDropdown
              label="SOP Template (from Configuration)"
              value={templateId}
              allowEmpty
              emptyLabel="Select Configured SOP or Enter Code"
              options={sopTemplates.map((t) => ({ value: t.id, label: `${t.code} (${t.priority_scope}) v${t.version}` }))}
              onChange={(v) => {
                setTemplateId(v as number | '');
                const tpl = sopTemplates.find((t) => t.id === Number(v));
                if (tpl) {
                  setSopCode(tpl.code);
                  setSopVersion(tpl.version);
                }
              }}
            />
          </Grid>
          <Grid item xs={12} sm={3}>
            <TextField label="SOP Code" size="small" fullWidth value={sopCode} onChange={(e) => setSopCode(e.target.value)} />
          </Grid>
          <Grid item xs={6} sm={2}>
            <TextField label="SOP Version" size="small" fullWidth value={sopVersion} onChange={(e) => setSopVersion(e.target.value)} />
          </Grid>
          <Grid item xs={6} sm={3}>
            <AppDropdown
              label="Assigned Technician"
              value={diagTechId}
              allowEmpty
              emptyLabel="Select Technician"
              options={users.map((u) => ({ value: u.id, label: u.full_name }))}
              onChange={(v) => setDiagTechId(v as number | '')}
            />
          </Grid>
          {activeTemplate && activeTemplate.checklist_schema.length > 0 && (
            <Grid item xs={12}>
              <Typography variant="caption" fontWeight={700} color="text.secondary">SOP Checklist</Typography>
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, mt: 0.5 }}>
                {activeTemplate.checklist_schema.map((item) => (
                  <FormControlLabel
                    key={item.key}
                    control={
                      <Checkbox
                        size="small"
                        checked={Boolean(checklistAnswers[item.key])}
                        onChange={(e) => setChecklistAnswers((p) => ({ ...p, [item.key]: e.target.checked }))}
                      />
                    }
                    label={<Typography variant="body2">{item.label}{item.required ? ' *' : ''}</Typography>}
                  />
                ))}
              </Box>
            </Grid>
          )}
          <Grid item xs={12} sm={6}>
            <TextField label="Diagnostic Test Results *" size="small" fullWidth multiline rows={2} value={testResults} onChange={(e) => setTestResults(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Diagnostic Observations *" size="small" fullWidth multiline rows={2} value={diagObs} onChange={(e) => setDiagObs(e.target.value)} />
          </Grid>
          <Grid item xs={12}>
            <StageEvidenceField label="Diagnostic Evidence (Required to Mark Resolved)" urls={diagEvidence} onChange={setDiagEvidence} />
          </Grid>
        </Grid>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 1.5, flexWrap: 'wrap', gap: 1 }}>
          <Button variant="outlined" size="small" onClick={handleSaveDiag} disabled={savingDiag} sx={{ textTransform: 'none' }}>
            Save Diagnosis Progress
          </Button>
          <Box sx={{ display: 'flex', gap: 1 }}>
            <Button variant="contained" color="success" size="small" onClick={() => handleDecideDiag('RESOLVED')} disabled={decidingDiag} sx={{ textTransform: 'none', fontWeight: 700 }}>
              Mark Resolved → Validation/PDIR
            </Button>
            <Button variant="contained" color="warning" size="small" onClick={() => handleDecideDiag('UNRESOLVED')} disabled={decidingDiag} sx={{ textTransform: 'none', fontWeight: 700 }}>
              Unresolved → Escalate to OEM (24h RCA)
            </Button>
          </Box>
        </Box>
      </Paper>

      {/* Stage 4: OEM Engineering Escalation */}
      {(latestOem || wf.breakdown_request.workflow_stage === 'OEM_ESCALATION') && (
        <Paper variant="outlined" sx={{ p: 2, borderRadius: 2, borderColor: '#F59E0B', bgcolor: '#FFFBEB' }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1, flexWrap: 'wrap', gap: 1 }}>
            <Typography variant="subtitle2" fontWeight={800} color="#92400E">
              Stage 4: OEM Engineering Escalation {latestOem ? `(${latestOem.escalation_no})` : ''}
            </Typography>
            {latestOem && <Chip size="small" color="warning" label={`Status: ${latestOem.status} • RCA Due: ${formatDateTime(latestOem.due_at)}`} />}
          </Box>
          {latestOem && latestOem.status !== 'CLOSED' && (
            <Alert severity="info" sx={{ mb: 1.5, py: 0.25 }}>
              Visible on Job Card until next required OEM decision or initial RCA is submitted.
            </Alert>
          )}
          <Grid container spacing={1.5}>
            <Grid item xs={12} sm={3}>
              <AppDropdown
                label="OEM Engineering Owner"
                value={oemOwnerId}
                allowEmpty
                emptyLabel="Select OEM Owner"
                options={users.map((u) => ({ value: u.id, label: u.full_name }))}
                onChange={(v) => setOemOwnerId(v as number | '')}
              />
            </Grid>
            <Grid item xs={12} sm={3}>
              <TextField label="OEM Contact Name" size="small" fullWidth value={oemContactName} onChange={(e) => setOemContactName(e.target.value)} />
            </Grid>
            <Grid item xs={12} sm={3}>
              <TextField label="OEM Contact Email" size="small" fullWidth value={oemContactEmail} onChange={(e) => setOemContactEmail(e.target.value)} />
            </Grid>
            <Grid item xs={12} sm={3}>
              <AppDropdown
                label="Escalation Status"
                value={oemStatus}
                options={[
                  { value: 'OPEN', label: 'Open' },
                  { value: 'IN_REVIEW', label: 'In Review' },
                  { value: 'RCA_RECEIVED', label: 'RCA Received' },
                  { value: 'CLOSED', label: 'Closed' },
                ]}
                onChange={(v) => setOemStatus(v as any)}
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField label="Preliminary Cause" size="small" fullWidth multiline rows={2} value={prelimCause} onChange={(e) => setPrelimCause(e.target.value)} />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField label="Initial RCA Summary (24h Target)" size="small" fullWidth multiline rows={2} value={initialRca} onChange={(e) => setInitialRca(e.target.value)} />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField label="Next Decision Note" size="small" fullWidth multiline rows={2} value={oemNextDecision} onChange={(e) => setOemNextDecision(e.target.value)} />
            </Grid>
            <Grid item xs={12}>
              <StageEvidenceField label="OEM Investigation Evidence" urls={oemEvidence} onChange={setOemEvidence} />
            </Grid>
          </Grid>
          <Divider sx={{ my: 1.25 }} />
          <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button variant="contained" size="small" onClick={handleSaveOem} disabled={savingOem} sx={{ textTransform: 'none', bgcolor: '#B45309' }}>
              Save OEM Escalation / Submit RCA
            </Button>
          </Box>
        </Paper>
      )}
    </Box>
  );
}
