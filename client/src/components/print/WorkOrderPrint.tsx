import React from 'react';
import PrintLayout, { type CompanyConfig } from './PrintLayout';
import { DeclarationBlock } from './InvoiceSections';
import type {
  VSComplaint,
  VSComplaintIssueMatrixItem,
  VSTechnicianAdvice,
} from '@/types/vehicleService';
import { formatDate, formatDateTime } from '@/utils/format';

export interface WorkOrderPrintProps {
  complaint: VSComplaint;
  adviceItems?: VSTechnicianAdvice[];
  issueMatrixItems?: VSComplaintIssueMatrixItem[];
  companyConfig?: CompanyConfig;
  declaration?: string;
}

const COLORS = {
  primary: '#1a1a1a',
  secondary: '#555',
  accent: '#04552B',
  lightBg: '#f8f9fa',
  border: '#e0e0e0',
  headerBg: '#f0f4f0',
};

function InfoCell({ label, value, xs = 3 }: { label: string; value?: React.ReactNode; xs?: number }) {
  return (
    <div style={{ width: `${(xs / 12) * 100}%`, padding: '0 8px', boxSizing: 'border-box', marginBottom: 8 }}>
      <div style={{ fontSize: '0.65rem', fontWeight: 600, textTransform: 'uppercase', color: COLORS.secondary, marginBottom: 2 }}>
        {label}
      </div>
      <div style={{ fontSize: '0.8rem', fontWeight: 600, color: COLORS.primary, overflowWrap: 'anywhere' }}>
        {value || '—'}
      </div>
    </div>
  );
}

const thStyle = (extra: React.CSSProperties = {}): React.CSSProperties => ({
  fontWeight: 700,
  color: COLORS.primary,
  borderBottom: `2px solid ${COLORS.accent}`,
  padding: '7px 6px',
  fontSize: '0.7rem',
  backgroundColor: COLORS.headerBg,
  textAlign: 'left',
  ...extra,
});

const tdStyle = (extra: React.CSSProperties = {}): React.CSSProperties => ({
  borderBottom: `1px solid ${COLORS.border}`,
  padding: '6px',
  fontSize: '0.75rem',
  color: COLORS.primary,
  verticalAlign: 'top',
  ...extra,
});

export default function WorkOrderPrint({
  complaint,
  adviceItems = [],
  issueMatrixItems = [],
  companyConfig,
  declaration,
}: WorkOrderPrintProps) {
  const rowStyle: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', margin: '0 -8px' };

  const totalLines = adviceItems.length;
  const completedLines = adviceItems.filter((a) => a.is_completed).length;
  const completionPct =
    totalLines > 0
      ? Math.round((completedLines / totalLines) * 100)
      : (complaint.complaints_completion_pct ?? 0);

  const serviceHoursText =
    complaint.service_hours != null
      ? `${complaint.service_hours.toFixed(2)} hrs`
      : complaint.timer_started_at && !complaint.timer_ended_at
        ? 'In Progress'
        : '—';

  return (
    <PrintLayout
      title="JOB CARD"
      requestNo={complaint.complaint_no}
      documentNoLabel="Jobcard No."
      requestDate={complaint.created_at ? formatDate(complaint.created_at) : undefined}
      companyConfig={companyConfig}
    >
      {/* Vehicle & Customer Details */}
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: '0.72rem', fontWeight: 800, color: COLORS.accent, textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: `1px solid ${COLORS.border}`, paddingBottom: 4, marginBottom: 10 }}>
          Vehicle &amp; Customer Details
        </div>
        <div style={rowStyle}>
          <InfoCell label="Vehicle No" value={complaint.vehicle_number || `Vehicle #${complaint.vehicle_id}`} xs={3} />
          <InfoCell label="Owner" value={complaint.owner_name} xs={3} />
          <InfoCell label="Contact" value={complaint.owner_phone} xs={3} />
          <InfoCell label="Category" value={complaint.category} xs={3} />
          <InfoCell label="Reporter Name" value={complaint.reported_by} xs={3} />
          <InfoCell label="Reporter Phone" value={complaint.reported_phone} xs={3} />
          <InfoCell label="Source" value={complaint.source || complaint.registered_via} xs={3} />
          <InfoCell label="Address" value={complaint.reporter_address || complaint.gps_address} xs={3} />
        </div>
      </div>

      {/* Assignment & Service Details */}
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: '0.72rem', fontWeight: 800, color: COLORS.accent, textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: `1px solid ${COLORS.border}`, paddingBottom: 4, marginBottom: 10 }}>
          Service &amp; Timing Details
        </div>
        <div style={rowStyle}>
          <InfoCell label="Assigned Technician" value={complaint.assigned_to_name || 'Unassigned'} xs={3} />
          <InfoCell label="Job Work Assigned To" value={complaint.job_work_assigned_to_name} xs={3} />
          <InfoCell label="Odometer (km)" value={complaint.odometer_reading != null ? `${complaint.odometer_reading} km` : undefined} xs={3} />
          <InfoCell label="Est. Delivery Date" value={complaint.est_delivery_date ? formatDate(complaint.est_delivery_date) : undefined} xs={3} />
          <InfoCell label="Service Type" value={complaint.service_type} xs={3} />
          <InfoCell label="CAN Data Collected" value={complaint.can_data_collected ? 'Yes' : 'No'} xs={3} />
          <InfoCell label="Start Time" value={complaint.timer_started_at ? formatDateTime(complaint.timer_started_at) : 'Not started'} xs={3} />
          <InfoCell label="End Time / Duration" value={complaint.timer_ended_at ? `${formatDateTime(complaint.timer_ended_at)} (${serviceHoursText})` : serviceHoursText} xs={3} />
          {complaint.technician_remarks && (
            <InfoCell label="Technician's Notes" value={complaint.technician_remarks} xs={12} />
          )}
        </div>
      </div>

      {/* Complaints (Customer Voice / Technician Voice) */}
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: '0.72rem', fontWeight: 800, color: COLORS.accent, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>
          Complaints ({completedLines}/{totalLines} Completed — {completionPct}%)
        </div>
        <table style={{ width: '100%', borderCollapse: 'collapse', border: `1px solid ${COLORS.border}` }}>
          <thead>
            <tr>
              <th style={thStyle({ width: 36, textAlign: 'center' })}>#</th>
              <th style={thStyle()}>Customer Voice</th>
              <th style={thStyle()}>Technician Voice</th>
              <th style={thStyle({ width: 90, textAlign: 'center' })}>Status</th>
            </tr>
          </thead>
          <tbody>
            {adviceItems.length === 0 ? (
              <tr>
                <td colSpan={4} style={tdStyle({ textAlign: 'center', color: COLORS.secondary })}>
                  No complaint lines recorded.
                </td>
              </tr>
            ) : (
              adviceItems.map((item, idx) => (
                <tr key={item.id}>
                  <td style={tdStyle({ textAlign: 'center', fontWeight: 700 })}>{idx + 1}</td>
                  <td style={tdStyle()}>{item.customer_voice || item.issue_to_resolve || '—'}</td>
                  <td style={tdStyle()}>{item.technician_voice || '—'}</td>
                  <td style={tdStyle({ textAlign: 'center', fontWeight: 700, color: item.is_completed ? '#15803D' : '#64748B' })}>
                    {item.is_completed ? 'Done' : 'Pending'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Issue Matrix Items (if any) */}
      {issueMatrixItems.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 800, color: COLORS.accent, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>
            Issue Matrix ({issueMatrixItems.length})
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', border: `1px solid ${COLORS.border}` }}>
            <thead>
              <tr>
                <th style={thStyle({ width: 36, textAlign: 'center' })}>#</th>
                <th style={thStyle({ width: 110 })}>Code</th>
                <th style={thStyle()}>Issue Details</th>
              </tr>
            </thead>
            <tbody>
              {issueMatrixItems.map((item, idx) => (
                <tr key={item.id}>
                  <td style={tdStyle({ textAlign: 'center', fontWeight: 700 })}>{idx + 1}</td>
                  <td style={tdStyle({ fontWeight: 600 })}>{item.issue_code}</td>
                  <td style={tdStyle()}>
                    {(item.issue_row || []).filter((v) => String(v || '').trim()).join(' • ') || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <DeclarationBlock declaration={declaration} />

      {/* Signatures */}
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 28, paddingTop: 12 }}>
        {['Customer Signature', 'Technician Signature', 'Authorized Signatory'].map((label) => (
          <div key={label} style={{ width: '30%', textAlign: 'center' }}>
            <div style={{ borderBottom: `1px solid ${COLORS.secondary}`, height: 34, marginBottom: 6 }} />
            <div style={{ fontSize: '0.7rem', fontWeight: 600, color: COLORS.secondary }}>{label}</div>
          </div>
        ))}
      </div>
    </PrintLayout>
  );
}
