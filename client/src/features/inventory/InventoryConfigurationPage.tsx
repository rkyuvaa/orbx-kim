import { useState } from 'react';
import { Box, Tab, Tabs, Typography } from '@mui/material';

import {
  useCreateBrandMutation,
  useCreateCategoryMutation,
  useCreateSupplierMutation,
  useListBrandsQuery,
  useListCategoriesQuery,
  useListSuppliersQuery,
  useUpdateBrandMutation,
  useUpdateCategoryMutation,
  useUpdateSupplierMutation,
} from '@/api/inventoryApi';
import InventoryMasterPanel from '@/features/inventory/InventoryMasterPanel';

export default function InventoryConfigurationPage() {
  const [tab, setTab] = useState(0);

  const categories = useListCategoriesQuery();
  const brands = useListBrandsQuery();
  const suppliers = useListSuppliersQuery();

  const createCategory = useCreateCategoryMutation();
  const createBrand = useCreateBrandMutation();
  const createSupplier = useCreateSupplierMutation();
  const updateCategory = useUpdateCategoryMutation();
  const updateBrand = useUpdateBrandMutation();
  const updateSupplier = useUpdateSupplierMutation();

  const tabs = ['Categories', 'Brands', 'Suppliers'];

  return (
    <Box sx={{ pb: 6, width: '100%' }}>
      <Typography sx={{ fontSize: 22, fontWeight: 800, color: '#023020', mb: 0.5 }}>Inventory Configuration</Typography>
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }} variant="scrollable" scrollButtons="auto">
        {tabs.map((t) => <Tab key={t} label={t} />)}
      </Tabs>

      {tab === 0 && (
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
      {tab === 1 && (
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
      {tab === 2 && (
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
