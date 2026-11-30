import { useState } from 'react';
import { Box, Tab, Tabs } from '@mui/material';

import ActivityTypesPanel from '@/features/configuration/ActivityTypesPanel';
import DropdownOptionsPanel from '@/features/configuration/DropdownOptionsPanel';
import FinanciersPanel from '@/features/configuration/FinanciersPanel';
import StageAutomovePanel from '@/features/configuration/StageAutomovePanel';
import StagesPanel from '@/features/configuration/StagesPanel';
import TabsPanel from '@/features/configuration/TabsPanel';
import VehicleModelsPanel from '@/features/configuration/VehicleModelsPanel';

type ConfigTabKey =
  | 'module_tabs'
  | 'vehicle_models'
  | 'financiers'
  | 'stages'
  | 'activity_types'
  | 'stage_automove'
  | 'fuel_type'
  | 'customer_status'
  | 'lead_source'
  | 'lost_reason'
  | 'complaint_category'
  | 'work_order_source';

export default function ConfigurationPage() {
  const [tab, setTab] = useState<ConfigTabKey>('module_tabs');

  return (
    <div>
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 19, fontWeight: 800, letterSpacing: -0.3, color: '#023020' }}>
          Configuration
        </div>
        <div style={{ fontSize: 13, color: '#7A8B80', marginTop: 3 }}>
          Master data and defaults used across the application.
        </div>
      </div>

      <Box sx={{ borderBottom: 1, borderColor: '#E4EBE1', mb: 2 }}>
        <Tabs
          value={tab}
          onChange={(_, next: ConfigTabKey) => setTab(next)}
          textColor="primary"
          indicatorColor="primary"
          variant="scrollable"
          scrollButtons="auto"
          sx={{
            '& .MuiTab-root': { textTransform: 'none', fontSize: 13, fontWeight: 600 },
          }}
        >
          <Tab value="module_tabs" label="Module Tabs" />
          <Tab value="vehicle_models" label="Vehicle Models" />
          <Tab value="financiers" label="Financiers" />
          <Tab value="stages" label="Stages" />
          <Tab value="activity_types" label="Activity Types" />
          <Tab value="stage_automove" label="Stage Auto-Move Rules" />
          <Tab value="fuel_type" label="Fuel Types" />
          <Tab value="customer_status" label="Customer Statuses" />
          <Tab value="lead_source" label="Sources" />
          <Tab value="lost_reason" label="Lost Reasons" />
          <Tab value="complaint_category" label="Complaint Categories" />
          <Tab value="work_order_source" label="Work Order Sources" />
        </Tabs>
      </Box>

      {tab === 'module_tabs' && <TabsPanel />}
      {tab === 'vehicle_models' && <VehicleModelsPanel />}
      {tab === 'financiers' && <FinanciersPanel />}
      {tab === 'stages' && <StagesPanel />}
      {tab === 'activity_types' && <ActivityTypesPanel />}
      {tab === 'stage_automove' && <StageAutomovePanel />}
      {tab === 'fuel_type' && (
        <DropdownOptionsPanel
          category="fuel_type"
          title="Fuel Types"
          singularTitle="Fuel Type"
          description="Configurable fuel types for vehicles (e.g. Petrol, Diesel, Electric, Hybrid, CNG)."
          placeholder="e.g. Electric"
        />
      )}
      {tab === 'customer_status' && (
        <DropdownOptionsPanel
          category="customer_status"
          title="Customer Statuses"
          singularTitle="Customer Status"
          description="Configurable prospect/customer statuses (e.g. Hot, Warm, Cold, Follow-up)."
          placeholder="e.g. Hot"
        />
      )}
      {tab === 'lead_source' && (
        <DropdownOptionsPanel
          category="lead_source"
          title="Lead Sources"
          singularTitle="Source"
          description="Configurable lead origin channels (e.g. Walk-in, Website, Referral, Social Media, Dealer)."
          placeholder="e.g. Walk-in"
        />
      )}
      {tab === 'lost_reason' && (
        <DropdownOptionsPanel
          category="lost_reason"
          title="Lost Reasons"
          singularTitle="Lost Reason"
          description="Reasons when a lead or opportunity is lost (e.g. Price Too High, Bought Another Brand, Dropped Out)."
          placeholder="e.g. Price Too High"
        />
      )}
      {tab === 'complaint_category' && (
        <DropdownOptionsPanel
          category="complaint_category"
          title="Complaint Categories"
          singularTitle="Complaint Category"
          description="Configurable service complaint categories used across vehicle service and customer reporting."
          placeholder="e.g. Battery / Range Issue"
        />
      )}
      {tab === 'work_order_source' && (
        <DropdownOptionsPanel
          category="source"
          title="Work Order Sources"
          singularTitle="Source"
          description="Configurable sources used in the Create New Work Order form."
          placeholder="e.g. Walk-in"
        />
      )}
    </div>
  );
}
