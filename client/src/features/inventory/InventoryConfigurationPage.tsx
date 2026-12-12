import { useState } from 'react';
import { Box, Tab, Tabs, Typography } from '@mui/material';

import {
  useCreateBinMutation,
  useCreateBrandMutation,
  useCreateCategoryMutation,
  useCreateSupplierMutation,
  useListBinsQuery,
  useListBrandsQuery,
  useListCategoriesQuery,
  useListLocationsQuery,
  useListSuppliersQuery,
  useUpdateBinMutation,
  useUpdateBrandMutation,
  useUpdateCategoryMutation,
  useUpdateSupplierMutation,
} from '@/api/inventoryApi';
import InventoryMasterPanel from '@/features/inventory/InventoryMasterPanel';

export default function InventoryConfigurationPage() {
  const [tab, setTab] = useState(0);

  const locations = useListLocationsQuery();
  const bins = useListBinsQuery();
  const categories = useListCategoriesQuery();
  const brands = useListBrandsQuery();
  const suppliers = useListSuppliersQuery();

  const createBin = useCreateBinMutation();
  const createCategory = useCreateCategoryMutation();
  const createBrand = useCreateBrandMutation();
  const createSupplier = useCreateSupplierMutation();
  const updateBin = useUpdateBinMutation();
  const updateCategory = useUpdateCategoryMutation();
  const updateBrand = useUpdateBrandMutation();
  const updateSupplier = useUpdateSupplierMutation();

  const tabs = ['Bins', 'Categories', 'Brands', 'Suppliers'];

  return (
    <Box sx={{ pb: 6, width: '100%' }}>
      <Typography sx={{ fontSize: 22, fontWeight: 800, color: '#023020', mb: 0.5 }}>Inventory Configuration</Typography>
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }} variant="scrollable" scrollButtons="auto">
        {tabs.map((t) => <Tab key={t} label={t} />)}
      </Tabs>

      {tab === 0 && (
        <InventoryMasterPanel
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
      {tab === 1 && (
        <InventoryMasterPanel
          title="Categories"
          singularTitle="Category"
          query={categories}
          create={createCategory}
          update={updateCategory}
          fields={[
            { key: 'name', label: 'Name' },
            { key: 'code', label: 'Code' },
          ]}
          columns={['Name', 'Code']}
          row={(c: any) => [c.name, c.code]}
        />
      )}
      {tab === 2 && (
        <InventoryMasterPanel
          title="Brands"
          query={brands}
          create={createBrand}
          update={updateBrand}
          fields={[
            { key: 'name', label: 'Name' },
            { key: 'code', label: 'Code' },
          ]}
          columns={['Name', 'Code']}
          row={(b: any) => [b.name, b.code]}
        />
      )}
      {tab === 3 && (
        <InventoryMasterPanel
          title="Suppliers"
          query={suppliers}
          create={createSupplier}
          update={updateSupplier}
          fields={[
            { key: 'name', label: 'Name' },
            { key: 'code', label: 'Code' },
            { key: 'contact_name', label: 'Contact' },
            { key: 'phone', label: 'Phone' },
            { key: 'email', label: 'Email' },
            { key: 'gstin', label: 'GSTIN' },
          ]}
          columns={['Name', 'Code', 'Contact', 'Phone']}
          row={(s: any) => [s.name, s.code, s.contact_name || '-', s.phone || '-']}
        />
      )}
    </Box>
  );
}
