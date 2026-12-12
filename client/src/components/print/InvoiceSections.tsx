import React from 'react';
import type { CompanyConfig } from './PrintLayout';

const COLORS = {
  primary: '#1a1a1a',
  secondary: '#555',
  accent: '#1e4d36',
  border: '#e0e0e0',
  headerBg: '#f0f4f0',
};

const money = (v: number) =>
  `₹${Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const thStyle = (extra: React.CSSProperties = {}): React.CSSProperties => ({
  fontWeight: 700,
  color: COLORS.primary,
  borderBottom: `2px solid ${COLORS.accent}`,
  padding: '7px 6px',
  fontSize: '0.68rem',
  backgroundColor: COLORS.headerBg,
  textAlign: 'left',
  ...extra,
});

const tdStyle = (extra: React.CSSProperties = {}): React.CSSProperties => ({
  borderBottom: `1px solid ${COLORS.border}`,
  padding: '6px',
  fontSize: '0.73rem',
  color: COLORS.primary,
  ...extra,
});

export interface HsnSourceLine {
  hsnSac: string;
  taxable: number;
  taxPct: number;
  taxAmt: number;
  total: number;
}

export interface HsnSummaryRow {
  hsnSac: string;
  taxable: number;
  cgstRate: number;
  cgstAmt: number;
  sgstRate: number;
  sgstAmt: number;
  totalTax: number;
  totalAmount: number;
}

/**
 * Split a total GST amount evenly into CGST and SGST while preserving exact sum.
 */
export function splitCgstSgst(totalTax: number): { cgst: number; sgst: number } {
  const roundedTotal = Math.round(Number(totalTax || 0) * 100) / 100;
  const cgst = Math.round((roundedTotal / 2) * 100) / 100;
  const sgst = Math.round((roundedTotal - cgst) * 100) / 100;
  return { cgst, sgst };
}

/**
 * Aggregate invoice lines by HSN/SAC code and GST rate for the HSN summary table.
 */
export function buildHsnSummary(lines: HsnSourceLine[]): HsnSummaryRow[] {
  const map = new Map<string, { hsnSac: string; taxPct: number; taxable: number; totalTax: number; totalAmount: number }>();
  for (const ln of lines) {
    const hsn = (ln.hsnSac || '').trim() || '—';
    const pct = Number(ln.taxPct || 0);
    const key = `${hsn}__${pct}`;
    const existing = map.get(key) || { hsnSac: hsn, taxPct: pct, taxable: 0, totalTax: 0, totalAmount: 0 };
    existing.taxable += Number(ln.taxable || 0);
    existing.totalTax += Number(ln.taxAmt || 0);
    existing.totalAmount += Number(ln.total || 0);
    map.set(key, existing);
  }
  return Array.from(map.values()).map((g) => {
    const { cgst, sgst } = splitCgstSgst(g.totalTax);
    return {
      hsnSac: g.hsnSac,
      taxable: g.taxable,
      cgstRate: g.taxPct / 2,
      cgstAmt: cgst,
      sgstRate: g.taxPct / 2,
      sgstAmt: sgst,
      totalTax: g.totalTax,
      totalAmount: g.totalAmount,
    };
  });
}

export function HsnSummaryTable({ rows }: { rows: HsnSummaryRow[] }) {
  if (rows.length === 0) return null;

  const totals = rows.reduce(
    (acc, r) => ({
      taxable: acc.taxable + r.taxable,
      cgstAmt: acc.cgstAmt + r.cgstAmt,
      sgstAmt: acc.sgstAmt + r.sgstAmt,
      totalTax: acc.totalTax + r.totalTax,
      totalAmount: acc.totalAmount + r.totalAmount,
    }),
    { taxable: 0, cgstAmt: 0, sgstAmt: 0, totalTax: 0, totalAmount: 0 },
  );

  return (
    <div style={{ marginTop: 14, marginBottom: 14 }}>
      <div
        style={{
          fontSize: '0.72rem',
          fontWeight: 800,
          color: COLORS.accent,
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          marginBottom: 6,
        }}
      >
        HSN / SAC Summary
      </div>
      <div style={{ border: `1px solid ${COLORS.border}`, borderRadius: 4, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={thStyle()}>HSN / SAC</th>
              <th style={thStyle({ textAlign: 'right' })}>Taxable Value</th>
              <th style={thStyle({ textAlign: 'right' })}>CGST %</th>
              <th style={thStyle({ textAlign: 'right' })}>CGST Amt</th>
              <th style={thStyle({ textAlign: 'right' })}>SGST %</th>
              <th style={thStyle({ textAlign: 'right' })}>SGST Amt</th>
              <th style={thStyle({ textAlign: 'right' })}>Total Tax</th>
              <th style={thStyle({ textAlign: 'right' })}>Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={`${r.hsnSac}-${i}`}>
                <td style={tdStyle({ fontWeight: 600 })}>{r.hsnSac}</td>
                <td style={tdStyle({ textAlign: 'right' })}>{money(r.taxable)}</td>
                <td style={tdStyle({ textAlign: 'right' })}>{r.cgstRate}%</td>
                <td style={tdStyle({ textAlign: 'right' })}>{money(r.cgstAmt)}</td>
                <td style={tdStyle({ textAlign: 'right' })}>{r.sgstRate}%</td>
                <td style={tdStyle({ textAlign: 'right' })}>{money(r.sgstAmt)}</td>
                <td style={tdStyle({ textAlign: 'right' })}>{money(r.totalTax)}</td>
                <td style={tdStyle({ textAlign: 'right', fontWeight: 700 })}>{money(r.totalAmount)}</td>
              </tr>
            ))}
            <tr style={{ backgroundColor: COLORS.headerBg }}>
              <td style={{ padding: '6px', fontSize: '0.73rem', fontWeight: 700, color: COLORS.primary }}>Total</td>
              <td style={{ padding: '6px', fontSize: '0.73rem', fontWeight: 700, textAlign: 'right' }}>{money(totals.taxable)}</td>
              <td style={{ padding: '6px' }} />
              <td style={{ padding: '6px', fontSize: '0.73rem', fontWeight: 700, textAlign: 'right' }}>{money(totals.cgstAmt)}</td>
              <td style={{ padding: '6px' }} />
              <td style={{ padding: '6px', fontSize: '0.73rem', fontWeight: 700, textAlign: 'right' }}>{money(totals.sgstAmt)}</td>
              <td style={{ padding: '6px', fontSize: '0.73rem', fontWeight: 700, textAlign: 'right' }}>{money(totals.totalTax)}</td>
              <td style={{ padding: '6px', fontSize: '0.73rem', fontWeight: 800, color: COLORS.accent, textAlign: 'right' }}>
                {money(totals.totalAmount)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function BankDetailsBlock({ companyConfig }: { companyConfig: CompanyConfig }) {
  const hasBankDetails = Boolean(
    companyConfig.bank_name ||
      companyConfig.bank_account_number ||
      companyConfig.bank_ifsc ||
      companyConfig.bank_branch,
  );
  if (!hasBankDetails) return null;

  return (
    <div
      style={{
        marginTop: 12,
        marginBottom: 16,
        padding: '10px 12px',
        border: `1px solid ${COLORS.border}`,
        borderRadius: 4,
        backgroundColor: '#fafafa',
        fontSize: '0.75rem',
        color: COLORS.primary,
        lineHeight: 1.6,
      }}
    >
      <div
        style={{
          fontSize: '0.7rem',
          fontWeight: 800,
          color: COLORS.accent,
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          marginBottom: 4,
        }}
      >
        Company Bank Details
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 24px' }}>
        {companyConfig.bank_name && (
          <div><strong>Bank Name:</strong> {companyConfig.bank_name}</div>
        )}
        {companyConfig.bank_account_number && (
          <div><strong>A/C No:</strong> {companyConfig.bank_account_number}</div>
        )}
        {companyConfig.bank_ifsc && (
          <div><strong>IFSC Code:</strong> {companyConfig.bank_ifsc}</div>
        )}
        {companyConfig.bank_branch && (
          <div><strong>Branch:</strong> {companyConfig.bank_branch}</div>
        )}
      </div>
    </div>
  );
}

export function DeclarationBlock({ declaration }: { declaration?: string | null }) {
  const text = (declaration || '').trim();
  if (!text) return null;

  return (
    <div
      style={{
        marginTop: 12,
        marginBottom: 12,
        padding: '8px 12px',
        border: `1px solid ${COLORS.border}`,
        borderRadius: 4,
        backgroundColor: '#fafafa',
        fontSize: '0.73rem',
        color: COLORS.primary,
        lineHeight: 1.5,
      }}
    >
      <div
        style={{
          fontSize: '0.68rem',
          fontWeight: 800,
          color: COLORS.accent,
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          marginBottom: 3,
        }}
      >
        Declaration
      </div>
      <div style={{ whiteSpace: 'pre-line' }}>{text}</div>
    </div>
  );
}

export function SignatureBlock() {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 40, marginTop: 48 }}>
      <div
        style={{
          flex: 1,
          textAlign: 'center',
          borderTop: '1px solid #333',
          paddingTop: 6,
          fontSize: '0.72rem',
          fontWeight: 600,
        }}
      >
        Customer Signature
      </div>
      <div
        style={{
          flex: 1,
          textAlign: 'center',
          borderTop: '1px solid #333',
          paddingTop: 6,
          fontSize: '0.72rem',
          fontWeight: 600,
        }}
      >
        Authorized Signatory
      </div>
    </div>
  );
}
