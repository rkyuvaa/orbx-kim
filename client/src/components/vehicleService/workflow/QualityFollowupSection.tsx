import React, { useState } from 'react';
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
import EmptyState from '@/components/ui/EmptyState';
import { useToast } from '@/components/ui/ToastHost';
import { formatDateTime } from '@/utils/format';
import { useBranchesQuery } from '@/api/mastersApi';
import { useListItemsQuery, useListSuppliersQuery } from '@/api/inventoryApi';
import { useGetVSVehicleQuery } from '@/api/vehicleServiceApi';
import {
  useCreateVSFailedPartReturnMutation,
  useCreateVSRCA8DActionMutation,
  useSaveVSOEMInspectionMutation,
  useSaveVSSupplierNPDReviewMutation,
  useUpdateVSFailedPartReturnMutation,
  useUpdateVSRCA8DActionMutation,
} from '@/api/vsWorkflowApi';
import type { VSWorkflowCase } from '@/types/vsWorkflow';
import StageEvidenceField from './StageEvidenceField';

interface Props {
  wf: VSWorkflowCase;
  users: { id: number; full_name: string }[];
}

export default function QualityFollowupSection({ wf, users }: Props) {
  const { showToast } = useToast();
  const { data: branches = [] } = useBranchesQuery();
  const { data: suppliers = [] } = useListSuppliersQuery();
  const { data: items = [] } = useListItemsQuery({ is_active: true });
  const { data: vehicleDetail } = useGetVSVehicleQuery(wf.breakdown_request.vehicle_id || 0, {
    skip: !wf.breakdown_request.vehicle_id,
  });
  const vehicleComponents = vehicleDetail?.components || [];

  const [createReturn, { isLoading: creatingFpr }] = useCreateVSFailedPartReturnMutation();
  const [updateReturn] = useUpdateVSFailedPartReturnMutation();
  const [saveInspection] = useSaveVSOEMInspectionMutation();
  const [createRca, { isLoading: creatingRca }] = useCreateVSRCA8DActionMutation();
  const [updateRca] = useUpdateVSRCA8DActionMutation();
  const [saveNpd] = useSaveVSSupplierNPDReviewMutation();

  // New Failed-Part Return form
  const [fprItemId, setFprItemId] = useState<number | ''>('');
  const [partName, setPartName] = useState('');
  const [serialNo, setSerialNo] = useState('');
  const [branchId, setBranchId] = useState<number | ''>(wf.breakdown_request.service_center_id || '');
  const [rmaNo, setRmaNo] = useState('');
  const [failureRemarks, setFailureRemarks] = useState('');
  const [fprPhotos, setFprPhotos] = useState<string[]>([]);

  // Per-return shipping & OEM inspection inputs
  const [shipCarrierMap, setShipCarrierMap] = useState<Record<number, string>>({});
  const [shipTrackMap, setShipTrackMap] = useState<Record<number, string>>({});
  const [inspUserMap, setInspUserMap] = useState<Record<number, number | ''>>({});
  const [inspCauseMap, setInspCauseMap] = useState<Record<number, 'MANUFACTURING' | 'SUPPLIER' | 'INSTALLATION' | 'REPEAT_FAILURE' | 'OTHER'>>({});
  const [inspFindingsMap, setInspFindingsMap] = useState<Record<number, string>>({});
  const [inspReportMap, setInspReportMap] = useState<Record<number, string>>({});

  // New RCA/8D form
  const [rcaSeverity, setRcaSeverity] = useState<'MINOR' | 'MEDIUM' | 'MAJOR'>('MEDIUM');
  const [rcaInspectionId, setRcaInspectionId] = useState<number | ''>('');
  const [rcaCompId, setRcaCompId] = useState<number | ''>('');
  const [rcaSupplierId, setRcaSupplierId] = useState<number | ''>('');
  const [rcaOwnerId, setRcaOwnerId] = useState<number | ''>('');
  const [containment, setContainment] = useState('');
  const [rootCause, setRootCause] = useState('');
  const [corrective, setCorrective] = useState('');
  const [preventive, setPreventive] = useState('');
  const [rcaEvidence, setRcaEvidence] = useState<string[]>([]);
  const [isRepeat, setIsRepeat] = useState(false);
  const [npdOwnerId, setNpdOwnerId] = useState<number | ''>('');
  const [qualityOwnerId, setQualityOwnerId] = useState<number | ''>('');
  const [fmeaRefMap, setFmeaRefMap] = useState<Record<number, string>>({});
  const [npdNotesMap, setNpdNotesMap] = useState<Record<number, string>>({});

  const handleCreateReturn = async () => {
    if (!partName.trim() || !failureRemarks.trim()) {
      showToast('Part name and failure remarks are required.', 'warning');
      return;
    }
    try {
      await createReturn({
        complaintId: wf.complaint_id,
        body: {
          dealer_branch_id: branchId ? Number(branchId) : undefined,
          inv_item_id: fprItemId ? Number(fprItemId) : undefined,
          part_name: partName.trim(),
          component_serial_no: serialNo.trim() || undefined,
          failure_remarks: failureRemarks.trim(),
          rma_number: rmaNo.trim() || undefined,
          photos: fprPhotos,
        },
      }).unwrap();
      setFprItemId('');
      setPartName('');
      setSerialNo('');
      setRmaNo('');
      setFailureRemarks('');
      setFprPhotos([]);
      showToast('Failed-part return created (7-day return target).', 'success');
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to create failed-part return.', 'error');
    }
  };

  const handleCreateRca = async () => {
    try {
      await createRca({
        complaintId: wf.complaint_id,
        body: {
          inspection_id: rcaInspectionId ? Number(rcaInspectionId) : undefined,
          vehicle_component_id: rcaCompId ? Number(rcaCompId) : undefined,
          severity: rcaSeverity,
          supplier_id: rcaSupplierId ? Number(rcaSupplierId) : undefined,
          owner_id: rcaOwnerId ? Number(rcaOwnerId) : undefined,
          containment_action: containment || undefined,
          root_cause: rootCause || undefined,
          corrective_action: corrective || undefined,
          preventive_action: preventive || undefined,
          evidence_urls: rcaEvidence,
          create_supplier_npd_review: isRepeat,
          is_repeat_failure: isRepeat,
          npd_owner_id: npdOwnerId ? Number(npdOwnerId) : undefined,
          quality_owner_id: qualityOwnerId ? Number(qualityOwnerId) : undefined,
        },
      }).unwrap();
      setRcaInspectionId('');
      setRcaCompId('');
      setContainment('');
      setRootCause('');
      setCorrective('');
      setPreventive('');
      setRcaEvidence([]);
      showToast('RCA/8D action created.', 'success');
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to create RCA/8D action.', 'error');
    }
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <Alert severity="info">
        Stages 14 &amp; 15 run on an <strong>independent lifecycle</strong>: failed-part returns, OEM inspections, RCA/8D, and Supplier/NPD actions stay open and editable even after the Job Card is closed.
      </Alert>

      {/* Stage 14: Failed-Part Return & OEM Inspection */}
      <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
        <Typography variant="subtitle2" fontWeight={800} color="#023020" sx={{ mb: 1.5 }}>
          Stage 14: Failed-Part Return (7d Target) &amp; OEM Inspection (7 Working Days)
        </Typography>
        <Grid container spacing={1.5} sx={{ mb: 1.5 }}>
          <Grid item xs={12} sm={3}>
            <AppDropdown
              label="Inventory Part (Opt)"
              value={fprItemId}
              allowEmpty
              emptyLabel="Custom Part"
              options={items.map((it) => ({ value: it.id, label: `${it.sku} - ${it.name}` }))}
              onChange={(v) => {
                setFprItemId(v as number | '');
                const item = items.find((it) => it.id === Number(v));
                if (item && !partName) setPartName(item.name);
              }}
            />
          </Grid>
          <Grid item xs={12} sm={3}>
            <TextField label="Failed Part Name *" size="small" fullWidth value={partName} onChange={(e) => setPartName(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={2}>
            <TextField label="Component Serial No" size="small" fullWidth value={serialNo} onChange={(e) => setSerialNo(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={2}>
            <AppDropdown label="Dealer / Branch" value={branchId} allowEmpty emptyLabel="Select Dealer" options={branches.map((b) => ({ value: b.id, label: b.name }))} onChange={(v) => setBranchId(v as number | '')} />
          </Grid>
          <Grid item xs={12} sm={2}>
            <TextField label="RMA Number" size="small" fullWidth value={rmaNo} onChange={(e) => setRmaNo(e.target.value)} />
          </Grid>
          <Grid item xs={12}>
            <TextField label="Failure Remarks *" size="small" fullWidth value={failureRemarks} onChange={(e) => setFailureRemarks(e.target.value)} />
          </Grid>
          <Grid item xs={12}>
            <StageEvidenceField label="Failed-Part Photos" urls={fprPhotos} onChange={setFprPhotos} />
          </Grid>
        </Grid>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 1.5 }}>
          <Button size="small" variant="contained" onClick={handleCreateReturn} disabled={creatingFpr} sx={{ textTransform: 'none', bgcolor: '#023020' }}>
            Create Failed-Part Return
          </Button>
        </Box>

        {wf.failed_part_returns.length === 0 ? (
          <EmptyState title="No failed-part returns logged" hint="Create a return when defective components require RMA and OEM inspection." />
        ) : (
          wf.failed_part_returns.map((f) => (
            <Box key={f.id} sx={{ p: 1.5, border: '1px solid #E2E8F0', borderRadius: 1.5, mb: 1 }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
                <Typography variant="body2" fontWeight={700}>
                  {f.return_no} • {f.part_name} ({f.component_serial_no || 'No SN'}) • Due: {formatDateTime(f.due_date)}
                </Typography>
                <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
                  <Chip size="small" label={f.status} color={f.status === 'CLOSED' || f.status === 'INSPECTED' ? 'success' : 'warning'} />
                  {f.status !== 'SHIPPED' && f.status !== 'RECEIVED' && f.status !== 'INSPECTED' && f.status !== 'CLOSED' && (
                    <Button size="small" variant="outlined" onClick={() => updateReturn({ returnId: f.id, complaintId: wf.complaint_id, body: { carrier_name: shipCarrierMap[f.id] || undefined, tracking_no: shipTrackMap[f.id] || undefined, status: 'SHIPPED' } })} sx={{ textTransform: 'none' }}>Mark Shipped</Button>
                  )}
                  {f.status === 'SHIPPED' && (
                    <Button size="small" variant="outlined" onClick={() => updateReturn({ returnId: f.id, complaintId: wf.complaint_id, body: { status: 'RECEIVED' } })} sx={{ textTransform: 'none' }}>Confirm OEM Receipt</Button>
                  )}
                  {(!f.inspection || f.inspection.status !== 'COMPLETED') && (
                    <Button size="small" variant="contained" color="info" onClick={() => saveInspection({ returnId: f.id, complaintId: wf.complaint_id, body: { inspector_id: inspUserMap[f.id] ? Number(inspUserMap[f.id]) : undefined, cause_category: inspCauseMap[f.id] || 'MANUFACTURING', findings: inspFindingsMap[f.id] || 'OEM inspection completed', report_url: inspReportMap[f.id] || undefined, status: 'COMPLETED' } })} sx={{ textTransform: 'none' }}>Complete OEM Inspection</Button>
                  )}
                  {f.status !== 'CLOSED' && (
                    <Button size="small" color="success" onClick={() => updateReturn({ returnId: f.id, complaintId: wf.complaint_id, body: { status: 'CLOSED' } })} sx={{ textTransform: 'none' }}>Close Return</Button>
                  )}
                </Box>
              </Box>
              {f.status !== 'SHIPPED' && f.status !== 'RECEIVED' && f.status !== 'INSPECTED' && f.status !== 'CLOSED' && (
                <Grid container spacing={1} sx={{ mt: 0.75 }}>
                  <Grid item xs={6} sm={4}>
                    <TextField label="Carrier Name" size="small" fullWidth value={shipCarrierMap[f.id] ?? f.carrier_name ?? ''} onChange={(e) => setShipCarrierMap((p) => ({ ...p, [f.id]: e.target.value }))} />
                  </Grid>
                  <Grid item xs={6} sm={4}>
                    <TextField label="Tracking No" size="small" fullWidth value={shipTrackMap[f.id] ?? f.tracking_no ?? ''} onChange={(e) => setShipTrackMap((p) => ({ ...p, [f.id]: e.target.value }))} />
                  </Grid>
                </Grid>
              )}
              {(!f.inspection || f.inspection.status !== 'COMPLETED') && (
                <Grid container spacing={1} sx={{ mt: 0.75 }}>
                  <Grid item xs={12} sm={3}>
                    <AppDropdown label="OEM Inspector" value={inspUserMap[f.id] ?? f.inspection?.inspector_id ?? ''} allowEmpty emptyLabel="Select Inspector" options={users.map((u) => ({ value: u.id, label: u.full_name }))} onChange={(v) => setInspUserMap((p) => ({ ...p, [f.id]: v as number | '' }))} />
                  </Grid>
                  <Grid item xs={12} sm={3}>
                    <AppDropdown label="Cause Category" value={inspCauseMap[f.id] ?? f.inspection?.cause_category ?? 'MANUFACTURING'} options={[{ value: 'MANUFACTURING', label: 'Manufacturing' }, { value: 'SUPPLIER', label: 'Supplier' }, { value: 'INSTALLATION', label: 'Installation' }, { value: 'REPEAT_FAILURE', label: 'Repeat Failure' }, { value: 'OTHER', label: 'Other' }]} onChange={(v) => setInspCauseMap((p) => ({ ...p, [f.id]: v as any }))} />
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <TextField label="OEM Inspection Findings" size="small" fullWidth value={inspFindingsMap[f.id] ?? f.inspection?.findings ?? ''} onChange={(e) => setInspFindingsMap((p) => ({ ...p, [f.id]: e.target.value }))} />
                  </Grid>
                  <Grid item xs={12}>
                    <StageEvidenceField label="Inspection Report Upload" urls={inspReportMap[f.id] ? [inspReportMap[f.id]] : (f.inspection?.report_url ? [f.inspection.report_url] : [])} onChange={(u) => setInspReportMap((p) => ({ ...p, [f.id]: u[u.length - 1] || '' }))} />
                  </Grid>
                </Grid>
              )}
              {f.inspection && (
                <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, display: 'block' }}>
                  OEM Inspection: {f.inspection.status} • Due: {formatDateTime(f.inspection.due_date)} • Cause: {f.inspection.cause_category || 'Pending'}
                </Typography>
              )}
            </Box>
          ))
        )}
      </Paper>

      {/* Stage 15: RCA/8D & Supplier/NPD Follow-up */}
      <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
        <Typography variant="subtitle2" fontWeight={800} color="#023020" sx={{ mb: 1.5 }}>
          Stage 15: RCA / 8D &amp; Supplier / NPD / FMEA Follow-Up (Minor 2d • Medium 7d • Major 15d)
        </Typography>
        <Grid container spacing={1.5} sx={{ mb: 1.5 }}>
          <Grid item xs={12} sm={3}>
            <AppDropdown
              label="Severity (Sets SLA)"
              value={rcaSeverity}
              options={[
                { value: 'MINOR', label: 'Minor (2 days)' },
                { value: 'MEDIUM', label: 'Medium (1 week)' },
                { value: 'MAJOR', label: 'Major (15 days)' },
              ]}
              onChange={(v) => setRcaSeverity(v as any)}
            />
          </Grid>
          <Grid item xs={12} sm={3}>
            <AppDropdown label="Action Owner" value={rcaOwnerId} allowEmpty emptyLabel="Select Owner" options={users.map((u) => ({ value: u.id, label: u.full_name }))} onChange={(v) => setRcaOwnerId(v as number | '')} />
          </Grid>
          <Grid item xs={12} sm={3}>
            <AppDropdown label="Supplier (Optional)" value={rcaSupplierId} allowEmpty emptyLabel="Select Supplier" options={suppliers.map((s) => ({ value: s.id, label: s.name }))} onChange={(v) => setRcaSupplierId(v as number | '')} />
          </Grid>
          <Grid item xs={12} sm={4}>
            <AppDropdown label="Linked OEM Inspection (Opt)" value={rcaInspectionId} allowEmpty emptyLabel="None" options={wf.failed_part_returns.filter((r) => r.inspection).map((r) => ({ value: r.inspection!.id, label: `${r.return_no} (${r.inspection!.cause_category || r.inspection!.status})` }))} onChange={(v) => setRcaInspectionId(v as number | '')} />
          </Grid>
          <Grid item xs={12} sm={4}>
            <AppDropdown label="Affected Component (Opt)" value={rcaCompId} allowEmpty emptyLabel={vehicleComponents.length ? 'Select Component' : 'None'} options={vehicleComponents.map((c) => ({ value: c.id, label: `${c.component_label} (${c.serial_number})` }))} onChange={(v) => setRcaCompId(v as number | '')} />
          </Grid>
          <Grid item xs={12} sm={4} sx={{ display: 'flex', alignItems: 'center' }}>
            <FormControlLabel control={<Checkbox size="small" checked={isRepeat} onChange={(e) => setIsRepeat(e.target.checked)} />} label={<Typography variant="caption">Repeat Failure → Supplier/NPD Review</Typography>} />
          </Grid>
          {isRepeat && (
            <>
              <Grid item xs={12} sm={6}>
                <AppDropdown label="NPD Owner" value={npdOwnerId} allowEmpty emptyLabel="Select NPD Owner" options={users.map((u) => ({ value: u.id, label: u.full_name }))} onChange={(v) => setNpdOwnerId(v as number | '')} />
              </Grid>
              <Grid item xs={12} sm={6}>
                <AppDropdown label="Quality Owner" value={qualityOwnerId} allowEmpty emptyLabel="Select Quality Owner" options={users.map((u) => ({ value: u.id, label: u.full_name }))} onChange={(v) => setQualityOwnerId(v as number | '')} />
              </Grid>
            </>
          )}
          <Grid item xs={12} sm={6}>
            <TextField label="Containment Action" size="small" fullWidth value={containment} onChange={(e) => setContainment(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Root Cause" size="small" fullWidth value={rootCause} onChange={(e) => setRootCause(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Corrective Action" size="small" fullWidth value={corrective} onChange={(e) => setCorrective(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Preventive Action" size="small" fullWidth value={preventive} onChange={(e) => setPreventive(e.target.value)} />
          </Grid>
          <Grid item xs={12}>
            <StageEvidenceField label="RCA / 8D Evidence & CAPA Docs" urls={rcaEvidence} onChange={setRcaEvidence} />
          </Grid>
        </Grid>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 1.5 }}>
          <Button size="small" variant="contained" onClick={handleCreateRca} disabled={creatingRca} sx={{ textTransform: 'none', bgcolor: '#023020' }}>
            Create RCA / 8D Action
          </Button>
        </Box>

        <Divider sx={{ my: 1 }} />
        {wf.rca_8d_actions.length === 0 ? (
          <EmptyState title="No RCA/8D actions created yet" hint="Log containment, corrective, and preventive actions when quality follow-up is required." />
        ) : (
          wf.rca_8d_actions.map((a) => (
            <Box key={a.id} sx={{ p: 1.5, border: '1px solid #E2E8F0', borderRadius: 1.5, mb: 1 }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
                <Typography variant="body2" fontWeight={700}>
                  {a.action_no} ({a.severity}) • Owner: {a.owner_name || 'Unassigned'} • Due: {formatDateTime(a.due_date)}
                </Typography>
                <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
                  <Chip size="small" label={a.status} color={a.status === 'CLOSED' ? 'success' : 'warning'} />
                  {a.status !== 'CLOSED' && (
                    <Button
                      size="small"
                      color="success"
                      variant="contained"
                      onClick={() => updateRca({
                        actionId: a.id,
                        complaintId: wf.complaint_id,
                        body: {
                          corrective_action: a.corrective_action || 'Corrective action verified',
                          preventive_action: a.preventive_action || 'Preventive control implemented',
                          approve: true,
                          status: 'CLOSED',
                        },
                      })}
                      sx={{ textTransform: 'none' }}
                    >
                      Approve &amp; Close 8D
                    </Button>
                  )}
                </Box>
              </Box>
              {a.supplier_npd_review && (
                <Box sx={{ mt: 0.75, display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
                    <Typography variant="caption" color="text.secondary">
                      Supplier/NPD Review: <strong>{a.supplier_npd_review.status}</strong> • FMEA Updated: {a.supplier_npd_review.fmea_updated ? 'Yes' : 'No'}
                    </Typography>
                    {a.supplier_npd_review.status !== 'CLOSED' && (
                      <Button
                        size="small"
                        variant="outlined"
                        onClick={() => saveNpd({
                          actionId: a.id,
                          complaintId: wf.complaint_id,
                          body: { fmea_updated: true, fmea_ref: fmeaRefMap[a.id] || undefined, notes: npdNotesMap[a.id] || undefined, capa_closure_verified: true, status: 'CLOSED' },
                        })}
                        sx={{ textTransform: 'none' }}
                      >
                        Verify FMEA &amp; Close NPD Review
                      </Button>
                    )}
                  </Box>
                  {a.supplier_npd_review.status !== 'CLOSED' && (
                    <Grid container spacing={1}>
                      <Grid item xs={12} sm={4}>
                        <TextField label="FMEA Reference #" size="small" fullWidth value={fmeaRefMap[a.id] ?? a.supplier_npd_review.fmea_ref ?? ''} onChange={(e) => setFmeaRefMap((p) => ({ ...p, [a.id]: e.target.value }))} />
                      </Grid>
                      <Grid item xs={12} sm={8}>
                        <TextField label="NPD / Quality Closure Notes" size="small" fullWidth value={npdNotesMap[a.id] ?? a.supplier_npd_review.notes ?? ''} onChange={(e) => setNpdNotesMap((p) => ({ ...p, [a.id]: e.target.value }))} />
                      </Grid>
                    </Grid>
                  )}
                </Box>
              )}
            </Box>
          ))
        )}
      </Paper>
    </Box>
  );
}
