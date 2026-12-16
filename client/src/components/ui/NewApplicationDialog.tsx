import { useEffect } from 'react';
import {
  Autocomplete,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Select,
  TextField,
} from '@mui/material';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import { useAppSelector } from '@/app/hooks';
import { useCreateApplicationMutation } from '@/api/applicationsApi';
import { usePermission } from '@/context/AuthPermissionContext';
import {
  useDropdownOptionsQuery,
  useFinanceCompaniesQuery,
  useUsersQuery,
  useVehicleModelsQuery,
} from '@/api/mastersApi';
import ControlledTextField from '@/components/ui/ControlledTextField';
import { useToast } from '@/components/ui/ToastHost';
import type { ApplicationStatus } from '@/types';

export const createSchema = z.object({
  customer_name: z.string().min(2, 'Customer name is required'),
  customer_phone: z.string().min(8, 'Valid phone number required').max(20),
  vehicle_number: z.string().optional(),
  vehicle_model_id: z.string().optional(),
  vehicle_year: z.string().optional(),
  fuel_type: z.string().optional(),
  customer_status: z.string().optional(),
  lead_source: z.string().optional(),
  coupon_code: z.string().optional(),
  assigned_to: z.string().optional(),
  finance_company_id: z.string().optional(),
  notes: z.string().optional(),
});

export type CreateForm = z.infer<typeof createSchema>;

interface NewApplicationDialogProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  submitLabel?: string;
  initialStatus?: ApplicationStatus;
}

export default function NewApplicationDialog({
  open,
  onClose,
  title = 'New Lead',
  submitLabel = 'Create Lead',
  initialStatus = 'LEAD',
}: NewApplicationDialogProps) {
  const currentUser = useAppSelector((state) => state.auth.user);
  const { isAdmin } = usePermission();
  const isFinancierLocked = Boolean(currentUser?.finance_company_id && !isAdmin);
  const [createApplication, { isLoading }] = useCreateApplicationMutation();

  const { data: models = [], isFetching: loadingModels } = useVehicleModelsQuery();
  const { data: financeCompanies = [] } = useFinanceCompaniesQuery();
  const { data: fuelTypes = [] } = useDropdownOptionsQuery('fuel_type');
  const { data: customerStatuses = [] } = useDropdownOptionsQuery('customer_status');
  const { data: sources = [] } = useDropdownOptionsQuery('lead_source');
  const { data: users = [] } = useUsersQuery();

  const { showToast } = useToast();
  const {
    control,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<CreateForm>({
    resolver: zodResolver(createSchema),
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
      assigned_to: '',
      finance_company_id: '',
      notes: '',
    },
  });

  const modelId = watch('vehicle_model_id');
  const selectedFuelType = watch('fuel_type');
  const selectedCustomerStatus = watch('customer_status');
  const selectedSource = watch('lead_source');
  const selectedAssignedTo = watch('assigned_to');
  const selectedFinanceCompanyId = watch('finance_company_id');

  useEffect(() => {
    if (open) {
      reset({
        customer_name: '',
        customer_phone: '',
        vehicle_number: '',
        vehicle_model_id: '',
        vehicle_year: '',
        fuel_type: '',
        customer_status: '',
        lead_source: '',
        coupon_code: '',
        assigned_to: currentUser?.id ? String(currentUser.id) : '',
        finance_company_id: isFinancierLocked && currentUser?.finance_company_id ? String(currentUser.finance_company_id) : '',
        notes: '',
      });
    }
  }, [open, currentUser, isFinancierLocked, reset]);

  const onSubmit = async (values: CreateForm) => {
    try {
      const selectedModel = models.find((m) => String(m.id) === values.vehicle_model_id);
      const app = await createApplication({
        customer_name: values.customer_name,
        customer_phone: values.customer_phone,
        vehicle: selectedModel?.name ?? '',
        vehicle_number: values.vehicle_number?.trim() || null,
        vehicle_model_id: values.vehicle_model_id ? Number(values.vehicle_model_id) : null,
        vehicle_year: values.vehicle_year?.trim() || null,
        fuel_type: values.fuel_type || null,
        customer_status: values.customer_status || null,
        lead_source: values.lead_source || null,
        coupon_code: values.coupon_code?.trim() || null,
        assigned_to: values.assigned_to ? Number(values.assigned_to) : (currentUser?.id ?? null),
        finance_company_id: values.finance_company_id ? Number(values.finance_company_id) : null,
        notes: values.notes?.trim() || null,
        status: initialStatus,
        amount: 0,
      }).unwrap();

      showToast(
        `${initialStatus === 'APPLICATION' ? 'Opportunity' : 'Lead'} ${app.app_no} created successfully`,
        'success'
      );
      reset();
      onClose();
    } catch (err: unknown) {
      const detail = (err as { data?: { detail?: unknown } })?.data?.detail;
      const errorMsg =
        typeof detail === 'string'
          ? detail
          : typeof detail === 'object' && detail !== null
          ? JSON.stringify(detail)
          : 'Could not create the lead';
      showToast(errorMsg, 'error');
    }
  };

  const currentDateStr = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle sx={{ fontWeight: 700, pb: 1 }}>{title}</DialogTitle>
      <form onSubmit={handleSubmit(onSubmit)}>
        <DialogContent sx={{ pt: 1 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* Customer Name & Phone Number */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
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

            {/* Vehicle Number & Customer Vehicle Model */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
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
                {loadingModels && <MenuItem disabled>Loading models…</MenuItem>}
                {!loadingModels && models.length === 0 && (
                  <MenuItem disabled>No models configured — add in CRM Configuration</MenuItem>
                )}
                {models.map((m) => (
                  <MenuItem key={m.id} value={String(m.id)}>
                    {m.name}
                  </MenuItem>
                ))}
              </TextField>
            </div>

            {/* Vehicle Year & Fuel Type */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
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
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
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
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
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

            {/* Financier (when creating Opportunity) */}
            {initialStatus !== 'LEAD' && (
              <Autocomplete
                size="small"
                options={financeCompanies}
                getOptionLabel={(opt) => opt.name}
                isOptionEqualToValue={(opt, val) => opt.id === val.id}
                value={financeCompanies.find((fc) => String(fc.id) === (selectedFinanceCompanyId || '')) ?? null}
                onChange={(_e, newVal) => setValue('finance_company_id', newVal ? String(newVal.id) : '')}
                disabled={isFinancierLocked}
                noOptionsText="No Financiers configured"
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label="Financier (Optional)"
                    placeholder="Search & select financier..."
                  />
                )}
              />
            )}

            {/* Created on & Last updated on (Auto-captured, non-editable) */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <TextField
                fullWidth
                size="small"
                label="Created on"
                value={`Today (${currentDateStr})`}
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
                value="Auto-captured on save"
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
          </div>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5, pt: 1 }}>
          <Button onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={isLoading}>
            {submitLabel}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
