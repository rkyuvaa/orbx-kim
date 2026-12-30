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
import type { InvItem } from '@/types/inventory';
import type { SalesQuotation } from '@/types/sales';
import { formatDate } from '@/utils/format';

interface Props {
  quotation: SalesQuotation;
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

export default function SalesQuotationPrint({ quotation, items = [], companyConfig = {}, declaration }: Props) {
  const docTitle =
    quotation.status === 'INVOICED'
      ? 'TAX INVOICE'
      : quotation.status === 'CONFIRMED'
        ? 'SALES ORDER'
        : 'SALES QUOTATION';

  const docNoLabel =
    quotation.status === 'INVOICED'
      ? 'Tax Invoice No.'
      : quotation.status === 'CONFIRMED'
        ? 'Sales Order No.'
        : 'Quotation No.';

  const docNo =
    quotation.status === 'INVOICED'
      ? (quotation.invoice_no || quotation.quote_no)
      : quotation.status === 'CONFIRMED'
        ? (quotation.order_no || quotation.quote_no)
        : quotation.quote_no;

  const fullAddress = [
    quotation.customer_address,
    [quotation.city, quotation.pin_code].filter(Boolean).join(' - '),
  ]
    .filter(Boolean)
    .join(', ');

  const itemMap = new Map<number, InvItem>(items.map((it) => [it.id, it]));
  const { cgst, sgst } = splitCgstSgst(quotation.tax_total || 0);

  const hsnRows = buildHsnSummary(
    (quotation.lines || []).map((ln) => {
      const item = ln.item_id ? itemMap.get(ln.item_id) : undefined;
      const taxable = Number(ln.qty || 0) * Number(ln.unit_price || 0);
      const taxAmt = Number(ln.tax_amount ?? taxable * (Number(ln.tax_pct || 0) / 100));
      const total = Number(ln.line_total ?? taxable + taxAmt);
      return {
        hsnSac: item?.hsn_sac_code?.trim() || '—',
        taxable,
        taxPct: Number(ln.tax_pct || 0),
        taxAmt,
        total,
      };
    }),
  );

  const rowStyle: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', margin: '0 -8px' };

  return (
    <PrintLayout
      title={docTitle}
      requestNo={docNo}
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
          <InfoCell label="Vehicle Year" value={quotation.vehicle_year} xs={3} />
          <InfoCell label="Finance Company" value={quotation.finance_company_name} xs={3} />
          <InfoCell label="DO Number" value={quotation.do_number} xs={3} />
          {quotation.status !== 'CONFIRMED' && quotation.status !== 'INVOICED' && (
            <InfoCell label="Valid Until" value={quotation.expiry_date ? formatDate(quotation.expiry_date) : undefined} xs={3} />
          )}
          <InfoCell label="Customer Address" value={fullAddress} xs={12} />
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
                <th style={thStyle({ width: 72 })}>HSN/SAC</th>
                <th style={thStyle({ width: 48, textAlign: 'right' })}>Qty</th>
                <th style={thStyle({ width: 58 })}>Unit</th>
                <th style={thStyle({ width: 82, textAlign: 'right' })}>Unit Price</th>
                <th style={thStyle({ width: 52, textAlign: 'right' })}>Tax %</th>
                <th style={thStyle({ width: 80, textAlign: 'right' })}>Tax Amt</th>
                <th style={thStyle({ width: 92, textAlign: 'right' })}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {(quotation.lines || []).length === 0 ? (
                <tr>
                  <td colSpan={9} style={tdStyle({ textAlign: 'center', color: COLORS.secondary, padding: 14 })}>
                    No line items recorded.
                  </td>
                </tr>
              ) : (
                quotation.lines.map((ln, idx) => {
                  const item = ln.item_id ? itemMap.get(ln.item_id) : undefined;
                  return (
                    <tr key={ln.id || idx}>
                      <td style={tdStyle()}>{idx + 1}</td>
                      <td style={tdStyle({ fontWeight: 600 })}>
                        <div>{ln.product_name}</div>
                        {ln.serial_numbers && (
                          <div style={{ fontSize: 10, fontWeight: 500, color: '#344054', marginTop: 2 }}>
                            Serial #: {ln.serial_numbers}
                          </div>
                        )}
                      </td>
                      <td style={tdStyle()}>{item?.hsn_sac_code?.trim() || '—'}</td>
                      <td style={tdStyle({ textAlign: 'right' })}>{ln.qty}</td>
                      <td style={tdStyle()}>{ln.unit_name || '—'}</td>
                      <td style={tdStyle({ textAlign: 'right' })}>{fmtCurrency(ln.unit_price)}</td>
                      <td style={tdStyle({ textAlign: 'right' })}>{ln.tax_pct}%</td>
                      <td style={tdStyle({ textAlign: 'right' })}>{fmtCurrency(ln.tax_amount || 0)}</td>
                      <td style={tdStyle({ textAlign: 'right', fontWeight: 700 })}>
                        {fmtCurrency(ln.line_total || 0)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Remarks + Totals */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 24, marginBottom: 14 }}>
        <div style={{ flex: 1 }}>
          {quotation.notes && (
            <div style={{ fontSize: '0.75rem', color: COLORS.primary, lineHeight: 1.5 }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 800, color: COLORS.accent, textTransform: 'uppercase', marginBottom: 4 }}>
                Remarks
              </div>
              <div>{quotation.notes}</div>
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
                <td style={tdStyle({ fontWeight: 600, color: COLORS.secondary })}>CGST</td>
                <td style={tdStyle({ textAlign: 'right', fontWeight: 600 })}>{fmtCurrency(cgst)}</td>
              </tr>
              <tr>
                <td style={tdStyle({ fontWeight: 600, color: COLORS.secondary })}>SGST</td>
                <td style={tdStyle({ textAlign: 'right', fontWeight: 600 })}>{fmtCurrency(sgst)}</td>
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

      {/* HSN / SAC Summary & Bank Details */}
      <HsnSummaryTable rows={hsnRows} />
      <BankDetailsBlock companyConfig={companyConfig} />
      <DeclarationBlock declaration={declaration} />

      {/* Signatures at bottom */}
      <SignatureBlock />
    </PrintLayout>
  );
}
