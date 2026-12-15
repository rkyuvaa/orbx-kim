import React from 'react';
import PrintLayout, { type CompanyConfig } from './PrintLayout';
import {
  BankDetailsBlock,
  buildHsnSummary,
  DeclarationBlock,
  HsnSummaryTable,
  SignatureBlock,
  splitCgstSgst,
} from './InvoiceSections';
import type { InvIssue, InvItem } from '@/types/inventory';
import type { VSComplaint } from '@/types/vehicleService';
import { formatDate } from '@/utils/format';

export interface TaxInvoicePrintProps {
  complaint: VSComplaint;
  issues?: InvIssue[];
  items?: InvItem[];
  companyConfig?: CompanyConfig;
  declaration?: string;
}

const COLORS = {
  primary: '#1a1a1a',
  secondary: '#555',
  accent: '#1e4d36',
  lightBg: '#f8f9fa',
  border: '#e0e0e0',
  headerBg: '#f0f4f0',
};

const money = (v: number) =>
  `₹${v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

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
  padding: '8px 6px',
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
  ...extra,
});

const itemThStyle = (extra: React.CSSProperties = {}): React.CSSProperties =>
  thStyle({ padding: '5px 5px', fontSize: '0.68rem', lineHeight: 1.2, ...extra });

const itemTdStyle = (extra: React.CSSProperties = {}): React.CSSProperties =>
  tdStyle({ padding: '3px 5px', fontSize: '0.72rem', lineHeight: 1.25, ...extra });

interface InvoiceRow {
  type: 'Spare' | 'Service';
  description: string;
  hsnSac: string;
  qty: number;
  rate: number;
  taxPct: number;
  taxable: number;
  taxAmt: number;
  total: number;
}

export default function TaxInvoicePrint({
  complaint,
  issues = [],
  items = [],
  companyConfig = {},
  declaration,
}: TaxInvoicePrintProps) {
  const itemMap = new Map<number, InvItem>(items.map((it) => [it.id, it]));
  const itemByNameMap = new Map<string, InvItem>();
  items.forEach((it) => {
    const nameKey = it.name?.trim().toLowerCase();
    if (nameKey) {
      itemByNameMap.set(nameKey, it);
    }
    const ref = it.internal_reference?.trim();
    if (ref && nameKey) {
      itemByNameMap.set(`${ref.toLowerCase()} - ${nameKey}`, it);
    }
  });

  const spareRows: InvoiceRow[] = [];
  issues
    .filter((issue) => issue.status !== 'CANCELLED')
    .forEach((issue) => {
      (issue.lines || []).forEach((line) => {
        const item = itemMap.get(line.item_id);
        const qty = Number(line.qty || 0);
        const rate = item && Number(item.sales_price) > 0
          ? Number(item.sales_price)
          : Number(line.unit_cost || 0);
        const taxPct = Number(item?.sales_tax_pct ?? 0);
        const taxable = qty * rate;
        const taxAmt = taxable * (taxPct / 100);
        const total = taxable + taxAmt;
        const name = item
          ? item.internal_reference?.trim()
            ? `${item.internal_reference.trim()} - ${item.name}`
            : item.name
          : `Item #${line.item_id}`;

        spareRows.push({
          type: 'Spare',
          description: name,
          hsnSac: item?.hsn_sac_code?.trim() || '—',
          qty,
          rate,
          taxPct,
          taxable,
          taxAmt,
          total,
        });
      });
    });

  const serviceRows: InvoiceRow[] = [];
  (complaint.costs || []).forEach((cost) => {
    const qty = Number(cost.quantity || 0);
    const rate = Number(cost.unit_price || 0);
    const taxPct = Number(cost.tax_pct ?? 0);
    const taxable = qty * rate;
    const taxAmt = taxable * (taxPct / 100);
    const total = Number(cost.total_price ?? taxable + taxAmt);
    const matchedItem = itemByNameMap.get((cost.item_name || '').trim().toLowerCase());

    const row: InvoiceRow = {
      type: matchedItem ? 'Spare' : 'Service',
      description: cost.item_name,
      hsnSac: matchedItem?.hsn_sac_code?.trim() || '—',
      qty,
      rate,
      taxPct,
      taxable,
      taxAmt,
      total,
    };

    if (row.type === 'Spare') {
      spareRows.push(row);
    } else {
      serviceRows.push(row);
    }
  });

  // Spares first, then Services
  const rows: InvoiceRow[] = [...spareRows, ...serviceRows];

  const subtotalTaxable = rows.reduce((sum, r) => sum + r.taxable, 0);
  const totalTax = rows.reduce((sum, r) => sum + r.taxAmt, 0);
  const { cgst, sgst } = splitCgstSgst(totalTax);
  const grandTotal = rows.reduce((sum, r) => sum + r.total, 0);
  const hsnRows = buildHsnSummary(rows);

  const rowStyle: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', margin: '0 -8px' };

  return (
    <PrintLayout
      title="TAX INVOICE"
      requestNo={complaint.invoice_no || complaint.complaint_no}
      documentNoLabel="Tax Invoice No."
      requestDate={
        complaint.resolved_at || complaint.updated_at || complaint.created_at
          ? formatDate(complaint.resolved_at || complaint.updated_at || complaint.created_at)
          : undefined
      }
      companyConfig={companyConfig}
    >
      {/* Billing & Vehicle Details */}
      <div style={{ marginBottom: 16 }}>
        <div
          style={{
            fontSize: '0.72rem',
            fontWeight: 800,
            color: COLORS.accent,
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            borderBottom: `1px solid ${COLORS.border}`,
            paddingBottom: 4,
            marginBottom: 10,
          }}
        >
          Customer &amp; Vehicle Details
        </div>
        <div style={rowStyle}>
          <InfoCell label="Customer / Owner" value={complaint.owner_name || complaint.reported_by} xs={3} />
          <InfoCell label="Contact" value={complaint.owner_phone || complaint.reported_phone} xs={3} />
          <InfoCell label="Vehicle No" value={complaint.vehicle_number || `Vehicle #${complaint.vehicle_id}`} xs={3} />
          <InfoCell label="Job Card Ref" value={complaint.complaint_no} xs={3} />
          <InfoCell label="Billing Address" value={complaint.reporter_address || complaint.gps_address} xs={12} />
        </div>
      </div>

      {/* Spares & Services Table */}
      <div style={{ marginBottom: 18 }}>
        <div
          style={{
            fontSize: '0.72rem',
            fontWeight: 800,
            color: COLORS.accent,
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            marginBottom: 8,
          }}
        >
          Spares &amp; Services Details
        </div>
        <div style={{ border: `1px solid ${COLORS.border}`, borderRadius: 4, overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={itemThStyle({ width: 24 })}>#</th>
                <th style={itemThStyle({ width: 48 })}>Type</th>
                <th style={itemThStyle()}>Description</th>
                <th style={itemThStyle({ width: 62 })}>HSN/SAC</th>
                <th style={itemThStyle({ width: 34, textAlign: 'right' })}>Qty</th>
                <th style={itemThStyle({ width: 64, textAlign: 'right' })}>Rate</th>
                <th style={itemThStyle({ width: 44, textAlign: 'right' })}>Tax %</th>
                <th style={itemThStyle({ width: 64, textAlign: 'right' })}>Tax Amt</th>
                <th style={itemThStyle({ width: 74, textAlign: 'right' })}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={9} style={itemTdStyle({ textAlign: 'center', color: COLORS.secondary, padding: 10 })}>
                    No spares or services recorded for this job card.
                  </td>
                </tr>
              ) : (
                rows.map((row, idx) => (
                  <tr key={`${row.type}-${idx}`}>
                    <td style={itemTdStyle()}>{idx + 1}</td>
                    <td style={itemTdStyle({ fontWeight: 600, color: row.type === 'Spare' ? '#1e3a8a' : COLORS.accent })}>
                      {row.type}
                    </td>
                    <td style={itemTdStyle({ fontWeight: 600 })}>{row.description}</td>
                    <td style={itemTdStyle()}>{row.hsnSac}</td>
                    <td style={itemTdStyle({ textAlign: 'right' })}>{row.qty}</td>
                    <td style={itemTdStyle({ textAlign: 'right' })}>{money(row.rate)}</td>
                    <td style={itemTdStyle({ textAlign: 'right' })}>{row.taxPct}%</td>
                    <td style={itemTdStyle({ textAlign: 'right' })}>{money(row.taxAmt)}</td>
                    <td style={itemTdStyle({ textAlign: 'right', fontWeight: 700 })}>{money(row.total)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Totals */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 14 }}>
        <div style={{ width: 260, border: `1px solid ${COLORS.border}`, borderRadius: 4, overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <tbody>
              <tr>
                <td style={tdStyle({ fontWeight: 600, color: COLORS.secondary })}>Taxable Subtotal</td>
                <td style={tdStyle({ textAlign: 'right', fontWeight: 600 })}>{money(subtotalTaxable)}</td>
              </tr>
              <tr>
                <td style={tdStyle({ fontWeight: 600, color: COLORS.secondary })}>CGST</td>
                <td style={tdStyle({ textAlign: 'right', fontWeight: 600 })}>{money(cgst)}</td>
              </tr>
              <tr>
                <td style={tdStyle({ fontWeight: 600, color: COLORS.secondary })}>SGST</td>
                <td style={tdStyle({ textAlign: 'right', fontWeight: 600 })}>{money(sgst)}</td>
              </tr>
              <tr style={{ backgroundColor: COLORS.headerBg }}>
                <td style={{ padding: '8px 6px', fontSize: '0.82rem', fontWeight: 800, color: COLORS.primary }}>
                  Grand Total
                </td>
                <td style={{ padding: '8px 6px', fontSize: '0.85rem', fontWeight: 800, color: COLORS.accent, textAlign: 'right' }}>
                  {money(grandTotal)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* HSN / SAC Summary & Bank Details */}
      <HsnSummaryTable rows={hsnRows} />
      <BankDetailsBlock companyConfig={companyConfig} />
      <DeclarationBlock declaration={declaration} />

      {/* Signatures at bottom */}
      <SignatureBlock />
    </PrintLayout>
  );
}
