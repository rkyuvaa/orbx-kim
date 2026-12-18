import React from 'react';
import PrintLayout, { type CompanyConfig } from './PrintLayout';
import { DeclarationBlock } from './InvoiceSections';
import type {
  VSComplaint,
  VSComplaintIssueMatrixItem,
  VSTechnicianAdvice,
} from '@/types/vehicleService';
import type { InvIssue, InvItem } from '@/types/inventory';
import { PDI_CHECK_ITEMS } from '@/components/vehicleService/pdiConstants';
import { formatDate } from '@/utils/format';

export interface WorkOrderKitDetails {
  kitNo?: string;
  motorNo?: string;
  batteryNo?: string;
  controllerNo?: string;
}

export interface WorkOrderPrintProps {
  complaint: VSComplaint;
  adviceItems?: VSTechnicianAdvice[];
  issueMatrixItems?: VSComplaintIssueMatrixItem[];
  kitDetails?: WorkOrderKitDetails;
  pdiChecklist?: Record<string, boolean>;
  spareIssues?: InvIssue[];
  spareItemMap?: Record<number, InvItem>;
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

const money = (v: number) =>
  `₹${v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function InfoCell({ label, value, xs = 3 }: { label: string; value?: React.ReactNode; xs?: number }) {
  return (
    <div style={{ width: `${(xs / 12) * 100}%`, padding: '0 6px', boxSizing: 'border-box', marginBottom: 4 }}>
      <div style={{ fontSize: '0.62rem', fontWeight: 600, textTransform: 'uppercase', color: COLORS.secondary, marginBottom: 1 }}>
        {label}
      </div>
      <div style={{ fontSize: '0.76rem', fontWeight: 600, color: COLORS.primary, overflowWrap: 'anywhere', lineHeight: 1.25 }}>
        {value || '—'}
      </div>
    </div>
  );
}

const sectionHeadingStyle: React.CSSProperties = {
  fontSize: '0.7rem',
  fontWeight: 800,
  color: COLORS.accent,
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
  borderBottom: `1px solid ${COLORS.border}`,
  paddingBottom: 3,
  marginBottom: 6,
};

const thStyle = (extra: React.CSSProperties = {}): React.CSSProperties => ({
  fontWeight: 700,
  color: COLORS.primary,
  borderBottom: `2px solid ${COLORS.accent}`,
  padding: '4px 5px',
  fontSize: '0.68rem',
  backgroundColor: COLORS.headerBg,
  textAlign: 'left',
  lineHeight: 1.2,
  ...extra,
});

const tdStyle = (extra: React.CSSProperties = {}): React.CSSProperties => ({
  borderBottom: `1px solid ${COLORS.border}`,
  padding: '3.5px 5px',
  fontSize: '0.72rem',
  color: COLORS.primary,
  verticalAlign: 'top',
  lineHeight: 1.25,
  ...extra,
});

export default function WorkOrderPrint({
  complaint,
  adviceItems = [],
  issueMatrixItems = [],
  kitDetails,
  pdiChecklist = {},
  spareIssues = [],
  spareItemMap = {},
  companyConfig,
  declaration,
}: WorkOrderPrintProps) {
  const rowStyle: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', margin: '0 -6px' };

  const pdiCheckedCount = PDI_CHECK_ITEMS.filter((item) => Boolean(pdiChecklist[item])).length;

  const activeIssues = spareIssues.filter((issue) => issue.status !== 'CANCELLED');
  const spareRows = activeIssues.flatMap((issue) =>
    (issue.lines || []).map((line) => {
      const item = spareItemMap[line.item_id];
      const itemName = item
        ? item.internal_reference?.trim()
          ? `${item.internal_reference.trim()} - ${item.name}`
          : item.name
        : `Item #${line.item_id}`;
      const qty = Number(line.qty || 0);
      const unitCost = Number(line.unit_cost || 0);
      return {
        key: `${issue.id}-${line.id}`,
        itemName,
        qty,
        unitCost,
        lineTotal: qty * unitCost,
      };
    }),
  );
  const sparesTotalQty = spareRows.reduce((sum, r) => sum + r.qty, 0);
  const sparesTotal = spareRows.reduce((sum, r) => sum + r.lineTotal, 0);

  const serviceRows = complaint.costs || [];
  const servicesTotalQty = serviceRows.reduce((sum, c) => sum + Number(c.quantity || 0), 0);
  const servicesTotal = serviceRows.reduce((sum, c) => sum + Number(c.total_price || 0), 0);

  const combinedTotalQty = sparesTotalQty + servicesTotalQty;
  const combinedTotalAmount = sparesTotal + servicesTotal;

  return (
    <PrintLayout
      title="JOB CARD"
      requestNo={complaint.complaint_no}
      documentNoLabel="Jobcard No."
      requestDate={complaint.created_at ? formatDate(complaint.created_at) : undefined}
      companyConfig={companyConfig}
    >
      {/* Vehicle & Customer Details */}
      <div style={{ marginBottom: 9 }}>
        <div style={sectionHeadingStyle}>Vehicle &amp; Customer Details</div>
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

      {/* Service & EV Kit Details */}
      <div style={{ marginBottom: 10 }}>
        <div style={sectionHeadingStyle}>Service &amp; EV Kit Details</div>
        <div style={rowStyle}>
          <InfoCell label="Assigned Technician" value={complaint.assigned_to_name || 'Unassigned'} xs={3} />
          <InfoCell label="Job Work Assigned To" value={complaint.job_work_assigned_to_name} xs={3} />
          <InfoCell label="Odometer (km)" value={complaint.odometer_reading != null ? `${complaint.odometer_reading} km` : undefined} xs={3} />
          <InfoCell label="Est. Delivery Date" value={complaint.est_delivery_date ? formatDate(complaint.est_delivery_date) : undefined} xs={3} />
          <InfoCell
            label="Service Type"
            value={
              complaint.service_type === 'FREE'
                ? 'Warranty / Free Service'
                : complaint.service_type === 'PAID'
                  ? 'Paid Service'
                  : complaint.service_type
            }
            xs={3}
          />
          {complaint.service_location ? (
            <InfoCell label="Service Location" value={complaint.service_location} xs={3} />
          ) : null}
          <InfoCell label="CAN Data Collected" value={complaint.can_data_url || complaint.can_data_collected ? 'Yes' : 'No'} xs={3} />
          <InfoCell label="KIT No" value={kitDetails?.kitNo} xs={3} />
          <InfoCell label="Motor No" value={kitDetails?.motorNo} xs={3} />
          <InfoCell label="Battery No" value={kitDetails?.batteryNo} xs={3} />
          <InfoCell label="Controller No" value={kitDetails?.controllerNo} xs={3} />
          {complaint.technician_remarks && (
            <InfoCell label="Technician's Notes" value={complaint.technician_remarks} xs={12} />
          )}
        </div>
      </div>

      {/* Complaints (Customer Voice / Technician Voice) */}
      <div style={{ marginBottom: 10 }}>
        <div style={{ fontSize: '0.7rem', fontWeight: 800, color: COLORS.accent, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>
          Complaints
        </div>
        <table style={{ width: '100%', borderCollapse: 'collapse', border: `1px solid ${COLORS.border}` }}>
          <thead>
            <tr>
              <th style={thStyle({ width: 32, textAlign: 'center' })}>#</th>
              <th style={thStyle()}>Customer Voice</th>
              <th style={thStyle()}>Technician Voice</th>
              <th style={thStyle({ width: 80, textAlign: 'center' })}>Status</th>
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
        <div style={{ marginBottom: 10 }}>
          <div style={{ fontSize: '0.7rem', fontWeight: 800, color: COLORS.accent, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>
            Issue Matrix ({issueMatrixItems.length})
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', border: `1px solid ${COLORS.border}` }}>
            <thead>
              <tr>
                <th style={thStyle({ width: 32, textAlign: 'center' })}>#</th>
                <th style={thStyle({ width: 100 })}>Code</th>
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

      {/* Inspection Checklist (from PDI Tab) */}
      <div style={{ marginBottom: 10 }}>
        <div style={{ ...sectionHeadingStyle, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>Inspection Checklist</span>
          <span style={{ fontSize: '0.65rem', color: COLORS.secondary }}>
            {pdiCheckedCount}/{PDI_CHECK_ITEMS.length} Checked
          </span>
        </div>
        <div style={{ ...rowStyle, marginBottom: 4 }}>
          <InfoCell label="Motor Condition" value={complaint.pdi_motor_condition || '—'} xs={3} />
          <InfoCell label="Charger" value={complaint.pdi_charger || '—'} xs={3} />
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {PDI_CHECK_ITEMS.map((item) => {
            const checked = Boolean(pdiChecklist[item]);
            return (
              <div
                key={item}
                style={{
                  width: 'calc(25% - 3px)',
                  boxSizing: 'border-box',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '3px 6px',
                  border: `1px solid ${checked ? COLORS.accent : COLORS.border}`,
                  borderRadius: 3,
                  backgroundColor: checked ? '#f0fdf4' : '#ffffff',
                  fontSize: '0.68rem',
                  fontWeight: 600,
                  color: COLORS.primary,
                  lineHeight: 1.2,
                }}
              >
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 11,
                    height: 11,
                    borderRadius: 2,
                    border: `1px solid ${checked ? COLORS.accent : '#94a3b8'}`,
                    backgroundColor: checked ? COLORS.accent : '#fff',
                    color: '#fff',
                    fontSize: '0.6rem',
                    lineHeight: 1,
                    flexShrink: 0,
                  }}
                >
                  {checked ? '✓' : ''}
                </span>
                <span>{item}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Spare & Service Estimate */}
      <div style={{ marginBottom: 10 }}>
        <div style={sectionHeadingStyle}>SPARE &amp; SERVICE ESTIMATE</div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginBottom: 6 }}>
          {/* Left Half: Spares */}
          <div style={{ width: 'calc(50% - 5px)', boxSizing: 'border-box' }}>
            <div style={{ fontSize: '0.66rem', fontWeight: 700, color: COLORS.secondary, textTransform: 'uppercase', marginBottom: 3 }}>
              Spares
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', border: `1px solid ${COLORS.border}`, tableLayout: 'fixed' }}>
              <thead>
                <tr>
                  <th style={thStyle({ width: 24, textAlign: 'center' })}>#</th>
                  <th style={thStyle()}>Spare Part</th>
                  <th style={thStyle({ width: 34, textAlign: 'right' })}>Qty</th>
                  <th style={thStyle({ width: 62, textAlign: 'right' })}>Unit Cost</th>
                  <th style={thStyle({ width: 68, textAlign: 'right' })}>Line Total</th>
                </tr>
              </thead>
              <tbody>
                {spareRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={tdStyle({ textAlign: 'center', color: COLORS.secondary })}>
                      No spare parts recorded.
                    </td>
                  </tr>
                ) : (
                  <>
                    {spareRows.map((row, idx) => (
                      <tr key={row.key}>
                        <td style={tdStyle({ textAlign: 'center', fontWeight: 700 })}>{idx + 1}</td>
                        <td style={tdStyle({ overflowWrap: 'anywhere' })}>{row.itemName}</td>
                        <td style={tdStyle({ textAlign: 'right' })}>{row.qty}</td>
                        <td style={tdStyle({ textAlign: 'right' })}>{money(row.unitCost)}</td>
                        <td style={tdStyle({ textAlign: 'right', fontWeight: 600 })}>{money(row.lineTotal)}</td>
                      </tr>
                    ))}
                    <tr>
                      <td colSpan={2} style={tdStyle({ textAlign: 'right', fontWeight: 700, backgroundColor: COLORS.lightBg })}>
                        Spares Total
                      </td>
                      <td style={tdStyle({ textAlign: 'right', fontWeight: 800, backgroundColor: COLORS.lightBg })}>
                        {sparesTotalQty}
                      </td>
                      <td style={tdStyle({ backgroundColor: COLORS.lightBg })} />
                      <td style={tdStyle({ textAlign: 'right', fontWeight: 800, backgroundColor: COLORS.lightBg })}>
                        {money(sparesTotal)}
                      </td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </div>

          {/* Right Half: Services */}
          <div style={{ width: 'calc(50% - 5px)', boxSizing: 'border-box' }}>
            <div style={{ fontSize: '0.66rem', fontWeight: 700, color: COLORS.secondary, textTransform: 'uppercase', marginBottom: 3 }}>
              Services
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', border: `1px solid ${COLORS.border}`, tableLayout: 'fixed' }}>
              <thead>
                <tr>
                  <th style={thStyle({ width: 24, textAlign: 'center' })}>#</th>
                  <th style={thStyle()}>Service</th>
                  <th style={thStyle({ width: 34, textAlign: 'right' })}>Qty</th>
                  <th style={thStyle({ width: 62, textAlign: 'right' })}>Rate</th>
                  <th style={thStyle({ width: 68, textAlign: 'right' })}>Line Total</th>
                </tr>
              </thead>
              <tbody>
                {serviceRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={tdStyle({ textAlign: 'center', color: COLORS.secondary })}>
                      No services recorded.
                    </td>
                  </tr>
                ) : (
                  <>
                    {serviceRows.map((srv, idx) => (
                      <tr key={srv.id}>
                        <td style={tdStyle({ textAlign: 'center', fontWeight: 700 })}>{idx + 1}</td>
                        <td style={tdStyle({ fontWeight: 600, overflowWrap: 'anywhere' })}>{srv.item_name}</td>
                        <td style={tdStyle({ textAlign: 'right' })}>{srv.quantity}</td>
                        <td style={tdStyle({ textAlign: 'right' })}>{money(Number(srv.unit_price || 0))}</td>
                        <td style={tdStyle({ textAlign: 'right', fontWeight: 600 })}>{money(Number(srv.total_price || 0))}</td>
                      </tr>
                    ))}
                    <tr>
                      <td colSpan={2} style={tdStyle({ textAlign: 'right', fontWeight: 700, backgroundColor: COLORS.lightBg })}>
                        Services Total
                      </td>
                      <td style={tdStyle({ textAlign: 'right', fontWeight: 800, backgroundColor: COLORS.lightBg })}>
                        {servicesTotalQty}
                      </td>
                      <td style={tdStyle({ backgroundColor: COLORS.lightBg })} />
                      <td style={tdStyle({ textAlign: 'right', fontWeight: 800, backgroundColor: COLORS.lightBg })}>
                        {money(servicesTotal)}
                      </td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Combined Estimate Totals */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            alignItems: 'center',
            gap: 20,
            padding: '5px 8px',
            backgroundColor: COLORS.headerBg,
            border: `1px solid ${COLORS.border}`,
            fontSize: '0.74rem',
            fontWeight: 700,
            color: COLORS.primary,
          }}
        >
          <span>Total Qty: {combinedTotalQty}</span>
          <span style={{ color: COLORS.accent, fontWeight: 800 }}>
            Estimate Total (Incl. Tax): {money(combinedTotalAmount)}
          </span>
        </div>
      </div>

      <DeclarationBlock declaration={declaration} />

      {/* Signatures */}
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 16, paddingTop: 8 }}>
        {['Customer Signature', 'Technician Signature', 'Authorized Signatory'].map((label) => (
          <div key={label} style={{ width: '30%', textAlign: 'center' }}>
            <div style={{ borderBottom: `1px solid ${COLORS.secondary}`, height: 24, marginBottom: 4 }} />
            <div style={{ fontSize: '0.68rem', fontWeight: 600, color: COLORS.secondary }}>{label}</div>
          </div>
        ))}
      </div>
    </PrintLayout>
  );
}
