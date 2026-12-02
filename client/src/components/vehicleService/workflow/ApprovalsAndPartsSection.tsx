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
  IconButton,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { Plus, Trash2 } from 'lucide-react';
import { AppDropdown } from '@/components/ui/AppDropdown';
import EmptyState from '@/components/ui/EmptyState';
import { useToast } from '@/components/ui/ToastHost';
import { formatDateTime } from '@/utils/format';
import { useListItemsQuery, useListStoresQuery } from '@/api/inventoryApi';
import { useGetVSVehicleQuery } from '@/api/vehicleServiceApi';
import {
  useCheckAndReserveVSPartsMutation,
  useCreateVSDispatchMutation,
  useDecideVSHOApprovalMutation,
  useRecordVSEstimateConsentMutation,
  useRequestVSHOApprovalMutation,
  useSaveVSEstimateMutation,
  useSaveVSWarrantyMutation,
  useUpdateVSDispatchMutation,
  useUpdateVSSourcingMutation,
} from '@/api/vsWorkflowApi';
import type { VSEstimateLine, VSWorkflowCase } from '@/types/vsWorkflow';
import StageEvidenceField from './StageEvidenceField';

interface Props {
  wf: VSWorkflowCase;
  users: { id: number; full_name: string }[];
}

export default function ApprovalsAndPartsSection({ wf, users }: Props) {
  const { showToast } = useToast();
  const { data: items = [] } = useListItemsQuery({ is_active: true });
  const { data: stores = [] } = useListStoresQuery();
  const { data: vehicleDetail } = useGetVSVehicleQuery(wf.breakdown_request.vehicle_id || 0, {
    skip: !wf.breakdown_request.vehicle_id,
  });
  const vehicleComponents = vehicleDetail?.components || [];

  const [saveWarranty, { isLoading: savingWa }] = useSaveVSWarrantyMutation();
  const [saveEstimate, { isLoading: savingEst }] = useSaveVSEstimateMutation();
  const [recordConsent, { isLoading: savingConsent }] = useRecordVSEstimateConsentMutation();
  const [requestHO, { isLoading: requestingHO }] = useRequestVSHOApprovalMutation();
  const [decideHO, { isLoading: decidingHO }] = useDecideVSHOApprovalMutation();
  const [checkReserve, { isLoading: reserving }] = useCheckAndReserveVSPartsMutation();
  const [updateSourcing] = useUpdateVSSourcingMutation();
  const [createDispatch] = useCreateVSDispatchMutation();
  const [updateDispatch] = useUpdateVSDispatchMutation();

  const wa = wf.warranty_assessment;
  const latestEst = wf.estimates[0];

  // Stage 5: Warranty
  const [waDecision, setWaDecision] = useState<'ELIGIBLE' | 'NOT_ELIGIBLE' | 'PENDING'>(wa?.decision || 'PENDING');
  const [waCompId, setWaCompId] = useState<number | ''>(wa?.affected_component_id || '');
  const [waApproverId, setWaApproverId] = useState<number | ''>(wa?.approver_id || '');
  const [waBomRef, setWaBomRef] = useState(wa?.bom_reference || wf.breakdown_request.retrofit_kit_no || '');
  const [waChecklist, setWaChecklist] = useState<Record<string, boolean>>(wa?.checklist_answers || {});
  const [waReason, setWaReason] = useState(wa?.decision_reason || '');
  const [waPendingOwner, setWaPendingOwner] = useState<number | ''>(wa?.pending_owner_id || '');
  const [waPendingDue, setWaPendingDue] = useState(wa?.pending_due_at ? wa.pending_due_at.slice(0, 16) : '');
  const [waAuthStatus, setWaAuthStatus] = useState(wa?.oem_warranty_auth_status || 'NOT_REQUIRED');
  const [waAuthRef, setWaAuthRef] = useState(wa?.oem_warranty_auth_ref || '');
  const [waDocs, setWaDocs] = useState<string[]>(wa?.supporting_docs || []);

  // Stage 6: Estimate & Consent
  const [estLines, setEstLines] = useState<VSEstimateLine[]>(
    latestEst?.lines?.length ? latestEst.lines : [{ line_type: 'PART', description: '', qty: 1, unit_price: 0, tax_pct: 18 }],
  );
  const [consentDecisionAt, setConsentDecisionAt] = useState(latestEst?.customer_decision_at ? latestEst.customer_decision_at.slice(0, 16) : '');
  const [consentEvidenceUrl, setConsentEvidenceUrl] = useState(latestEst?.consent_evidence_url || '');
  const [consentRemarks, setConsentRemarks] = useState(latestEst?.consent_remarks || '');

  // Stage 7: HO Technical Approval
  const [hoCategory, setHoCategory] = useState<'CHILD_PART' | 'SOFTWARE_UPDATE' | 'ASSEMBLY_REPLACEMENT'>('CHILD_PART');
  const [hoRepair, setHoRepair] = useState('');
  const [hoReason, setHoReason] = useState('');
  const [hoApproverId, setHoApproverId] = useState<number | ''>('');
  const [hoEvidence, setHoEvidence] = useState<string[]>([]);
  const [hoComments, setHoComments] = useState('');

  // Stage 8: Parts Reservation
  const [partItemId, setPartItemId] = useState<number | ''>('');
  const [partStoreId, setPartStoreId] = useState<number | ''>('');
  const [partQty, setPartQty] = useState('1');
  const [partCompatible, setPartCompatible] = useState(true);
  const [createInvPr, setCreateInvPr] = useState(true);
  const [sourcingType, setSourcingType] = useState<'PURCHASE' | 'PRODUCTION' | 'TRANSFER'>('PURCHASE');
  const [sourcingOwnerId, setSourcingOwnerId] = useState<number | ''>('');
  const [expectedAvailDate, setExpectedAvailDate] = useState('');
  const [sourcingNotes, setSourcingNotes] = useState('');

  // Stage 9: Dispatch
  const [dispSourceType, setDispSourceType] = useState<'PRODUCTION' | 'SOURCING' | 'STORES'>('STORES');
  const [dispCarrier, setDispCarrier] = useState('');
  const [dispTracking, setDispTracking] = useState('');
  const [dispQty, setDispQty] = useState('1');
  const [dispPartAvailAt, setDispPartAvailAt] = useState('');
  const [dispDispatchedAt, setDispDispatchedAt] = useState('');
  const [dispExpectedDelivAt, setDispExpectedDelivAt] = useState('');
  const [dispRevisedEta, setDispRevisedEta] = useState('');

  useEffect(() => {
    if (wa) {
      setWaDecision(wa.decision);
      setWaCompId(wa.affected_component_id || '');
      setWaApproverId(wa.approver_id || '');
      setWaBomRef(wa.bom_reference || wf.breakdown_request.retrofit_kit_no || '');
      setWaChecklist(wa.checklist_answers || {});
      setWaReason(wa.decision_reason || '');
      setWaPendingOwner(wa.pending_owner_id || '');
      setWaPendingDue(wa.pending_due_at ? wa.pending_due_at.slice(0, 16) : '');
      setWaAuthStatus(wa.oem_warranty_auth_status || 'NOT_REQUIRED');
      setWaAuthRef(wa.oem_warranty_auth_ref || '');
      setWaDocs(wa.supporting_docs || []);
    }
  }, [wa, wf.breakdown_request.retrofit_kit_no]);

  useEffect(() => {
    if (latestEst) {
      setEstLines(
        latestEst.lines?.length
          ? latestEst.lines
          : [{ line_type: 'PART', description: '', qty: 1, unit_price: 0, tax_pct: 18 }],
      );
      setConsentDecisionAt(latestEst.customer_decision_at ? latestEst.customer_decision_at.slice(0, 16) : '');
      setConsentEvidenceUrl(latestEst.consent_evidence_url || '');
      setConsentRemarks(latestEst.consent_remarks || '');
    }
  }, [latestEst]);

  const handleSaveWarranty = async () => {
    try {
      await saveWarranty({
        complaintId: wf.complaint_id,
        body: {
          affected_component_id: waCompId ? Number(waCompId) : undefined,
          approver_id: waApproverId ? Number(waApproverId) : undefined,
          bom_reference: waBomRef || undefined,
          checklist_answers: waChecklist,
          decision: waDecision,
          decision_reason: waReason || undefined,
          pending_owner_id: waDecision === 'PENDING' && waPendingOwner ? Number(waPendingOwner) : undefined,
          pending_due_at: waDecision === 'PENDING' && waPendingDue ? new Date(waPendingDue).toISOString() : undefined,
          supporting_docs: waDocs,
          oem_warranty_auth_status: waAuthStatus,
          oem_warranty_auth_ref: waAuthRef || undefined,
        },
      }).unwrap();
      showToast('Warranty assessment saved.', 'success');
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to save warranty decision.', 'error');
    }
  };

  const handleSaveEstimate = async (sendToCustomer: boolean) => {
    const valid = estLines.filter((l) => l.description.trim());
    if (valid.length === 0) {
      showToast('Add at least one part or labor line to the estimate.', 'warning');
      return;
    }
    try {
      await saveEstimate({
        complaintId: wf.complaint_id,
        body: { lines: valid, send_to_customer: sendToCustomer },
      }).unwrap();
      showToast(sendToCustomer ? 'Estimate sent for customer consent.' : 'Estimate saved.', 'success');
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to save estimate.', 'error');
    }
  };

  const handleRecordConsent = async (statusVal: 'APPROVED' | 'REJECTED') => {
    if (!latestEst) return;
    try {
      await recordConsent({
        estimateId: latestEst.id,
        complaintId: wf.complaint_id,
        body: {
          consent_status: statusVal,
          customer_decision_at: consentDecisionAt ? new Date(consentDecisionAt).toISOString() : undefined,
          consent_evidence_url: consentEvidenceUrl || undefined,
          consent_remarks: consentRemarks || undefined,
        },
      }).unwrap();
      showToast(`Customer consent marked ${statusVal}.`, 'success');
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to record consent.', 'error');
    }
  };

  const handleRequestHO = async () => {
    if (!hoRepair.trim() || !hoReason.trim()) {
      showToast('Proposed repair and technical reason are required.', 'warning');
      return;
    }
    try {
      await requestHO({
        complaintId: wf.complaint_id,
        body: {
          change_category: hoCategory,
          proposed_repair: hoRepair.trim(),
          technical_reason: hoReason.trim(),
          supporting_rca_evidence: hoEvidence,
          approver_id: hoApproverId ? Number(hoApproverId) : undefined,
        },
      }).unwrap();
      setHoRepair('');
      setHoReason('');
      showToast('HO Technical Approval requested (24h SLA).', 'success');
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to request HO approval.', 'error');
    }
  };

  const handleCheckReserve = async () => {
    if (!partItemId) {
      showToast('Select an inventory part first.', 'warning');
      return;
    }
    try {
      await checkReserve({
        complaintId: wf.complaint_id,
        body: {
          items: [
            {
              inv_item_id: Number(partItemId),
              store_id: partStoreId ? Number(partStoreId) : undefined,
              qty_required: Number(partQty) || 1,
              compatibility_verified: partCompatible,
              sourcing_type: sourcingType,
              sourcing_owner_id: sourcingOwnerId ? Number(sourcingOwnerId) : undefined,
              expected_available_date: expectedAvailDate || undefined,
              create_inv_pr: createInvPr,
              notes: sourcingNotes || undefined,
            },
          ],
        },
      }).unwrap();
      showToast('Inventory checked & VIN reservation / sourcing updated.', 'success');
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to check/reserve parts.', 'error');
    }
  };

  const handleCreateDispatch = async () => {
    try {
      await createDispatch({
        complaintId: wf.complaint_id,
        body: {
          source_type: dispSourceType,
          carrier_name: dispCarrier || undefined,
          tracking_no: dispTracking || undefined,
          part_available_at: dispPartAvailAt ? new Date(dispPartAvailAt).toISOString() : undefined,
          dispatched_at: dispDispatchedAt ? new Date(dispDispatchedAt).toISOString() : undefined,
          expected_delivery_at: dispExpectedDelivAt ? new Date(dispExpectedDelivAt).toISOString() : undefined,
          qty_dispatched: Number(dispQty) || 1,
          revised_completion_eta: dispRevisedEta ? new Date(dispRevisedEta).toISOString() : undefined,
          status: dispTracking || dispDispatchedAt ? 'DISPATCHED' : 'PENDING',
        },
      }).unwrap();
      setDispCarrier('');
      setDispTracking('');
      setDispPartAvailAt('');
      setDispDispatchedAt('');
      setDispExpectedDelivAt('');
      showToast('Parts dispatch created (24–72h window).', 'success');
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to create dispatch.', 'error');
    }
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {/* Stage 5: Warranty Eligibility */}
      <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5, flexWrap: 'wrap', gap: 1 }}>
          <Typography variant="subtitle2" fontWeight={800} color="#023020">
            Stage 5: Warranty Eligibility (2h post-RCA SLA)
          </Typography>
          {wa && <Chip size="small" label={`Decision: ${wa.decision}`} color={wa.decision === 'ELIGIBLE' ? 'success' : wa.decision === 'NOT_ELIGIBLE' ? 'warning' : 'default'} />}
        </Box>
        <Grid container spacing={1.5}>
          <Grid item xs={12} sm={4}>
            <AppDropdown
              label="Warranty Decision"
              value={waDecision}
              options={[
                { value: 'ELIGIBLE', label: 'Warranty Eligible → OEM Auth' },
                { value: 'NOT_ELIGIBLE', label: 'Not Eligible → Customer Estimate' },
                { value: 'PENDING', label: 'Pending (Hold with Owner & Due)' },
              ]}
              onChange={(v) => setWaDecision(v as 'ELIGIBLE' | 'NOT_ELIGIBLE' | 'PENDING')}
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <TextField label="BOM / Kit Reference" size="small" fullWidth value={waBomRef} onChange={(e) => setWaBomRef(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={4}>
            <AppDropdown
              label="OEM Warranty Auth Status"
              value={waAuthStatus}
              options={[
                { value: 'NOT_REQUIRED', label: 'Not Required' },
                { value: 'REQUESTED', label: 'Requested' },
                { value: 'APPROVED', label: 'Approved' },
                { value: 'REJECTED', label: 'Rejected' },
              ]}
              onChange={(v) => setWaAuthStatus(v as any)}
            />
          </Grid>
          {waDecision === 'PENDING' && (
            <>
              <Grid item xs={12} sm={6}>
                <AppDropdown
                  label="Pending Owner *"
                  value={waPendingOwner}
                  allowEmpty
                  emptyLabel="Select Owner"
                  options={users.map((u) => ({ value: u.id, label: u.full_name }))}
                  onChange={(v) => setWaPendingOwner(v as number | '')}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField label="Pending Due Date & Time *" type="datetime-local" size="small" fullWidth InputLabelProps={{ shrink: true }} value={waPendingDue} onChange={(e) => setWaPendingDue(e.target.value)} />
              </Grid>
            </>
          )}
          <Grid item xs={12} sm={4}>
            <AppDropdown
              label="Affected Vehicle Component"
              value={waCompId}
              allowEmpty
              emptyLabel={vehicleComponents.length ? 'Select Component' : 'No Linked Vehicle Components'}
              options={vehicleComponents.map((c) => ({ value: c.id, label: `${c.component_label} (${c.serial_number})` }))}
              onChange={(v) => setWaCompId(v as number | '')}
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <AppDropdown
              label="Warranty Approver"
              value={waApproverId}
              allowEmpty
              emptyLabel="Default Current User"
              options={users.map((u) => ({ value: u.id, label: u.full_name }))}
              onChange={(v) => setWaApproverId(v as number | '')}
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <TextField label="OEM Warranty Auth Ref" size="small" fullWidth value={waAuthRef} onChange={(e) => setWaAuthRef(e.target.value)} />
          </Grid>
          <Grid item xs={12}>
            <TextField label="Warranty Reason & Assessment Notes" size="small" fullWidth value={waReason} onChange={(e) => setWaReason(e.target.value)} />
          </Grid>
          <Grid item xs={12} sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
            <FormControlLabel control={<Checkbox size="small" checked={Boolean(waChecklist.service_history_checked)} onChange={(e) => setWaChecklist((p) => ({ ...p, service_history_checked: e.target.checked }))} />} label={<Typography variant="caption">Service History Verified</Typography>} />
            <FormControlLabel control={<Checkbox size="small" checked={Boolean(waChecklist.bom_matched)} onChange={(e) => setWaChecklist((p) => ({ ...p, bom_matched: e.target.checked }))} />} label={<Typography variant="caption">Component &amp; BOM Matched</Typography>} />
            <FormControlLabel control={<Checkbox size="small" checked={Boolean(waChecklist.no_physical_damage)} onChange={(e) => setWaChecklist((p) => ({ ...p, no_physical_damage: e.target.checked }))} />} label={<Typography variant="caption">No External / Water Damage</Typography>} />
          </Grid>
          <Grid item xs={12}>
            <StageEvidenceField label="Warranty Supporting Documents" urls={waDocs} onChange={setWaDocs} />
          </Grid>
        </Grid>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 1 }}>
          <Button variant="contained" size="small" onClick={handleSaveWarranty} disabled={savingWa} sx={{ textTransform: 'none', bgcolor: '#023020' }}>
            Save Warranty Decision
          </Button>
        </Box>
      </Paper>

      {/* Stage 6: Customer Estimate & Consent */}
      <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5, flexWrap: 'wrap', gap: 1 }}>
          <Typography variant="subtitle2" fontWeight={800} color="#023020">
            Stage 6: Estimate / Proforma & Customer Consent {latestEst ? `(${latestEst.estimate_no})` : ''}
          </Typography>
          {latestEst && (
            <Chip
              size="small"
              label={`Consent: ${latestEst.consent_status} • Total ₹${Number(latestEst.total_amount).toLocaleString('en-IN')}`}
              color={latestEst.consent_status === 'APPROVED' ? 'success' : latestEst.consent_status === 'REJECTED' ? 'error' : 'warning'}
            />
          )}
        </Box>
        {wa?.decision === 'NOT_ELIGIBLE' && latestEst?.consent_status !== 'APPROVED' && (
          <Alert severity="warning" sx={{ mb: 1.5, py: 0.25 }}>
            Chargeable repair is blocked until Customer Approval is recorded.
          </Alert>
        )}
        {estLines.map((ln, idx) => (
          <Grid container spacing={1} key={idx} sx={{ mb: 1, alignItems: 'center' }}>
            <Grid item xs={12} sm={2}>
              <AppDropdown
                label="Type"
                value={ln.line_type}
                options={[{ value: 'PART', label: 'Part' }, { value: 'LABOR', label: 'Labor' }]}
                onChange={(v) => setEstLines((p) => p.map((x, i) => (i === idx ? { ...x, line_type: v as 'PART' | 'LABOR' } : x)))}
              />
            </Grid>
            <Grid item xs={12} sm={3}>
              <TextField
                label="Description"
                size="small"
                fullWidth
                value={ln.description}
                onChange={(e) => setEstLines((p) => p.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)))}
              />
            </Grid>
            <Grid item xs={12} sm={2.5}>
              <AppDropdown
                label="Part Link (Opt)"
                value={ln.inv_item_id || ''}
                allowEmpty
                emptyLabel="Custom"
                options={items.map((it) => ({ value: it.id, label: `${it.sku} - ${it.name}` }))}
                disabled={ln.line_type !== 'PART'}
                onChange={(v) => {
                  const item = items.find((it) => it.id === Number(v));
                  setEstLines((p) => p.map((x, i) => (i === idx ? { ...x, inv_item_id: v ? Number(v) : undefined, description: item ? item.name : x.description, unit_price: item ? Number(item.sales_price || 0) : x.unit_price, tax_pct: item ? Number(item.sales_tax_pct ?? x.tax_pct) : x.tax_pct } : x)));
                }}
              />
            </Grid>
            <Grid item xs={4} sm={1.5}>
              <TextField
                label="Qty"
                type="number"
                size="small"
                fullWidth
                value={ln.qty}
                onChange={(e) => setEstLines((p) => p.map((x, i) => (i === idx ? { ...x, qty: Number(e.target.value) || 1 } : x)))}
              />
            </Grid>
            <Grid item xs={4} sm={1.5}>
              <TextField
                label="Rate"
                type="number"
                size="small"
                fullWidth
                value={ln.unit_price}
                onChange={(e) => setEstLines((p) => p.map((x, i) => (i === idx ? { ...x, unit_price: Number(e.target.value) || 0 } : x)))}
              />
            </Grid>
            <Grid item xs={3} sm={1}>
              <TextField
                label="Tax %"
                type="number"
                size="small"
                fullWidth
                value={ln.tax_pct}
                onChange={(e) => setEstLines((p) => p.map((x, i) => (i === idx ? { ...x, tax_pct: Number(e.target.value) || 0 } : x)))}
              />
            </Grid>
            <Grid item xs={1} sm={0.5}>
              <IconButton size="small" onClick={() => setEstLines((p) => (p.length > 1 ? p.filter((_, i) => i !== idx) : p))}>
                <Trash2 size={14} />
              </IconButton>
            </Grid>
          </Grid>
        ))}
        <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1.5, flexWrap: 'wrap', gap: 1 }}>
          <Button size="small" startIcon={<Plus size={14} />} onClick={() => setEstLines((p) => [...p, { line_type: 'PART', description: '', qty: 1, unit_price: 0, tax_pct: 18 }])} sx={{ textTransform: 'none' }}>
            Add Line
          </Button>
          <Box sx={{ display: 'flex', gap: 1 }}>
            <Button size="small" variant="outlined" onClick={() => handleSaveEstimate(false)} disabled={savingEst} sx={{ textTransform: 'none' }}>
              Save Draft Estimate
            </Button>
            <Button size="small" variant="contained" onClick={() => handleSaveEstimate(true)} disabled={savingEst} sx={{ textTransform: 'none', bgcolor: '#023020' }}>
              Send to Customer
            </Button>
          </Box>
        </Box>
        {latestEst && (
          <Grid container spacing={1.5} sx={{ pt: 1, borderTop: '1px dashed #E2E8F0' }}>
            <Grid item xs={12} sm={4}>
              <TextField label="Consent Evidence URL / Reference" size="small" fullWidth value={consentEvidenceUrl} onChange={(e) => setConsentEvidenceUrl(e.target.value)} />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField label="Customer Decision Date & Time" type="datetime-local" size="small" fullWidth InputLabelProps={{ shrink: true }} value={consentDecisionAt} onChange={(e) => setConsentDecisionAt(e.target.value)} />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField label="Customer Consent Remarks" size="small" fullWidth value={consentRemarks} onChange={(e) => setConsentRemarks(e.target.value)} />
            </Grid>
            <Grid item xs={12}>
              <StageEvidenceField label="Upload Signed Quote / Consent Proof" urls={consentEvidenceUrl ? [consentEvidenceUrl] : []} onChange={(u) => setConsentEvidenceUrl(u[u.length - 1] || '')} />
            </Grid>
            <Grid item xs={12} sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
              <Button size="small" color="success" variant="contained" onClick={() => handleRecordConsent('APPROVED')} disabled={savingConsent} sx={{ textTransform: 'none' }}>
                Record Customer Approval
              </Button>
              <Button size="small" color="error" variant="outlined" onClick={() => handleRecordConsent('REJECTED')} disabled={savingConsent} sx={{ textTransform: 'none' }}>
                Record Rejection
              </Button>
            </Grid>
          </Grid>
        )}
      </Paper>

      {/* Stage 7: Head Office Technical Approval */}
      <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
        <Typography variant="subtitle2" fontWeight={800} color="#023020" sx={{ mb: 1.5 }}>
          Stage 7: Head Office Technical Approval (Independent Gate • 24h SLA)
        </Typography>
        <Grid container spacing={1.5} sx={{ mb: 1.5 }}>
          <Grid item xs={12} sm={4}>
            <AppDropdown
              label="Change Category"
              value={hoCategory}
              options={[
                { value: 'CHILD_PART', label: 'Child-Part Change' },
                { value: 'SOFTWARE_UPDATE', label: 'Software Update' },
                { value: 'ASSEMBLY_REPLACEMENT', label: 'Assembly Replacement' },
              ]}
              onChange={(v) => setHoCategory(v as any)}
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <AppDropdown
              label="HO Approver"
              value={hoApproverId}
              allowEmpty
              emptyLabel="Select HO Approver"
              options={users.map((u) => ({ value: u.id, label: u.full_name }))}
              onChange={(v) => setHoApproverId(v as number | '')}
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <TextField label="Proposed Repair *" size="small" fullWidth value={hoRepair} onChange={(e) => setHoRepair(e.target.value)} />
          </Grid>
          <Grid item xs={12}>
            <TextField label="Technical Reason *" size="small" fullWidth value={hoReason} onChange={(e) => setHoReason(e.target.value)} />
          </Grid>
          <Grid item xs={12}>
            <StageEvidenceField label="Supporting RCA / Evidence" urls={hoEvidence} onChange={setHoEvidence} />
          </Grid>
        </Grid>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 1.5 }}>
          <Button size="small" variant="contained" onClick={handleRequestHO} disabled={requestingHO} sx={{ textTransform: 'none', bgcolor: '#023020' }}>
            Request HO Technical Approval
          </Button>
        </Box>
        {wf.technical_approvals.length === 0 ? (
          <EmptyState title="No HO technical approvals requested yet" hint="Required before controlled part changes or software updates." />
        ) : (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Approval #</TableCell>
                <TableCell>Category</TableCell>
                <TableCell>Proposed Repair</TableCell>
                <TableCell>Due</TableCell>
                <TableCell>Decision</TableCell>
                <TableCell align="right">Action</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {wf.technical_approvals.map((ho) => (
                <TableRow key={ho.id}>
                  <TableCell>{ho.approval_no}</TableCell>
                  <TableCell>{ho.change_category}</TableCell>
                  <TableCell>{ho.proposed_repair}</TableCell>
                  <TableCell>{formatDateTime(ho.target_due_at)}</TableCell>
                  <TableCell><Chip size="small" label={ho.decision} color={ho.decision === 'APPROVED' ? 'success' : ho.decision === 'REJECTED' ? 'error' : 'warning'} /></TableCell>
                  <TableCell align="right">
                    {ho.decision === 'PENDING' && (
                      <Box sx={{ display: 'flex', gap: 0.5, justifyContent: 'flex-end', alignItems: 'center', flexWrap: 'wrap' }}>
                        <TextField label="Comments" size="small" value={hoComments} onChange={(e) => setHoComments(e.target.value)} sx={{ width: 150 }} />
                        <Button size="small" color="success" variant="contained" disabled={decidingHO} onClick={() => decideHO({ approvalId: ho.id, complaintId: wf.complaint_id, body: { decision: 'APPROVED', comments: hoComments || undefined } })} sx={{ textTransform: 'none', py: 0.2 }}>Approve</Button>
                        <Button size="small" color="error" variant="outlined" disabled={decidingHO} onClick={() => decideHO({ approvalId: ho.id, complaintId: wf.complaint_id, body: { decision: 'REJECTED', comments: hoComments || undefined } })} sx={{ textTransform: 'none', py: 0.2 }}>Reject</Button>
                      </Box>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Paper>

      {/* Stage 8 & 9: Spare Parts Reservation, Sourcing & Dispatch */}
      <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
        <Typography variant="subtitle2" fontWeight={800} color="#023020" sx={{ mb: 1.5 }}>
          Stage 8 & 9: Spare Parts Check, VIN Reservation, Sourcing & Dispatch (24–72h)
        </Typography>
        <Grid container spacing={1.5} sx={{ mb: 1.5 }}>
          <Grid item xs={12} sm={4}>
            <AppDropdown
              label="Part (Inventory Item)"
              value={partItemId}
              allowEmpty
              emptyLabel="Select Part"
              options={items.map((i) => ({ value: i.id, label: `${i.sku} - ${i.name}` }))}
              onChange={(v) => setPartItemId(v as number | '')}
            />
          </Grid>
          <Grid item xs={12} sm={3}>
            <AppDropdown
              label="Service Center Store"
              value={partStoreId}
              allowEmpty
              emptyLabel="Any Active Store"
              options={stores.map((s) => ({ value: s.id, label: s.name }))}
              onChange={(v) => setPartStoreId(v as number | '')}
            />
          </Grid>
          <Grid item xs={6} sm={2}>
            <TextField label="Qty" type="number" size="small" fullWidth value={partQty} onChange={(e) => setPartQty(e.target.value)} />
          </Grid>
          <Grid item xs={6} sm={3}>
            <AppDropdown
              label="If Shortage: Source Type"
              value={sourcingType}
              options={[
                { value: 'PURCHASE', label: 'Sourcing / Purchase' },
                { value: 'PRODUCTION', label: 'Production' },
                { value: 'TRANSFER', label: 'Store Transfer' },
              ]}
              onChange={(v) => setSourcingType(v as any)}
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <AppDropdown
              label="Sourcing Owner"
              value={sourcingOwnerId}
              allowEmpty
              emptyLabel="Select Owner"
              options={users.map((u) => ({ value: u.id, label: u.full_name }))}
              onChange={(v) => setSourcingOwnerId(v as number | '')}
            />
          </Grid>
          <Grid item xs={12} sm={3}>
            <TextField label="Expected Avail Date" type="date" size="small" fullWidth InputLabelProps={{ shrink: true }} value={expectedAvailDate} onChange={(e) => setExpectedAvailDate(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={4}>
            <TextField label="Shortage / Sourcing Notes" size="small" fullWidth value={sourcingNotes} onChange={(e) => setSourcingNotes(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={4} sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            <FormControlLabel control={<Checkbox size="small" checked={partCompatible} onChange={(e) => setPartCompatible(e.target.checked)} />} label={<Typography variant="caption">BOM Compatible</Typography>} />
            <FormControlLabel control={<Checkbox size="small" checked={createInvPr} onChange={(e) => setCreateInvPr(e.target.checked)} />} label={<Typography variant="caption">Auto-create PR on Shortage</Typography>} />
          </Grid>
        </Grid>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 1.5 }}>
          <Button size="small" variant="contained" onClick={handleCheckReserve} disabled={reserving} sx={{ textTransform: 'none', bgcolor: '#023020' }}>
            Check & Reserve Against VIN
          </Button>
        </Box>

        {wf.part_reservations.length > 0 && (
          <Table size="small" sx={{ mb: 1.5 }}>
            <TableHead>
              <TableRow>
                <TableCell>Part</TableCell>
                <TableCell>Store</TableCell>
                <TableCell>Req / Reserved</TableCell>
                <TableCell>VIN</TableCell>
                <TableCell>Status</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {wf.part_reservations.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>{r.item_sku} — {r.item_name}</TableCell>
                  <TableCell>{r.store_name || 'Any'}</TableCell>
                  <TableCell>{r.qty_required} / {r.qty_reserved}</TableCell>
                  <TableCell>{r.vin_chassis_no || '—'}</TableCell>
                  <TableCell><Chip size="small" label={r.status} color={r.status === 'RESERVED' || r.status === 'ISSUED' ? 'success' : 'warning'} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        {wf.sourcing_requests.map((s) => (
          <Alert key={s.id} severity="info" sx={{ mb: 1 }} action={
            <Button size="small" onClick={() => updateSourcing({ sourcingId: s.id, complaintId: wf.complaint_id, body: { notify_customer_eta: true } })} sx={{ textTransform: 'none' }}>
              Notify Customer ETA
            </Button>
          }>
            {s.sourcing_no} ({s.sourcing_type}): {s.item_name} × {s.qty} • Owner: {s.owner_name || 'Unassigned'} • Expected: {s.expected_available_date || 'TBD'}
          </Alert>
        ))}

        <Divider sx={{ my: 1.5 }} />
        <Grid container spacing={1.25} sx={{ mb: 1 }}>
          <Grid item xs={12} sm={3}>
            <AppDropdown label="Dispatch From" value={dispSourceType} options={[{ value: 'STORES', label: 'Stores' }, { value: 'SOURCING', label: 'Sourcing' }, { value: 'PRODUCTION', label: 'Production' }]} onChange={(v) => setDispSourceType(v as any)} />
          </Grid>
          <Grid item xs={12} sm={3}>
            <TextField label="Carrier" size="small" fullWidth value={dispCarrier} onChange={(e) => setDispCarrier(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={3}>
            <TextField label="Tracking #" size="small" fullWidth value={dispTracking} onChange={(e) => setDispTracking(e.target.value)} />
          </Grid>
          <Grid item xs={6} sm={3}>
            <TextField label="Qty Dispatched" type="number" size="small" fullWidth value={dispQty} onChange={(e) => setDispQty(e.target.value)} />
          </Grid>
          <Grid item xs={6} sm={3}>
            <TextField label="Part Available At" type="datetime-local" size="small" fullWidth InputLabelProps={{ shrink: true }} value={dispPartAvailAt} onChange={(e) => setDispPartAvailAt(e.target.value)} />
          </Grid>
          <Grid item xs={6} sm={3}>
            <TextField label="Dispatched Date" type="datetime-local" size="small" fullWidth InputLabelProps={{ shrink: true }} value={dispDispatchedAt} onChange={(e) => setDispDispatchedAt(e.target.value)} />
          </Grid>
          <Grid item xs={6} sm={3}>
            <TextField label="Expected Delivery" type="datetime-local" size="small" fullWidth InputLabelProps={{ shrink: true }} value={dispExpectedDelivAt} onChange={(e) => setDispExpectedDelivAt(e.target.value)} />
          </Grid>
          <Grid item xs={6} sm={3}>
            <TextField label="Revised Completion ETA" type="datetime-local" size="small" fullWidth InputLabelProps={{ shrink: true }} value={dispRevisedEta} onChange={(e) => setDispRevisedEta(e.target.value)} />
          </Grid>
        </Grid>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 1 }}>
          <Button size="small" variant="outlined" onClick={handleCreateDispatch} sx={{ textTransform: 'none' }}>
            Log Parts Dispatch
          </Button>
        </Box>
        {wf.part_dispatches.map((d) => (
          <Box key={d.id} sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', p: 1, border: '1px solid #E2E8F0', borderRadius: 1, mb: 0.75, flexWrap: 'wrap', gap: 1 }}>
            <Typography variant="body2">
              <strong>{d.dispatch_no}</strong> ({d.source_type}) • Tracking: {d.tracking_no || 'Pending'} • Window: {formatDateTime(d.target_min_at)} – {formatDateTime(d.target_max_at)}
            </Typography>
            <Box sx={{ display: 'flex', gap: 0.75, alignItems: 'center' }}>
              <Chip size="small" label={d.status} color={d.status === 'RECEIVED' ? 'success' : d.status === 'DELAYED' ? 'error' : 'info'} />
              {d.status !== 'RECEIVED' && (
                <>
                  <Button size="small" color="warning" onClick={() => updateDispatch({ complaintId: wf.complaint_id, dispatchId: d.id, body: { status: 'DELAYED' } })} sx={{ textTransform: 'none' }}>Mark Delayed</Button>
                  <Button size="small" color="success" variant="contained" onClick={() => updateDispatch({ complaintId: wf.complaint_id, dispatchId: d.id, body: { status: 'RECEIVED', qty_received: d.qty_dispatched } })} sx={{ textTransform: 'none' }}>Confirm Dealer Receipt</Button>
                </>
              )}
            </Box>
          </Box>
        ))}
      </Paper>
    </Box>
  );
}
