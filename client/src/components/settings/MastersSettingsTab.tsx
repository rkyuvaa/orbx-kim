import { useState } from 'react';
import { Paper, Tab, Tabs } from '@mui/material';
import { Landmark, MapPin, Percent, Ruler, ShieldCheck, Store } from 'lucide-react';

import {
  useCreateApprovalRuleMutation,
  useCreateLocationMutation,
  useCreateStoreMutation,
  useCreateTaxRateMutation,
  useCreateUnitMutation,
  useListApprovalRulesQuery,
  useListLocationsQuery,
  useListStoresQuery,
  useListTaxRatesQuery,
  useListUnitsQuery,
  useUpdateApprovalRuleMutation,
  useUpdateLocationMutation,
  useUpdateStoreMutation,
  useUpdateTaxRateMutation,
  useUpdateUnitMutation,
} from '@/api/inventoryApi';
import { useGetRolesQuery } from '@/api/rbacApi';
import InventoryMasterPanel from '@/features/inventory/InventoryMasterPanel';
import FinanciersPanel from '@/features/configuration/FinanciersPanel';

const SUBTABS = [
  { key: 'units', label: 'Units of Measure', icon: <Ruler size={15} /> },
  { key: 'taxes', label: 'Tax Rates', icon: <Percent size={15} /> },
  { key: 'locations', label: 'Locations', icon: <MapPin size={15} /> },
  { key: 'stores', label: 'Stores', icon: <Store size={15} /> },
  { key: 'approval_rules', label: 'Approval Rules', icon: <ShieldCheck size={15} /> },
  { key: 'finance_companies', label: 'Finance Companies', icon: <Landmark size={15} /> },
];

export default function MastersSettingsTab() {
  const [subTab, setSubTab] = useState(0);

  const units = useListUnitsQuery();
  const taxes = useListTaxRatesQuery();
  const locations = useListLocationsQuery();
  const stores = useListStoresQuery();
  const approvalRules = useListApprovalRulesQuery();
  const { data: roles = [] } = useGetRolesQuery();

  const createUnit = useCreateUnitMutation();
  const updateUnit = useUpdateUnitMutation();
  const createTax = useCreateTaxRateMutation();
  const updateTax = useUpdateTaxRateMutation();
  const createLocation = useCreateLocationMutation();
  const updateLocation = useUpdateLocationMutation();
  const createStore = useCreateStoreMutation();
  const updateStore = useUpdateStoreMutation();
  const createApprovalRule = useCreateApprovalRuleMutation();
  const updateApprovalRule = useUpdateApprovalRuleMutation();

  const currentKey = SUBTABS[subTab]?.key || 'units';

  return (
    <Paper elevation={0} sx={{ border: '1px solid #E4EBE1', borderRadius: '14px', p: 2, background: '#FFFFFF' }}>
      <Tabs
        value={subTab < SUBTABS.length ? subTab : 0}
        onChange={(_, val) => setSubTab(val)}
        variant="scrollable"
        scrollButtons="auto"
        allowScrollButtonsMobile
        sx={{
          borderBottom: 1,
          borderColor: '#E4EBE1',
          mb: 2,
          '& .MuiTab-root': { textTransform: 'none', fontWeight: 700, fontSize: 13 },
        }}
      >
        {SUBTABS.map((st) => (
          <Tab key={st.key} icon={st.icon as any} iconPosition="start" label={st.label} />
        ))}
      </Tabs>

      {currentKey === 'units' && (
        <InventoryMasterPanel
          title="Units of Measure"
          singularTitle="Unit"
          query={units}
          create={createUnit}
          update={updateUnit}
          fields={[
            { key: 'name', label: 'Name' },
            { key: 'code', label: 'Code' },
          ]}
          columns={['Name', 'Code']}
          row={(u: any) => [u.name, u.code]}
        />
      )}

      {currentKey === 'taxes' && (
        <InventoryMasterPanel
          title="Tax Rates"
          query={taxes}
          create={createTax}
          update={updateTax}
          fields={[
            { key: 'name', label: 'Name' },
            { key: 'rate', label: 'Rate %', type: 'number' },
          ]}
          columns={['Name', 'Rate %']}
          row={(t: any) => [t.name, t.rate]}
        />
      )}

      {currentKey === 'locations' && (
        <InventoryMasterPanel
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

      {currentKey === 'stores' && (
        <InventoryMasterPanel
          title="Stores"
          query={stores}
          create={createStore}
          update={updateStore}
          fields={[
            { key: 'name', label: 'Name' },
            { key: 'code', label: 'Code' },
          ]}
          columns={['Name', 'Code']}
          row={(s: any) => [s.name, s.code]}
        />
      )}

      {currentKey === 'approval_rules' && (
        <InventoryMasterPanel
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
      {currentKey === 'finance_companies' && <FinanciersPanel />}
    </Paper>
  );
}
