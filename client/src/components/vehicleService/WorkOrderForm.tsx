import { useState, type ReactNode } from 'react';
import { Box, Grid, IconButton, Paper, Tab, Tabs, TextField, Tooltip, Typography } from '@mui/material';
import { Maximize2, Minimize2 } from 'lucide-react';

import { AppDropdown } from '@/components/ui/AppDropdown';

export type WorkOrderTab = { label: string; disabled?: boolean };

export const odooStandardInputSx = {
  '& .MuiInput-root': {
    fontSize: 14,
    fontWeight: 500,
    color: '#0F172A',
    '&:before': {
      borderBottomColor: '#CBD5E1',
    },
    '&:hover:not(.Mui-disabled):before': {
      borderBottomColor: '#023020',
      borderBottomWidth: '1.5px',
    },
    '&:after': {
      borderBottomColor: '#023020',
    },
  },
  '& .MuiInputBase-input': {
    py: 0.45,
    px: 0,
  },
} as const;

export function OdooSectionHeader({ title }: { title: string }) {
  return (
    <Typography
      variant="caption"
      sx={{
        display: 'block',
        fontSize: 12.5,
        fontWeight: 800,
        letterSpacing: '0.06em',
        color: '#023020',
        textTransform: 'uppercase',
        borderBottom: '1px solid #DCE3DC',
        pb: 0.5,
        mb: 1.25,
      }}
    >
      {title}
    </Typography>
  );
}

export function OdooFieldRow({
  label,
  required = false,
  alignTop = false,
  labelWidth = 148,
  children,
}: {
  label: string;
  required?: boolean;
  alignTop?: boolean;
  labelWidth?: number;
  children: ReactNode;
}) {
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: { xs: 'column', sm: 'row' },
        alignItems: { xs: 'stretch', sm: alignTop ? 'flex-start' : 'center' },
        gap: { xs: 0.25, sm: 1.5 },
        py: 0.55,
      }}
    >
      <Typography
        component="label"
        sx={{
          width: { xs: '100%', sm: labelWidth },
          flexShrink: 0,
          fontSize: 13.5,
          fontWeight: 700,
          color: '#334155',
          lineHeight: 1.4,
          pt: alignTop ? { sm: 0.5 } : 0,
        }}
      >
        {label}
        {required && (
          <Box component="span" sx={{ color: '#DC2626', ml: 0.35 }}>
            *
          </Box>
        )}
        <Box component="span" sx={{ color: '#64748B', ml: 0.25 }}>
          :
        </Box>
      </Typography>
      <Box sx={{ flex: 1, minWidth: 0 }}>{children}</Box>
    </Box>
  );
}

export interface WorkOrderFormProps {
  mode: 'create' | 'manage';
  vehicleSection: ReactNode;
  vehicleSummaryRow?: ReactNode;
  vehicleExtra?: ReactNode;
  assignedTo: number | '';
  onAssignedToChange: (v: number | '') => void;
  severity: string;
  onSeverityChange: (v: string) => void;
  jobWorkAssignedTo: number | '';
  onJobWorkAssignedToChange: (v: number | '') => void;
  assignmentDisabled?: boolean;
  userOptions: { value: number; label: string }[];
  timers: ReactNode;
  reportedBy: string;
  reportedPhone: string;
  reporterAddress: string;
  reportedByEditable?: boolean;
  onReportedByChange?: (v: string) => void;
  onReportedPhoneChange?: (v: string) => void;
  onReporterAddressChange?: (v: string) => void;
  source: string;
  onSourceChange: (v: string) => void;
  sourceOptions: { value: string; label: string }[];
  sourceDisabled?: boolean;
  category: string;
  categoryOptions: { value: string; label: string }[];
  onCategoryChange: (v: string) => void;
  categoryDisabled?: boolean;
  serviceLocation?: string;
  serviceLocationOptions?: { value: string; label: string }[];
  onServiceLocationChange?: (v: string) => void;
  serviceLocationDisabled?: boolean;
  description: string;
  onDescriptionChange: (v: string) => void;
  descriptionDisabled?: boolean;
  saveDetails?: ReactNode;
  tabs: WorkOrderTab[];
  tabValue: number;
  onTabChange: (v: number) => void;
  fieldsetDisabled?: boolean;
  workflowChildren?: ReactNode;
  issueMatrixPanel?: ReactNode;
  technicianAdvicePanel?: ReactNode;
  componentsPanel?: ReactNode;
  pdiPanel?: ReactNode;
  documentsPanel?: ReactNode;
  leftServiceFields?: ReactNode;
  rightServiceFields?: (sourceControl: ReactNode) => ReactNode;
}

export default function WorkOrderForm(props: WorkOrderFormProps) {
  const [tabsExpanded, setTabsExpanded] = useState(false);

  const {
    vehicleSection,
    vehicleSummaryRow,
    vehicleExtra,
    assignedTo,
    onAssignedToChange,
    severity,
    onSeverityChange,
    jobWorkAssignedTo,
    onJobWorkAssignedToChange,
    assignmentDisabled,
    userOptions,
    timers,
    reportedBy,
    reportedPhone,
    reporterAddress,
    reportedByEditable,
    onReportedByChange,
    onReportedPhoneChange,
    onReporterAddressChange,
    source,
    onSourceChange,
    sourceOptions,
    sourceDisabled,
    category,
    categoryOptions,
    onCategoryChange,
    categoryDisabled,
    serviceLocation = '',
    serviceLocationOptions = [],
    onServiceLocationChange,
    serviceLocationDisabled,
    description,
    onDescriptionChange,
    descriptionDisabled,
    saveDetails,
    tabs,
    tabValue,
    onTabChange,
    fieldsetDisabled,
    workflowChildren,
    issueMatrixPanel,
    technicianAdvicePanel,
    componentsPanel,
    pdiPanel,
    documentsPanel,
    leftServiceFields,
    rightServiceFields,
  } = props;

  const sourceControl = (
    <AppDropdown
      variant="standard"
      hideLabel
      value={source}
      placeholder="Select Source"
      options={sourceOptions}
      onChange={(val) => onSourceChange(String(val))}
      disabled={sourceDisabled}
    />
  );

  const categoryControl = (
    <AppDropdown
      variant="standard"
      hideLabel
      value={category}
      options={categoryOptions}
      onChange={(val) => onCategoryChange(String(val))}
      disabled={categoryDisabled}
    />
  );

  const serviceLocationControl = (
    <AppDropdown
      variant="standard"
      hideLabel
      value={serviceLocation}
      placeholder="Select Service Location"
      options={serviceLocationOptions}
      onChange={(val) => onServiceLocationChange?.(String(val))}
      disabled={serviceLocationDisabled}
    />
  );

  const tabContent =
    tabValue === 0
      ? technicianAdvicePanel
      : tabValue === 1
        ? issueMatrixPanel
        : tabValue === 2
          ? componentsPanel
          : tabValue === 3
            ? pdiPanel
            : tabValue === 4
              ? documentsPanel
              : technicianAdvicePanel;

  const tabsArea = (
    <Paper
      variant="outlined"
      sx={{
        borderRadius: '6px',
        borderColor: '#DCE3DC',
        overflow: 'hidden',
        bgcolor: '#FFFFFF',
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          bgcolor: '#F8FAF8',
          borderBottom: '1px solid #DCE3DC',
          pr: 1,
        }}
      >
        <Tabs
          value={tabValue}
          onChange={(_, value: number) => onTabChange(value)}
          aria-label="Work order sections"
          variant="scrollable"
          scrollButtons="auto"
          sx={{
            minHeight: 38,
            px: 1,
            flex: 1,
            minWidth: 0,
            '& .MuiTabs-indicator': {
              backgroundColor: '#023020',
              height: 2.5,
            },
            '& .MuiTab-root': {
              minHeight: 38,
              py: 0.75,
              px: 1.75,
              fontSize: 13.5,
              textTransform: 'none',
              fontWeight: 700,
              color: '#475569',
              '&.Mui-selected': {
                color: '#023020',
                bgcolor: '#FFFFFF',
              },
            },
          }}
        >
          {tabs.map((t) => (
            <Tab
              key={t.label}
              label={t.label}
              disabled={t.disabled}
              onClick={() => {
                if (!t.disabled) {
                  setTabsExpanded(true);
                }
              }}
            />
          ))}
        </Tabs>
        <Tooltip title={tabsExpanded ? 'Restore header details' : 'Expand tabs'}>
          <IconButton
            size="small"
            aria-label={tabsExpanded ? 'Restore header details' : 'Expand tabs'}
            onClick={() => setTabsExpanded((prev) => !prev)}
            sx={{
              color: tabsExpanded ? '#023020' : '#475569',
              bgcolor: tabsExpanded ? '#E8F5E9' : 'transparent',
              '&:hover': { bgcolor: '#E8F5E9', color: '#023020' },
              ml: 0.5,
              flexShrink: 0,
            }}
          >
            {tabsExpanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </IconButton>
        </Tooltip>
      </Box>
      {tabContent}
    </Paper>
  );

  return (
    <Paper
      variant="outlined"
      sx={{
        p: { xs: 1.75, sm: 2.25 },
        borderRadius: '6px',
        borderColor: '#DCE3DC',
        bgcolor: '#FFFFFF',
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
        minWidth: 0,
      }}
    >
      {/* Top 2-Column Odoo Sheet Group */}
      <Grid container spacing={3}>
        <Grid item xs={12} md={6}>
          {tabsExpanded ? (
            vehicleSummaryRow ?? vehicleSection
          ) : (
            <Box>
              {vehicleSection}
              <OdooFieldRow label="Reporter Name">
                <TextField
                  variant="standard"
                  size="small"
                  fullWidth
                  placeholder="Enter reporter name"
                  value={reportedBy}
                  onChange={reportedByEditable ? (e) => onReportedByChange?.(e.target.value) : undefined}
                  disabled={!reportedByEditable}
                  sx={odooStandardInputSx}
                />
              </OdooFieldRow>
              <OdooFieldRow label="Reporter Phone">
                <TextField
                  variant="standard"
                  size="small"
                  fullWidth
                  placeholder="Enter contact phone"
                  value={reportedPhone}
                  onChange={reportedByEditable ? (e) => onReportedPhoneChange?.(e.target.value) : undefined}
                  disabled={!reportedByEditable}
                  sx={odooStandardInputSx}
                />
              </OdooFieldRow>
              <OdooFieldRow label="Address" alignTop>
                <TextField
                  variant="standard"
                  size="small"
                  fullWidth
                  multiline
                  minRows={1}
                  maxRows={3}
                  placeholder="Enter breakdown / pickup address"
                  value={reporterAddress}
                  onChange={reportedByEditable ? (e) => onReporterAddressChange?.(e.target.value) : undefined}
                  disabled={!reportedByEditable}
                  sx={odooStandardInputSx}
                />
              </OdooFieldRow>
              {leftServiceFields}
            </Box>
          )}
        </Grid>
        <Grid item xs={12} md={6}>
          <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
            {!tabsExpanded && <OdooSectionHeader title="ASSIGN TECHNICIAN" />}
            <OdooFieldRow label="Service Manager">
              <AppDropdown
                variant="standard"
                hideLabel
                value={assignedTo}
                placeholder="Leave Unassigned"
                options={userOptions}
                onChange={(val) => onAssignedToChange(val as number | '')}
              />
            </OdooFieldRow>
            {!tabsExpanded && (
              <>
                <OdooFieldRow label="Severity">
                  <AppDropdown
                    variant="standard"
                    hideLabel
                    value={severity}
                    options={[
                      { value: 'CRITICAL', label: 'Critical' },
                      { value: 'HIGH', label: 'High' },
                      { value: 'MEDIUM', label: 'Medium' },
                      { value: 'LOW', label: 'Low' },
                    ]}
                    onChange={(val) => onSeverityChange(String(val))}
                    disabled={assignmentDisabled}
                  />
                </OdooFieldRow>
                <OdooFieldRow label="Job Work Assigned to">
                  <AppDropdown
                    variant="standard"
                    hideLabel
                    value={jobWorkAssignedTo}
                    placeholder="Select User"
                    options={userOptions}
                    onChange={(val) => onJobWorkAssignedToChange(val as number | '')}
                    disabled={assignmentDisabled}
                  />
                </OdooFieldRow>
                {rightServiceFields ? (
                  <>
                    {rightServiceFields(sourceControl)}
                    <OdooFieldRow label="Category">{categoryControl}</OdooFieldRow>
                    <OdooFieldRow label="Service Location">{serviceLocationControl}</OdooFieldRow>
                    {workflowChildren}
                    {timers}
                    {saveDetails && (
                      <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 0.75 }}>{saveDetails}</Box>
                    )}
                  </>
                ) : (
                  <Box sx={{ mt: 0.75 }}>
                    <OdooFieldRow label="Source">{sourceControl}</OdooFieldRow>
                    <OdooFieldRow label="Category">{categoryControl}</OdooFieldRow>
                    <OdooFieldRow label="Service Location">{serviceLocationControl}</OdooFieldRow>
                    {timers}
                  </Box>
                )}
              </>
            )}
          </Box>
        </Grid>
      </Grid>

      {!tabsExpanded && vehicleExtra}

      {/* Odoo Notebook */}
      {fieldsetDisabled === undefined ? (
        tabsArea
      ) : (
        <Box
          component="fieldset"
          disabled={fieldsetDisabled}
          sx={{ minWidth: 0, m: 0, p: 0, border: 0, opacity: fieldsetDisabled ? 0.55 : 1 }}
        >
          {tabsArea}
        </Box>
      )}
    </Paper>
  );
}
