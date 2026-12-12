import React from 'react';
import PrintLayout, { type CompanyConfig } from './PrintLayout';
import type { SalesQuotation } from '@/types/sales';
import { formatDate } from '@/utils/format';

interface Props {
  quotation: SalesQuotation;
  companyConfig?: CompanyConfig;
}

const COLORS = {
  primary: '#1a1a1a',
  secondary: '#555',
  accent: '#1e4d36',
  lightBg: '#f8f9fa',
  border: '#e0e0e0',
  headerBg: '#f0f4f0',
};

const fmtCurrency = (val: number) =>
  `₹${Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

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

export default function SalesQuotationPrint({ quotation, companyConfig = {} }: Props) {
  const docTitle =
    quotation.status === 'INVOICED'
      ? 'SALES INVOICE'
      : quotation.status === 'CONFIRMED'
        ? 'SALES ORDER'
        : 'SALES QUOTATION';

  const docNoLabel =
    quotation.status === 'INVOICED'
      ? 'Sales Invoice No.'
      : quotation.status === 'CONFIRMED'
        ? 'Sales Order No.'
        : 'Quotation No.';

  const fullAddress = [
    quotation.customer_address,
    [quotation.city, quotation.pin_code].filter(Boolean).join(' - '),
  ]
    .filter(Boolean)
    .join(', ');

  const rowStyle: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', margin: '0 -8px' };
  const hasBankDetails = Boolean(
    companyConfig.bank_name || companyConfig.bank_account_number || companyConfig.bank_ifsc,
  );

  return (
    <PrintLayout
      title={docTitle}
      requestNo={quotation.quote_no}
      documentNoLabel={docNoLabel}
      requestDate={quotation.quote_date}
      companyConfig={companyConfig}
    >
      {/* Customer & Vehicle/Finance Details */}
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
          <InfoCell label="Customer Name" value={quotation.customer_name} xs={3} />
          <InfoCell label="Phone" value={quotation.customer_phone} xs={3} />
          <InfoCell label="Vehicle No" value={quotation.vehicle_number} xs={3} />
          <InfoCell label="Chassis No" value={quotation.chassis_number} xs={3} />
          <InfoCell label="Finance Company" value={quotation.finance_company_name} xs={3} />
          <InfoCell label="DO Number" value={quotation.do_number} xs={3} />
          <InfoCell label="Valid Until" value={quotation.expiry_date ? formatDate(quotation.expiry_date) : undefined} xs={3} />
          <InfoCell label="Template" value={quotation.template_name || 'Custom'} xs={3} />
          <InfoCell label="Address" value={fullAddress} xs={12} />
        </div>
      </div>

      {/* Product Line Items */}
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
          Item Details
        </div>
        <div style={{ border: `1px solid ${COLORS.border}`, borderRadius: 4, overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={thStyle({ width: 32 })}>#</th>
                <th style={thStyle()}>Product</th>
                <th style={thStyle({ width: 52, textAlign: 'right' })}>Qty</th>
                <th style={thStyle({ width: 64 })}>Unit</th>
                <th style={thStyle({ width: 84, textAlign: 'right' })}>Unit Price</th>
                <th style={thStyle({ width: 54, textAlign: 'right' })}>Tax %</th>
                <th style={thStyle({ width: 82, textAlign: 'right' })}>Tax Amt</th>
                <th style={thStyle({ width: 96, textAlign: 'right' })}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {(quotation.lines || []).length === 0 ? (
                <tr>
                  <td colSpan={8} style={tdStyle({ textAlign: 'center', color: COLORS.secondary, padding: 14 })}>
                    No line items recorded.
                  </td>
                </tr>
              ) : (
                quotation.lines.map((ln, idx) => (
                  <tr key={ln.id || idx}>
                    <td style={tdStyle()}>{idx + 1}</td>
                    <td style={tdStyle({ fontWeight: 600 })}>{ln.product_name}</td>
                    <td style={tdStyle({ textAlign: 'right' })}>{ln.qty}</td>
                    <td style={tdStyle()}>{ln.unit_name || '—'}</td>
                    <td style={tdStyle({ textAlign: 'right' })}>{fmtCurrency(ln.unit_price)}</td>
                    <td style={tdStyle({ textAlign: 'right' })}>{ln.tax_pct}%</td>
                    <td style={tdStyle({ textAlign: 'right' })}>{fmtCurrency(ln.tax_amount || 0)}</td>
                    <td style={tdStyle({ textAlign: 'right', fontWeight: 700 })}>
                      {fmtCurrency(ln.line_total || 0)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bank Details / Remarks + Totals */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 24, marginBottom: 28 }}>
        <div style={{ flex: 1 }}>
          {quotation.notes && (
            <div style={{ marginBottom: 12, fontSize: '0.75rem', color: COLORS.primary, lineHeight: 1.5 }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 800, color: COLORS.accent, textTransform: 'uppercase', marginBottom: 4 }}>
                Remarks
              </div>
              <div>{quotation.notes}</div>
            </div>
          )}
          {hasBankDetails && (
            <div style={{ fontSize: '0.75rem', color: COLORS.primary, lineHeight: 1.6 }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 800, color: COLORS.accent, textTransform: 'uppercase', marginBottom: 4 }}>
                Bank Details
              </div>
              {companyConfig.bank_name && <div>Bank: {companyConfig.bank_name}</div>}
              {companyConfig.bank_account_number && <div>A/C No: {companyConfig.bank_account_number}</div>}
              {companyConfig.bank_ifsc && <div>IFSC: {companyConfig.bank_ifsc}</div>}
              {companyConfig.bank_branch && <div>Branch: {companyConfig.bank_branch}</div>}
            </div>
          )}
        </div>

        <div style={{ width: 260, border: `1px solid ${COLORS.border}`, borderRadius: 4, overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <tbody>
              <tr>
                <td style={tdStyle({ fontWeight: 600, color: COLORS.secondary })}>Subtotal</td>
                <td style={tdStyle({ textAlign: 'right', fontWeight: 600 })}>{fmtCurrency(quotation.subtotal)}</td>
              </tr>
              <tr>
                <td style={tdStyle({ fontWeight: 600, color: COLORS.secondary })}>Taxes</td>
                <td style={tdStyle({ textAlign: 'right', fontWeight: 600 })}>{fmtCurrency(quotation.tax_total)}</td>
              </tr>
              <tr style={{ backgroundColor: COLORS.headerBg }}>
                <td style={{ padding: '8px 6px', fontSize: '0.82rem', fontWeight: 800, color: COLORS.primary }}>
                  Grand Total
                </td>
                <td style={{ padding: '8px 6px', fontSize: '0.85rem', fontWeight: 800, color: COLORS.accent, textAlign: 'right' }}>
                  {fmtCurrency(quotation.grand_total)}
                </td>
              </tr>
              <tr>
                <td style={tdStyle({ fontWeight: 600, color: COLORS.secondary })}>Down Payment</td>
                <td style={tdStyle({ textAlign: 'right' })}>{fmtCurrency(quotation.down_payment)}</td>
              </tr>
              <tr>
                <td style={{ padding: '6px', fontSize: '0.75rem', fontWeight: 700, color: COLORS.primary }}>
                  Balance by Finance
                </td>
                <td style={{ padding: '6px', fontSize: '0.75rem', fontWeight: 700, color: COLORS.primary, textAlign: 'right' }}>
                  {fmtCurrency(quotation.balance_by_finance)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Signatures */}
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 40, marginTop: 32 }}>
        <div style={{ flex: 1, textAlign: 'center', borderTop: `1px solid #333`, paddingTop: 6, fontSize: '0.72rem', fontWeight: 600 }}>
          Customer Signature
        </div>
        <div style={{ flex: 1, textAlign: 'center', borderTop: `1px solid #333`, paddingTop: 6, fontSize: '0.72rem', fontWeight: 600 }}>
          Authorized Signatory
        </div>
      </div>
    </PrintLayout>
  );
}
