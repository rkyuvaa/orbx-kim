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
import { AppDropdown } from '@/components/ui/AppDropdown';
import { useToast } from '@/components/ui/ToastHost';
import { formatDateTime } from '@/utils/format';
import {
  useApproveVSLoanerJointlyMutation,
  useDeliverAndCloseVSJobCardMutation,
  useGetVSWorkflowSettingsQuery,
  useSaveVSDowntimeSupportMutation,
  useSaveVSPDIRMutation,
  useSaveVSRepairMutation,
} from '@/api/vsWorkflowApi';
import type { VSWorkflowCase } from '@/types/vsWorkflow';
import StageEvidenceField from './StageEvidenceField';

interface Props {
  wf: VSWorkflowCase;
  users: { id: number; full_name: string }[];
}

export default function DowntimeRepairPdirDeliverySection({ wf, users }: Props) {
  const { showToast } = useToast();
  const { data: settings } = useGetVSWorkflowSettingsQuery();
  const [saveSupport] = useSaveVSDowntimeSupportMutation();
  const [approveLoaner] = useApproveVSLoanerJointlyMutation();
  const [saveRepair, { isLoading: savingRepair }] = useSaveVSRepairMutation();
  const [savePDIR, { isLoading: savingPdir }] = useSaveVSPDIRMutation();
  const [deliverAndClose, { isLoading: closing }] = useDeliverAndCloseVSJobCardMutation();

  const dt = wf.downtime_review;
  const rep = wf.repair_execution;
  const pdir = wf.pdir_check;
  const deliv = wf.delivery_handover;

  // Stage 10
  const [standby, setStandby] = useState(dt?.standby_vehicle_assessed || false);
  const [charger, setCharger] = useState(dt?.charger_support_assessed || false);
  const [goodwill, setGoodwill] = useState(dt?.goodwill_assessed || false);
  const [loanerReq, setLoanerReq] = useState(dt?.loaner_requested || false);
  const [supportDetails, setSupportDetails] = useState(dt?.support_details || '');
  const [nextUpdateDue, setNextUpdateDue] = useState(dt?.next_customer_update_due_at ? dt.next_customer_update_due_at.slice(0, 16) : '');
  const [loanerNote, setLoanerNote] = useState('');

  // Stage 11
  const [repairType, setRepairType] = useState(rep?.repair_type || 'COMPONENT_REPAIR');
  const [repairSopCode, setRepairSopCode] = useState(rep?.repair_sop_code || '');
  const [repTechId, setRepTechId] = useState<number | ''>(rep?.technician_id || '');
  const [repHoId, setRepHoId] = useState<number | ''>(rep?.technical_approval_id || '');
  const [oldPartSerial, setOldPartSerial] = useState<string>(rep?.serial_changes?.[0]?.old || '');
  const [newPartSerial, setNewPartSerial] = useState<string>(rep?.serial_changes?.[0]?.new || '');
  const [bomDetails, setBomDetails] = useState(rep?.bom_details || '');
  const [swBefore, setSwBefore] = useState(rep?.software_version_before || '');
  const [swAfter, setSwAfter] = useState(rep?.software_version_after || '');
  const [repTests, setRepTests] = useState(rep?.test_results || '');
  const [repOutcome, setRepOutcome] = useState<'IN_PROGRESS' | 'COMPLETED' | 'BLOCKED'>(rep?.outcome || 'IN_PROGRESS');
  const [reqHo, setReqHo] = useState(Boolean(rep?.technical_approval_id));
  const [blockReason, setBlockReason] = useState(rep?.block_reason || '');
  const [blockOwnerId, setBlockOwnerId] = useState<number | ''>(rep?.block_owner_id || '');
  const [blockNextAction, setBlockNextAction] = useState(rep?.next_action || '');
  const [blockEta, setBlockEta] = useState(rep?.revised_eta ? rep.revised_eta.slice(0, 16) : '');
  const [repCustUpdate, setRepCustUpdate] = useState('');
  const [repEvidence, setRepEvidence] = useState<string[]>(rep?.evidence_urls || []);

  // Stage 12
  const [pdirPassed, setPdirPassed] = useState(pdir?.pdir_passed || false);
  const [safetyPassed, setSafetyPassed] = useState(pdir?.safety_check_passed || false);
  const [chargingPassed, setChargingPassed] = useState(pdir?.charging_check_passed || false);
  const [functionalPassed, setFunctionalPassed] = useState(pdir?.functional_check_passed || false);
  const [roadMode, setRoadMode] = useState<'ROAD_TEST' | 'ROADSIDE_ALTERNATIVE'>(pdir?.road_test_mode || 'ROAD_TEST');
  const [roadDist, setRoadDist] = useState(pdir?.road_test_distance_km?.toString() || '');
  const [roadPassed, setRoadPassed] = useState(pdir?.road_test_passed || false);
  const [roadNotes, setRoadNotes] = useState(pdir?.road_test_notes || '');
  const [interim8dReq, setInterim8dReq] = useState(pdir?.interim_8d_required || false);
  const [interim8dRef, setInterim8dRef] = useState(pdir?.interim_8d_ref || '');
  const [interim8dApprover, setInterim8dApprover] = useState<number | ''>(pdir?.interim_8d_approved_by_id || '');
  const [wmRemarks, setWmRemarks] = useState(pdir?.work_manager_remarks || '');
  const [pdirEvidence, setPdirEvidence] = useState<string[]>(pdir?.evidence_urls || []);

  // Stage 13
  const [repairSummary, setRepairSummary] = useState(deliv?.repair_summary || '');
  const [delivOdo, setDelivOdo] = useState(deliv?.delivery_odometer_km?.toString() || '');
  const [delivSoc, setDelivSoc] = useState(deliv?.delivery_soc_pct?.toString() || '');
  const [custComments, setCustComments] = useState(deliv?.customer_comments || '');
  const [custSig, setCustSig] = useState(deliv?.customer_signature_data || '');
  const [custAck, setCustAck] = useState(deliv?.customer_acknowledged || false);
  const [commCleared, setCommCleared] = useState(deliv?.commercial_cleared || false);
  const [commRef, setCommRef] = useState(deliv?.commercial_clearance_ref || '');

  useEffect(() => {
    if (dt) {
      setStandby(dt.standby_vehicle_assessed || false);
      setCharger(dt.charger_support_assessed || false);
      setGoodwill(dt.goodwill_assessed || false);
      setLoanerReq(dt.loaner_requested || false);
      setSupportDetails(dt.support_details || '');
      setNextUpdateDue(dt.next_customer_update_due_at ? dt.next_customer_update_due_at.slice(0, 16) : '');
    }
  }, [dt]);

  useEffect(() => {
    if (rep) {
      setRepairType(rep.repair_type || 'COMPONENT_REPAIR');
      setRepairSopCode(rep.repair_sop_code || '');
      setRepTechId(rep.technician_id || '');
      setRepHoId(rep.technical_approval_id || '');
      setOldPartSerial(rep.serial_changes?.[0]?.old || '');
      setNewPartSerial(rep.serial_changes?.[0]?.new || '');
      setBomDetails(rep.bom_details || '');
      setSwBefore(rep.software_version_before || '');
      setSwAfter(rep.software_version_after || '');
      setRepTests(rep.test_results || '');
      setRepOutcome(rep.outcome || 'IN_PROGRESS');
      setReqHo(Boolean(rep.technical_approval_id));
      setBlockReason(rep.block_reason || '');
      setBlockOwnerId(rep.block_owner_id || '');
      setBlockNextAction(rep.next_action || '');
      setBlockEta(rep.revised_eta ? rep.revised_eta.slice(0, 16) : '');
      setRepEvidence(rep.evidence_urls || []);
    }
  }, [rep]);

  useEffect(() => {
    if (pdir) {
      setPdirPassed(pdir.pdir_passed || false);
      setSafetyPassed(pdir.safety_check_passed || false);
      setChargingPassed(pdir.charging_check_passed || false);
      setFunctionalPassed(pdir.functional_check_passed || false);
      setRoadMode(pdir.road_test_mode || 'ROAD_TEST');
      setRoadDist(pdir.road_test_distance_km?.toString() || '');
      setRoadPassed(pdir.road_test_passed || false);
      setRoadNotes(pdir.road_test_notes || '');
      setInterim8dReq(pdir.interim_8d_required || false);
      setInterim8dRef(pdir.interim_8d_ref || '');
      setInterim8dApprover(pdir.interim_8d_approved_by_id || '');
      setWmRemarks(pdir.work_manager_remarks || '');
      setPdirEvidence(pdir.evidence_urls || []);
    }
  }, [pdir]);

  useEffect(() => {
    if (deliv) {
      setRepairSummary(deliv.repair_summary || '');
      setDelivOdo(deliv.delivery_odometer_km?.toString() || '');
      setDelivSoc(deliv.delivery_soc_pct?.toString() || '');
      setCustComments(deliv.customer_comments || '');
      setCustSig(deliv.customer_signature_data || '');
      setCustAck(deliv.customer_acknowledged || false);
      setCommCleared(deliv.commercial_cleared || false);
      setCommRef(deliv.commercial_clearance_ref || '');
    }
  }, [deliv]);

  const handleSaveSupport = async () => {
    try {
      await saveSupport({
        complaintId: wf.complaint_id,
        body: {
          standby_vehicle_assessed: standby,
          charger_support_assessed: charger,
          goodwill_assessed: goodwill,
          loaner_requested: loanerReq,
          support_details: supportDetails || undefined,
          next_customer_update_due_at: nextUpdateDue ? new Date(nextUpdateDue).toISOString() : undefined,
        },
      }).unwrap();
      showToast('Downtime support review saved.', 'success');
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to save support review.', 'error');
    }
  };

  const handleLoanerApprove = async (slot: 1 | 2, decision: 'APPROVED' | 'REJECTED') => {
    try {
      await approveLoaner({ complaintId: wf.complaint_id, body: { slot, decision, notes: loanerNote || undefined } }).unwrap();
      showToast(`Joint Loaner Approval Slot ${slot} recorded.`, 'success');
    } catch (err: any) {
      showToast(err?.data?.detail || 'Joint approval failed.', 'error');
    }
  };

  const handleSaveRepair = async () => {
    try {
      await saveRepair({
        complaintId: wf.complaint_id,
        body: {
          technical_approval_id: repHoId ? Number(repHoId) : undefined,
          technician_id: repTechId ? Number(repTechId) : undefined,
          repair_type: repairType,
          repair_sop_code: repairSopCode || undefined,
          serial_changes: oldPartSerial.trim() || newPartSerial.trim() ? [{ old: oldPartSerial.trim(), new: newPartSerial.trim() }] : undefined,
          bom_details: bomDetails || undefined,
          software_version_before: swBefore || undefined,
          software_version_after: swAfter || undefined,
          test_results: repTests || undefined,
          evidence_urls: repEvidence,
          requires_ho_approval: reqHo,
          outcome: repOutcome,
          block_reason: repOutcome === 'BLOCKED' ? blockReason : undefined,
          block_owner_id: repOutcome === 'BLOCKED' && blockOwnerId ? Number(blockOwnerId) : undefined,
          next_action: repOutcome === 'BLOCKED' ? blockNextAction : undefined,
          revised_eta: repOutcome === 'BLOCKED' && blockEta ? new Date(blockEta).toISOString() : undefined,
          customer_update_text: repCustUpdate.trim() || undefined,
        },
      }).unwrap();
      showToast('Repair execution saved.', 'success');
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to save repair execution.', 'error');
    }
  };

  const handleSavePdir = async (releaseDecision: 'PENDING' | 'RELEASED' | 'HOLD', signOff: boolean) => {
    try {
      await savePDIR({
        complaintId: wf.complaint_id,
        body: {
          pdir_passed: pdirPassed,
          safety_check_passed: safetyPassed,
          charging_check_passed: chargingPassed,
          functional_check_passed: functionalPassed,
          road_test_mode: roadMode,
          road_test_distance_km: roadDist ? Number(roadDist) : undefined,
          road_test_passed: roadPassed,
          road_test_notes: roadNotes || undefined,
          evidence_urls: pdirEvidence,
          sign_off_as_work_manager: signOff,
          work_manager_remarks: wmRemarks || undefined,
          interim_8d_required: interim8dReq,
          interim_8d_ref: interim8dRef || undefined,
          interim_8d_approved_by_id: interim8dApprover ? Number(interim8dApprover) : undefined,
          release_decision: releaseDecision,
        },
      }).unwrap();
      showToast(`PDIR saved (${releaseDecision}).`, 'success');
    } catch (err: any) {
      showToast(err?.data?.detail || 'PDIR gate failed.', 'error');
    }
  };

  const handleDeliverAndClose = async () => {
    try {
      await deliverAndClose({
        complaintId: wf.complaint_id,
        body: {
          repair_summary: repairSummary || undefined,
          delivery_odometer_km: delivOdo ? Number(delivOdo) : undefined,
          delivery_soc_pct: delivSoc ? Number(delivSoc) : undefined,
          customer_comments: custComments || undefined,
          customer_signature_data: custSig || undefined,
          customer_acknowledged: custAck,
          commercial_cleared: commCleared,
          commercial_clearance_ref: commRef || undefined,
        },
      }).unwrap();
      showToast('Vehicle delivered and Job Card closed! Linked quality actions stay active independently.', 'success');
    } catch (err: any) {
      showToast(err?.data?.detail || 'Delivery closure blocked.', 'error');
    }
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {/* Stage 10: >48h Downtime Support Review */}
      <Paper variant="outlined" sx={{ p: 2, borderRadius: 2, borderColor: wf.is_over_48h ? '#DC2626' : undefined }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1, flexWrap: 'wrap', gap: 1 }}>
          <Typography variant="subtitle2" fontWeight={800} color={wf.is_over_48h ? 'error' : '#023020'}>
            Stage 10: &gt;48h Downtime Support Review ({wf.downtime_hours} hrs elapsed)
          </Typography>
          <Chip
            size="small"
            color={settings?.loaner_eligibility_days ? 'info' : 'warning'}
            label={
              settings?.loaner_eligibility_days
                ? `Alternate Vehicle Rule: >= ${settings.loaner_eligibility_days} days`
                : 'Alternate Vehicle Rule: TBD (Client confirmation pending)'
            }
          />
        </Box>
        <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', mb: 1 }}>
          <FormControlLabel control={<Checkbox size="small" checked={standby} onChange={(e) => setStandby(e.target.checked)} />} label="Standby Vehicle Assessed" />
          <FormControlLabel control={<Checkbox size="small" checked={charger} onChange={(e) => setCharger(e.target.checked)} />} label="Charger Support Assessed" />
          <FormControlLabel control={<Checkbox size="small" checked={goodwill} onChange={(e) => setGoodwill(e.target.checked)} />} label="Goodwill Assessed" />
          <FormControlLabel control={<Checkbox size="small" checked={loanerReq} onChange={(e) => setLoanerReq(e.target.checked)} />} label="Loaner / Alternate Vehicle Requested" />
        </Box>
        <Grid container spacing={1.5}>
          <Grid item xs={12} sm={8}>
            <TextField label="Support Notes & Daily Update Plan" size="small" fullWidth value={supportDetails} onChange={(e) => setSupportDetails(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={4}>
            <TextField label="Next Customer Update Due" type="datetime-local" size="small" fullWidth InputLabelProps={{ shrink: true }} value={nextUpdateDue} onChange={(e) => setNextUpdateDue(e.target.value)} />
          </Grid>
        </Grid>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 1.25, flexWrap: 'wrap', gap: 1 }}>
          <Typography variant="caption" color="text.secondary">
            Loaner Status: <strong>{dt?.loaner_status || 'NONE'}</strong>
            {dt?.loaner_approver_1_name ? ` • Approver 1: ${dt.loaner_approver_1_name}` : ''}
            {dt?.loaner_approver_2_name ? ` • Approver 2: ${dt.loaner_approver_2_name}` : ''}
          </Typography>
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
            <Button size="small" variant="outlined" onClick={handleSaveSupport} sx={{ textTransform: 'none' }}>Save Support Review</Button>
            {dt && loanerReq && (
              <>
                <TextField label="Joint Approval Note" size="small" value={loanerNote} onChange={(e) => setLoanerNote(e.target.value)} sx={{ width: 160 }} />
                <Button size="small" variant="contained" color="info" onClick={() => handleLoanerApprove(1, 'APPROVED')} sx={{ textTransform: 'none' }}>Approve Slot 1</Button>
                <Button size="small" variant="contained" color="success" onClick={() => handleLoanerApprove(2, 'APPROVED')} sx={{ textTransform: 'none' }}>Approve Slot 2</Button>
              </>
            )}
          </Box>
        </Box>
      </Paper>

      {/* Stage 11: Approved Repair Execution */}
      <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
        <Typography variant="subtitle2" fontWeight={800} color="#023020" sx={{ mb: 1.5 }}>
          Stage 11: Approved Repair Execution (Same / Next Day After Part Receipt)
        </Typography>
        <Grid container spacing={1.5}>
          <Grid item xs={12} sm={3}>
            <TextField label="Repair Type *" size="small" fullWidth value={repairType} onChange={(e) => setRepairType(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={3}>
            <TextField label="Repair SOP Code" size="small" fullWidth value={repairSopCode} onChange={(e) => setRepairSopCode(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={3}>
            <AppDropdown
              label="Repair Technician"
              value={repTechId}
              allowEmpty
              emptyLabel="Select Technician"
              options={users.map((u) => ({ value: u.id, label: u.full_name }))}
              onChange={(v) => setRepTechId(v as number | '')}
            />
          </Grid>
          <Grid item xs={12} sm={3}>
            <AppDropdown
              label="Repair Outcome"
              value={repOutcome}
              options={[
                { value: 'IN_PROGRESS', label: 'In Progress' },
                { value: 'COMPLETED', label: 'Completed → PDIR' },
                { value: 'BLOCKED', label: 'Blocked (Reason & Revised ETA)' },
              ]}
              onChange={(v) => setRepOutcome(v as any)}
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <AppDropdown
              label="Linked HO Approval (Optional)"
              value={repHoId}
              allowEmpty
              emptyLabel="Select Approved HO Request"
              options={wf.technical_approvals.map((h) => ({ value: h.id, label: `${h.approval_no} (${h.decision})` }))}
              onChange={(v) => setRepHoId(v as number | '')}
            />
          </Grid>
          <Grid item xs={6} sm={4}>
            <TextField label="Old Part Serial No" size="small" fullWidth value={oldPartSerial} onChange={(e) => setOldPartSerial(e.target.value)} />
          </Grid>
          <Grid item xs={6} sm={4}>
            <TextField label="New Part Serial No" size="small" fullWidth value={newPartSerial} onChange={(e) => setNewPartSerial(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={4}>
            <TextField label="Software Version Before" size="small" fullWidth value={swBefore} onChange={(e) => setSwBefore(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={4}>
            <TextField label="Software Version After" size="small" fullWidth value={swAfter} onChange={(e) => setSwAfter(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={4} sx={{ display: 'flex', alignItems: 'center' }}>
            <FormControlLabel control={<Checkbox size="small" checked={reqHo} onChange={(e) => setReqHo(e.target.checked)} />} label={<Typography variant="caption">Controlled Part / SW Change (Require HO Approval)</Typography>} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="BOM & Parts/Labor Details" size="small" fullWidth multiline rows={2} value={bomDetails} onChange={(e) => setBomDetails(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Post-Repair Test Results" size="small" fullWidth multiline rows={2} value={repTests} onChange={(e) => setRepTests(e.target.value)} />
          </Grid>
          {repOutcome === 'BLOCKED' && (
            <>
              <Grid item xs={12} sm={3}>
                <TextField label="Block Reason *" size="small" fullWidth value={blockReason} onChange={(e) => setBlockReason(e.target.value)} />
              </Grid>
              <Grid item xs={12} sm={3}>
                <AppDropdown label="Block Owner *" value={blockOwnerId} allowEmpty emptyLabel="Select Owner" options={users.map((u) => ({ value: u.id, label: u.full_name }))} onChange={(v) => setBlockOwnerId(v as number | '')} />
              </Grid>
              <Grid item xs={12} sm={3}>
                <TextField label="Next Action *" size="small" fullWidth value={blockNextAction} onChange={(e) => setBlockNextAction(e.target.value)} />
              </Grid>
              <Grid item xs={12} sm={3}>
                <TextField label="Revised ETA *" type="datetime-local" size="small" fullWidth InputLabelProps={{ shrink: true }} value={blockEta} onChange={(e) => setBlockEta(e.target.value)} />
              </Grid>
              <Grid item xs={12}>
                <TextField label="Customer Update Note (Optional)" size="small" fullWidth value={repCustUpdate} onChange={(e) => setRepCustUpdate(e.target.value)} />
              </Grid>
            </>
          )}
          <Grid item xs={12}>
            <StageEvidenceField label="Repair Evidence & Photos" urls={repEvidence} onChange={setRepEvidence} />
          </Grid>
        </Grid>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 1 }}>
          <Button variant="contained" size="small" onClick={handleSaveRepair} disabled={savingRepair} sx={{ textTransform: 'none', bgcolor: '#023020' }}>
            Save Repair Execution
          </Button>
        </Box>
      </Paper>

      {/* Stage 12: PDIR & Safety Checks */}
      <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1, flexWrap: 'wrap', gap: 1 }}>
          <Typography variant="subtitle2" fontWeight={800} color="#023020">
            Stage 12: PDIR, Safety, Charging, Functional & Road Test
          </Typography>
          <Chip size="small" label={`Release: ${pdir?.release_decision || 'PENDING'}`} color={pdir?.release_decision === 'RELEASED' ? 'success' : pdir?.release_decision === 'HOLD' ? 'error' : 'default'} />
        </Box>
        <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', mb: 1 }}>
          <FormControlLabel control={<Checkbox size="small" checked={pdirPassed} onChange={(e) => setPdirPassed(e.target.checked)} />} label="PDIR Complete" />
          <FormControlLabel control={<Checkbox size="small" checked={safetyPassed} onChange={(e) => setSafetyPassed(e.target.checked)} />} label="Safety Check" />
          <FormControlLabel control={<Checkbox size="small" checked={chargingPassed} onChange={(e) => setChargingPassed(e.target.checked)} />} label="Charging Check" />
          <FormControlLabel control={<Checkbox size="small" checked={functionalPassed} onChange={(e) => setFunctionalPassed(e.target.checked)} />} label="Functional Check" />
          <FormControlLabel control={<Checkbox size="small" checked={roadPassed} onChange={(e) => setRoadPassed(e.target.checked)} />} label="Road Test / Roadside Alt Passed" />
        </Box>
        <Grid container spacing={1.5}>
          <Grid item xs={12} sm={3}>
            <AppDropdown label="Road Test Mode" value={roadMode} options={[{ value: 'ROAD_TEST', label: 'Road Test' }, { value: 'ROADSIDE_ALTERNATIVE', label: 'Approved Roadside Alternative' }]} onChange={(v) => setRoadMode(v as any)} />
          </Grid>
          <Grid item xs={12} sm={3}>
            <TextField label="Road Test Distance (km)" type="number" size="small" fullWidth value={roadDist} onChange={(e) => setRoadDist(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={3}>
            <TextField label="Road Test Notes" size="small" fullWidth value={roadNotes} onChange={(e) => setRoadNotes(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={3}>
            <TextField label="Work Manager Remarks" size="small" fullWidth value={wmRemarks} onChange={(e) => setWmRemarks(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={4} sx={{ display: 'flex', alignItems: 'center' }}>
            <FormControlLabel control={<Checkbox size="small" checked={interim8dReq} onChange={(e) => setInterim8dReq(e.target.checked)} />} label="Interim 8D Release Applies" />
          </Grid>
          {interim8dReq && (
            <>
              <Grid item xs={12} sm={4}>
                <TextField label="Interim 8D Reference *" size="small" fullWidth value={interim8dRef} onChange={(e) => setInterim8dRef(e.target.value)} />
              </Grid>
              <Grid item xs={12} sm={4}>
                <AppDropdown label="Interim 8D Approver *" value={interim8dApprover} allowEmpty emptyLabel="Select Approver" options={users.map((u) => ({ value: u.id, label: u.full_name }))} onChange={(v) => setInterim8dApprover(v as number | '')} />
              </Grid>
            </>
          )}
          <Grid item xs={12}>
            <StageEvidenceField label="PDIR & Road Test Evidence" urls={pdirEvidence} onChange={setPdirEvidence} />
          </Grid>
        </Grid>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 1.25, flexWrap: 'wrap', gap: 1 }}>
          <Typography variant="caption" color="text.secondary">
            {pdir?.work_manager_signed_at ? `Work Manager Signed: ${pdir.work_manager_name} (${formatDateTime(pdir.work_manager_signed_at)})` : 'Work Manager sign-off required before release.'}
          </Typography>
          <Box sx={{ display: 'flex', gap: 1 }}>
            <Button size="small" variant="outlined" color="error" disabled={savingPdir} onClick={() => handleSavePdir('HOLD', false)} sx={{ textTransform: 'none' }}>Hold Release</Button>
            <Button size="small" variant="contained" color="success" disabled={savingPdir} onClick={() => handleSavePdir('RELEASED', true)} sx={{ textTransform: 'none', fontWeight: 700 }}>
              Work Manager Sign-off & Release
            </Button>
          </Box>
        </Box>
      </Paper>

      {/* Stage 13: Delivery & Job Card Closure */}
      <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
        <Typography variant="subtitle2" fontWeight={800} color="#023020" sx={{ mb: 1.5 }}>
          Stage 13: Vehicle Delivery, Commercial Clearance & Job Card Closure
        </Typography>
        <Alert severity="info" sx={{ mb: 1.5, py: 0.25 }}>
          Closing the Job Card at delivery leaves any linked Failed-Part Returns, OEM Inspections, RCA/8D, and Supplier/NPD actions active independently.
        </Alert>
        <Grid container spacing={1.5}>
          <Grid item xs={12} sm={6}>
            <TextField label="Repair Summary Explained to Customer" size="small" fullWidth multiline rows={2} value={repairSummary} onChange={(e) => setRepairSummary(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Customer Delivery Comments" size="small" fullWidth multiline rows={2} value={custComments} onChange={(e) => setCustComments(e.target.value)} />
          </Grid>
          <Grid item xs={6} sm={3}>
            <TextField label="Delivery Odometer (km)" type="number" size="small" fullWidth value={delivOdo} onChange={(e) => setDelivOdo(e.target.value)} />
          </Grid>
          <Grid item xs={6} sm={3}>
            <TextField label="Delivery SOC %" type="number" size="small" fullWidth value={delivSoc} onChange={(e) => setDelivSoc(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={3}>
            <TextField label="Commercial Clearance Ref" size="small" fullWidth value={commRef} onChange={(e) => setCommRef(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={3}>
            <TextField label="Customer Digital Signature / Name" size="small" fullWidth value={custSig} onChange={(e) => setCustSig(e.target.value)} />
          </Grid>
          <Grid item xs={12} sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
            <FormControlLabel control={<Checkbox size="small" checked={commCleared} onChange={(e) => setCommCleared(e.target.checked)} />} label="Commercial Clearance Confirmed" />
            <FormControlLabel control={<Checkbox size="small" checked={custAck} onChange={(e) => setCustAck(e.target.checked)} />} label="Customer Signature / Digital Acknowledgment Obtained" />
          </Grid>
        </Grid>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 1 }}>
          <Button variant="contained" color="success" size="small" onClick={handleDeliverAndClose} disabled={closing || wf.breakdown_request.is_closed} sx={{ textTransform: 'none', fontWeight: 700 }}>
            {wf.breakdown_request.is_closed ? 'Workflow Job Card Closed' : closing ? 'Closing...' : 'Deliver Vehicle & Close Workflow Job Card'}
          </Button>
        </Box>
      </Paper>
    </Box>
  );
}
