import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import MaterialRequisitionPrint from './MaterialRequisitionPrint';
import ITRequirementPrint from './ITRequirementPrint';
import WorkOrderPrint, { type WorkOrderKitDetails } from './WorkOrderPrint';
import TaxInvoicePrint from './TaxInvoicePrint';
import SalesQuotationPrint from './SalesQuotationPrint';
import GoodsReceiptPrint from './GoodsReceiptPrint';
import type { SalesQuotation } from '@/types/sales';
import { RequirementItem } from '@/types/requirements';
import type { InvIssue, InvItem } from '@/types/inventory';
import type {
  VSComplaint,
  VSComplaintIssueMatrixItem,
  VSTechnicianAdvice,
} from '@/types/vehicleService';

// Render the print component into a hidden container in the main document so
// Emotion generates its CSS, render it to static HTML, then collect both the
// markup and the Emotion <style> tags. The fresh print window does not share
// this document's styles, so without injecting them MUI layout (Grid flex
// rows, table widths) collapses and everything stacks vertically.
function renderPrintHtml(element: React.ReactElement): { html: string; styles: string } {
  const container = document.createElement('div');
  container.style.position = 'absolute';
  container.style.left = '-9999px';
  container.style.top = '0';
  document.body.appendChild(container);

  const root = createRoot(container);
  // flushSync guarantees the DOM and Emotion styles are generated immediately.
  flushSync(() => root.render(element));

  const html = container.innerHTML;
  // Copy every stylesheet from the main document (Emotion, Tailwind, fonts)
  // so the print window has the full CSS, not just Emotion tags.
  const styles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
    .map((s) => s.outerHTML)
    .join('\n');

  root.unmount();
  document.body.removeChild(container);
  return { html, styles };
}

// Wait until every <img> in the print window has finished loading (or fails,
// or a safety timeout elapses) before opening the print dialog, otherwise the
// logo can be missing from the printed output.
function waitForImages(printWindow: Window, timeoutMs = 5000): Promise<void> {
  return new Promise(resolve => {
    const doc = printWindow.document;
    if (!doc) {
      return resolve();
    }
    const images = Array.from(doc.images || []);
    if (images.length === 0) {
      return resolve();
    }
    let settled = false;
    const finish = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    const timer = window.setTimeout(finish, timeoutMs);
    let remaining = images.length;
    images.forEach(img => {
      if (img.complete && img.naturalWidth > 0) {
        remaining -= 1;
        if (remaining === 0) {
          window.clearTimeout(timer);
          finish();
        }
        return;
      }
      const done = () => {
        remaining -= 1;
        if (remaining === 0) {
          window.clearTimeout(timer);
          finish();
        }
      };
      img.addEventListener('load', done, { once: true });
      img.addEventListener('error', done, { once: true });
    });
  });
}

interface CompanyConfig {
  company_name?: string;
  legal_name?: string;
  tagline?: string;
  address_line1?: string;
  address_line2?: string;
  city?: string;
  state?: string;
  pincode?: string;
  country?: string;
  phone?: string;
  email?: string;
  website?: string;
  gstin?: string;
  pan?: string;
  cin?: string;
  bank_name?: string;
  bank_account_number?: string;
  bank_ifsc?: string;
  bank_branch?: string;
  logo_base64?: string;
  logo_mime_type?: string;
}

interface PrintServiceOptions {
  item: RequirementItem;
  companyConfig?: CompanyConfig;
  declaration?: string;
  onPrintComplete?: () => void;
}

// Cache company config for the session so edits to Company Configuration
// reflect on the next print without a reload.
let companyConfigCache: CompanyConfig | null = null;

// Fetch company configuration from the API (always fresh so edits in Company Configuration reflect immediately)
export async function fetchCompanyConfig(): Promise<CompanyConfig> {
  try {
    const token = localStorage.getItem('access_token') || sessionStorage.getItem('access_token');
    const response = await fetch(`${window.location.origin}/api/v1/app-data/company_configuration`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!response.ok) {
      console.warn('Failed to fetch company configuration:', response.status);
      return {};
    }
    const data = await response.json();
    const config = (data.value as CompanyConfig) || {};
    companyConfigCache = config;
    return config;
  } catch (error) {
    console.warn('Error fetching company configuration:', error);
    return {};
  }
}

// Fetch configured declaration text for a document numbering type
export async function fetchDocumentDeclaration(documentType: string): Promise<string | undefined> {
  try {
    const token = localStorage.getItem('access_token') || sessionStorage.getItem('access_token');
    const response = await fetch(
      `${window.location.origin}/api/v1/document-numbering/${encodeURIComponent(documentType)}/declaration`,
      { headers: token ? { Authorization: `Bearer ${token}` } : {} },
    );
    if (!response.ok) return undefined;
    const data = await response.json();
    return typeof data?.declaration === 'string' && data.declaration.trim()
      ? data.declaration.trim()
      : undefined;
  } catch {
    return undefined;
  }
}

// Clear the cached company config (e.g. after editing Settings).
export function clearCompanyConfigCache() {
  companyConfigCache = null;
}

export async function printMaterialRequisition({ item, companyConfig, declaration, onPrintComplete }: PrintServiceOptions) {
  // Create a new window for printing
  const printWindow = window.open('', '_blank', 'width=1200,height=900,scrollbars=yes');
  
  if (!printWindow) {
    console.error('Failed to open print window - popup blocked?');
    // Fallback to direct print
    printDirectly(() => React.createElement(MaterialRequisitionPrint, { item, companyConfig, declaration }));
    onPrintComplete?.();
    return;
  }

  // Render the component (with Emotion styles) and write to the new window
  const { html, styles } = renderPrintHtml(
    React.createElement(MaterialRequisitionPrint, {
      item,
      companyConfig,
      declaration,
    })
  );

  // Write to the new window
  printWindow.document.write(`
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <base href="${window.location.origin}/">
      <title>Material Requisition - ${item.request_no || item.id}</title>
      ${styles}
      <style>
        @media print {
          @page {
            margin: 0;
            size: A4;
          }
          body { margin: 0; padding: 0; }
          .no-print { display: none !important; }
        }
        body {
          font-family: "Inter", "Roboto", "Helvetica", "Arial", sans-serif;
          background-color: #fff;
          color: #000;
          min-height: 100vh;
        }
      </style>
    </head>
    <body>
      ${html}
    </body>
    </html>
  `);
  printWindow.document.close();

  // Auto-trigger print once the logo (and any other images) have loaded
  waitForImages(printWindow).then(() => {
    printWindow.focus();
    printWindow.print();
  });

  // Handle window close
  printWindow.onafterprint = () => {
    printWindow.close();
    onPrintComplete?.();
  };

  // Fallback timeout in case afterprint doesn't fire
  setTimeout(() => {
    if (!printWindow.closed) {
      printWindow.close();
    }
  }, 30000);
}

export async function printITRequirement({ item, companyConfig, declaration, onPrintComplete }: PrintServiceOptions) {
  const printWindow = window.open('', '_blank', 'width=1200,height=900,scrollbars=yes');
  
  if (!printWindow) {
    console.error('Failed to open print window - popup blocked?');
    printDirectly(() => React.createElement(ITRequirementPrint, { item, companyConfig, declaration }));
    onPrintComplete?.();
    return;
  }

  const { html, styles } = renderPrintHtml(
    React.createElement(ITRequirementPrint, {
      item,
      companyConfig,
      declaration,
    })
  );

  printWindow.document.write(`
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <base href="${window.location.origin}/">
      <title>IT Requirement - ${item.request_no || item.id}</title>
      ${styles}
      <style>
        @media print {
          @page {
            margin: 0;
            size: A4;
          }
          body { margin: 0; padding: 0; }
          .no-print { display: none !important; }
        }
        body {
          font-family: "Inter", "Roboto", "Helvetica", "Arial", sans-serif;
          background-color: #fff;
          color: #000;
          min-height: 100vh;
        }
      </style>
    </head>
    <body>
      ${html}
    </body>
    </html>
  `);
  printWindow.document.close();

  // Auto-trigger print once the logo (and any other images) have loaded
  waitForImages(printWindow).then(() => {
    printWindow.focus();
    printWindow.print();
  });

  printWindow.onafterprint = () => {
    printWindow.close();
    onPrintComplete?.();
  };

  setTimeout(() => {
    if (!printWindow.closed) {
      printWindow.close();
    }
  }, 30000);
}

// Fallback: print directly in current window
function printDirectly(renderFn: () => React.ReactElement) {
  const printDiv = document.createElement('div');
  printDiv.style.position = 'absolute';
  printDiv.style.left = '-9999px';
  printDiv.style.top = '0';
  printDiv.style.width = '800px';
  document.body.appendChild(printDiv);
  
  // Use ReactDOM.render for client-side rendering
  import('react-dom/client').then(({ createRoot }) => {
    const root = createRoot(printDiv);
    root.render(renderFn());

    // Give the logo (and any other images) time to decode before printing.
    // waitForImages() is not reusable here: on the main document it would
    // wait for every image on the page, not just the print content.
    setTimeout(() => {
      window.print();
      root.unmount();
      document.body.removeChild(printDiv);
    }, 500);
  });
}

export async function printRequirement(item: RequirementItem, onPrintComplete?: () => void) {
  const docType = item.type === 'MATERIAL' ? 'mr' : 'it_requirement';
  const [companyConfig, declaration] = await Promise.all([
    fetchCompanyConfig(),
    fetchDocumentDeclaration(docType),
  ]);

  if (item.type === 'MATERIAL') {
    await printMaterialRequisition({ item, companyConfig, declaration, onPrintComplete });
  } else {
    await printITRequirement({ item, companyConfig, declaration, onPrintComplete });
  }
}

export async function printWorkOrder({
  complaint,
  adviceItems = [],
  issueMatrixItems = [],
  kitDetails,
  pdiChecklist = {},
  spareIssues = [],
  spareItemMap = {},
  onPrintComplete,
}: {
  complaint: VSComplaint;
  adviceItems?: VSTechnicianAdvice[];
  issueMatrixItems?: VSComplaintIssueMatrixItem[];
  kitDetails?: WorkOrderKitDetails;
  pdiChecklist?: Record<string, boolean>;
  spareIssues?: InvIssue[];
  spareItemMap?: Record<number, InvItem>;
  onPrintComplete?: () => void;
}) {
  const [companyConfig, declaration] = await Promise.all([
    fetchCompanyConfig(),
    fetchDocumentDeclaration('complaint'),
  ]);
  const renderElement = () =>
    React.createElement(WorkOrderPrint, {
      complaint,
      adviceItems,
      issueMatrixItems,
      kitDetails,
      pdiChecklist,
      spareIssues,
      spareItemMap,
      companyConfig,
      declaration,
    });

  const printWindow = window.open('', '_blank', 'width=1200,height=900,scrollbars=yes');
  if (!printWindow) {
    printDirectly(renderElement);
    onPrintComplete?.();
    return;
  }

  const { html, styles } = renderPrintHtml(renderElement());
  printWindow.document.write(`
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <base href="${window.location.origin}/">
      <title>Work Order - ${complaint.complaint_no}</title>
      ${styles}
      <style>
        @media print {
          @page {
            margin: 0;
            size: A4;
          }
          body { margin: 0; padding: 0; }
          .no-print { display: none !important; }
        }
        body {
          font-family: "Inter", "Roboto", "Helvetica", "Arial", sans-serif;
          background-color: #fff;
          color: #000;
          min-height: 100vh;
        }
      </style>
    </head>
    <body>
      ${html}
    </body>
    </html>
  `);
  printWindow.document.close();

  waitForImages(printWindow).then(() => {
    printWindow.focus();
    printWindow.print();
  });

  printWindow.onafterprint = () => {
    printWindow.close();
    onPrintComplete?.();
  };

  setTimeout(() => {
    if (!printWindow.closed) {
      printWindow.close();
    }
  }, 30000);
}


export async function printTaxInvoice({
  complaint,
  issues = [],
  items = [],
  onPrintComplete,
}: {
  complaint: VSComplaint;
  issues?: InvIssue[];
  items?: InvItem[];
  onPrintComplete?: () => void;
}) {
  const [companyConfig, declaration] = await Promise.all([
    fetchCompanyConfig(),
    fetchDocumentDeclaration('service_invoice'),
  ]);
  const renderElement = () =>
    React.createElement(TaxInvoicePrint, {
      complaint,
      issues,
      items,
      companyConfig,
      declaration,
    });

  const printWindow = window.open('', '_blank', 'width=1200,height=900,scrollbars=yes');
  if (!printWindow) {
    printDirectly(renderElement);
    onPrintComplete?.();
    return;
  }

  const { html, styles } = renderPrintHtml(renderElement());
  const invoiceNo = complaint.invoice_no || complaint.complaint_no;
  printWindow.document.write(`
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <base href="${window.location.origin}/">
      <title>Tax Invoice - ${invoiceNo}</title>
      ${styles}
      <style>
        @media print {
          @page {
            margin: 0;
            size: A4;
          }
          body { margin: 0; padding: 0; }
          .no-print { display: none !important; }
        }
        body {
          font-family: "Inter", "Roboto", "Helvetica", "Arial", sans-serif;
          background-color: #fff;
          color: #000;
          min-height: 100vh;
        }
      </style>
    </head>
    <body>
      ${html}
    </body>
    </html>
  `);
  printWindow.document.close();

  waitForImages(printWindow).then(() => {
    printWindow.focus();
    printWindow.print();
  });

  printWindow.onafterprint = () => {
    printWindow.close();
    onPrintComplete?.();
  };

  setTimeout(() => {
    if (!printWindow.closed) {
      printWindow.close();
    }
  }, 30000);
}

export async function printSalesQuotation(
  quotation: SalesQuotation,
  onPrintComplete?: () => void,
): Promise<void> {
  const token = localStorage.getItem('access_token') || sessionStorage.getItem('access_token');
  const authHeaders: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};

  let resolvedQuotation = quotation;
  if (
    (quotation.status === 'CONFIRMED' && !quotation.order_no) ||
    (quotation.status === 'INVOICED' && !quotation.invoice_no)
  ) {
    try {
      const res = await fetch(
        `${window.location.origin}/api/v1/sales/quotations/${quotation.id}/ensure-number`,
        { method: 'POST', headers: authHeaders },
      );
      if (res.ok) {
        resolvedQuotation = await res.json();
      }
    } catch {
      // Fallback to existing quotation object
    }
  }

  const docType =
    resolvedQuotation.status === 'INVOICED'
      ? 'sales_invoice'
      : resolvedQuotation.status === 'CONFIRMED'
        ? 'sales_order'
        : 'sales_quote';

  const [companyConfig, declaration, items] = await Promise.all([
    fetchCompanyConfig(),
    fetchDocumentDeclaration(docType),
    fetch(`${window.location.origin}/api/v1/inventory/items?is_active=true`, {
      headers: authHeaders,
    })
      .then((res) => (res.ok ? res.json() : []))
      .catch(() => []),
  ]);
  const renderElement = () =>
    React.createElement(SalesQuotationPrint, {
      quotation: resolvedQuotation,
      items: Array.isArray(items) ? items : [],
      companyConfig,
      declaration,
    });

  const printWindow = window.open('', '_blank', 'width=1200,height=900,scrollbars=yes');
  if (!printWindow) {
    printDirectly(renderElement);
    onPrintComplete?.();
    return;
  }

  const { html, styles } = renderPrintHtml(renderElement());
  printWindow.document.write(`
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <base href="${window.location.origin}/">
      <title>${quotation.quote_no} - Sales Print</title>
      ${styles}
      <style>
        @media print {
          @page { margin: 0; size: A4; }
          body { margin: 0; padding: 0; }
          .no-print { display: none !important; }
        }
        body {
          font-family: "Inter", "Roboto", "Helvetica", "Arial", sans-serif;
          background-color: #fff;
          color: #000;
          min-height: 100vh;
        }
      </style>
    </head>
    <body>${html}</body>
    </html>
  `);
  printWindow.document.close();

  waitForImages(printWindow).then(() => {
    printWindow.focus();
    printWindow.print();
  });

  printWindow.onafterprint = () => {
    printWindow.close();
    onPrintComplete?.();
  };

  setTimeout(() => {
    if (!printWindow.closed) {
      printWindow.close();
    }
  }, 30000);
}


export function printGoodsReceipt(
  gr: any,
  supplierName: string,
  itemMap: Record<number, { name: string; sku: string; internal_reference?: string | null }>,
  onPrintComplete?: () => void,
) {
  const { html, styles } = renderPrintHtml(
    React.createElement(GoodsReceiptPrint, { gr, supplierName, itemMap }),
  );

  const printWindow = window.open('', '_blank', 'width=900,height=700');
  if (!printWindow) {
    alert('Please allow pop-ups to print the Goods Receipt.');
    return;
  }

  printWindow.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <base href="${window.location.origin}/">
      <title>${gr.gr_number || 'Goods Receipt'} - Print</title>
      ${styles}
      <style>
        @media print {
          @page { margin: 8mm; size: A4; }
          body { margin: 0; padding: 0; }
        }
        body { font-family: "Inter", "Roboto", Arial, sans-serif; background: #fff; color: #000; }
      </style>
    </head>
    <body>${html}</body>
    </html>
  `);
  printWindow.document.close();

  waitForImages(printWindow).then(() => {
    printWindow.focus();
    printWindow.print();
  });

  printWindow.onafterprint = () => {
    printWindow.close();
    onPrintComplete?.();
  };
}
