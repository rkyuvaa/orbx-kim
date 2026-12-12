import { useEffect, useMemo, useState } from 'react';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  MenuItem,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { Plus, Trash2 } from 'lucide-react';

import { useFinanceCompaniesQuery } from '@/api/mastersApi';
import { useListItemsQuery, useListTaxRatesQuery, useListUnitsQuery } from '@/api/inventoryApi';
import {
  useCreateSalesQuotationMutation,
  useListSalesTemplatesQuery,
  useUpdateSalesQuotationMutation,
} from '@/api/salesApi';
import { useToast } from '@/components/ui/ToastHost';
import type { SalesQuotation, SalesQuotationLine } from '@/types/sales';

interface Props {
  open: boolean;
  onClose: () => void;
  editing: SalesQuotation | null;
}

const todayStr = () => new Date().toISOString().slice(0, 10);

const addDaysStr = (dateStr: string, days: number) => {
  const d = new Date(dateStr + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return todayStr();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

const emptyLine = (): SalesQuotationLine => ({
  item_id: null,
  product_name: '',
  qty: 1,
  unit_id: null,
  unit_name: '',
  unit_price: 0,
  tax_rate_id: null,
  tax_pct: 0,
});

export default function SalesQuotationDialog({ open, onClose, editing }: Props) {
  const toast = useToast();
  const { data: templates = [] } = useListSalesTemplatesQuery({ active_only: true });
  const { data: financeCompanies = [] } = useFinanceCompaniesQuery();
  const { data: items = [] } = useListItemsQuery();
  const { data: units = [] } = useListUnitsQuery();
  const { data: taxRates = [] } = useListTaxRatesQuery();

  const [createQuotation, { isLoading: isCreating }] = useCreateSalesQuotationMutation();
  const [updateQuotation, { isLoading: isUpdating }] = useUpdateSalesQuotationMutation();

  const [customerName, setCustomerName] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [city, setCity] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');

  const [templateId, setTemplateId] = useState<string>('');
  const [quoteDate, setQuoteDate] = useState(todayStr());
  const [expiryDate, setExpiryDate] = useState(addDaysStr(todayStr(), 5));
  const [expiryTouched, setExpiryTouched] = useState(false);
  const [financeCompanyId, setFinanceCompanyId] = useState<string>('');

  const [vehicleNumber, setVehicleNumber] = useState('');
  const [chassisNumber, setChassisNumber] = useState('');
  const [doNumber, setDoNumber] = useState('');
  const [downPayment, setDownPayment] = useState<number>(0);
  const [balanceOverride, setBalanceOverride] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<SalesQuotationLine[]>([emptyLine()]);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setCustomerName(editing.customer_name);
      setCustomerAddress(editing.customer_address || '');
      setCity(editing.city || '');
      setPinCode(editing.pin_code || '');
      setCustomerPhone(editing.customer_phone || '');
      setTemplateId(editing.template_id ? String(editing.template_id) : '');
      setQuoteDate(editing.quote_date);
      setExpiryDate(editing.expiry_date);
      setExpiryTouched(true);
      setFinanceCompanyId(editing.finance_company_id ? String(editing.finance_company_id) : '');
      setVehicleNumber(editing.vehicle_number || '');
      setChassisNumber(editing.chassis_number || '');
      setDoNumber(editing.do_number || '');
      setDownPayment(Number(editing.down_payment || 0));
      setBalanceOverride(Number(editing.balance_by_finance || 0));
      setNotes(editing.notes || '');
      setLines(editing.lines.length > 0 ? editing.lines.map((l) => ({ ...l })) : [emptyLine()]);
    } else {
      const t = todayStr();
      setCustomerName('');
      setCustomerAddress('');
      setCity('');
      setPinCode('');
      setCustomerPhone('');
      setTemplateId('');
      setQuoteDate(t);
      setExpiryDate(addDaysStr(t, 5));
      setExpiryTouched(false);
      setFinanceCompanyId('');
      setVehicleNumber('');
      setChassisNumber('');
      setDoNumber('');
      setDownPayment(0);
      setBalanceOverride(null);
      setNotes('');
      setLines([emptyLine()]);
    }
  }, [open, editing]);

  const totals = useMemo(() => {
    let subtotal = 0;
    let taxTotal = 0;
    for (const ln of lines) {
      const qty = Number(ln.qty) || 0;
      const price = Number(ln.unit_price) || 0;
      const taxPct = Number(ln.tax_pct) || 0;
      const lineSub = qty * price;
      const lineTax = lineSub * (taxPct / 100);
      subtotal += lineSub;
      taxTotal += lineTax;
    }
    const grandTotal = subtotal + taxTotal;
    const autoBalance = Math.max(0, grandTotal - (Number(downPayment) || 0));
    return {
      subtotal: Number(subtotal.toFixed(2)),
      taxTotal: Number(taxTotal.toFixed(2)),
      grandTotal: Number(grandTotal.toFixed(2)),
      balanceByFinance: balanceOverride !== null ? balanceOverride : Number(autoBalance.toFixed(2)),
    };
  }, [lines, downPayment, balanceOverride]);

  const handleQuoteDateChange = (val: string) => {
    setQuoteDate(val);
    if (!expiryTouched) {
      setExpiryDate(addDaysStr(val, 5));
    }
  };

  const handleTemplateChange = (val: string) => {
    setTemplateId(val);
    if (!val) return;
    const tmpl = templates.find((t) => t.id === Number(val));
    if (tmpl && tmpl.lines.length > 0) {
      setLines(
        tmpl.lines.map((l) => ({
          item_id: l.item_id ?? null,
          product_name: l.product_name,
          qty: Number(l.qty || 1),
          unit_id: l.unit_id ?? null,
          unit_name: l.unit_name || '',
          unit_price: Number(l.unit_price || 0),
          tax_rate_id: l.tax_rate_id ?? null,
          tax_pct: Number(l.tax_pct || 0),
        })),
      );
      setBalanceOverride(null);
    }
  };

  const handleItemSelect = (idx: number, itemIdStr: string) => {
    const itemId = itemIdStr ? Number(itemIdStr) : null;
    const item = items.find((i: any) => i.id === itemId);
    setLines((prev) =>
      prev.map((ln, i) => {
        if (i !== idx) return ln;
        if (!item) return { ...ln, item_id: null };
        const unit = units.find((u: any) => u.id === item.unit_id);
        const tax = taxRates.find((t: any) => t.id === item.tax_rate_id);
        return {
          ...ln,
          item_id: item.id,
          product_name: item.name,
          unit_id: item.unit_id ?? null,
          unit_name: unit?.name || '',
          unit_price: Number(item.sales_price || 0),
          tax_rate_id: item.tax_rate_id ?? null,
          tax_pct: tax ? Number(tax.rate || 0) : Number(item.sales_tax_pct || 0),
        };
      }),
    );
    setBalanceOverride(null);
  };

  const handleSave = async () => {
    if (!customerName.trim()) {
      toast.show('Customer Name is required', 'error');
      return;
    }
    if (expiryDate < quoteDate) {
      toast.show('Expiry date cannot be earlier than Quote date', 'error');
      return;
    }
    const validLines = lines.filter((l) => l.product_name.trim());
    if (validLines.length === 0) {
      toast.show('Add at least one product line', 'error');
      return;
    }

    const payload = {
      customer_name: customerName.trim(),
      customer_address: customerAddress.trim() || null,
      city: city.trim() || null,
      pin_code: pinCode.trim() || null,
      customer_phone: customerPhone.trim() || null,
      template_id: templateId ? Number(templateId) : null,
      quote_date: quoteDate,
      expiry_date: expiryDate,
      finance_company_id: financeCompanyId ? Number(financeCompanyId) : null,
      vehicle_number: vehicleNumber.trim() || null,
      chassis_number: chassisNumber.trim() || null,
      do_number: doNumber.trim() || null,
      down_payment: Number(downPayment) || 0,
      balance_by_finance: Number(totals.balanceByFinance) || 0,
      notes: notes.trim() || null,
      lines: validLines.map((l) => ({
        item_id: l.item_id ?? null,
        product_name: l.product_name.trim(),
        qty: Number(l.qty) || 1,
        unit_id: l.unit_id ?? null,
        unit_name: l.unit_name || null,
        unit_price: Number(l.unit_price) || 0,
        tax_rate_id: l.tax_rate_id ?? null,
        tax_pct: Number(l.tax_pct) || 0,
      })),
    };

    try {
      if (editing) {
        await updateQuotation({ id: editing.id, body: payload }).unwrap();
        toast.show('Quotation updated', 'success');
      } else {
        await createQuotation(payload).unwrap();
        toast.show('Quotation created', 'success');
      }
      onClose();
    } catch (err: any) {
      toast.show(err?.data?.detail || 'Failed to save quotation', 'error');
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="lg" fullWidth>
      <DialogTitle sx={{ fontWeight: 700 }}>
        {editing ? `Edit Quotation (${editing.quote_no})` : 'New Sales Quotation'}
      </DialogTitle>
      <DialogContent dividers>
        {/* Customer Details */}
        <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1.5, color: '#023020' }}>
          Customer Information
        </Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: 'repeat(3, 1fr)' }, gap: 2, mb: 2.5 }}>
          <TextField
            label="Customer Name"
            size="small"
            required
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
          />
          <TextField
            label="Customer Phone Number"
            size="small"
            value={customerPhone}
            onChange={(e) => setCustomerPhone(e.target.value)}
          />
          <TextField
            label="City"
            size="small"
            value={city}
            onChange={(e) => setCity(e.target.value)}
          />
          <TextField
            label="Customer Address"
            size="small"
            sx={{ gridColumn: { md: 'span 2' } }}
            value={customerAddress}
            onChange={(e) => setCustomerAddress(e.target.value)}
          />
          <TextField
            label="Pin Code"
            size="small"
            value={pinCode}
            onChange={(e) => setPinCode(e.target.value)}
          />
        </Box>

        <Divider sx={{ my: 2 }} />

        {/* Quote & Finance Details */}
        <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1.5, color: '#023020' }}>
          Quotation, Vehicle & Finance Details
        </Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: 'repeat(4, 1fr)' }, gap: 2, mb: 2.5 }}>
          <TextField
            select
            label="Template"
            size="small"
            value={templateId}
            onChange={(e) => handleTemplateChange(e.target.value)}
          >
            <MenuItem value="">None (Custom)</MenuItem>
            {templates.map((t) => (
              <MenuItem key={t.id} value={String(t.id)}>
                {t.name}
              </MenuItem>
            ))}
          </TextField>

          <TextField
            label="Date"
            type="date"
            size="small"
            InputLabelProps={{ shrink: true }}
            value={quoteDate}
            onChange={(e) => handleQuoteDateChange(e.target.value)}
          />

          <TextField
            label="Expiry (Default +5 days)"
            type="date"
            size="small"
            InputLabelProps={{ shrink: true }}
            value={expiryDate}
            onChange={(e) => {
              setExpiryTouched(true);
              setExpiryDate(e.target.value);
            }}
          />

          <TextField
            select
            label="Quote to Finance"
            size="small"
            value={financeCompanyId}
            onChange={(e) => setFinanceCompanyId(e.target.value)}
          >
            <MenuItem value="">Select Finance Company...</MenuItem>
            {financeCompanies.map((fc) => (
              <MenuItem key={fc.id} value={String(fc.id)}>
                {fc.name}
              </MenuItem>
            ))}
          </TextField>

          <TextField
            label="Vehicle Number"
            size="small"
            value={vehicleNumber}
            onChange={(e) => setVehicleNumber(e.target.value)}
          />
          <TextField
            label="Chassis Number"
            size="small"
            value={chassisNumber}
            onChange={(e) => setChassisNumber(e.target.value)}
          />
          <TextField
            label="DO Number"
            size="small"
            value={doNumber}
            onChange={(e) => setDoNumber(e.target.value)}
          />
          <TextField
            label="Down Payment (₹)"
            type="number"
            size="small"
            value={downPayment}
            onChange={(e) => {
              setDownPayment(Number(e.target.value));
              setBalanceOverride(null);
            }}
          />
          <TextField
            label="Balance by Finance (₹)"
            type="number"
            size="small"
            value={totals.balanceByFinance}
            onChange={(e) => setBalanceOverride(Number(e.target.value))}
          />
        </Box>

        <Divider sx={{ my: 2 }} />

        {/* Product Line Items */}
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#023020' }}>
            Products & Pricing
          </Typography>
          <Button
            size="small"
            startIcon={<Plus size={14} />}
            onClick={() => setLines((p) => [...p, emptyLine()])}
            sx={{ textTransform: 'none' }}
          >
            Add Line
          </Button>
        </Box>

        <Table size="small">
          <TableHead sx={{ backgroundColor: '#F8FAF7' }}>
            <TableRow>
              <TableCell sx={{ fontWeight: 700 }}>Product</TableCell>
              <TableCell width={85} sx={{ fontWeight: 700 }}>Qty</TableCell>
              <TableCell width={120} sx={{ fontWeight: 700 }}>Unit</TableCell>
              <TableCell width={120} sx={{ fontWeight: 700 }}>Unit Price (₹)</TableCell>
              <TableCell width={135} sx={{ fontWeight: 700 }}>Taxes</TableCell>
              <TableCell width={120} align="right" sx={{ fontWeight: 700 }}>Amount (₹)</TableCell>
              <TableCell width={40} />
            </TableRow>
          </TableHead>
          <TableBody>
            {lines.map((ln, idx) => {
              const lineSub = (Number(ln.qty) || 0) * (Number(ln.unit_price) || 0);
              const lineAmt = lineSub + lineSub * ((Number(ln.tax_pct) || 0) / 100);
              return (
                <TableRow key={idx}>
                  <TableCell>
                    <TextField
                      select
                      size="small"
                      fullWidth
                      value={ln.item_id ?? ''}
                      onChange={(e) => handleItemSelect(idx, e.target.value)}
                    >
                      <MenuItem value="">Select product...</MenuItem>
                      {items.map((it: any) => (
                        <MenuItem key={it.id} value={it.id}>
                          {it.name} ({it.sku})
                        </MenuItem>
                      ))}
                    </TextField>
                  </TableCell>
                  <TableCell>
                    <TextField
                      type="number"
                      size="small"
                      value={ln.qty}
                      onChange={(e) => {
                        setLines((p) => p.map((r, i) => (i === idx ? { ...r, qty: Number(e.target.value) } : r)));
                        setBalanceOverride(null);
                      }}
                    />
                  </TableCell>
                  <TableCell>
                    <TextField
                      select
                      size="small"
                      fullWidth
                      value={ln.unit_id ?? ''}
                      onChange={(e) => {
                        const uid = e.target.value ? Number(e.target.value) : null;
                        const u = units.find((x: any) => x.id === uid);
                        setLines((p) =>
                          p.map((r, i) => (i === idx ? { ...r, unit_id: uid, unit_name: u?.name || '' } : r)),
                        );
                      }}
                    >
                      <MenuItem value="">-</MenuItem>
                      {units.map((u: any) => (
                        <MenuItem key={u.id} value={u.id}>
                          {u.name}
                        </MenuItem>
                      ))}
                    </TextField>
                  </TableCell>
                  <TableCell>
                    <TextField
                      type="number"
                      size="small"
                      value={ln.unit_price}
                      onChange={(e) => {
                        setLines((p) =>
                          p.map((r, i) => (i === idx ? { ...r, unit_price: Number(e.target.value) } : r)),
                        );
                        setBalanceOverride(null);
                      }}
                    />
                  </TableCell>
                  <TableCell>
                    <TextField
                      select
                      size="small"
                      fullWidth
                      value={ln.tax_rate_id ?? ''}
                      onChange={(e) => {
                        const tid = e.target.value ? Number(e.target.value) : null;
                        const tr = taxRates.find((x: any) => x.id === tid);
                        setLines((p) =>
                          p.map((r, i) =>
                            i === idx ? { ...r, tax_rate_id: tid, tax_pct: tr ? Number(tr.rate) : 0 } : r,
                          ),
                        );
                        setBalanceOverride(null);
                      }}
                    >
                      <MenuItem value="">0%</MenuItem>
                      {taxRates.map((tr: any) => (
                        <MenuItem key={tr.id} value={tr.id}>
                          {tr.name} ({tr.rate}%)
                        </MenuItem>
                      ))}
                    </TextField>
                  </TableCell>
                  <TableCell align="right" sx={{ fontWeight: 600 }}>
                    ₹{lineAmt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </TableCell>
                  <TableCell>
                    <IconButton
                      size="small"
                      color="error"
                      disabled={lines.length === 1}
                      onClick={() => {
                        setLines((p) => p.filter((_, i) => i !== idx));
                        setBalanceOverride(null);
                      }}
                    >
                      <Trash2 size={14} />
                    </IconButton>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>

        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mt: 2.5, gap: 2, flexWrap: 'wrap' }}>
          <TextField
            label="Notes / Remarks"
            size="small"
            multiline
            rows={2}
            sx={{ minWidth: 280, flex: 1 }}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
          <Box sx={{ minWidth: 260, p: 1.5, borderRadius: '10px', border: '1px solid #E4EBE1', background: '#F8FAF7' }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
              <Typography variant="body2" color="text.secondary">Subtotal:</Typography>
              <Typography variant="body2" fontWeight={600}>₹{totals.subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</Typography>
            </Box>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
              <Typography variant="body2" color="text.secondary">Taxes:</Typography>
              <Typography variant="body2" fontWeight={600}>₹{totals.taxTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</Typography>
            </Box>
            <Divider sx={{ my: 0.75 }} />
            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
              <Typography variant="subtitle2" fontWeight={700}>Grand Total:</Typography>
              <Typography variant="subtitle2" fontWeight={700}>₹{totals.grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</Typography>
            </Box>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
              <Typography variant="body2" color="text.secondary">Down Payment:</Typography>
              <Typography variant="body2">₹{(Number(downPayment) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</Typography>
            </Box>
            <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
              <Typography variant="body2" fontWeight={700} color="primary">Balance by Finance:</Typography>
              <Typography variant="body2" fontWeight={700} color="primary">₹{totals.balanceByFinance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</Typography>
            </Box>
          </Box>
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} sx={{ textTransform: 'none' }}>
          Cancel
        </Button>
        <Button
          variant="contained"
          onClick={handleSave}
          disabled={isCreating || isUpdating}
          sx={{ textTransform: 'none' }}
        >
          {editing ? 'Update Quotation' : 'Save Quotation'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
