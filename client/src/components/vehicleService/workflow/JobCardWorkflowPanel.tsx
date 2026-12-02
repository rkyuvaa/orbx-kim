import React, { useState } from 'react';
import { Alert, Box, Chip, CircularProgress, Paper, Tab, Tabs, Typography } from '@mui/material';
import { formatDateTime } from '@/utils/format';
import { useGetVSWorkflowCaseQuery } from '@/api/vsWorkflowApi';
import IntakeAndDiagnosisSection from './IntakeAndDiagnosisSection';
import ApprovalsAndPartsSection from './ApprovalsAndPartsSection';
import DowntimeRepairPdirDeliverySection from './DowntimeRepairPdirDeliverySection';
import QualityFollowupSection from './QualityFollowupSection';
import WorkflowAuditAndUpdatesTab from './WorkflowAuditAndUpdatesTab';

interface Props {
  complaintId: number;
  users: { id: number; full_name: string }[];
}

export default function JobCardWorkflowPanel({ complaintId, users }: Props) {
  const { data: wf, isLoading, error } = useGetVSWorkflowCaseQuery(complaintId);
  const [subTab, setSubTab] = useState(0);

  if (isLoading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 5 }}>
        <CircularProgress size={28} />
      </Box>
    );
  }

  if (error || !wf) {
    return <Alert severity="error">Failed to load Breakdown &amp; Quality workflow for this Job Card.</Alert>;
  }

  const br = wf.breakdown_request;

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      {/* Stage & SLA Summary Strip */}
      <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2, bgcolor: '#F8FAF8' }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
          <Box>
            <Typography variant="caption" color="text.secondary" display="block">
              Request {br.request_no} ({br.report_channel} • {br.priority}) • VIN: {br.vin_chassis_no || '—'} • Kit: {br.retrofit_kit_no || '—'}
            </Typography>
            <Typography variant="subtitle2" fontWeight={800} color="#023020">
              Current Stage: {br.workflow_stage.replace(/_/g, ' ')} {br.current_owner_name ? `• Owner: ${br.current_owner_name}` : ''}
            </Typography>
            {br.next_action && (
              <Typography variant="caption" color="text.secondary">
                Next Action: {br.next_action} {br.next_action_due_at ? `• Due: ${formatDateTime(br.next_action_due_at)}` : ''}
              </Typography>
            )}
          </Box>
          <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
            <Chip size="small" label={`Downtime: ${wf.downtime_hours}h`} color={wf.is_over_48h ? 'error' : 'default'} />
            {br.sla_paused && <Chip size="small" label="SLA Paused" color="info" />}
            <Chip size="small" label={br.is_closed ? 'Workflow Closed' : 'Workflow Active'} color={br.is_closed ? 'success' : 'primary'} />
          </Box>
        </Box>
      </Paper>

      <Tabs
        value={subTab}
        onChange={(_, v) => setSubTab(v)}
        variant="scrollable"
        scrollButtons="auto"
        sx={{ minHeight: 36, borderBottom: '1px solid #E4EBE1', '& .MuiTab-root': { minHeight: 36, textTransform: 'none', fontWeight: 700, fontSize: 12.5 } }}
      >
        <Tab label="1–4. FIR, SOP Diagnosis & OEM" />
        <Tab label="5–9. Warranty, Consent, HO & Parts" />
        <Tab label="10–13. >48h Support, Repair, PDIR & Delivery" />
        <Tab label="14–15. Returns, OEM Inspection & RCA/8D" />
        <Tab label="16. Customer Updates & Audit Log" />
      </Tabs>

      {subTab === 0 && <IntakeAndDiagnosisSection wf={wf} users={users} />}
      {subTab === 1 && <ApprovalsAndPartsSection wf={wf} users={users} />}
      {subTab === 2 && <DowntimeRepairPdirDeliverySection wf={wf} users={users} />}
      {subTab === 3 && <QualityFollowupSection wf={wf} users={users} />}
      {subTab === 4 && <WorkflowAuditAndUpdatesTab wf={wf} />}
    </Box>
  );
}
