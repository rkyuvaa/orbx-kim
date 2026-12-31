import { Box, Typography } from '@mui/material';

export interface GoodsReceiptPrintProps {
  gr: any;
  supplierName: string;
  itemMap: Record<number, { name: string; sku: string; internal_reference?: string | null }>;
}

export default function GoodsReceiptPrint({ gr, supplierName, itemMap }: GoodsReceiptPrintProps) {
  const lines: any[] = gr.lines || [];
  const totalQty = lines.reduce((sum, ln) => sum + Number(ln.qty || 0), 0);

  return (
    <Box sx={{ p: 4, bgcolor: '#fff', color: '#111827', fontFamily: 'Inter, Arial, sans-serif' }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid #023020', pb: 2, mb: 3 }}>
        <Box>
          <Typography sx={{ fontSize: 22, fontWeight: 800, color: '#023020', letterSpacing: 0.5 }}>
            GOODS RECEIPT REPORT
          </Typography>
          <Typography sx={{ fontSize: 12, color: '#4B5563', mt: 0.5 }}>
            Konwert India Motors Private Limited
          </Typography>
        </Box>
        <Box sx={{ textAlign: 'right' }}>
          <Typography sx={{ fontSize: 16, fontWeight: 700 }}>{gr.gr_number}</Typography>
          <Typography sx={{ fontSize: 12, color: '#4B5563' }}>Status: {gr.status}</Typography>
        </Box>
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5, mb: 3, p: 2, bgcolor: '#F8FAFC', borderRadius: 1, border: '1px solid #E2E8F0' }}>
        <Typography sx={{ fontSize: 12 }}><strong>Ref Number:</strong> {gr.notes || '-'}</Typography>
        <Typography sx={{ fontSize: 12 }}><strong>Receipt Date:</strong> {gr.receipt_date || '-'}</Typography>
        <Typography sx={{ fontSize: 12 }}><strong>Supplier:</strong> {supplierName || '-'}</Typography>
        <Typography sx={{ fontSize: 12 }}><strong>Total Qty:</strong> {totalQty}</Typography>
      </Box>

      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, marginBottom: 24 }}>
        <thead>
          <tr style={{ background: '#023020', color: '#fff', textAlign: 'left' }}>
            <th style={{ padding: '8px 10px', width: 40 }}>#</th>
            <th style={{ padding: '8px 10px' }}>Part # / SKU</th>
            <th style={{ padding: '8px 10px' }}>Product</th>
            <th style={{ padding: '8px 10px' }}>Serial #</th>
            <th style={{ padding: '8px 10px', textAlign: 'right' }}>Qty</th>
            <th style={{ padding: '8px 10px', textAlign: 'right' }}>Unit Cost (₹)</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((ln, idx) => {
            const item = itemMap[ln.item_id];
            return (
              <tr key={ln.id || idx} style={{ borderBottom: '1px solid #E2E8F0' }}>
                <td style={{ padding: '7px 10px' }}>{idx + 1}</td>
                <td style={{ padding: '7px 10px', fontWeight: 600 }}>{item?.internal_reference || item?.sku || '-'}</td>
                <td style={{ padding: '7px 10px' }}>{item?.name || `Item #${ln.item_id}`}</td>
                <td style={{ padding: '7px 10px', fontFamily: 'monospace' }}>{ln.serial_no || '-'}</td>
                <td style={{ padding: '7px 10px', textAlign: 'right', fontWeight: 600 }}>{ln.qty}</td>
                <td style={{ padding: '7px 10px', textAlign: 'right' }}>{Number(ln.unit_cost || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr style={{ background: '#F1F5F9', fontWeight: 700 }}>
            <td colSpan={4} style={{ padding: '8px 10px', textAlign: 'right' }}>Total Qty</td>
            <td style={{ padding: '8px 10px', textAlign: 'right' }}>{totalQty}</td>
            <td />
          </tr>
        </tfoot>
      </table>

      <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 5, pt: 2 }}>
        <Typography sx={{ fontSize: 11, color: '#64748B', borderTop: '1px solid #CBD5E1', pt: 0.5, width: 180, textAlign: 'center' }}>
          Prepared By
        </Typography>
        <Typography sx={{ fontSize: 11, color: '#64748B', borderTop: '1px solid #CBD5E1', pt: 0.5, width: 180, textAlign: 'center' }}>
          Received / Approved By
        </Typography>
      </Box>
    </Box>
  );
}
