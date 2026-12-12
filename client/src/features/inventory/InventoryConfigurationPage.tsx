import { useState } from 'react';
import { Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Paper, Tab, Tabs, TextField, Typography } from '@mui/material';

import EmptyState from '@/components/ui/EmptyState';
import { ErrorState, PageLoader } from '@/components/ui/PageState';
import { useToast } from '@/components/ui/ToastHost';
import {
  useCreateApprovalRuleMutation,
  useCreateBinMutation,
  useCreateBrandMutation,
  useCreateCategoryMutation,
  useCreateLocationMutation,
  useCreateStoreMutation,
  useCreateSupplierMutation,
  useCreateTaxRateMutation,
  useCreateUnitMutation,
  useListApprovalRulesQuery,
  useListBinsQuery,
  useListBrandsQuery,
  useListCategoriesQuery,
  useListLocationsQuery,
  useListStoresQuery,
  useListSuppliersQuery,
  useListTaxRatesQuery,
  useListUnitsQuery,
  useUpdateApprovalRuleMutation,
  useUpdateBinMutation,
  useUpdateBrandMutation,
  useUpdateCategoryMutation,
  useUpdateLocationMutation,
  useUpdateStoreMutation,
  useUpdateSupplierMutation,
  useUpdateTaxRateMutation,
  useUpdateUnitMutation,
} from '@/api/inventoryApi';
import { useGetRolesQuery } from '@/api/rbacApi';

type Field = { key: string; label: string; type?: string; options?: { value: number | string; label: string }[] };

export default function InventoryConfigurationPage() {
  const [tab, setTab] = useState(0);

  const stores = useListStoresQuery();
  const locations = useListLocationsQuery();
  const bins = useListBinsQuery();
  const categories = useListCategoriesQuery();
  const units = useListUnitsQuery();
  const brands = useListBrandsQuery();
  const suppliers = useListSuppliersQuery();
  const taxes = useListTaxRatesQuery();
  const approvalRules = useListApprovalRulesQuery();
  const { data: roles = [] } = useGetRolesQuery();

  const createStore = useCreateStoreMutation();
  const createLocation = useCreateLocationMutation();
  const createBin = useCreateBinMutation();
  const createCategory = useCreateCategoryMutation();
  const createUnit = useCreateUnitMutation();
  const createBrand = useCreateBrandMutation();
  const createSupplier = useCreateSupplierMutation();
  const createTax = useCreateTaxRateMutation();
  const createApprovalRule = useCreateApprovalRuleMutation();
  const updateStore = useUpdateStoreMutation();
  const updateLocation = useUpdateLocationMutation();
  const updateBin = useUpdateBinMutation();
  const updateCategory = useUpdateCategoryMutation();
  const updateUnit = useUpdateUnitMutation();
  const updateBrand = useUpdateBrandMutation();
  const updateSupplier = useUpdateSupplierMutation();
  const updateTax = useUpdateTaxRateMutation();
  const updateApprovalRule = useUpdateApprovalRuleMutation();

  const tabs = ['Stores', 'Locations', 'Bins', 'Categories', 'Units', 'Brands', 'Suppliers', 'Tax Rates', 'Approval Rules'];

  return (
    <Box sx={{ pb: 6, width: '100%' }}>
      <Typography sx={{ fontSize: 22, fontWeight: 800, color: '#023020', mb: 0.5 }}>Inventory Configuration</Typography>
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }} variant="scrollable" scrollButtons="auto">
        {tabs.map((t) => <Tab key={t} label={t} />)}
      </Tabs>

      {tab === 0 && <GenericPanel title="Stores" query={stores} create={createStore} update={updateStore} fields={[{ key: 'name', label: 'Name' }, { key: 'code', label: 'Code' }]} columns={['Name', 'Code']} row={(s: any) => [s.name, s.code]} />}
      {tab === 1 && (
        <GenericPanel
          title="Locations"
          query={locations}
          create={createLocation}
          update={updateLocation}
          fields={[
            {
              key: 'store_id',
              label: 'Store',
              options: (stores.data ?? []).map((s: any) => ({ value: s.id, label: `${s.name} (${s.code})` })),
            },
            { key: 'name', label: 'Name' },
            { key: 'code', label: 'Code' },
            { key: 'is_default', label: 'Default Receiving Location', type: 'checkbox' },
          ]}
          columns={['Store', 'Name', 'Code', 'Default']}
          row={(l: any) => [
            (stores.data ?? []).find((s: any) => s.id === l.store_id)?.name || l.store_id,
            l.name,
            l.code,
            l.is_default ? 'Default' : '-',
          ]}
        />
      )}
      {tab === 2 && (
        <GenericPanel
          title="Bins"
          query={bins}
          create={createBin}
          update={updateBin}
          fields={[
            {
              key: 'location_id',
              label: 'Location',
              options: (locations.data ?? []).map((l: any) => ({ value: l.id, label: `${l.name} (${l.code})` })),
            },
            { key: 'name', label: 'Name' },
            { key: 'code', label: 'Code' },
          ]}
          columns={['Location', 'Name', 'Code']}
          row={(b: any) => [
            (locations.data ?? []).find((l: any) => l.id === b.location_id)?.name || b.location_id,
            b.name,
            b.code,
          ]}
        />
      )}
      {tab === 3 && <GenericPanel title="Categories" query={categories} create={createCategory} update={updateCategory} fields={[{ key: 'name', label: 'Name' }, { key: 'code', label: 'Code' }]} columns={['Name', 'Code']} row={(c: any) => [c.name, c.code]} />}
      {tab === 4 && <GenericPanel title="Units" query={units} create={createUnit} update={updateUnit} fields={[{ key: 'name', label: 'Name' }, { key: 'code', label: 'Code' }]} columns={['Name', 'Code']} row={(u: any) => [u.name, u.code]} />}
      {tab === 5 && <GenericPanel title="Brands" query={brands} create={createBrand} update={updateBrand} fields={[{ key: 'name', label: 'Name' }, { key: 'code', label: 'Code' }]} columns={['Name', 'Code']} row={(b: any) => [b.name, b.code]} />}
      {tab === 6 && <GenericPanel title="Suppliers" query={suppliers} create={createSupplier} update={updateSupplier} fields={[{ key: 'name', label: 'Name' }, { key: 'code', label: 'Code' }, { key: 'contact_name', label: 'Contact' }, { key: 'phone', label: 'Phone' }, { key: 'email', label: 'Email' }, { key: 'gstin', label: 'GSTIN' }]} columns={['Name', 'Code', 'Contact', 'Phone']} row={(s: any) => [s.name, s.code, s.contact_name || '-', s.phone || '-']} />}
      {tab === 7 && <GenericPanel title="Tax Rates" query={taxes} create={createTax} update={updateTax} fields={[{ key: 'name', label: 'Name' }, { key: 'rate', label: 'Rate %', type: 'number' }]} columns={['Name', 'Rate %']} row={(t: any) => [t.name, t.rate]} />}
      {tab === 8 && (
        <GenericPanel
          title="Approval Rules"
          query={approvalRules}
          create={createApprovalRule}
          update={updateApprovalRule}
          fields={[
            {
              key: 'doc_type',
              label: 'Document Type',
              options: [
                { value: 'PR', label: 'Purchase Request (PR)' },
                { value: 'PO', label: 'Purchase Order (PO)' },
              ],
            },
            { key: 'min_amount', label: 'Min Amount (₹)', type: 'number' },
            { key: 'max_amount', label: 'Max Amount (₹, blank = no limit)', type: 'number' },
            { key: 'auto_approve', label: 'Auto-Approve on Submit', type: 'checkbox' },
            {
              key: 'approver_role_id',
              label: 'Required Approver Role (if not auto-approved)',
              options: [{ value: '', label: 'Any Approver' }, ...roles.map((r) => ({ value: r.id, label: r.name }))],
            },
          ]}
          columns={['Doc Type', 'Min Amount', 'Max Amount', 'Auto-Approve', 'Approver Role']}
          row={(r: any) => [
            r.doc_type,
            `₹${Number(r.min_amount).toLocaleString('en-IN')}`,
            r.max_amount != null ? `₹${Number(r.max_amount).toLocaleString('en-IN')}` : 'No Limit',
            r.auto_approve ? 'Yes' : 'No',
            r.approver_role_id ? roles.find((rl) => rl.id === r.approver_role_id)?.name || `Role #${r.approver_role_id}` : 'Any',
          ]}
        />
      )}
    </Box>
  );
}

function GenericPanel({
  title,
  query,
  create,
  update,
  fields,
  columns,
  row,
}: {
  title: string;
  query: any;
  create: any;
  update: any;
  fields: Field[];
  columns: string[];
  row: (item: any) => (string | number)[];
}) {
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<any>({});

  const data: any[] = query.data ?? [];

  const save = async () => {
    try {
      const body: any = { ...form };
      if ('rate' in body) body.rate = Number(body.rate);
      if ('min_amount' in body) body.min_amount = Number(body.min_amount || 0);
      if ('max_amount' in body) body.max_amount = body.max_amount === '' || body.max_amount == null ? null : Number(body.max_amount);
      if ('approver_role_id' in body) body.approver_role_id = body.approver_role_id ? Number(body.approver_role_id) : null;
      if ('auto_approve' in body) body.auto_approve = Boolean(body.auto_approve);
      if ('store_id' in body) body.store_id = Number(body.store_id);
      if ('location_id' in body) body.location_id = Number(body.location_id);
      if ('code' in body && !String(body.code || '').trim()) {
        const base = String(body.name || title || 'ITEM')
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 30) || 'ITEM';
        body.code = `${base}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      }
      if (editing) {
        await update[0]({ id: editing.id, body }).unwrap();
        showToast(`${title} updated.`, 'success');
      } else {
        await create[0](body).unwrap();
        showToast(`${title} saved.`, 'success');
      }
      setOpen(false);
      setEditing(null);
      setForm({});
    } catch (e: any) {
      showToast(errorMessage(e), 'error');
    }
  };

  const toggleActive = async (d: any) => {
    try {
      await update[0]({ id: d.id, body: { is_active: !d.is_active } }).unwrap();
      showToast(`${d.name || title} ${d.is_active ? 'deactivated' : 'activated'}.`, 'success');
    } catch (e: any) {
      showToast(errorMessage(e), 'error');
    }
  };

  const openAdd = () => {
    setEditing(null);
    setForm({});
    setOpen(true);
  };

  const openEdit = (d: any) => {
    setEditing(d);
    const initial: any = {};
    fields.forEach((f) => {
      initial[f.key] = d[f.key] ?? (f.type === 'checkbox' ? false : '');
    });
    setForm(initial);
    setOpen(true);
  };

  return (
    <Paper variant="outlined" sx={{ borderColor: '#E4EBE1', borderRadius: 2 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', borderBottom: '1px solid #E4EBE1' }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: '#7A8B80', textTransform: 'uppercase', letterSpacing: 0.6 }}>{title}</span>
        <Button size="small" variant="contained" onClick={openAdd}>Add</Button>
      </div>
      {query.isLoading ? <PageLoader /> : query.isError ? <ErrorState onRetry={query.refetch} /> : data.length === 0 ? (
        <EmptyState title={`No ${title.toLowerCase()} yet`} hint={`Add your first ${title.toLowerCase().replace(/s$/, '')}.`} />
      ) : (
        <Box sx={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: '#F7FAF6' }}>
                {columns.map((c) => <th key={c} style={{ textAlign: 'left', padding: '10px 16px', fontSize: 11, color: '#7A8B80', textTransform: 'uppercase' }}>{c}</th>)}
                <th style={{ textAlign: 'left', padding: '10px 16px', fontSize: 11, color: '#7A8B80', textTransform: 'uppercase' }}>Status</th>
                <th style={{ textAlign: 'right', padding: '10px 16px', fontSize: 11, color: '#7A8B80', textTransform: 'uppercase' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.id} style={{ borderTop: '1px solid #F0F4EE', opacity: d.is_active === false ? 0.55 : 1 }}>
                  {row(d).map((c, i) => <td key={i} style={{ padding: '10px 16px', fontSize: 13 }}>{c}</td>)}
                  <td style={{ padding: '10px 16px', fontSize: 12 }}>
                    <span style={{ padding: '2px 8px', borderRadius: 10, fontWeight: 700, background: d.is_active === false ? '#FDECEC' : '#E7F7EF', color: d.is_active === false ? '#B42318' : '#067647' }}>
                      {d.is_active === false ? 'Inactive' : 'Active'}
                    </span>
                  </td>
                  <td style={{ padding: '10px 16px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <Button size="small" onClick={() => openEdit(d)}>Edit</Button>
                    <Button size="small" color={d.is_active === false ? 'success' : 'warning'} onClick={() => toggleActive(d)}>
                      {d.is_active === false ? 'Activate' : 'Deactivate'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Box>
      )}

      <Dialog open={open} onClose={() => { setOpen(false); setEditing(null); }} fullWidth maxWidth="xs">
        <DialogTitle>{editing ? 'Edit' : 'Add'} {title.replace(/s$/, '')}</DialogTitle>
        <DialogContent dividers>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
            {fields.map((f) =>
              f.type === 'checkbox' ? (
                <FormControlLabel
                  key={f.key}
                  control={
                    <Checkbox
                      checked={Boolean(form[f.key])}
                      onChange={(e) => setForm({ ...form, [f.key]: e.target.checked })}
                    />
                  }
                  label={f.label}
                />
              ) : f.options ? (
                <TextField
                  key={f.key}
                  select
                  label={f.label}
                  value={form[f.key] ?? ''}
                  onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                >
                  {f.options.map((opt) => (
                    <MenuItem key={opt.value} value={opt.value}>{opt.label}</MenuItem>
                  ))}
                </TextField>
              ) : (
                <TextField
                  key={f.key}
                  label={f.label}
                  type={f.type || 'text'}
                  value={form[f.key] ?? ''}
                  onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                />
              )
            )}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="contained" disabled={create[1].isLoading || update[1].isLoading} onClick={save}>Save</Button>
        </DialogActions>
      </Dialog>
    </Paper>
  );
}

function errorMessage(e: any): string {
  const detail = e?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((d: any) => (d && typeof d === 'object' ? d.msg || JSON.stringify(d) : String(d)))
      .join(', ');
  }
  return 'Failed to save.';
}