import React, { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Paper,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  Typography,
} from '@mui/material';
import EmptyState from '@/components/ui/EmptyState';
import { useToast } from '@/components/ui/ToastHost';
import { formatDateTime } from '@/utils/format';
import {
  useGetVSFailedPartReturnsQuery,
  useGetVSRCA8DActionsQuery,
  useSaveVSOEMInspectionMutation,
  useSaveVSSupplierNPDReviewMutation,
  useUpdateVSFailedPartReturnMutation,
  useUpdateVSRCA8DActionMutation,
} from '@/api/vsWorkflowApi';

export default function QualityActionsStandaloneTab() {
  const { showToast } = useToast();
  const [tab, setTab] = useState(0);
  const { data: returns = [], isLoading: loadingReturns } = useGetVSFailedPartReturnsQuery();
  const { data: rcas = [], isLoading: loadingRcas } = useGetVSRCA8DActionsQuery();
  const [updateReturn] = useUpdateVSFailedPartReturnMutation();
  const [saveInspection] = useSaveVSOEMInspectionMutation();
  const [updateRca] = useUpdateVSRCA8DActionMutation();
  const [saveNpd] = useSaveVSSupplierNPDReviewMutation();

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <div>
        <Typography variant="h6" fontWeight={800} color="#023020">
          Failed-Part Returns, OEM Inspections &amp; RCA/8D Follow-Up
        </Typography>
        <Typography variant="caption" color="text.secondary">
          Independent quality lifecycle — remains open and actionable after vehicle delivery and Job Card closure
        </Typography>
      </div>

      <Alert severity="info">
        Closing a service Job Card does not close these quality records. Each return, OEM inspection, RCA/8D, and Supplier/NPD review closes only when its own criteria are met.
      </Alert>

      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ borderBottom: '1px solid #E4EBE1' }}>
        <Tab label={`Failed-Part Returns & OEM Inspection (${returns.length})`} sx={{ textTransform: 'none', fontWeight: 700 }} />
        <Tab label={`RCA / 8D & Supplier/NPD Follow-Up (${rcas.length})`} sx={{ textTransform: 'none', fontWeight: 700 }} />
      </Tabs>

      {tab === 0 && (
        <Paper variant="outlined" sx={{ borderRadius: 2 }}>
          {loadingReturns ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress size={28} /></Box>
          ) : returns.length === 0 ? (
            <EmptyState title="No failed-part returns logged" hint="Failed-part returns created on Job Cards will appear here." />
          ) : (
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Return #</TableCell>
                    <TableCell>VIN / Part / Serial</TableCell>
                    <TableCell>RMA &amp; Due Date</TableCell>
                    <TableCell>Return Status</TableCell>
                    <TableCell>OEM Inspection (7wd)</TableCell>
                    <TableCell align="right">Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {returns.map((f) => (
                    <TableRow key={f.id}>
                      <TableCell><strong>{f.return_no}</strong></TableCell>
                      <TableCell>
                        <Typography variant="body2">{f.part_name}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          VIN: {f.vin_chassis_no || '—'} • SN: {f.component_serial_no || '—'}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2">RMA: {f.rma_number || '—'}</Typography>
                        <Typography variant="caption" color="text.secondary">Due: {formatDateTime(f.due_date)}</Typography>
                      </TableCell>
                      <TableCell><Chip size="small" label={f.status} color={f.status === 'CLOSED' ? 'success' : 'warning'} /></TableCell>
                      <TableCell>
                        {f.inspection ? (
                          <Chip size="small" label={`${f.inspection.status}${f.inspection.cause_category ? ` (${f.inspection.cause_category})` : ''}`} color={f.inspection.status === 'COMPLETED' ? 'success' : 'info'} />
                        ) : 'Not Started'}
                      </TableCell>
                      <TableCell align="right">
                        <Box sx={{ display: 'flex', gap: 0.75, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                          {f.status !== 'RECEIVED' && f.status !== 'INSPECTED' && f.status !== 'CLOSED' && (
                            <Button
                              size="small"
                              variant="outlined"
                              onClick={async () => {
                                await updateReturn({ returnId: f.id, complaintId: f.complaint_id, body: { status: 'RECEIVED' } }).unwrap();
                                showToast('Marked received at OEM.', 'success');
                              }}
                              sx={{ textTransform: 'none' }}
                            >
                              Mark Received
                            </Button>
                          )}
                          {(!f.inspection || f.inspection.status !== 'COMPLETED') && (
                            <Button
                              size="small"
                              variant="contained"
                              color="info"
                              onClick={async () => {
                                await saveInspection({ returnId: f.id, complaintId: f.complaint_id, body: { cause_category: 'SUPPLIER', findings: 'Inspection verified', status: 'COMPLETED' } }).unwrap();
                                showToast('OEM Inspection completed.', 'success');
                              }}
                              sx={{ textTransform: 'none' }}
                            >
                              Complete Inspection
                            </Button>
                          )}
                          {f.status !== 'CLOSED' && (
                            <Button
                              size="small"
                              color="success"
                              onClick={async () => {
                                await updateReturn({ returnId: f.id, complaintId: f.complaint_id, body: { status: 'CLOSED' } }).unwrap();
                                showToast('Failed-part return closed.', 'success');
                              }}
                              sx={{ textTransform: 'none' }}
                            >
                              Close
                            </Button>
                          )}
                        </Box>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Paper>
      )}

      {tab === 1 && (
        <Paper variant="outlined" sx={{ borderRadius: 2 }}>
          {loadingRcas ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress size={28} /></Box>
          ) : rcas.length === 0 ? (
            <EmptyState title="No RCA/8D actions open" hint="RCA/8D and Supplier/NPD actions created on Job Cards will appear here." />
          ) : (
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>8D Action #</TableCell>
                    <TableCell>Severity &amp; Due</TableCell>
                    <TableCell>Owner &amp; Supplier</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell>Supplier / NPD / FMEA</TableCell>
                    <TableCell align="right">Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rcas.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell><strong>{a.action_no}</strong></TableCell>
                      <TableCell>
                        <Chip size="small" label={a.severity} color={a.severity === 'MAJOR' ? 'error' : a.severity === 'MEDIUM' ? 'warning' : 'default'} sx={{ mr: 0.5 }} />
                        <Typography variant="caption" color="text.secondary">{formatDateTime(a.due_date)}</Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2">{a.owner_name || 'Unassigned'}</Typography>
                        <Typography variant="caption" color="text.secondary">{a.supplier_name || 'No supplier'}</Typography>
                      </TableCell>
                      <TableCell><Chip size="small" label={a.status} color={a.status === 'CLOSED' ? 'success' : 'warning'} /></TableCell>
                      <TableCell>
                        {a.supplier_npd_review ? (
                          <Chip size="small" label={`${a.supplier_npd_review.status} • FMEA: ${a.supplier_npd_review.fmea_updated ? 'Yes' : 'No'}`} color={a.supplier_npd_review.status === 'CLOSED' ? 'success' : 'info'} />
                        ) : '—'}
                      </TableCell>
                      <TableCell align="right">
                        <Box sx={{ display: 'flex', gap: 0.75, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                          {a.supplier_npd_review && a.supplier_npd_review.status !== 'CLOSED' && (
                            <Button
                              size="small"
                              variant="outlined"
                              onClick={async () => {
                                await saveNpd({ actionId: a.id, complaintId: a.complaint_id, body: { fmea_updated: true, capa_closure_verified: true, status: 'CLOSED' } }).unwrap();
                                showToast('Supplier/NPD FMEA review closed.', 'success');
                              }}
                              sx={{ textTransform: 'none' }}
                            >
                              Verify FMEA &amp; Close NPD
                            </Button>
                          )}
                          {a.status !== 'CLOSED' && (
                            <Button
                              size="small"
                              variant="contained"
                              color="success"
                              onClick={async () => {
                                await updateRca({
                                  actionId: a.id,
                                  complaintId: a.complaint_id,
                                  body: {
                                    corrective_action: a.corrective_action || 'Corrective action verified',
                                    preventive_action: a.preventive_action || 'Preventive control verified',
                                    approve: true,
                                    status: 'CLOSED',
                                  },
                                }).unwrap();
                                showToast('RCA/8D closed.', 'success');
                              }}
                              sx={{ textTransform: 'none' }}
                            >
                              Approve &amp; Close 8D
                            </Button>
                          )}
                        </Box>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Paper>
      )}
    </Box>
  );
}
