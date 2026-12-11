import React from 'react';
import { useLocation } from 'react-router-dom';
import { Box } from '@mui/material';

import VSDashboardTab from '@/components/vehicleService/VSDashboardTab';
import VSWorkOrdersTab from '@/components/vehicleService/VSWorkOrdersTab';
import VSServiceInvoiceTab from '@/components/vehicleService/VSServiceInvoiceTab';
import VSServiceHistoryTab from '@/components/vehicleService/VSServiceHistoryTab';
import VSReportsTab from '@/components/vehicleService/VSReportsTab';
import VSConfigurationTab from '@/components/vehicleService/VSConfigurationTab';
import ServiceControlTowerTab from '@/components/vehicleService/workflow/ServiceControlTowerTab';
import QualityActionsStandaloneTab from '@/components/vehicleService/workflow/QualityActionsStandaloneTab';

export default function VehicleServicePage() {
  const location = useLocation();

  const renderContent = () => {
    const path = location.pathname;
    if (path.includes('/control-tower')) return <ServiceControlTowerTab />;
    if (path.includes('/quality-actions')) return <QualityActionsStandaloneTab />;
    if (path.includes('/work-orders')) return <VSWorkOrdersTab />;
    if (path.includes('/service-invoice')) return <VSServiceInvoiceTab />;
    if (path.includes('/service-history')) return <VSServiceHistoryTab />;
    if (path.includes('/reports')) return <VSReportsTab />;
    if (path.includes('/configuration')) return <VSConfigurationTab />;
    return <VSDashboardTab />;
  };

  return <div>{renderContent()}</div>;
}
