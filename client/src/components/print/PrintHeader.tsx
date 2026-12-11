import React from 'react';

import type { CompanyConfig } from './PrintLayout';

interface PrintHeaderProps {
  companyConfig: CompanyConfig;
  requestNo?: string;
  requestDate?: string;
}

// Brand green used for the header bottom rule and accents.
const BRAND_GREEN = '#1B4332';

const empty = (v?: string | null) => v == null || String(v).trim() === '';

const addressParts = (c: CompanyConfig): string[] => [
  c.address_line1,
  c.address_line2,
  c.city,
  c.state,
  c.pincode,
  c.country,
].filter(Boolean);

export function PrintHeader({
  companyConfig = {},
  requestNo,
  requestDate,
}: PrintHeaderProps) {
  const logoSrc =
    companyConfig.logo_base64 && companyConfig.logo_mime_type
      ? `data:${companyConfig.logo_mime_type};base64,${companyConfig.logo_base64}`
      : undefined;

  const shortName = companyConfig.company_short_name || undefined;
  const footerText = shortName ? `Generated from ${shortName}` : undefined;

  const address = addressParts(companyConfig).join(', ');

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        marginBottom: 16,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'flex-start',
          gap: 16,
          borderBottom: `3px solid ${BRAND_GREEN}`,
          paddingBottom: 8,
        }}
      >
        {/* Left: Logo */}
        {logoSrc ? (
          <div
            style={{
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-start',
            }}
          >
            <img
              src={logoSrc}
              alt={companyConfig.company_name || 'Company Logo'}
              loading="eager"
              style={{
                maxHeight: 64,
                maxWidth: 220,
                width: 'auto',
                height: 'auto',
                objectFit: 'contain',
                display: 'block',
              }}
            />
          </div>
        ) : null}

        {/* Centre: Company name + details */}
        <div
          style={{
            flex: 1,
            minWidth: 0,
            textAlign: 'center',
          }}
        >
          {!empty(companyConfig.company_name) && (
            <div
              style={{
                fontSize: 20,
                fontWeight: 800,
                color: '#000',
                lineHeight: 1.2,
                marginBottom: 2,
              }}
            >
              {companyConfig.company_name}
            </div>
          )}
          {!empty(companyConfig.tagline) && (
            <div
              style={{
                fontSize: 11,
                fontWeight: 600,
                color: BRAND_GREEN,
                textTransform: 'uppercase',
                letterSpacing: 0.5,
                marginBottom: 6,
              }}
            >
              {companyConfig.tagline}
            </div>
          )}
          {!empty(address) && (
            <div
              style={{
                fontSize: 11,
                color: '#000',
                lineHeight: 1.6,
              }}
            >
              {address}
            </div>
          )}
          {!empty(companyConfig.gstin) && (
            <div style={{ fontSize: 11, color: '#000', marginTop: 2 }}>
              GSTIN: {companyConfig.gstin}
            </div>
          )}
          {!empty(companyConfig.cin) && (
            <div style={{ fontSize: 11, color: '#000', marginTop: 2 }}>
              CIN: {companyConfig.cin}
            </div>
          )}
          {(!empty(companyConfig.phone) || !empty(companyConfig.email)) && (
            <div style={{ fontSize: 11, color: '#000', marginTop: 2 }}>
              {[
                !empty(companyConfig.phone) ? `Phone: ${companyConfig.phone}` : null,
                !empty(companyConfig.email) ? `Email: ${companyConfig.email}` : null,
              ]
                .filter(Boolean)
                .join(' | ')}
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
