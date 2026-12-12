import { Box, Divider, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import PrintLayout, { type CompanyConfig } from './PrintLayout';
import type { SalesQuotation } from '@/types/sales';

interface Props {
  quotation: SalesQuotation;
  companyConfig?: CompanyConfig;
}

const fmtCurrency = (val: number) =>
  `₹${Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function SalesQuotationPrint({ quotation, companyConfig }: Props) {
  const docTitle =
    quotation.status === 'INVOICED'
      ? 'SALES INVOICE'
      : quotation.status === 'CONFIRMED'
        ? 'SALES ORDER'
        : 'SALES QUOTATION';

  return (
    <PrintLayout
      title={docTitle}
      requestNo={quotation.quote_no}
      documentNoLabel="Document No"
      requestDate={quotation.quote_date}
      companyConfig={companyConfig}
    >
      {/* Customer & Vehicle/Finance 2-column summary */}
      <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2.5, mb: 2 }}>
        <Box sx={{ border: '1px solid #D1D5DB', borderRadius: 1, p: 1.5 }}>
          <Typography variant="caption" sx={{ fontWeight: 800, color: '#023020', letterSpacing: 0.5 }}>
            CUSTOMER DETAILS
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: 700, mt: 0.5 }}>
            {quotation.customer_name}
          </Typography>
          {quotation.customer_address && (
            <Typography variant="caption" display="block" color="text.secondary">
              {quotation.customer_address}
            </Typography>
          )}
          {(quotation.city || quotation.pin_code) && (
            <Typography variant="caption" display="block" color="text.secondary">
              {[quotation.city, quotation.pin_code].filter(Boolean).join(' - ')}
            </Typography>
          )}
          {quotation.customer_phone && (
            <Typography variant="caption" display="block" sx={{ mt: 0.5 }}>
              Phone: <strong>{quotation.customer_phone}</strong>
            </Typography>
          )}
        </Box>

        <Box sx={{ border: '1px solid #D1D5DB', borderRadius: 1, p: 1.5 }}>
          <Typography variant="caption" sx={{ fontWeight: 800, color: '#023020', letterSpacing: 0.5 }}>
            QUOTATION, VEHICLE & FINANCE
          </Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 0.5, mt: 0.5, fontSize: 12 }}>
            <Typography variant="caption">Expiry Date: <strong>{quotation.expiry_date}</strong></Typography>
            <Typography variant="caption">Status: <strong>{quotation.status}</strong></Typography>
            <Typography variant="caption">Finance: <strong>{quotation.finance_company_name || '-'}</strong></Typography>
            <Typography variant="caption">Template: <strong>{quotation.template_name || 'Custom'}</strong></Typography>
            <Typography variant="caption">Vehicle No: <strong>{quotation.vehicle_number || '-'}</strong></Typography>
            <Typography variant="caption">Chassis No: <strong>{quotation.chassis_number || '-'}</strong></Typography>
            <Typography variant="caption">DO No: <strong>{quotation.do_number || '-'}</strong></Typography>
          </Box>
        </Box>
      </Box>

      {/* Product Line Items */}
      <Table size="small" sx={{ border: '1px solid #D1D5DB', mb: 2 }}>
        <TableHead sx={{ backgroundColor: '#F3F4F6' }}>
          <TableRow>
            <TableCell sx={{ fontWeight: 700, fontSize: 11 }}>#</TableCell>
            <TableCell sx={{ fontWeight: 700, fontSize: 11 }}>Product</TableCell>
            <TableCell align="right" sx={{ fontWeight: 700, fontSize: 11 }}>Qty</TableCell>
            <TableCell sx={{ fontWeight: 700, fontSize: 11 }}>Unit</TableCell>
            <TableCell align="right" sx={{ fontWeight: 700, fontSize: 11 }}>Unit Price</TableCell>
            <TableCell align="right" sx={{ fontWeight: 700, fontSize: 11 }}>Tax %</TableCell>
            <TableCell align="right" sx={{ fontWeight: 700, fontSize: 11 }}>Tax Amt</TableCell>
            <TableCell align="right" sx={{ fontWeight: 700, fontSize: 11 }}>Amount</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {quotation.lines.map((ln, idx) => (
            <TableRow key={ln.id || idx}>
              <TableCell sx={{ fontSize: 11.5 }}>{idx + 1}</TableCell>
              <TableCell sx={{ fontSize: 11.5, fontWeight: 600 }}>{ln.product_name}</TableCell>
              <TableCell align="right" sx={{ fontSize: 11.5 }}>{ln.qty}</TableCell>
              <TableCell sx={{ fontSize: 11.5 }}>{ln.unit_name || '-'}</TableCell>
              <TableCell align="right" sx={{ fontSize: 11.5 }}>{fmtCurrency(ln.unit_price)}</TableCell>
              <TableCell align="right" sx={{ fontSize: 11.5 }}>{ln.tax_pct}%</TableCell>
              <TableCell align="right" sx={{ fontSize: 11.5 }}>{fmtCurrency(ln.tax_amount || 0)}</TableCell>
              <TableCell align="right" sx={{ fontSize: 11.5, fontWeight: 600 }}>
                {fmtCurrency(ln.line_total || 0)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      {/* Totals */}
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 2 }}>
        <Box sx={{ flex: 1 }}>
          {quotation.notes && (
            <Box sx={{ border: '1px solid #E5E7EB', borderRadius: 1, p: 1.25 }}>
              <Typography variant="caption" fontWeight={700}>Remarks:</Typography>
              <Typography variant="caption" display="block" color="text.secondary">
                {quotation.notes}
              </Typography>
            </Box>
          )}
        </Box>
        <Box sx={{ width: 260, border: '1px solid #D1D5DB', borderRadius: 1, p: 1.25 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.4 }}>
            <Typography variant="caption">Subtotal:</Typography>
            <Typography variant="caption" fontWeight={600}>{fmtCurrency(quotation.subtotal)}</Typography>
          </Box>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.4 }}>
            <Typography variant="caption">Taxes:</Typography>
            <Typography variant="caption" fontWeight={600}>{fmtCurrency(quotation.tax_total)}</Typography>
          </Box>
          <Divider sx={{ my: 0.5 }} />
          <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.4 }}>
            <Typography variant="body2" fontWeight={700}>Grand Total:</Typography>
            <Typography variant="body2" fontWeight={700}>{fmtCurrency(quotation.grand_total)}</Typography>
          </Box>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.4 }}>
            <Typography variant="caption">Down Payment:</Typography>
            <Typography variant="caption">{fmtCurrency(quotation.down_payment)}</Typography>
          </Box>
          <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
            <Typography variant="caption" fontWeight={700}>Balance by Finance:</Typography>
            <Typography variant="caption" fontWeight={700}>{fmtCurrency(quotation.balance_by_finance)}</Typography>
          </Box>
        </Box>
      </Box>
    </PrintLayout>
  );
}
