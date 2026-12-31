import { useEffect, useState } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
  Autocomplete,
  Box,
  Button,
  Chip,
  createFilterOptions,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  InputAdornment,
  Menu,
  MenuItem,
  Paper,
  Select,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import { Archive, ArrowLeft, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Clock, Plus, Save, Sparkles, XCircle } from 'lucide-react';
import { Controller, useForm } from 'react-hook-form';
import StandardDateInput from '@/components/common/StandardDateInput';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import {
  useGetApplicationQuery,
  useUpdateApplicationMutation,
  useApplicationActivityQuery,
  useCreateApplicationActivityMutation,
  usePlannedActivitiesQuery,
  useCreatePlannedActivityMutation,
  useUpdatePlannedActivityMutation,
  useVerificationDocumentsQuery,
  useMatchingApplicationIdsQuery,
} from '@/api/applicationsApi';
import {
  useActivityTypesQuery,
  useCreateDropdownOptionMutation,
  useDropdownOptionsQuery,
  useFinanceCompaniesQuery,
  useStagesByModuleQuery,
  useTabsByModuleQuery,
  useVehicleModelsQuery,
  useUsersQuery,
} from '@/api/mastersApi';
import ControlledTextField from '@/components/ui/ControlledTextField';
import { useAppSelector } from '@/app/hooks';
import { usePermission } from '@/context/AuthPermissionContext';
import { useToast } from '@/components/ui/ToastHost';
import DynamicFieldEngine from '@/components/fields/DynamicFieldEngine';
import DocumentVerificationPanel from '@/components/fields/DocumentVerificationPanel';
import FinalSubmissionPanel from '@/components/fields/FinalSubmissionPanel';
import { formatDate, formatDateTime } from '@/utils/format';

const editSchema = z.object({
  customer_name: z.string().min(2, 'Customer name is required'),
  customer_phone: z.string().min(8, 'Valid phone number required').max(20),
  vehicle_number: z.string().optional(),
  vehicle_model_id: z.string().optional(),
  vehicle_year: z.string().optional(),
  fuel_type: z.string().optional(),
  customer_status: z.string().optional(),
  lead_source: z.string().optional(),
  coupon_code: z.string().optional(),
  area: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  assigned_to: z.string().optional(),
  notes: z.string().optional(),
  vehicle_price: z.coerce.number().optional().default(0),
  down_payment: z.coerce.number().optional().default(0),
  amount: z.coerce.number().optional().default(0),
  finance_company_id: z.string().optional(),
});

type EditForm = z.infer<typeof editSchema>;

const planSchema = z.object({
  activity_type_name: z.string().min(1, 'Select an activity type'),
  subject: z.string().min(2, 'Activity subject/title is required'),
  due_date: z.string().optional(),
  notes: z.string().optional(),
  assigned_to: z.string().optional(),
});

type PlanForm = z.infer<typeof planSchema>;

const lostSchema = z.object({
  lost_reason: z.string().trim().min(1, 'Please select a lost reason'),
  lost_remarks: z.string().optional().default(''),
});

type LostForm = z.infer<typeof lostSchema>;

export default function LeadDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { isAdmin } = usePermission();
  const currentUser = useAppSelector((state) => state.auth.user);
  const isFinancierLocked = Boolean(currentUser?.finance_company_id && !isAdmin);
  const appId = Number(id);

  const { data: lead, isFetching, error: leadError } = useGetApplicationQuery(appId, { skip: !appId });

  const { data: activityLogs = [] } = useApplicationActivityQuery(appId, { skip: !appId });
  const { data: plannedActivities = [] } = usePlannedActivitiesQuery(appId, { skip: !appId });
  const { data: activityTypes = [] } = useActivityTypesQuery();
  const [updateApplication, { isLoading: isUpdating }] = useUpdateApplicationMutation();
  const [createPlannedActivity, { isLoading: creatingPlanned }] = useCreatePlannedActivityMutation();
  const [updatePlannedActivity] = useUpdatePlannedActivityMutation();
  const [createApplicationActivity, { isLoading: creatingLog }] = useCreateApplicationActivityMutation();

  const { data: models = [], isFetching: loadingModels } = useVehicleModelsQuery();
  const { data: companies = [] } = useFinanceCompaniesQuery();
  const { data: users = [] } = useUsersQuery();
  const { data: fuelTypes = [] } = useDropdownOptionsQuery('fuel_type');
  const { data: customerStatuses = [] } = useDropdownOptionsQuery('customer_status');
  const { data: sources = [] } = useDropdownOptionsQuery('lead_source');
  const { data: lostReasons = [] } = useDropdownOptionsQuery('lost_reason');
  const { data: cities = [] } = useDropdownOptionsQuery('city');
  const { data: states = [] } = useDropdownOptionsQuery('state');
  const [createDropdownOption] = useCreateDropdownOptionMutation();
  const cityFilterOptions = createFilterOptions<{ id?: number; label: string; value: string; inputValue?: string }>();

  const handleSelectOrCreateCity = async (rawLabel: string) => {
    const trimmed = rawLabel.trim();
    if (!trimmed) {
      setValue('city', '');
      return;
    }
    const existing = cities.find(
      (c) => c.label.toLowerCase() === trimmed.toLowerCase() || c.value.toLowerCase() === trimmed.toLowerCase()
    );
    if (existing) {
      setValue('city', existing.value);
      return;
    }
    const slug = trimmed.toLowerCase().replace(/\s+/g, '_');
    try {
      const created = await createDropdownOption({
        category: 'city',
        label: trimmed,
        value: slug,
        order_index: cities.length + 1,
        is_active: true,
      }).unwrap();
      setValue('city', created.value);
      showToast(`Added city "${created.label}"`, 'success');
    } catch {
      setValue('city', slug);
    }
  };

  const location = useLocation();
  const isOpportunity = lead?.status ? lead.status.toUpperCase() !== 'LEAD' : false;
  const isOppUrl = location.pathname.startsWith('/opportunities');
  const isCustomerUrl = location.pathname.startsWith('/customers');
  const { data: verificationDocs = [] } = useVerificationDocumentsQuery(appId, {
    skip: !appId || !(isOpportunity || isOppUrl),
  });
  const avgOcrScore = verificationDocs.length
    ? Math.round(
        verificationDocs.reduce((acc, d) => acc + (d.quality_score || 0), 0) /
          verificationDocs.length,
      )
    : 0;
  const targetModule = (isOpportunity || isOppUrl) ? 'OPPORTUNITY' : 'LEAD';
  const backTarget = isCustomerUrl ? '/customers' : (isOpportunity || isOppUrl) ? '/opportunities' : '/leads';
  const backLabel = isCustomerUrl ? 'Back to Customers' : (isOpportunity || isOppUrl) ? 'Back to Opportunities' : 'Back to Leads';
  const entityLabel = isCustomerUrl ? 'Customer' : (isOpportunity || isOppUrl) ? 'Opportunity' : 'Lead';
  const detailTitle = `${entityLabel} Details`;
  const listModule = isCustomerUrl ? 'CUSTOMER' : (isOpportunity || isOppUrl) ? 'OPPORTUNITY' : 'LEAD';
  const { data: matchingIdsData } = useMatchingApplicationIdsQuery(
    { module: listModule },
    { skip: !appId },
  );
  const navIds = matchingIdsData?.ids ?? [];
  const currentNavIdx = navIds.indexOf(appId);
  const prevId = currentNavIdx > 0 ? navIds[currentNavIdx - 1] : null;
  const nextId = currentNavIdx >= 0 && currentNavIdx < navIds.length - 1 ? navIds[currentNavIdx + 1] : null;

  const { data: crmTabs = [] } = useTabsByModuleQuery(targetModule);
  const { data: moduleStages = [] } = useStagesByModuleQuery(targetModule);

  const extraCrmTabs = crmTabs.filter((t) => {
    if (!t.is_active) return false;
    const code = (t.code || '').toLowerCase().trim();
    const name = (t.name || '').toLowerCase().trim();
    if (['general', 'lead_details', 'all_leads', 'all_opportunities'].includes(code)) {
      return false;
    }
    if (
      name === detailTitle.toLowerCase() ||
      name === 'lead details' ||
      name === 'all leads' ||
      name === 'all opportunities'
    ) {
      return false;
    }
    return true;
  });

  const [activeLeadTabCode, setActiveLeadTabCode] = useState<string>('general');
  const [sideTab, setSideTab] = useState(0);
  const [planDialogOpen, setPlanDialogOpen] = useState(false);
  const [moveMenuAnchor, setMoveMenuAnchor] = useState<null | HTMLElement>(null);
  const [lostDialogOpen, setLostDialogOpen] = useState(false);
  const [manualLogText, setManualLogText] = useState('');

  useEffect(() => {
    setActiveLeadTabCode('general');
  }, [appId, targetModule]);

  const {
    control,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<EditForm>({
    resolver: zodResolver(editSchema),
    defaultValues: {
      customer_name: '',
      customer_phone: '',
      vehicle_number: '',
      vehicle_model_id: '',
      vehicle_year: '',
      fuel_type: '',
      customer_status: '',
      lead_source: '',
      coupon_code: '',
      area: '',
      city: '',
      state: '',
      assigned_to: '',
      notes: '',
      vehicle_price: 0,
      down_payment: 0,
      amount: 0,
      finance_company_id: '',
    },
  });

  const {
    control: planControl,
    handleSubmit: handleSubmitPlan,
    reset: resetPlan,
    setValue: setPlanValue,
    watch: watchPlan,
    formState: { errors: planErrors },
  } = useForm<PlanForm>({
    resolver: zodResolver(planSchema),
    defaultValues: { activity_type_name: '', subject: '', due_date: '', notes: '', assigned_to: '' },
  });

  const {
    control: lostControl,
    handleSubmit: handleSubmitLost,
    reset: resetLost,
    setValue: setLostValue,
    watch: watchLost,
    formState: { errors: lostErrors },
  } = useForm<LostForm>({
    resolver: zodResolver(lostSchema),
    defaultValues: { lost_reason: '', lost_remarks: '' },
  });

  const modelId = watch('vehicle_model_id');
  const selectedFuelType = watch('fuel_type');
  const selectedCustomerStatus = watch('customer_status');
  const selectedSource = watch('lead_source');
  const selectedCity = watch('city');
  const selectedState = watch('state');
  const selectedAssignedTo = watch('assigned_to');
  const selectedFinanceCompanyId = watch('finance_company_id');

  useEffect(() => {
    if (lead) {
      reset({
        customer_name: lead.customer_name || '',
        customer_phone: lead.customer_phone || '',
        vehicle_number: lead.vehicle_number || '',
        vehicle_model_id: lead.vehicle_model_id ? String(lead.vehicle_model_id) : '',
        vehicle_year: lead.vehicle_year || '',
        fuel_type: lead.fuel_type || '',
        customer_status: lead.customer_status || '',
        lead_source: lead.lead_source || '',
        coupon_code: lead.coupon_code || '',
        area: lead.area || '',
        city: lead.city || '',
        state: lead.state || '',
        assigned_to: lead.assigned_to ? String(lead.assigned_to) : '',
        notes: lead.notes || '',
        vehicle_price: lead.vehicle_price ?? 0,
        down_payment: lead.down_payment ?? 0,
        amount: lead.amount ?? 0,
        finance_company_id: lead.finance_company_id ? String(lead.finance_company_id) : '',
      });
    }
  }, [lead, reset]);

  const selectedModel = models.find((m) => String(m.id) === modelId);

  const onSubmit = async (values: EditForm) => {
    if (!lead) return;
    try {
      const selectedModelForSubmit = models.find((m) => String(m.id) === values.vehicle_model_id);
      await updateApplication({
        id: lead.id,
        body: {
          customer_name: values.customer_name,
          customer_phone: values.customer_phone,
          vehicle: selectedModelForSubmit ? selectedModelForSubmit.name : (values.vehicle_model_id ? lead.vehicle : ''),
          vehicle_number: values.vehicle_number?.trim() || null,
          vehicle_model_id: values.vehicle_model_id ? Number(values.vehicle_model_id) : null,
          vehicle_year: values.vehicle_year?.trim() || null,
          fuel_type: values.fuel_type || null,
          customer_status: values.customer_status || null,
          lead_source: values.lead_source || null,
          coupon_code: values.coupon_code?.trim() || null,
          area: values.area?.trim() || null,
          city: values.city?.trim() || null,
          state: values.state?.trim() || null,
          assigned_to: values.assigned_to ? Number(values.assigned_to) : null,
          notes: values.notes?.trim() || null,
          amount: lead.amount ?? 0,
          status: lead.status,
          vehicle_price: lead.vehicle_price ?? 0,
          down_payment: lead.down_payment ?? 0,
          finance_company_id: values.finance_company_id ? Number(values.finance_company_id) : null,
        } as any,
      }).unwrap();
      showToast(`${entityLabel} ${lead.app_no} updated`, 'success');
    } catch (err) {
      const errData = (err as { data?: { detail?: unknown } })?.data;
      let detailMsg = `Could not update the ${entityLabel.toLowerCase()}`;
      if (typeof errData?.detail === 'string') {
        detailMsg = errData.detail;
      } else if (Array.isArray(errData?.detail)) {
        detailMsg = errData.detail.map((d: { msg?: string }) => d.msg || 'Invalid field').join(', ');
      }
      showToast(detailMsg, 'error');
    }
  };

  const onPlanSubmit = async (values: PlanForm) => {
    if (!lead) return;
    try {
      const matchedType = activityTypes.find((t) => t.name === values.activity_type_name);
      await createPlannedActivity({
        appId: lead.id,
        body: {
          activity_type_id: matchedType?.id ?? null,
          activity_type_name: values.activity_type_name,
          subject: values.subject,
          notes: values.notes,
          due_date: values.due_date ? new Date(values.due_date).toISOString() : null,
          assigned_to: values.assigned_to ? Number(values.assigned_to) : null,
        },
      }).unwrap();
      showToast('Activity planned successfully', 'success');
      resetPlan();
      setPlanDialogOpen(false);
    } catch (err) {
      const detail = (err as { data?: { detail?: string } })?.data?.detail;
      showToast(detail ?? 'Could not plan activity', 'error');
    }
  };

  const handleAddManualLog = async () => {
    if (!lead) return;
    const trimmed = manualLogText.trim();
    if (!trimmed) {
      showToast('Please enter a log message', 'error');
      return;
    }
    try {
      await createApplicationActivity({ appId: lead.id, message: trimmed }).unwrap();
      setManualLogText('');
      showToast('Log recorded', 'success');
    } catch (err) {
      const detail = (err as { data?: { detail?: string } })?.data?.detail;
      showToast(detail ?? 'Could not record log', 'error');
    }
  };

  const markCompleted = async (actId: number) => {
    if (!lead) return;
    try {
      await updatePlannedActivity({
        appId: lead.id,
        actId,
        body: { status: 'COMPLETED' },
      }).unwrap();
      showToast('Activity marked as completed', 'success');
    } catch {
      showToast('Could not update activity status', 'error');
    }
  };

  const { data: oppStages = [] } = useStagesByModuleQuery('OPPORTUNITY');

  const convertToOpportunity = async () => {
    if (!lead) return;
    try {
      const validOppStage = oppStages.find((s) => s.enabled && String(s.status).toUpperCase() !== 'LEAD')?.key || 'applications';
      await updateApplication({
        id: lead.id,
        body: {
          status: 'APPLICATION',
          stage_key: validOppStage,
          ...(selectedFinanceCompanyId
            ? { finance_company_id: Number(selectedFinanceCompanyId) }
            : {}),
        } as any,
      }).unwrap();
      showToast(`${lead.app_no} moved to Opportunity (${validOppStage.toUpperCase()})`, 'success');
      navigate('/opportunities');
    } catch {
      showToast('Could not convert to opportunity', 'error');
    }
  };

  const handleArchiveRecord = async () => {
    if (!lead) return;
    try {
      await updateApplication({
        id: lead.id,
        body: { is_archived: true },
      }).unwrap();
      showToast(`${lead.app_no} moved to Archive`, 'success');
      navigate(backTarget);
    } catch {
      showToast(`Could not archive ${entityLabel.toLowerCase()}`, 'error');
    }
  };

  const onLostSubmit = async (values: LostForm) => {
    if (!lead) return;
    try {
      await updateApplication({
        id: lead.id,
        body: {
          status: 'REJECTED',
          stage_key: 'lost',
          lost_reason: values.lost_reason,
          lost_remarks: values.lost_remarks?.trim() || null,
        },
      }).unwrap();
      showToast(`${lead.app_no} marked as Lost`, 'success');
      resetLost();
      setLostDialogOpen(false);
      navigate(backTarget);
    } catch {
      showToast(`Could not mark ${entityLabel.toLowerCase()} as lost`, 'error');
    }
  };

  if (isFetching && !lead) {
    return <div style={{ padding: 24, color: '#7A8B80' }}>Loading details...</div>;
  }

  if (!lead) {
    const errObj = leadError as { status?: number; data?: { detail?: string } } | undefined;
    const isForbidden = errObj?.status === 403;
    const errorTitle = isForbidden
      ? (typeof errObj?.data?.detail === 'string' && errObj.data.detail) || 'You do not have permission to access this record'
      : 'Record not found';
    return (
      <div style={{ padding: 24 }}>
        <Typography variant="h6" color="error">
          {errorTitle}
        </Typography>
        <Button onClick={() => navigate(backTarget)} sx={{ mt: 2 }}>
          {backLabel}
        </Button>
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
        <Button
          startIcon={<ArrowLeft size={16} />}
          onClick={() => navigate(backTarget)}
          sx={{ color: '#44584C', textTransform: 'none', fontWeight: 600 }}
        >
          {backLabel}
        </Button>

        {navIds.length > 0 && currentNavIdx !== -1 && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
            <Typography variant="caption" sx={{ color: '#7A8B80', fontWeight: 600, mr: 0.5 }}>
              {currentNavIdx + 1} / {navIds.length}
            </Typography>
            <Button
              size="small"
              variant="outlined"
              disabled={!prevId}
              onClick={() => prevId && navigate(`${backTarget}/${prevId}`)}
              title="Previous"
              sx={{
                minWidth: 34,
                px: 1,
                borderRadius: '8px',
                borderColor: '#D6E2D1',
                color: '#16231B',
                background: '#FFFFFF',
              }}
            >
              <ChevronLeft size={16} />
            </Button>
            <Button
              size="small"
              variant="outlined"
              disabled={!nextId}
              onClick={() => nextId && navigate(`${backTarget}/${nextId}`)}
              title="Next"
              sx={{
                minWidth: 34,
                px: 1,
                borderRadius: '8px',
                borderColor: '#D6E2D1',
                color: '#16231B',
                background: '#FFFFFF',
              }}
            >
              <ChevronRight size={16} />
            </Button>
          </Box>
        )}
      </div>

      <div className="two-col" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(300px, 360px)', gap: 20, alignItems: 'start', maxWidth: '100%' }}>
        <Paper sx={{ border: '1px solid #E4EBE1', borderRadius: '14px', p: 3, minWidth: 0, overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
            <div>
              <div style={{ fontSize: 19, fontWeight: 800, letterSpacing: -0.3, color: '#023020' }}>
                {lead.app_no}
              </div>
              <div style={{ fontSize: 14, color: '#7A8B80', marginTop: 3 }}>
                {detailTitle}
              </div>
            </div>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                padding: '4.5px 12px',
                borderRadius: 999,
                fontSize: 12.5,
                fontWeight: 700,
                background: '#F0F4EE',
                color: '#16C47F',
                border: '1px solid #C2E2BE',
                boxShadow: '0 1px 2px rgba(2, 48, 32, 0.06)',
                whiteSpace: 'nowrap',
              }}
            >
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background: '#16C47F',
                  boxShadow: '0 0 0 2.5px #E6F3EA, 0 0 6px rgba(8, 122, 61, 0.5)',
                  flexShrink: 0,
                }}
              />
              Last updated: {formatDateTime(lead.updated_at)}
            </span>
          </div>

          {/* Dynamic Module Tabs for this Lead + Status field at right end */}
          <Box
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1.5,
              borderBottom: '1px solid #E4EBE1',
              pb: 1.5,
              mb: 3,
            }}
          >
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
              <Button
                size="small"
                variant={activeLeadTabCode === 'general' ? 'contained' : 'outlined'}
                color={activeLeadTabCode === 'general' ? 'primary' : 'inherit'}
                onClick={() => setActiveLeadTabCode('general')}
                sx={{
                  borderRadius: '8px',
                  textTransform: 'none',
                  fontWeight: 700,
                  fontSize: 14,
                  px: 2,
                  py: 0.8,
                  boxShadow: activeLeadTabCode === 'general' ? '0 2px 6px rgba(8,122,61,0.2)' : 'none',
                }}
              >
                {detailTitle}
              </Button>
              {extraCrmTabs.map((t) => (
                <Button
                  key={t.code}
                  size="small"
                  variant={activeLeadTabCode === t.code ? 'contained' : 'outlined'}
                  color={activeLeadTabCode === t.code ? 'primary' : 'inherit'}
                  onClick={() => setActiveLeadTabCode(t.code)}
                  sx={{
                    borderRadius: '8px',
                    textTransform: 'none',
                    fontWeight: 700,
                    fontSize: 14,
                    px: 2,
                    py: 0.8,
                    boxShadow: activeLeadTabCode === t.code ? '0 2px 6px rgba(8,122,61,0.2)' : 'none',
                  }}
                >
                  {t.name}
                </Button>
              ))}
            </Box>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
              {(isOpportunity || isOppUrl) && (
                <Paper
                  elevation={0}
                  sx={{
                    px: 1.5,
                    py: 0.7,
                    border: '1px solid #E4EBE1',
                    borderRadius: '10px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1,
                    background: '#F8FAF8',
                  }}
                >
                  <Typography variant="caption" sx={{ color: '#7A8B80', fontWeight: 600 }}>
                    Avg OCR Quality Score
                  </Typography>
                  <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#16231B' }}>
                    {avgOcrScore}/100
                  </Typography>
                  <Sparkles size={14} color="#16C47F" />
                </Paper>
              )}

              <TextField
                select
                size="small"
                label="Status"
              disabled={isUpdating}
              value={(() => {
                const enabled = moduleStages.filter((s) => s.enabled);
                const cur = (lead.stage_key || (isOpportunity ? 'applications' : 'new')).toLowerCase();
                const matched = enabled.find((s) => s.key.toLowerCase() === cur);
                return matched ? matched.key : '';
              })()}
              onChange={async (e) => {
                const nextKey = String(e.target.value);
                if (!nextKey || nextKey === lead.stage_key) return;
                const matched = moduleStages.find((s) => s.key === nextKey);
                try {
                  await updateApplication({
                    id: lead.id,
                    body: {
                      stage_key: nextKey,
                      ...(targetModule === 'LEAD'
                        ? { status: 'LEAD' }
                        : matched?.status
                        ? { status: matched.status }
                        : {}),
                    } as any,
                  }).unwrap();
                  showToast(`Status updated to ${matched?.label || nextKey}`, 'success');
                } catch {
                  showToast('Could not update status', 'error');
                }
              }}
              sx={{ minWidth: 190, ml: 'auto' }}
            >
              {moduleStages
                .filter((s) => s.enabled)
                .sort((a, b) => a.order_index - b.order_index)
                .map((stg) => (
                  <MenuItem key={stg.key} value={stg.key}>
                    {stg.label}
                  </MenuItem>
                ))}
              </TextField>
            </Box>
          </Box>

          {activeLeadTabCode === 'general' ? (
            <form onSubmit={handleSubmit(onSubmit)}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {/* Customer Name & Phone Number */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                  <ControlledTextField
                    name="customer_name"
                    control={control}
                    fullWidth
                    size="small"
                    label="Customer Name *"
                    error={Boolean(errors.customer_name)}
                    helperText={errors.customer_name?.message}
                  />
                  <ControlledTextField
                    name="customer_phone"
                    control={control}
                    fullWidth
                    size="small"
                    label="Phone Number *"
                    error={Boolean(errors.customer_phone)}
                    helperText={errors.customer_phone?.message}
                  />
                </div>

                {/* Area, City & State (right after Customer Name & Phone Number) */}
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 14 }}>
                  <ControlledTextField
                    name="area"
                    control={control}
                    fullWidth
                    size="small"
                    label="Area"
                  />
                  <Autocomplete
                    size="small"
                    freeSolo
                    selectOnFocus
                    clearOnBlur
                    handleHomeEndKeys
                    options={cities as Array<{ id?: number; label: string; value: string; inputValue?: string }>}
                    filterOptions={(options, params) => {
                      const filtered = cityFilterOptions(options, params);
                      const { inputValue } = params;
                      const trimmed = inputValue.trim();
                      const isExisting = options.some(
                        (opt) => opt.label.toLowerCase() === trimmed.toLowerCase()
                      );
                      if (trimmed !== '' && !isExisting) {
                        filtered.push({
                          inputValue: trimmed,
                          label: `+ Add "${trimmed}"`,
                          value: trimmed.toLowerCase().replace(/\s+/g, '_'),
                        });
                      }
                      return filtered;
                    }}
                    getOptionLabel={(opt) => {
                      if (typeof opt === 'string') return opt;
                      if (opt.inputValue) return opt.inputValue;
                      return opt.label;
                    }}
                    value={
                      cities.find((c) => c.value === selectedCity || c.label === selectedCity) ||
                      (selectedCity ? { label: selectedCity, value: selectedCity } : null)
                    }
                    onChange={(_, val) => {
                      if (!val) {
                        setValue('city', '');
                      } else if (typeof val === 'string') {
                        void handleSelectOrCreateCity(val);
                      } else if (val.inputValue) {
                        void handleSelectOrCreateCity(val.inputValue);
                      } else {
                        setValue('city', val.value);
                      }
                    }}
                    renderOption={(props, option) => (
                      <li {...props} key={option.inputValue ? `add-${option.inputValue}` : option.value}>
                        {option.label}
                      </li>
                    )}
                    renderInput={(params) => (
                      <TextField {...params} label="City" placeholder="Type or select city..." />
                    )}
                  />
                  <Autocomplete
                    size="small"
                    options={states}
                    getOptionLabel={(opt) => opt.label}
                    value={states.find((s) => s.value === selectedState || s.label === selectedState) || null}
                    onChange={(_, val) => setValue('state', val ? val.value : '')}
                    isOptionEqualToValue={(opt, val) => opt.value === val.value}
                    noOptionsText="No states configured — add or import in CRM Configuration"
                    renderInput={(params) => (
                      <TextField {...params} label="State" placeholder="Select state..." />
                    )}
                  />
                </div>

                {/* Vehicle Number & Customer Vehicle Model */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                  <ControlledTextField
                    name="vehicle_number"
                    control={control}
                    fullWidth
                    size="small"
                    label="Vehicle Number"
                  />
                  <TextField
                    select
                    fullWidth
                    size="small"
                    label="Customer Vehicle Model"
                    value={modelId || ''}
                    onChange={(e) => setValue('vehicle_model_id', String(e.target.value))}
                  >
                    <MenuItem value="">
                      <span style={{ color: '#7A8B80' }}>Select vehicle model</span>
                    </MenuItem>
                    {loadingModels && <MenuItem disabled>Loading models...</MenuItem>}
                    {!loadingModels && models.length === 0 && (
                      <MenuItem disabled>No models configured — add in Configuration</MenuItem>
                    )}
                    {models.map((m) => (
                      <MenuItem key={m.id} value={String(m.id)}>
                        {m.name}
                      </MenuItem>
                    ))}
                  </TextField>
                </div>

                {/* Vehicle Year & Fuel Type */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                  <ControlledTextField
                    name="vehicle_year"
                    control={control}
                    fullWidth
                    size="small"
                    label="Vehicle Year"
                  />
                  <TextField
                    select
                    fullWidth
                    size="small"
                    label="Fuel Type"
                    value={selectedFuelType || ''}
                    onChange={(e) => setValue('fuel_type', String(e.target.value))}
                  >
                    <MenuItem value="">
                      <span style={{ color: '#7A8B80' }}>Select fuel type</span>
                    </MenuItem>
                    {fuelTypes.length === 0 && (
                      <MenuItem disabled>No fuel types configured — add in Configuration</MenuItem>
                    )}
                    {fuelTypes.map((f) => (
                      <MenuItem key={f.id} value={f.value}>
                        {f.label}
                      </MenuItem>
                    ))}
                  </TextField>
                </div>

                {/* Customer Status & Source */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                  <TextField
                    select
                    fullWidth
                    size="small"
                    label="Customer Status"
                    value={selectedCustomerStatus || ''}
                    onChange={(e) => setValue('customer_status', String(e.target.value))}
                  >
                    <MenuItem value="">
                      <span style={{ color: '#7A8B80' }}>Select customer status</span>
                    </MenuItem>
                    {customerStatuses.length === 0 && (
                      <MenuItem disabled>No customer statuses configured — add in Configuration</MenuItem>
                    )}
                    {customerStatuses.map((s) => (
                      <MenuItem key={s.id} value={s.value}>
                        {s.label}
                      </MenuItem>
                    ))}
                  </TextField>
                  <TextField
                    select
                    fullWidth
                    size="small"
                    label="Source"
                    value={selectedSource || ''}
                    onChange={(e) => setValue('lead_source', String(e.target.value))}
                  >
                    <MenuItem value="">
                      <span style={{ color: '#7A8B80' }}>Select source</span>
                    </MenuItem>
                    {sources.length === 0 && (
                      <MenuItem disabled>No sources configured — add in Configuration</MenuItem>
                    )}
                    {sources.map((src) => (
                      <MenuItem key={src.id} value={src.value}>
                        {src.label}
                      </MenuItem>
                    ))}
                  </TextField>
                </div>

                {/* Coupon Code & Responsible */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                  <ControlledTextField
                    name="coupon_code"
                    control={control}
                    fullWidth
                    size="small"
                    label="Coupon Code"
                  />
                  <TextField
                    select
                    fullWidth
                    size="small"
                    label="Responsible"
                    value={selectedAssignedTo || ''}
                    onChange={(e) => setValue('assigned_to', String(e.target.value))}
                  >
                    <MenuItem value="">
                      <span style={{ color: '#7A8B80' }}>Select responsible user</span>
                    </MenuItem>
                    {users.map((u) => (
                      <MenuItem key={u.id} value={String(u.id)}>
                        {u.full_name}
                      </MenuItem>
                    ))}
                  </TextField>
                </div>

                {/* Financier Allocation (Opportunities) */}
                {(isOpportunity || isOppUrl) && (
                  <div>
                    <Autocomplete
                      size="small"
                      options={companies}
                      getOptionLabel={(opt) => opt.name}
                      isOptionEqualToValue={(opt, val) => opt.id === val.id}
                      value={companies.find((fc) => String(fc.id) === (selectedFinanceCompanyId || '')) ?? null}
                      onChange={(_e, newVal) =>
                        setValue('finance_company_id', newVal ? String(newVal.id) : '', { shouldDirty: true })
                      }
                      disabled={isFinancierLocked}
                      noOptionsText="No Financiers configured — add in CRM > Configuration > Finance Companies"
                      renderInput={(params) => (
                        <TextField
                          {...params}
                          label="Financier (Allocate Opportunity)"
                          placeholder="Search & select financier..."
                          helperText={
                            isFinancierLocked
                              ? 'Locked to your assigned Financier'
                              : companies.length === 0
                              ? 'Add Financiers under CRM > Configuration > Finance Companies'
                              : undefined
                          }
                        />
                      )}
                    />
                  </div>
                )}

                {/* Created on & Last updated on (Auto-captured, non-editable) */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                  <TextField
                    fullWidth
                    size="small"
                    label="Created on"
                    value={lead.created_at ? formatDateTime(lead.created_at) : '—'}
                    disabled
                    slotProps={{
                      input: {
                        readOnly: true,
                        sx: { bgcolor: '#F8FAF7', color: '#55655B' },
                      },
                    }}
                  />
                  <TextField
                    fullWidth
                    size="small"
                    label="Last updated on"
                    value={lead.updated_at ? formatDateTime(lead.updated_at) : '—'}
                    disabled
                    slotProps={{
                      input: {
                        readOnly: true,
                        sx: { bgcolor: '#F8FAF7', color: '#55655B' },
                      },
                    }}
                  />
                </div>

                {/* Notes (2-line box) */}
                <ControlledTextField
                  name="notes"
                  control={control}
                  fullWidth
                  size="small"
                  label="Notes"
                  multiline
                  rows={2}
                />

                {(lead.status === 'REJECTED' || lead.stage_key === 'lost' || Boolean(lead.lost_reason)) && (
                  <div
                    style={{
                      padding: '10px 12px',
                      background: '#FEF2F2',
                      borderRadius: '8px',
                      border: '1px solid #FECACA',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: '#B91C1C' }}>
                      Lost Reason:{' '}
                      <span style={{ fontWeight: 600 }}>
                        {lostReasons.find((r) => r.value === lead.lost_reason)?.label || lead.lost_reason || '—'}
                      </span>
                    </div>
                    {lead.lost_remarks && (
                      <div style={{ fontSize: 13.5, color: '#7F1D1D' }}>
                        Lost Remarks: {lead.lost_remarks}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
                <div>
                  {!lead.is_archived && (
                    <>
                      <Button
                        variant="outlined"
                        color="inherit"
                        endIcon={<ChevronDown size={16} />}
                        disabled={isUpdating}
                        onClick={(e) => setMoveMenuAnchor(e.currentTarget)}
                        sx={{
                          borderColor: '#CBD5CB',
                          color: '#334155',
                          textTransform: 'none',
                          fontWeight: 600,
                          '&:hover': { background: '#F8FAF8', borderColor: '#94A3B8' },
                        }}
                      >
                        Move
                      </Button>
                      <Menu
                        anchorEl={moveMenuAnchor}
                        open={Boolean(moveMenuAnchor)}
                        onClose={() => setMoveMenuAnchor(null)}
                      >
                        <MenuItem
                          onClick={() => {
                            setMoveMenuAnchor(null);
                            resetLost({
                              lost_reason: lead.lost_reason || '',
                              lost_remarks: lead.lost_remarks || '',
                            });
                            setLostDialogOpen(true);
                          }}
                          sx={{ color: '#DC2626', fontWeight: 600 }}
                        >
                          <XCircle size={15} style={{ marginRight: 8 }} /> Lost
                        </MenuItem>
                        <MenuItem
                          onClick={() => {
                            setMoveMenuAnchor(null);
                            handleArchiveRecord();
                          }}
                          sx={{ color: '#475569', fontWeight: 600 }}
                        >
                          <Archive size={15} style={{ marginRight: 8 }} /> Archive
                        </MenuItem>
                      </Menu>
                    </>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 10, marginLeft: 'auto' }}>
                  {lead.status === 'LEAD' && (
                    <Button
                      variant="outlined"
                      startIcon={<Sparkles size={16} />}
                      disabled={isUpdating}
                      onClick={convertToOpportunity}
                      sx={{
                        borderColor: '#2563EB',
                        color: '#2563EB',
                        textTransform: 'none',
                        fontWeight: 600,
                        '&:hover': { background: '#EFF6FF', borderColor: '#1D4ED8' },
                      }}
                    >
                      Move to Opportunity
                    </Button>
                  )}
                  <Button
                    type="submit"
                    variant="contained"
                    startIcon={<Save size={16} />}
                    disabled={isUpdating}
                  >
                    Save Changes
                  </Button>
                </div>
              </div>
            </form>
          ) : (() => {
            const activeTabObj = crmTabs.find((t) => t.code === activeLeadTabCode);
            const activeTabName = (activeTabObj?.name || '').toLowerCase().trim();
            const activeCodeNorm = (activeLeadTabCode || '').toLowerCase().trim();
            const isFinalSubTab =
              activeCodeNorm === 'final_submission' || activeTabName.includes('final submission');
            const isFinanceDocsTab =
              ['documents__finance', 'finance_documents', 'document_verification', 'verification', 'document_upload'].includes(activeCodeNorm) ||
              activeTabName.includes('finance document') ||
              activeTabName.includes('documents & finance') ||
              activeTabName.includes('document verification') ||
              activeTabName.includes('document upload') ||
              activeTabName === 'verification';

            if (isFinalSubTab) {
              return <FinalSubmissionPanel applicationId={lead.id} />;
            }
            if (isFinanceDocsTab) {
              return (
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <DynamicFieldEngine
                    tabId={activeTabObj?.id || 0}
                    tabCode={activeLeadTabCode}
                    applicationId={lead.id}
                    customerName={lead.customer_name}
                    currentStageKey={lead.status}
                    defaultFinancierName={lead.finance_company_name}
                    hideIfEmpty
                  />
                  <DocumentVerificationPanel applicationId={lead.id} customerName={lead.customer_name} />
                </Box>
              );
            }
            return (
              <DynamicFieldEngine
                tabId={activeTabObj?.id || 0}
                tabCode={activeLeadTabCode}
                applicationId={lead.id}
                customerName={lead.customer_name}
                currentStageKey={lead.status}
                defaultFinancierName={lead.finance_company_name}
              />
            );
          })()}
        </Paper>

        <Paper sx={{ border: '1px solid #E4EBE1', borderRadius: '14px', p: 3, minWidth: 0, overflow: 'hidden' }}>
          <Box sx={{ borderBottom: 1, borderColor: '#E4EBE1', mb: 2 }}>
            <Tabs
              value={sideTab}
              onChange={(_, next) => setSideTab(next)}
              textColor="primary"
              indicatorColor="primary"
              sx={{
                '& .MuiTab-root': { textTransform: 'none', fontSize: 14, fontWeight: 600, minWidth: 100 },
              }}
            >
              <Tab label={`Activities (${plannedActivities.length})`} />
              <Tab label={`Change Log (${activityLogs.length})`} />
            </Tabs>
          </Box>

          {sideTab === 0 && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <span style={{ fontSize: 14, fontWeight: 700, color: '#16231B' }}>Planned {entityLabel} Activities</span>
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<Plus size={14} />}
                  onClick={() => setPlanDialogOpen(true)}
                >
                  Plan Activity
                </Button>
              </div>

              {plannedActivities.length === 0 ? (
                <div style={{ padding: '20px 0', textAlign: 'center', color: '#7A8B80', fontSize: 14 }}>
                  No planned activities yet. Click "Plan Activity" to schedule calls, follow-ups or meetings.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {plannedActivities.map((act) => (
                    <div
                      key={act.id}
                      style={{
                        padding: '12px',
                        background: act.status === 'COMPLETED' ? '#F4F9F2' : '#FFFFFF',
                        borderRadius: 8,
                        border: '1px solid #E4EBE1',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <Chip
                              label={act.activity_type_name}
                              size="small"
                              sx={{ height: 20, fontSize: 11.5, fontWeight: 700, background: '#EAF6E8', color: '#04552B' }}
                            />
                            <span style={{ fontSize: 14, fontWeight: 700, color: '#16231B' }}>{act.subject}</span>
                          </div>
                          {act.due_date && (
                            <div style={{ fontSize: 12.5, color: '#7A8B80', display: 'flex', alignItems: 'center', gap: 4, marginTop: 4 }}>
                              <Clock size={12} /> Due: {formatDate(act.due_date)}
                            </div>
                          )}
                        </div>
                        {act.status === 'COMPLETED' ? (
                          <Chip label="Done" color="success" size="small" sx={{ height: 20, fontSize: 11.5 }} />
                        ) : (
                          <Button
                            size="small"
                            variant="text"
                            startIcon={<CheckCircle2 size={14} color="#16C47F" />}
                            onClick={() => markCompleted(act.id)}
                            sx={{ textTransform: 'none', fontSize: 12.5, color: '#16C47F', p: 0 }}
                          >
                            Complete
                          </Button>
                        )}
                      </div>

                      {act.notes && (
                        <div style={{ fontSize: 13.5, color: '#44584C', marginTop: 4, background: '#F8FAF8', padding: '6px 8px', borderRadius: 4 }}>
                          {act.notes}
                        </div>
                      )}

                      {act.creator_name && (
                        <div style={{ fontSize: 11.5, color: '#9BA99F', marginTop: 6 }}>
                          Planned by {act.creator_name} on {formatDate(act.created_at)}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {sideTab === 1 && (
            <div>
              <div style={{ marginBottom: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <TextField
                  fullWidth
                  size="small"
                  multiline
                  minRows={2}
                  placeholder="Record a log entry..."
                  value={manualLogText}
                  onChange={(e) => setManualLogText(e.target.value)}
                  inputProps={{ maxLength: 2000 }}
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <Button
                    size="small"
                    variant="contained"
                    startIcon={<Plus size={14} />}
                    disabled={creatingLog || !manualLogText.trim()}
                    onClick={handleAddManualLog}
                    sx={{ textTransform: 'none', borderRadius: '8px' }}
                  >
                    {creatingLog ? 'Saving...' : 'Add Log'}
                  </Button>
                </div>
              </div>

              {activityLogs.length === 0 ? (
                <div style={{ padding: '16px 0', textAlign: 'center', color: '#7A8B80', fontSize: 14 }}>
                  No changes recorded yet.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {activityLogs.map((log) => (
                    <div
                      key={log.id}
                      style={{
                        padding: '10px 12px',
                        background: '#F9FBF8',
                        borderRadius: 8,
                        border: '1px solid #E4EBE1',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 600, color: '#16231B' }}>
                          {log.field_name}
                        </div>
                        <div style={{ fontSize: 11.5, color: '#9BA99F' }}>
                          {formatDateTime(log.created_at)}
                        </div>
                      </div>
                      <div style={{ fontSize: 13.5, color: '#44584C' }}>
                        {log.old_value && (
                          <span style={{ textDecoration: 'line-through', color: '#DC2626' }}>
                            {log.old_value}
                          </span>
                        )}
                        {log.old_value && log.new_value && <span style={{ margin: '0 6px' }}>&rarr;</span>}
                        {log.new_value && (
                          <span
                            style={{
                              color: log.field_name === 'User Log' && !log.old_value ? '#16231B' : '#16C47F',
                              fontWeight: log.field_name === 'User Log' && !log.old_value ? 500 : 600,
                              whiteSpace: 'pre-wrap',
                            }}
                          >
                            {log.new_value}
                          </span>
                        )}
                      </div>
                      {log.actor_name && (
                        <div style={{ fontSize: 11.5, color: '#9BA99F', marginTop: 4 }}>
                          by {log.actor_name}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </Paper>
      </div>

      <Dialog open={planDialogOpen} onClose={() => setPlanDialogOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>Plan {entityLabel} Activity</DialogTitle>
        <form onSubmit={handleSubmitPlan(onPlanSubmit)}>
          <DialogContent>
            <Select
              fullWidth
              displayEmpty
              size="small"
              value={watchPlan('activity_type_name')}
              onChange={(e) => setPlanValue('activity_type_name', String(e.target.value), { shouldValidate: true })}
              error={Boolean(planErrors.activity_type_name)}
              sx={{ mb: 1.5 }}
              renderValue={(val) => (val ? val : 'Select Activity Type')}
            >
              <MenuItem value="">Select Activity Type</MenuItem>
              {activityTypes.length === 0 && (
                <MenuItem disabled>No activity types configured (add in Configuration)</MenuItem>
              )}
              {activityTypes.map((t) => (
                <MenuItem key={t.id} value={t.name}>
                  {t.name}
                </MenuItem>
              ))}
            </Select>
            {planErrors.activity_type_name && (
              <div style={{ fontSize: 12.5, color: '#d32f2f', margin: '-8px 14px 8px' }}>
                {planErrors.activity_type_name.message}
              </div>
            )}

            <ControlledTextField
              name="subject"
              control={planControl}
              fullWidth
              label="Subject / Title"
              margin="dense"
              placeholder="e.g. Call customer for documents"
              error={Boolean(planErrors.subject)}
              helperText={planErrors.subject?.message}
            />

            <Select
              fullWidth
              displayEmpty
              size="small"
              value={watchPlan('assigned_to') || ''}
              onChange={(e) => setPlanValue('assigned_to', String(e.target.value) || '', { shouldValidate: true })}
              sx={{ mb: 1.5 }}
              renderValue={(val) => (val ? users.find((u) => String(u.id) === val)?.full_name ?? val : 'Assign to (optional)')}
            >
              <MenuItem value="">Assign to (optional - defaults to you)</MenuItem>
              {users.map((u) => (
                <MenuItem key={u.id} value={String(u.id)}>
                  {u.full_name}
                </MenuItem>
              ))}
            </Select>

            <Controller
              name="due_date"
              control={planControl}
              render={({ field }) => (
                <StandardDateInput
                  fullWidth
                  label="Due Date & Time"
                  showTime
                  value={field.value || ''}
                  onChange={(val) => field.onChange(val)}
                  sx={{ mt: 1, mb: 0.5 }}
                />
              )}
            />

            <ControlledTextField
              name="notes"
              control={planControl}
              fullWidth
              label="Notes / Instructions"
              margin="dense"
              multiline
              rows={3}
            />
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={() => setPlanDialogOpen(false)}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={creatingPlanned}>
              Plan Activity
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <Dialog open={lostDialogOpen} onClose={() => setLostDialogOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>Mark {entityLabel} as Lost</DialogTitle>
        <form onSubmit={handleSubmitLost(onLostSubmit)}>
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
            <Autocomplete
              size="small"
              fullWidth
              options={lostReasons}
              getOptionLabel={(option) => option.label}
              isOptionEqualToValue={(option, val) => option.value === val.value}
              value={lostReasons.find((r) => r.value === watchLost('lost_reason')) || null}
              onChange={(_, newValue) => {
                setLostValue('lost_reason', newValue ? newValue.value : '', { shouldValidate: true });
              }}
              noOptionsText={
                lostReasons.length === 0
                  ? 'No lost reasons configured — add in Configuration'
                  : 'No matching lost reason'
              }
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Lost Reason *"
                  placeholder="Type to search lost reason..."
                  error={Boolean(lostErrors.lost_reason)}
                  helperText={lostErrors.lost_reason?.message}
                />
              )}
            />

            <ControlledTextField
              name="lost_remarks"
              control={lostControl}
              fullWidth
              size="small"
              label="Lost Remarks"
              placeholder="Enter reason details (optional)..."
              multiline
              rows={3}
              error={Boolean(lostErrors.lost_remarks)}
              helperText={lostErrors.lost_remarks?.message}
            />
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={() => setLostDialogOpen(false)} disabled={isUpdating}>
              Cancel
            </Button>
            <Button type="submit" variant="contained" color="error" disabled={isUpdating}>
              Mark as Lost
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </div>
  );
}
