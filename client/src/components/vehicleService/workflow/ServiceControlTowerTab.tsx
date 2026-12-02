import React, { useState } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  InputAdornment,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { AlertOctagon, Clock, Plus, RefreshCw, Search, ShieldAlert, Wrench } from 'lucide-react';
import { AppDropdown } from '@/components/ui/AppDropdown';
import EmptyState from '@/components/ui/EmptyState';
import { useToast } from '@/components/ui/ToastHost';
import { formatDateTime } from '@/utils/format';
import { useUsersQuery } from '@/api/mastersApi';
import {
  useCreateVSJobCardAndFIRMutation,
  useEvaluateVSSLAsMutation,
  useGetVSBreakdownRequestsQuery,
  useGetVSControlTowerQuery,
} from '@/api/vsWorkflowApi';
import type { ServiceMode, VSBreakdownRequest } from '@/types/vsWorkflow';
import BreakdownIntakeDialog from './BreakdownIntakeDialog';
import JobCardWorkflowPanel from './JobCardWorkflowPanel';
import StageEvidenceField from './StageEvidenceField';

export default function ServiceControlTowerTab() {
  const { showToast } = useToast();
  const { data: users = [] } = useUsersQuery();
  const [search, setSearch] = useState('');
  const [filterFlag, setFilterFlag] = useState<string>('');
  const [intakeOpen, setIntakeOpen] = useState(false);

  const { data: ct, isLoading, refetch } = useGetVSControlTowerQuery(
    {
      search: search.trim() || undefined,
      filter_flag: filterFlag || undefined,
    },
    { pollingInterval: 15000 },
  );
  const { data: pendingBreakdowns = [] } = useGetVSBreakdownRequestsQuery({ stage: 'BREAKDOWN_RECEIVED' });
  const [evaluateSlas, { isLoading: evaluating }] = useEvaluateVSSLAsMutation();
  const [createJobCard, { isLoading: creatingJc }] = useCreateVSJobCardAndFIRMutation();

  // Stage 2: Create FIR & Job Card dialog
  const [firTargetBr, setFirTargetBr] = useState<VSBreakdownRequest | null>(null);
  const [firTechId, setFirTechId] = useState<number | ''>('');
  const [firMode, setFirMode] = useState<ServiceMode>('CENTER');
  const [firObs, setFirObs] = useState('');
  const [firOdo, setFirOdo] = useState('');
  const [firSoc, setFirSoc] = useState('');
  const [firFaultCodes, setFirFaultCodes] = useState('');
  const [firEvidence, setFirEvidence] = useState<string[]>([]);

  // Quick inspect Job Card Workflow modal
  const [inspectComplaintId, setInspectComplaintId] = useState<number | null>(null);

  const handleEvaluateSlas = async () => {
    try {
      const alerts = await evaluateSlas().unwrap();
      showToast(
        alerts.length > 0 ? `${alerts.length} new SLA alert(s) triggered.` : 'All SLAs evaluated; no new breaches.',
        alerts.length > 0 ? 'warning' : 'success',
      );
      refetch();
    } catch {
      showToast('Failed to evaluate SLAs.', 'error');
    }
  };

  const handleCreateFirAndJc = async () => {
    if (!firTargetBr || !firObs.trim()) {
      showToast('Initial observations are required to create FIR & Job Card.', 'warning');
      return;
    }
    try {
      const res = await createJobCard({
        requestId: firTargetBr.id,
        body: {
          technician_id: firTechId ? Number(firTechId) : undefined,
          service_mode: firMode,
          initial_observations: firObs.trim(),
          odometer_km: firOdo ? Number(firOdo) : undefined,
          battery_soc_pct: firSoc ? Number(firSoc) : undefined,
          fault_codes: firFaultCodes.split(',').map((s) => s.trim()).filter(Boolean),
          evidence_urls: firEvidence,
          mark_completed: true,
        },
      }).unwrap();
      showToast(`Job Card ${res.complaint_no} & FIR created.`, 'success');
      setFirTargetBr(null);
      setFirObs('');
      setFirOdo('');
      setFirSoc('');
      setFirFaultCodes('');
      setFirEvidence([]);
      setInspectComplaintId(res.complaint_id);
      refetch();
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to create FIR & Job Card.', 'error');
    }
  };

  const summary = ct?.summary;

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {/* Header */}
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1.5 }}>
        <div>
          <Typography variant="h6" fontWeight={800} color="#023020">
            Service Control Tower (Breakdown, Warranty &amp; Quality)
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Live stage, owner, SLA status, approvals, parts ETA, downtime duration, and independent OEM/Supplier actions
          </Typography>
        </div>
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <Button variant="outlined" size="small" startIcon={<RefreshCw size={15} />} onClick={handleEvaluateSlas} disabled={evaluating} sx={{ textTransform: 'none' }}>
            Evaluate SLAs
          </Button>
          <Button variant="contained" size="small" startIcon={<Plus size={15} />} onClick={() => setIntakeOpen(true)} sx={{ textTransform: 'none', fontWeight: 700, bgcolor: '#023020' }}>
            Log Breakdown Request
          </Button>
        </Box>
      </Box>

      {/* KPI Cards */}
      <Grid container spacing={1.5}>
        {[
          { label: 'Total Cases', value: summary?.total_cases ?? 0, flag: '', icon: <Wrench size={16} color="#023020" /> },
          { label: 'SLA Breaches', value: summary?.sla_breaches ?? 0, flag: 'SLA_BREACH', icon: <AlertOctagon size={16} color="#DC2626" /> },
          { label: 'Downtime > 48h', value: summary?.downtime_over_48h ?? 0, flag: 'DOWNTIME_48H', icon: <Clock size={16} color="#D97706" /> },
          { label: 'Repeat Complaints', value: summary?.repeat_complaints ?? 0, flag: 'REPEAT', icon: <RefreshCw size={16} color="#7C3AED" /> },
          { label: 'Overdue RCA/8D', value: summary?.overdue_rca_8d ?? 0, flag: 'OVERDUE_RCA', icon: <ShieldAlert size={16} color="#DC2626" /> },
          { label: 'Open Quality Actions', value: summary?.open_quality_actions ?? 0, flag: 'OPEN_QUALITY', icon: <ShieldAlert size={16} color="#2563EB" /> },
        ].map((k) => {
          const active = filterFlag === k.flag && k.flag !== '';
          return (
            <Grid item xs={6} sm={4} md={2} key={k.label}>
              <Card
                variant="outlined"
                onClick={() => setFilterFlag((prev) => (prev === k.flag ? '' : k.flag))}
                sx={{
                  cursor: 'pointer',
                  borderRadius: 2,
                  borderColor: active ? '#023020' : undefined,
                  bgcolor: active ? '#F0FDF4' : '#fff',
                }}
              >
                <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Typography variant="caption" color="text.secondary" fontWeight={700}>{k.label}</Typography>
                    {k.icon}
                  </Box>
                  <Typography variant="h6" fontWeight={800} sx={{ mt: 0.5 }}>{k.value}</Typography>
                </CardContent>
              </Card>
            </Grid>
          );
        })}
      </Grid>

      {/* Pending Breakdown Requests Awaiting FIR & Job Card */}
      {pendingBreakdowns.filter((b) => !b.complaint_id).length > 0 && (
        <Paper variant="outlined" sx={{ p: 1.75, borderRadius: 2, borderColor: '#F59E0B', bgcolor: '#FFFBEB' }}>
          <Typography variant="subtitle2" fontWeight={800} color="#92400E" sx={{ mb: 1 }}>
            Stage 1 → 2: Breakdown Requests Awaiting FIR &amp; ERP Job Card
          </Typography>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
            {pendingBreakdowns.filter((b) => !b.complaint_id).map((b) => (
              <Box key={b.id} sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', p: 1, bgcolor: '#fff', borderRadius: 1, border: '1px solid #FDE68A', flexWrap: 'wrap', gap: 1 }}>
                <Typography variant="body2">
                  <strong>{b.request_no}</strong> ({b.priority} • {b.report_channel}) — {b.vehicle_reg_no || b.vin_chassis_no || b.customer_name} • {b.breakdown_location} • Timer started: {formatDateTime(b.response_timer_started_at)}
                </Typography>
                <Button size="small" variant="contained" onClick={() => { setFirTargetBr(b); setFirTechId(b.assigned_advisor_id || ''); setFirOdo(b.odometer_km?.toString() || ''); setFirSoc(b.battery_soc_pct?.toString() || ''); setFirEvidence([]); }} sx={{ textTransform: 'none', bgcolor: '#023020' }}>
                  Create FIR &amp; Job Card
                </Button>
              </Box>
            ))}
          </Box>
        </Paper>
      )}

      {/* Search Bar */}
      <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2, display: 'flex', gap: 1.5, alignItems: 'center', flexWrap: 'wrap' }}>
        <TextField
          size="small"
          placeholder="Search by VIN, Registration, Retrofit Kit, Battery Serial, Motor Serial, Customer, or Request #..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={{ flex: 1, minWidth: 280 }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <Search size={16} />
              </InputAdornment>
            ),
          }}
        />
        {filterFlag && (
          <Chip label={`Filter: ${filterFlag}`} onDelete={() => setFilterFlag('')} color="primary" size="small" />
        )}
      </Paper>

      {/* Main Control Tower Table */}
      <Paper variant="outlined" sx={{ borderRadius: 2 }}>
        {isLoading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
            <CircularProgress size={28} />
          </Box>
        ) : !ct || ct.items.length === 0 ? (
          <EmptyState
            title="No breakdown or service workflow cases found"
            hint="Use 'Log Breakdown Request' to initiate Stage 1 or adjust your search/filter."
          />
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Request / Job Card</TableCell>
                  <TableCell>Vehicle / Identifiers</TableCell>
                  <TableCell>Stage &amp; Owner</TableCell>
                  <TableCell>Next Action &amp; Due</TableCell>
                  <TableCell>SLA</TableCell>
                  <TableCell>Approvals</TableCell>
                  <TableCell>Parts / ETA</TableCell>
                  <TableCell>Downtime</TableCell>
                  <TableCell>Latest Customer Update</TableCell>
                  <TableCell>Quality Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {ct.items.map((item) => (
                  <TableRow key={item.breakdown_request_id} hover>
                    <TableCell>
                      <Typography variant="body2" fontWeight={700}>{item.request_no}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {item.complaint_no || 'No Job Card'} • {item.priority}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" fontWeight={600}>{item.vehicle_reg_no || '—'} ({item.customer_name})</Typography>
                      <Typography variant="caption" color="text.secondary" display="block">
                        VIN: {item.vin_chassis_no || '—'} • Kit: {item.retrofit_kit_no || '—'}
                      </Typography>
                      {(item.battery_serial_no || item.motor_serial_no) && (
                        <Typography variant="caption" color="text.secondary">
                          Bat: {item.battery_serial_no || '—'} • Mot: {item.motor_serial_no || '—'}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      <Chip size="small" label={item.workflow_stage.replace(/_/g, ' ')} sx={{ mb: 0.25 }} />
                      <Typography variant="caption" display="block" color="text.secondary">
                        {item.current_owner_name || 'Unassigned'}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">{item.next_action || '—'}</Typography>
                      {item.next_action_due_at && (
                        <Typography variant="caption" color="text.secondary">{formatDateTime(item.next_action_due_at)}</Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={item.sla_status}
                        color={item.sla_status === 'BREACHED' ? 'error' : item.sla_status === 'AT_RISK' ? 'warning' : item.sla_status === 'MET' ? 'success' : 'default'}
                      />
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption" display="block">W: {item.warranty_decision || '—'}</Typography>
                      <Typography variant="caption" display="block">C: {item.consent_status || '—'}</Typography>
                      <Typography variant="caption" display="block">HO: {item.ho_approval_decision || '—'}</Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption" display="block">{item.part_availability || '—'}</Typography>
                      <Typography variant="caption" color="text.secondary">{item.part_eta ? formatDateTime(item.part_eta) : '—'}</Typography>
                    </TableCell>
                    <TableCell>
                      <Chip size="small" label={`${item.downtime_hours}h`} color={item.is_over_48h ? 'error' : 'default'} />
                      {item.is_repeat_complaint && <Chip size="small" label="Repeat" color="secondary" sx={{ ml: 0.5 }} />}
                    </TableCell>
                    <TableCell sx={{ maxWidth: 180 }}>
                      <Typography variant="caption" noWrap display="block" title={item.latest_customer_update || ''}>
                        {item.latest_customer_update || '—'}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption" display="block">
                        OEM: {item.open_oem_count} • Ret: {item.open_return_count} • 8D: {item.open_rca_count}
                      </Typography>
                      {item.complaint_id ? (
                        <Button size="small" variant="outlined" onClick={() => setInspectComplaintId(item.complaint_id!)} sx={{ textTransform: 'none', mt: 0.5, py: 0.2 }}>
                          Open Workflow
                        </Button>
                      ) : (
                        <Button size="small" variant="contained" onClick={() => {
                          const found = pendingBreakdowns.find((p) => p.id === item.breakdown_request_id);
                          if (found) { setFirTargetBr(found); setFirTechId(found.assigned_advisor_id || ''); setFirOdo(found.odometer_km?.toString() || ''); setFirSoc(found.battery_soc_pct?.toString() || ''); setFirEvidence([]); }
                        }} sx={{ textTransform: 'none', mt: 0.5, py: 0.2, bgcolor: '#023020' }}>
                          Create FIR
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>

      {/* Recurring Components */}
      {ct && ct.recurring_components.length > 0 && (
        <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
          <Typography variant="subtitle2" fontWeight={800} color="#023020" sx={{ mb: 1 }}>
            Recurring Component Failures
          </Typography>
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            {ct.recurring_components.map((rc) => (
              <Chip key={`${rc.component_type}-${rc.component_label}`} label={`${rc.component_label} (${rc.component_type}): ${rc.count} cases`} color="warning" />
            ))}
          </Box>
        </Paper>
      )}

      {/* Stage 1 Dialog */}
      <BreakdownIntakeDialog open={intakeOpen} onClose={() => setIntakeOpen(false)} onCreated={() => refetch()} />

      {/* Stage 2 Dialog */}
      <Dialog open={Boolean(firTargetBr)} onClose={() => setFirTargetBr(null)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>Stage 2: Create FIR &amp; ERP Job Card ({firTargetBr?.request_no})</DialogTitle>
        <DialogContent dividers>
          <Grid container spacing={1.5} sx={{ mt: 0.25 }}>
            <Grid item xs={12} sm={6}>
              <AppDropdown
                label="Service Mode"
                value={firMode}
                options={[
                  { value: 'CENTER', label: 'Service Center (30m SLA)' },
                  { value: 'OFFSITE', label: 'Offsite Service (2h SLA)' },
                ]}
                onChange={(v) => setFirMode(v as ServiceMode)}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <AppDropdown
                label="Assign Technician"
                value={firTechId}
                allowEmpty
                emptyLabel="Select Technician"
                options={users.map((u) => ({ value: u.id, label: u.full_name }))}
                onChange={(v) => setFirTechId(v as number | '')}
              />
            </Grid>
            <Grid item xs={6} sm={3}>
              <TextField label="Odometer (km)" type="number" size="small" fullWidth value={firOdo} onChange={(e) => setFirOdo(e.target.value)} />
            </Grid>
            <Grid item xs={6} sm={3}>
              <TextField label="Battery SOC %" type="number" size="small" fullWidth value={firSoc} onChange={(e) => setFirSoc(e.target.value)} />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField label="Fault Codes (comma separated)" size="small" fullWidth value={firFaultCodes} onChange={(e) => setFirFaultCodes(e.target.value)} />
            </Grid>
            <Grid item xs={12}>
              <TextField label="Initial Observations *" size="small" fullWidth multiline rows={3} value={firObs} onChange={(e) => setFirObs(e.target.value)} />
            </Grid>
            <Grid item xs={12}>
              <StageEvidenceField label="FIR Photos & Evidence" urls={firEvidence} onChange={setFirEvidence} />
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setFirTargetBr(null)} sx={{ textTransform: 'none' }}>Cancel</Button>
          <Button variant="contained" onClick={handleCreateFirAndJc} disabled={creatingJc} sx={{ textTransform: 'none', bgcolor: '#023020' }}>
            {creatingJc ? 'Creating...' : 'Create Job Card & Complete FIR'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Full Workflow Drawer/Dialog */}
      <Dialog open={Boolean(inspectComplaintId)} onClose={() => setInspectComplaintId(null)} maxWidth="lg" fullWidth>
        <DialogTitle sx={{ fontWeight: 800, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>Job Card Workflow Workspace</span>
          <Button size="small" onClick={() => setInspectComplaintId(null)} sx={{ textTransform: 'none' }}>Close</Button>
        </DialogTitle>
        <DialogContent dividers>
          {inspectComplaintId && <JobCardWorkflowPanel complaintId={inspectComplaintId} users={users} />}
        </DialogContent>
      </Dialog>
    </Box>
  );
}
