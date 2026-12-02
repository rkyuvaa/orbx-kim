import type { ReactNode } from 'react';
import { Box, Grid, Paper, Tab, Tabs, TextField, Typography } from '@mui/material';

import { AppDropdown } from '@/components/ui/AppDropdown';

export type WorkOrderTab = { label: string; disabled?: boolean };

export interface WorkOrderFormProps {
  mode: 'create' | 'manage';
  vehicleSection: ReactNode;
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
  breakdownWorkflowPanel?: ReactNode;
  componentSection?: ReactNode;
}

export default function WorkOrderForm(props: WorkOrderFormProps) {
  const {
    vehicleSection,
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
    breakdownWorkflowPanel,
    componentSection,
  } = props;

  const tabContent =
    tabValue === 1
      ? issueMatrixPanel
      : tabValue === 2
        ? technicianAdvicePanel
        : tabValue === 3
          ? componentsPanel
          : tabValue === 4
            ? breakdownWorkflowPanel
            : (
      <Paper variant="outlined" sx={{ p: 2, borderRadius: 2, border: '1px solid #E4EBE1' }}>
        <Typography variant="subtitle2" fontWeight={800} color="#023020" sx={{ mb: 1.5, lineHeight: 1.3 }}>
          SERVICE WORKFLOW
        </Typography>
        <Grid container spacing={2} sx={{ mb: 2 }}>
          <Grid item xs={12} sm={6}>
            <AppDropdown
              label="Category"
              value={category}
              options={categoryOptions}
              onChange={(val) => onCategoryChange(String(val))}
              disabled={categoryDisabled}
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField
              label="Problem Description"
              size="small"
              fullWidth
              multiline
              rows={2}
              value={description}
              onChange={(e) => onDescriptionChange(e.target.value)}
              disabled={descriptionDisabled}
            />
          </Grid>
        </Grid>
        {saveDetails && (
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 2 }}>{saveDetails}</Box>
        )}
        {workflowChildren}
      </Paper>
    );

  const tabsArea = (
    <>
      <Tabs
        value={tabValue}
        onChange={(_, value: number) => onTabChange(value)}
        aria-label="Work order sections"
        sx={{
          minHeight: 40,
          borderBottom: '1px solid #E4EBE1',
          '& .MuiTab-root': { minHeight: 40, textTransform: 'none', fontWeight: 700 },
        }}
      >
        {tabs.map((t, i) => (
          <Tab key={t.label} label={t.label} disabled={t.disabled} />
        ))}
      </Tabs>
      {tabContent}
    </>
  );

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
      <Grid container spacing={2}>
        <Grid item xs={12} sm={6}>
          {vehicleSection}
        </Grid>
        <Grid item xs={12} sm={6}>
          <Paper sx={{ p: 0, borderRadius: '8px', height: '100%', borderBottom: '1px solid #EEF2F0', pb: 2 }}>
            <Typography variant="caption" fontWeight={700} color="text.secondary" display="block" gutterBottom>
              ASSIGN TECHNICIAN
            </Typography>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 1.5 }}>
              <Box sx={{ flex: '1 1 calc(50% - 6px)' }}>
                <AppDropdown
                  label="Assigned Technician"
                  value={assignedTo}
                  emptyLabel="Leave Unassigned"
                  allowEmpty
                  options={userOptions}
                  onChange={(val) => onAssignedToChange(val as number | '')}
                  disabled={assignmentDisabled}
                />
              </Box>
              <Box sx={{ flex: '1 1 calc(50% - 6px)' }}>
                <AppDropdown
                  label="Severity"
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
              </Box>
              <Box sx={{ width: '100%' }}>
                <AppDropdown
                  label="Job Work Assigned to"
                  value={jobWorkAssignedTo}
                  emptyLabel="Select User"
                  allowEmpty
                  options={userOptions}
                  onChange={(val) => onJobWorkAssignedToChange(val as number | '')}
                  disabled={assignmentDisabled}
                />
              </Box>
            </Box>
            {timers}
          </Paper>
        </Grid>
      </Grid>

      {vehicleExtra}

      <Paper sx={{ p: 0, borderRadius: '8px', borderBottom: '1px solid #EEF2F0', pb: 2 }}>
        <Typography variant="caption" fontWeight={700} color="text.secondary" display="block" gutterBottom>
          REPORTED BY
        </Typography>
        <Grid container spacing={2}>
          <Grid item xs={12} sm={4}>
            <TextField
              label="Reporter Name"
              size="small"
              fullWidth
              value={reportedBy}
              onChange={reportedByEditable ? (e) => onReportedByChange?.(e.target.value) : undefined}
              disabled={!reportedByEditable}
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <TextField
              label="Reporter Phone"
              size="small"
              fullWidth
              value={reportedPhone}
              onChange={reportedByEditable ? (e) => onReportedPhoneChange?.(e.target.value) : undefined}
              disabled={!reportedByEditable}
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <AppDropdown
              label="Source"
              value={source}
              emptyLabel="Select Source"
              allowEmpty
              options={sourceOptions}
              onChange={(val) => onSourceChange(String(val))}
              disabled={sourceDisabled}
            />
          </Grid>
          <Grid item xs={12}>
            <TextField
              label="Address"
              size="small"
              fullWidth
              multiline
              rows={2}
              value={reporterAddress}
              onChange={reportedByEditable ? (e) => onReporterAddressChange?.(e.target.value) : undefined}
              disabled={!reportedByEditable}
            />
          </Grid>
        </Grid>
      </Paper>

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

      {componentSection}
    </Box>
  );
}