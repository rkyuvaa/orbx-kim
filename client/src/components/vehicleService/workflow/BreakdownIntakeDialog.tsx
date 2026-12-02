import React, { useState } from 'react';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  TextField,
  Typography,
} from '@mui/material';
import { AppDropdown } from '@/components/ui/AppDropdown';
import { useToast } from '@/components/ui/ToastHost';
import { useApplicationsQuery } from '@/api/applicationsApi';
import { useBranchesQuery, useUsersQuery } from '@/api/mastersApi';
import { useGetVSKitsQuery, useGetVSVehiclesQuery } from '@/api/vehicleServiceApi';
import { useCreateVSBreakdownRequestMutation } from '@/api/vsWorkflowApi';
import type { BreakdownChannel, BreakdownPriority } from '@/types/vsWorkflow';
import StageEvidenceField from './StageEvidenceField';

interface BreakdownIntakeDialogProps {
  open: boolean;
  onClose: () => void;
  onCreated?: () => void;
}

export default function BreakdownIntakeDialog({ open, onClose, onCreated }: BreakdownIntakeDialogProps) {
  const { showToast } = useToast();
  const { data: users = [] } = useUsersQuery();
  const { data: branches = [] } = useBranchesQuery();
  const { data: appsResp } = useApplicationsQuery({ page_size: 100 });
  const customers = appsResp?.items || [];
  const { data: vehicles = [] } = useGetVSVehiclesQuery();
  const { data: kits = [] } = useGetVSKitsQuery();
  const [createBreakdown, { isLoading }] = useCreateVSBreakdownRequestMutation();

  const [channel, setChannel] = useState<BreakdownChannel>('CALL_CENTER');
  const [priority, setPriority] = useState<BreakdownPriority>('P1');
  const [customerAppId, setCustomerAppId] = useState<number | ''>('');
  const [serviceCenterId, setServiceCenterId] = useState<number | ''>('');
  const [vehicleId, setVehicleId] = useState<number | ''>('');
  const [kitId, setKitId] = useState<number | ''>('');
  const [advisorId, setAdvisorId] = useState<number | ''>('');

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [reportedByName, setReportedByName] = useState('');
  const [reportedByPhone, setReportedByPhone] = useState('');
  const [vinChassisNo, setVinChassisNo] = useState('');
  const [vehicleRegNo, setVehicleRegNo] = useState('');
  const [retrofitKitNo, setRetrofitKitNo] = useState('');
  const [batterySerialNo, setBatterySerialNo] = useState('');
  const [motorSerialNo, setMotorSerialNo] = useState('');
  const [breakdownAt, setBreakdownAt] = useState(() => new Date().toISOString().slice(0, 16));
  const [breakdownLocation, setBreakdownLocation] = useState('');
  const [gpsLat, setGpsLat] = useState('');
  const [gpsLng, setGpsLng] = useState('');
  const [odometerKm, setOdometerKm] = useState<string>('');
  const [batterySocPct, setBatterySocPct] = useState<string>('');
  const [vocDescription, setVocDescription] = useState('');
  const [evidenceUrls, setEvidenceUrls] = useState<string[]>([]);

  const handleCustomerSelect = (val: number | '') => {
    setCustomerAppId(val);
    if (!val) return;
    const app = customers.find((a) => a.id === Number(val));
    if (app) {
      setCustomerName(app.customer_name || '');
      if (app.customer_phone) setCustomerPhone(app.customer_phone);
      if (!reportedByName) setReportedByName(app.customer_name || '');
      if (!reportedByPhone && app.customer_phone) setReportedByPhone(app.customer_phone);
      if (app.vehicle_number && !vehicleRegNo) setVehicleRegNo(app.vehicle_number);
    }
  };

  const handleVehicleSelect = (val: number | '') => {
    setVehicleId(val);
    if (!val) return;
    const veh = vehicles.find((v) => v.id === Number(val));
    if (veh) {
      if (veh.owner_name) setCustomerName(veh.owner_name);
      if (veh.owner_phone && /\d{5,}/.test(veh.owner_phone)) {
        setCustomerPhone(veh.owner_phone);
        if (!reportedByPhone) setReportedByPhone(veh.owner_phone);
      }
      if (!reportedByName && veh.owner_name) setReportedByName(veh.owner_name);
      setVehicleRegNo(veh.vehicle_number || '');
      setVinChassisNo(veh.chassis_number || '');
      if (veh.kit_id) setKitId(veh.kit_id);
      if (veh.kit_number) setRetrofitKitNo(veh.kit_number);
      const bat = veh.components?.find((c) => c.component_type?.toUpperCase().includes('BATTERY'));
      const mot = veh.components?.find((c) => c.component_type?.toUpperCase().includes('MOTOR'));
      if (bat) setBatterySerialNo(bat.serial_number);
      if (mot) setMotorSerialNo(mot.serial_number);
    }
  };

  const handleSubmit = async () => {
    const missing: string[] = [];
    if (!customerName.trim()) missing.push('Customer Name');
    if (!customerPhone.trim()) missing.push('Customer Phone');
    if (!breakdownLocation.trim()) missing.push('Breakdown Location');
    if (!vocDescription.trim()) missing.push('VOC / Complaint Description');
    if (missing.length > 0) {
      showToast(`Required fields missing: ${missing.join(', ')}.`, 'warning');
      return;
    }
    try {
      await createBreakdown({
        report_channel: channel,
        priority,
        customer_application_id: customerAppId ? Number(customerAppId) : undefined,
        service_center_id: serviceCenterId ? Number(serviceCenterId) : undefined,
        vehicle_id: vehicleId ? Number(vehicleId) : undefined,
        kit_id: kitId ? Number(kitId) : undefined,
        assigned_advisor_id: advisorId ? Number(advisorId) : undefined,
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim(),
        reported_by_name: (reportedByName || customerName).trim(),
        reported_by_phone: (reportedByPhone || customerPhone).trim(),
        vin_chassis_no: vinChassisNo.trim() || undefined,
        vehicle_reg_no: vehicleRegNo.trim() || undefined,
        retrofit_kit_no: retrofitKitNo.trim() || undefined,
        battery_serial_no: batterySerialNo.trim() || undefined,
        motor_serial_no: motorSerialNo.trim() || undefined,
        breakdown_at: breakdownAt ? new Date(breakdownAt).toISOString() : undefined,
        breakdown_location: breakdownLocation.trim(),
        gps_latitude: gpsLat ? Number(gpsLat) : undefined,
        gps_longitude: gpsLng ? Number(gpsLng) : undefined,
        odometer_km: odometerKm ? Number(odometerKm) : undefined,
        battery_soc_pct: batterySocPct ? Number(batterySocPct) : undefined,
        voc_description: vocDescription.trim(),
        evidence_urls: evidenceUrls,
      }).unwrap();
      showToast('Breakdown Request created and response timer started.', 'success');
      onCreated?.();
      onClose();
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to create breakdown request.', 'error');
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ fontWeight: 800 }}>Stage 1: Log Breakdown Request (Starts Response Timer)</DialogTitle>
      <DialogContent dividers>
        <Grid container spacing={1.75} sx={{ mt: 0.25 }}>
          <Grid item xs={12} sm={4}>
            <AppDropdown
              label="Report Channel"
              value={channel}
              options={[
                { value: 'DEALER', label: 'Dealer' },
                { value: 'RSA', label: 'RSA' },
                { value: 'CALL_CENTER', label: 'Call Center' },
                { value: 'QR', label: 'QR Code' },
              ]}
              onChange={(v) => setChannel(v as BreakdownChannel)}
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <AppDropdown
              label="Priority"
              value={priority}
              options={[
                { value: 'P1', label: 'P1 (Critical Immobilized)' },
                { value: 'P2', label: 'P2 (High / Functional)' },
                { value: 'OTHER', label: 'Other' },
              ]}
              onChange={(v) => setPriority(v as BreakdownPriority)}
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <AppDropdown
              label="Assigned Service Advisor"
              value={advisorId}
              allowEmpty
              emptyLabel="Select Advisor"
              options={users.map((u) => ({ value: u.id, label: u.full_name }))}
              onChange={(v) => setAdvisorId(v as number | '')}
            />
          </Grid>

          <Grid item xs={12} sm={4}>
            <AppDropdown
              label="Customer (CRM Account)"
              value={customerAppId}
              allowEmpty
              emptyLabel={customers.length ? 'Select CRM Customer' : 'No CRM Customers Found'}
              options={customers.map((c) => ({ value: c.id, label: `${c.customer_name} (${c.customer_phone || c.app_no})` }))}
              onChange={(v) => handleCustomerSelect(v as number | '')}
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <AppDropdown
              label="Dealer / Service Center"
              value={serviceCenterId}
              allowEmpty
              emptyLabel={branches.length ? 'Select Service Center' : 'No Centers (Add in Config → 7)'}
              options={branches.map((b) => ({ value: b.id, label: b.name }))}
              onChange={(v) => setServiceCenterId(v as number | '')}
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <AppDropdown
              label="Registered Vehicle (Optional)"
              value={vehicleId}
              allowEmpty
              emptyLabel="Lookup / New Vehicle"
              options={vehicles.map((v) => ({ value: v.id, label: `${v.vehicle_number} (${v.owner_name})` }))}
              onChange={(v) => handleVehicleSelect(v as number | '')}
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <AppDropdown
              label="Retrofit Kit (Optional)"
              value={kitId}
              allowEmpty
              emptyLabel={kits.length ? 'Select Kit' : 'No Kits Configured'}
              options={kits.map((k) => ({ value: k.id, label: `${k.kit_number} - ${k.kit_name}` }))}
              onChange={(v) => setKitId(v as number | '')}
            />
          </Grid>

          <Grid item xs={12} sm={4}>
            <TextField label="Customer Name *" size="small" fullWidth value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={4}>
            <TextField label="Customer Phone *" size="small" fullWidth value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={3}>
            <TextField label="Reported By" size="small" fullWidth value={reportedByName} onChange={(e) => setReportedByName(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={3}>
            <TextField label="Reporter Phone" size="small" fullWidth value={reportedByPhone} onChange={(e) => setReportedByPhone(e.target.value)} />
          </Grid>

          <Grid item xs={12} sm={3}>
            <TextField label="VIN / Chassis No" size="small" fullWidth value={vinChassisNo} onChange={(e) => setVinChassisNo(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={3}>
            <TextField label="Vehicle Registration No" size="small" fullWidth value={vehicleRegNo} onChange={(e) => setVehicleRegNo(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={3}>
            <TextField label="Retrofit Kit No" size="small" fullWidth value={retrofitKitNo} onChange={(e) => setRetrofitKitNo(e.target.value)} />
          </Grid>

          <Grid item xs={12} sm={3}>
            <TextField label="Battery Serial No" size="small" fullWidth value={batterySerialNo} onChange={(e) => setBatterySerialNo(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={3}>
            <TextField label="Motor Serial No" size="small" fullWidth value={motorSerialNo} onChange={(e) => setMotorSerialNo(e.target.value)} />
          </Grid>
          <Grid item xs={6} sm={3}>
            <TextField label="Odometer (km)" type="number" size="small" fullWidth value={odometerKm} onChange={(e) => setOdometerKm(e.target.value)} />
          </Grid>
          <Grid item xs={6} sm={3}>
            <TextField label="Battery SOC %" type="number" size="small" fullWidth value={batterySocPct} onChange={(e) => setBatterySocPct(e.target.value)} />
          </Grid>

          <Grid item xs={12} sm={4}>
            <TextField
              label="Breakdown Date & Time"
              type="datetime-local"
              size="small"
              fullWidth
              InputLabelProps={{ shrink: true }}
              value={breakdownAt}
              onChange={(e) => setBreakdownAt(e.target.value)}
            />
          </Grid>
          <Grid item xs={6} sm={4}>
            <TextField label="GPS Latitude (Optional)" type="number" size="small" fullWidth value={gpsLat} onChange={(e) => setGpsLat(e.target.value)} />
          </Grid>
          <Grid item xs={6} sm={4}>
            <TextField label="GPS Longitude (Optional)" type="number" size="small" fullWidth value={gpsLng} onChange={(e) => setGpsLng(e.target.value)} />
          </Grid>
          <Grid item xs={12}>
            <TextField label="Breakdown Location *" placeholder="Street, Highway km marker, Landmark, City" size="small" fullWidth value={breakdownLocation} onChange={(e) => setBreakdownLocation(e.target.value)} />
          </Grid>

          <Grid item xs={12}>
            <TextField
              label="Customer Complaint / Voice of Customer (VOC) *"
              size="small"
              fullWidth
              multiline
              rows={2}
              value={vocDescription}
              onChange={(e) => setVocDescription(e.target.value)}
            />
          </Grid>
          <Grid item xs={12}>
            <StageEvidenceField label="Photos, Videos & Breakdown Evidence" urls={evidenceUrls} onChange={setEvidenceUrls} />
            <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, display: 'block' }}>
              Response timer and vehicle downtime clock start immediately upon submission.
            </Typography>
          </Grid>
        </Grid>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 1.5 }}>
        <Button onClick={onClose} sx={{ textTransform: 'none' }}>Cancel</Button>
        <Button variant="contained" onClick={handleSubmit} disabled={isLoading} sx={{ textTransform: 'none', fontWeight: 700, bgcolor: '#023020' }}>
          {isLoading ? 'Submitting...' : 'Submit Breakdown Request'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
