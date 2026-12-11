import React from 'react';

import type { CompanyConfig } from './PrintLayout';

interface PrintHeaderProps {
  companyConfig: CompanyConfig;
  requestNo?: string;
  requestDate?: string;
}

// Brand green used for the header bottom rule and accents.
const BRAND_GREEN = '#1e4d36';

const empty = (v?: string | null) => v == null || String(v).trim() === '';

const cleanPart = (v?: string | null) =>
  (v ?? '').trim().replace(/^,+|,+$/g, '').trim();

const formatAddress = (c: CompanyConfig): string => {
  const statePin = [cleanPart(c.state), cleanPart(c.pincode)]
    .filter(Boolean)
    .join(' - ');
  return [
    cleanPart(c.address_line1),
    cleanPart(c.address_line2),
    cleanPart(c.city),
    statePin,
    cleanPart(c.country),
  ]
    .filter(Boolean)
    .join(', ');
};

export function PrintHeader({
  companyConfig = {},
  requestNo,
  requestDate,
}: PrintHeaderProps) {
  const logoSrc =
    companyConfig.logo_base64 && companyConfig.logo_mime_type
      ? `data:${companyConfig.logo_mime_type};base64,${companyConfig.logo_base64}`
      : undefined;

  const address = formatAddress(companyConfig);
  const contactLine = [
    !empty(companyConfig.gstin) ? `GSTIN: ${cleanPart(companyConfig.gstin)}` : null,
    !empty(companyConfig.phone) ? `Phone: ${cleanPart(companyConfig.phone)}` : null,
    !empty(companyConfig.email) ? `Email: ${cleanPart(companyConfig.email)}` : null,
  ]
    .filter(Boolean)
    .join(' | ');

  return (
    <div style={{ marginBottom: 16 }}>
      <style>{`@media print { .doc-header { break-inside: avoid; } }`}</style>
      <div
        className="doc-header"
        style={{
          display: 'grid',
          gridTemplateColumns: logoSrc ? '130px 1fr' : '1fr',
          columnGap: 16,
          alignItems: 'center',
          borderBottom: `2px solid ${BRAND_GREEN}`,
          paddingBottom: 8,
        }}
      >
        {/* Left: Logo */}
        {logoSrc ? (
          <img
            src={logoSrc}
            alt={companyConfig.company_name || 'Company Logo'}
            loading="eager"
            style={{
              width: 130,
              maxHeight: 60,
              objectFit: 'contain',
              display: 'block',
            }}
          />
        ) : null}

        {/* Right: Company name + details */}
        <div style={{ minWidth: 0, textAlign: 'left' }}>
          {!empty(companyConfig.company_name) && (
            <div
              style={{
                fontSize: 18,
                fontWeight: 700,
                color: '#000',
                lineHeight: 1.2,
                letterSpacing: '0.2px',
              }}
            >
              {companyConfig.company_name}
            </div>
          )}
          {!empty(address) && (
            <div
              style={{
                fontSize: 11,
                color: '#333',
                lineHeight: 1.5,
              }}
            >
              {address}
            </div>
          )}
          {!empty(contactLine) && (
            <div
              style={{
                fontSize: 11,
                color: '#333',
                lineHeight: 1.5,
              }}
            >
              {contactLine}
            </div>
          )}
        </div>
      </div>

      {/* Below header: Request No. + Date */}
      {(!empty(requestNo) || !empty(requestDate)) && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: 16,
            fontSize: 11,
            color: '#000',
            marginTop: 8,
          }}
        >
          {!empty(requestNo) && (
            <span style={{ fontWeight: 700 }}>
              Request No.: {requestNo}
            </span>
          )}
          {!empty(requestDate) && (
            <span>
              Date: {requestDate}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

// Shared footer. Page numbers are rendered via CSS @page margin boxes
// (counter(page) / counter(pages)) so they appear on every page.
interface PrintFooterProps {
  footerText?: string;
}

export function PrintFooter({ footerText }: PrintFooterProps) {
  return (
    <div
      style={{
        marginTop: 32,
        borderTop: `1px solid #ccc`,
        paddingTop: 12,
        fontSize: 9,
        color: '#666',
      }}
    >
      {footerText ? `${footerText} · ` : ''}
      This document has been digitally generated and approved. No signature is required.
    </div>
  );
}
