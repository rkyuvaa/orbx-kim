import { useEffect, useMemo, useState } from 'react';
import {
  Autocomplete,
  Box,
  Button,
  Chip,
  Divider,
  Grid,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { CheckCircle2, FileCheck2, Plus, Printer, Trash2, X } from 'lucide-react';
import StandardDateInput from '@/components/common/StandardDateInput';

import { useFinanceCompaniesQuery } from '@/api/mastersApi';
import { useListCustomerMastersQuery } from '@/api/customerMasterApi';
import { useListItemsQuery, useListTaxRatesQuery, useListUnitsQuery } from '@/api/inventoryApi';
import {
  useCreateSalesQuotationMutation,
  useListSalesTemplatesQuery,
  useUpdateSalesQuotationMutation,
  useUpdateSalesQuotationStatusMutation,
} from '@/api/salesApi';
import { printSalesQuotation } from '@/components/print';
import { OdooFieldRow, OdooSectionHeader, odooStandardInputSx } from '@/components/vehicleService/WorkOrderForm';
import { useToast } from '@/components/ui/ToastHost';
import type { SalesQuotation, SalesQuotationLine, SalesQuoteStatus } from '@/types/sales';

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

const noSpinnerInputSx = {
  ...odooStandardInputSx,
  '& input[type=number]::-webkit-outer-spin-button, & input[type=number]::-webkit-inner-spin-button': {
    WebkitAppearance: 'none',
    margin: 0,
  },
  '& input[type=number]': {
    MozAppearance: 'textfield',
  },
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

const STATUS_CHIP: Record<SalesQuoteStatus, { label: string; color: 'default' | 'info' | 'success' | 'primary' | 'error' }> = {
  DRAFT: { label: 'DRAFT', color: 'default' },
  SENT: { label: 'SENT', color: 'info' },
  CONFIRMED: { label: 'SALES ORDER', color: 'success' },
  INVOICED: { label: 'INVOICED', color: 'primary' },
  CANCELLED: { label: 'CANCELLED', color: 'error' },
};

export default function SalesQuotationDialog({ open, onClose, editing }: Props) {
  const toast = useToast();
  const { data: templates = [] } = useListSalesTemplatesQuery({ active_only: true });
  const { data: financeCompanies = [] } = useFinanceCompaniesQuery();
  const { data: customerMasters = [] } = useListCustomerMastersQuery();
  const { data: items = [] } = useListItemsQuery();
  const activeItems = useMemo(() => items.filter((it: any) => it.is_active !== false), [items]);
  const { data: units = [] } = useListUnitsQuery();
  const { data: taxRates = [] } = useListTaxRatesQuery();

  const [createQuotation, { isLoading: isCreating }] = useCreateSalesQuotationMutation();
  const [updateQuotation, { isLoading: isUpdating }] = useUpdateSalesQuotationMutation();
  const [updateStatus, { isLoading: isUpdatingStatus }] = useUpdateSalesQuotationStatusMutation();

  const [currentDoc, setCurrentDoc] = useState<SalesQuotation | null>(null);

  const [customerId, setCustomerId] = useState<number | null>(null);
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
  const [vehicleYear, setVehicleYear] = useState('');
  const [doNumber, setDoNumber] = useState('');
  const [downPayment, setDownPayment] = useState<number>(0);
  const [balanceOverride, setBalanceOverride] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<SalesQuotationLine[]>([emptyLine()]);

  useEffect(() => {
    if (!open) return;
    setCurrentDoc(editing);
    if (editing) {
      setCustomerId((editing as any).customer_id ?? null);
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
      setVehicleYear(editing.vehicle_year || '');
      setDoNumber(editing.do_number || '');
      setDownPayment(Number(editing.down_payment || 0));
      setBalanceOverride(Number(editing.balance_by_finance || 0));
      setNotes(editing.notes || '');
      setLines(editing.lines.length > 0 ? editing.lines.map((l) => ({ ...l })) : [emptyLine()]);
    } else {
      const t = todayStr();
      setCustomerId(null);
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
      setVehicleYear('');
      setDoNumber('');
      setDownPayment(0);
      setBalanceOverride(null);
      setNotes('');
      setLines([emptyLine()]);
    }
  }, [open, editing]);

  const docStatus: SalesQuoteStatus = currentDoc?.status || 'DRAFT';
  const isReadOnly = Boolean(currentDoc && (docStatus === 'CONFIRMED' || docStatus === 'INVOICED' || docStatus === 'CANCELLED'));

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
      let remappedCount = 0;
      setLines(
        tmpl.lines.map((l) => {
          let resolvedItemId = l.item_id ?? null;
          if (resolvedItemId) {
            const isActive = activeItems.some((it: any) => it.id === resolvedItemId);
            if (!isActive) {
              const oldItem = items.find((it: any) => it.id === resolvedItemId);
              const targetName = (oldItem?.name || l.product_name || '').trim().toLowerCase();
              const activeMatch = activeItems.find((it: any) => it.name.trim().toLowerCase() === targetName);
              if (activeMatch) {
                resolvedItemId = activeMatch.id;
                remappedCount += 1;
              }
            }
          }
          return {
            item_id: resolvedItemId,
            product_name: l.product_name,
            qty: Number(l.qty || 1),
            unit_id: l.unit_id ?? null,
            unit_name: l.unit_name || '',
            unit_price: Number(l.unit_price || 0),
            tax_rate_id: l.tax_rate_id ?? null,
            tax_pct: Number(l.tax_pct || 0),
          };
        }),
      );
      setBalanceOverride(null);
      if (remappedCount > 0) {
        showToast(`Remapped ${remappedCount} archived template item(s) to their active SKU.`, 'info');
      }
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
        const tax =
          taxRates.find((t: any) => t.id === item.tax_rate_id) ||
          taxRates.find((t: any) => Number(t.rate) === Number(item.sales_tax_pct));
        return {
          ...ln,
          item_id: item.id,
          product_name: item.name,
          unit_id: item.unit_id ?? null,
          unit_name: unit?.name || '',
          unit_price: Number(item.sales_price || 0),
          tax_rate_id: tax?.id ?? item.tax_rate_id ?? null,
          tax_pct: tax ? Number(tax.rate || 0) : Number(item.sales_tax_pct || 0),
        };
      }),
    );
    setBalanceOverride(null);
  };

  const buildPayload = () => {
    const validLines = lines.filter((l) => l.product_name.trim());
    return {
      customer_id: customerId,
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
      vehicle_year: vehicleYear.trim() || null,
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
  };

  const persistDraft = async (): Promise<SalesQuotation | null> => {
    if (!customerName.trim()) {
      toast.showError('Customer Name is required');
      return null;
    }
    if (expiryDate < quoteDate) {
      toast.showError('Expiry date cannot be earlier than Quote date');
      return null;
    }
    const validLines = lines.filter((l) => l.product_name.trim());
    if (validLines.length === 0) {
      toast.showError('Add at least one product line');
      return null;
    }

    const payload = buildPayload();
    try {
      const saved = currentDoc
        ? await updateQuotation({ id: currentDoc.id, body: payload }).unwrap()
        : await createQuotation(payload).unwrap();
      setCurrentDoc(saved);
      return saved;
    } catch (err: any) {
      toast.showError(err?.data?.detail || 'Failed to save quotation');
      return null;
    }
  };

  const handleSave = async () => {
    const saved = await persistDraft();
    if (saved) {
      toast.showSuccess(currentDoc ? 'Quotation updated' : 'Quotation created');
      onClose();
    }
  };

  const handleWorkflowAction = async () => {
    if (docStatus === 'DRAFT' || docStatus === 'SENT') {
      const saved = await persistDraft();
      if (!saved) return;
      try {
        const updated = await updateStatus({ id: saved.id, status: 'CONFIRMED' }).unwrap();
        setCurrentDoc(updated);
        toast.showSuccess(`Sales Order ${updated.quote_no} confirmed & stock deducted`);
      } catch (err: any) {
        toast.showError(err?.data?.detail || 'Failed to confirm Sales Order');
      }
    } else if (docStatus === 'CONFIRMED' && currentDoc) {
      try {
        const updated = await updateStatus({ id: currentDoc.id, status: 'INVOICED' }).unwrap();
        setCurrentDoc(updated);
        toast.showSuccess(`Invoice ${updated.quote_no} confirmed`);
      } catch (err: any) {
        toast.showError(err?.data?.detail || 'Failed to confirm Invoice');
      }
    }
  };

  const handlePrint = async () => {
    const docToPrint: SalesQuotation = currentDoc || {
      id: 0,
      quote_no: 'DRAFT',
      status: docStatus,
      customer_name: customerName || '-',
      customer_address: customerAddress || null,
      city: city || null,
      pin_code: pinCode || null,
      customer_phone: customerPhone || null,
      template_id: templateId ? Number(templateId) : null,
      template_name: templates.find((t) => String(t.id) === templateId)?.name || null,
      quote_date: quoteDate,
      expiry_date: expiryDate,
      finance_company_id: financeCompanyId ? Number(financeCompanyId) : null,
      finance_company_name: financeCompanies.find((f) => String(f.id) === financeCompanyId)?.name || null,
      vehicle_number: vehicleNumber || null,
      chassis_number: chassisNumber || null,
      vehicle_year: vehicleYear || null,
      do_number: doNumber || null,
      down_payment: Number(downPayment) || 0,
      balance_by_finance: totals.balanceByFinance,
      subtotal: totals.subtotal,
      tax_total: totals.taxTotal,
      grand_total: totals.grandTotal,
      notes: notes || null,
      stock_deducted: false,
      lines: lines.map((l) => {
        const sub = (Number(l.qty) || 0) * (Number(l.unit_price) || 0);
        const tAmt = sub * ((Number(l.tax_pct) || 0) / 100);
        return { ...l, tax_amount: tAmt, line_total: sub + tAmt };
      }),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    await printSalesQuotation(docToPrint);
  };

  if (!open) return null;

  return (
    <Box sx={{ width: '100%' }}>
      {/* KIT-Installation-Style Top Header */}
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2, flexWrap: 'wrap', gap: 1.5 }}>
        <Typography variant="h6" fontWeight={700} color="#0F172A">
          {currentDoc ? `${currentDoc.quote_no} — ${currentDoc.customer_name}` : 'New Sales Quotation'}
        </Typography>

        {/* Right Side Action Buttons: Confirm as SO -> Confirm as Invoice, Print, Status Chip, Close */}
        <Stack direction="row" spacing={1.25} alignItems="center">
          {(docStatus === 'DRAFT' || docStatus === 'SENT') && (
            <Button
              size="small"
              variant="contained"
              color="success"
              startIcon={<CheckCircle2 size={14} />}
              disabled={isUpdatingStatus || isCreating || isUpdating}
              onClick={handleWorkflowAction}
              sx={{ textTransform: 'none', fontWeight: 700, fontSize: 13.5, borderRadius: '8px' }}
            >
              Confirm as SO
            </Button>
          )}
          {docStatus === 'CONFIRMED' && (
            <Button
              size="small"
              variant="contained"
              color="primary"
              startIcon={<FileCheck2 size={14} />}
              disabled={isUpdatingStatus}
              onClick={handleWorkflowAction}
              sx={{ textTransform: 'none', fontWeight: 700, fontSize: 13.5, borderRadius: '8px' }}
            >
              Confirm as Invoice
            </Button>
          )}

          <Button
            size="small"
            variant="outlined"
            startIcon={<Printer size={14} />}
            onClick={handlePrint}
            sx={{
              textTransform: 'none',
              fontWeight: 700,
              fontSize: 13.5,
              borderRadius: '8px',
              borderColor: '#C8D3C8',
              color: '#023020',
            }}
          >
            Print
          </Button>

          <Chip
            size="small"
            label={STATUS_CHIP[docStatus].label}
            color={STATUS_CHIP[docStatus].color}
            sx={{ height: 24, fontSize: 12.5, fontWeight: 800, borderRadius: 1.5 }}
          />

          <IconButton size="small" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </IconButton>
        </Stack>
      </Stack>

      {/* Main Odoo / KIT Installation Form Card */}
      <Paper
        elevation={0}
        sx={{
          border: '1px solid #DCE3DC',
          borderRadius: '14px',
          bgcolor: '#FFFFFF',
          overflow: 'hidden',
          mb: 2,
        }}
      >
        <Box sx={{ p: { xs: 2, sm: 3 } }}>
          <Grid container spacing={{ xs: 2.5, md: 4 }}>
            {/* Left Column: Customer Info */}
            <Grid item xs={12} md={6}>
              <OdooSectionHeader title="CUSTOMER DETAILS" />
              <OdooFieldRow label="Customer Name" required>
                {isReadOnly ? (
                  <TextField
                    variant="standard"
                    fullWidth
                    disabled
                    value={customerName}
                    sx={odooStandardInputSx}
                  />
                ) : (
                  <Autocomplete
                    freeSolo
                    size="small"
                    options={customerMasters}
                    getOptionLabel={(opt) =>
                      typeof opt === 'string'
                        ? opt
                        : `${opt.customer_name}${opt.phone_number ? ` (${opt.phone_number})` : ''}`
                    }
                    inputValue={customerName}
                    onInputChange={(_, val, reason) => {
                      if (reason === 'input') {
                        setCustomerName(val);
                        setCustomerId(null);
                      }
                    }}
                    onChange={(_, val) => {
                      if (typeof val === 'string') {
                        setCustomerName(val);
                        setCustomerId(null);
                      } else if (val) {
                        setCustomerId(val.id);
                        setCustomerName(val.customer_name);
                        if (val.phone_number) setCustomerPhone(val.phone_number);
                        if (val.address) setCustomerAddress(val.address);
                        if (val.city) setCity(val.city);
                        if (val.pin_code) setPinCode(val.pin_code);
                        if (val.vehicle_number && !vehicleNumber) setVehicleNumber(val.vehicle_number);
                        if (val.chassis_number && !chassisNumber) setChassisNumber(val.chassis_number);
                        if (val.vehicle_year && !vehicleYear) setVehicleYear(val.vehicle_year);
                      }
                    }}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        variant="standard"
                        placeholder="Type or select customer..."
                        sx={odooStandardInputSx}
                      />
                    )}
                  />
                )}
              </OdooFieldRow>
              <OdooFieldRow label="Phone Number">
                <TextField
                  variant="standard"
                  fullWidth
                  disabled={isReadOnly}
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  sx={odooStandardInputSx}
                />
              </OdooFieldRow>
              <OdooFieldRow label="Address" alignTop>
                <TextField
                  variant="standard"
                  fullWidth
                  multiline
                  minRows={1}
                  maxRows={2}
                  disabled={isReadOnly}
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  sx={odooStandardInputSx}
                />
              </OdooFieldRow>
              <OdooFieldRow label="City / Pin Code">
                <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: 1.5, width: '100%' }}>
                  <TextField
                    variant="standard"
                    placeholder="City"
                    fullWidth
                    disabled={isReadOnly}
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    sx={odooStandardInputSx}
                  />
                  <TextField
                    variant="standard"
                    placeholder="Pin Code"
                    fullWidth
                    sx={odooStandardInputSx}
                    disabled={isReadOnly}
                    value={pinCode}
                    onChange={(e) => setPinCode(e.target.value)}
                  />
                </Box>
              </OdooFieldRow>
            </Grid>

            {/* Right Column: Quote, Vehicle & Finance */}
            <Grid item xs={12} md={6}>
              <OdooSectionHeader title="QUOTATION, VEHICLE & FINANCE" />
              <OdooFieldRow label="Template">
                {isReadOnly ? (
                  <TextField
                    variant="standard"
                    fullWidth
                    disabled
                    value={currentDoc?.template_name || templates.find((t) => String(t.id) === templateId)?.name || 'None (Custom)'}
                    sx={odooStandardInputSx}
                  />
                ) : (
                  <TextField
                    select
                    variant="standard"
                    fullWidth
                    value={
                      templateId && templates.some((t) => String(t.id) === templateId)
                        ? templateId
                        : currentDoc?.template_name
                          ? '__snapshot_tmpl__'
                          : ''
                    }
                    onChange={(e) => {
                      if (e.target.value !== '__snapshot_tmpl__') handleTemplateChange(e.target.value);
                    }}
                    sx={odooStandardInputSx}
                  >
                    <MenuItem value="">None (Custom)</MenuItem>
                    {currentDoc?.template_name && !templates.some((t) => String(t.id) === templateId) && (
                      <MenuItem value="__snapshot_tmpl__">{currentDoc.template_name}</MenuItem>
                    )}
                    {templates.map((t) => (
                      <MenuItem key={t.id} value={String(t.id)}>
                        {t.name}
                      </MenuItem>
                    ))}
                  </TextField>
                )}
              </OdooFieldRow>
              <OdooFieldRow label="Date / Expiry">
                <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5, width: '100%' }}>
                  <StandardDateInput
                    variant="standard"
                    fullWidth
                    disabled={isReadOnly}
                    value={quoteDate}
                    onChange={(val) => handleQuoteDateChange(val)}
                    sx={odooStandardInputSx}
                  />
                  <StandardDateInput
                    variant="standard"
                    fullWidth
                    disabled={isReadOnly}
                    value={expiryDate}
                    onChange={(val) => {
                      setExpiryTouched(true);
                      setExpiryDate(val);
                    }}
                    sx={odooStandardInputSx}
                  />
                </Box>
              </OdooFieldRow>
              <OdooFieldRow label="Quote to Finance">
                {isReadOnly ? (
                  <TextField
                    variant="standard"
                    fullWidth
                    disabled
                    value={
                      currentDoc?.finance_company_name ||
                      financeCompanies.find((fc) => String(fc.id) === financeCompanyId)?.name ||
                      '-'
                    }
                    sx={odooStandardInputSx}
                  />
                ) : (
                  <TextField
                    select
                    variant="standard"
                    fullWidth
                    value={
                      financeCompanyId && financeCompanies.some((fc) => String(fc.id) === financeCompanyId)
                        ? financeCompanyId
                        : currentDoc?.finance_company_name
                          ? '__snapshot_fc__'
                          : ''
                    }
                    onChange={(e) => {
                      if (e.target.value !== '__snapshot_fc__') setFinanceCompanyId(e.target.value);
                    }}
                    sx={odooStandardInputSx}
                  >
                    <MenuItem value="">Select Finance Company...</MenuItem>
                    {currentDoc?.finance_company_name &&
                      !financeCompanies.some((fc) => String(fc.id) === financeCompanyId) && (
                        <MenuItem value="__snapshot_fc__">{currentDoc.finance_company_name}</MenuItem>
                      )}
                    {financeCompanies.map((fc) => (
                      <MenuItem key={fc.id} value={String(fc.id)}>
                        {fc.name}
                      </MenuItem>
                    ))}
                  </TextField>
                )}
              </OdooFieldRow>
              <OdooFieldRow label="Vehicle / Chassis">
                <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr 90px', gap: 1.5, width: '100%' }}>
                  <TextField
                    variant="standard"
                    placeholder="Vehicle No"
                    fullWidth
                    disabled={isReadOnly}
                    value={vehicleNumber}
                    onChange={(e) => setVehicleNumber(e.target.value)}
                    sx={odooStandardInputSx}
                  />
                  <TextField
                    variant="standard"
                    placeholder="Chassis No"
                    fullWidth
                    disabled={isReadOnly}
                    value={chassisNumber}
                    onChange={(e) => setChassisNumber(e.target.value)}
                    sx={odooStandardInputSx}
                  />
                  <TextField
                    variant="standard"
                    placeholder="Year"
                    fullWidth
                    disabled={isReadOnly}
                    value={vehicleYear}
                    onChange={(e) => setVehicleYear(e.target.value)}
                    sx={odooStandardInputSx}
                  />
                </Box>
              </OdooFieldRow>
              <OdooFieldRow label="DO No / Down Pmt">
                <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 140px', gap: 1.5, width: '100%' }}>
                  <TextField
                    variant="standard"
                    placeholder="DO Number"
                    fullWidth
                    disabled={isReadOnly}
                    value={doNumber}
                    onChange={(e) => setDoNumber(e.target.value)}
                    sx={odooStandardInputSx}
                  />
                  <TextField
                    variant="standard"
                    type="number"
                    placeholder="Down Payment"
                    fullWidth
                    sx={noSpinnerInputSx}
                    disabled={isReadOnly}
                    value={downPayment}
                    onChange={(e) => {
                      setDownPayment(Number(e.target.value));
                      setBalanceOverride(null);
                    }}
                  />
                </Box>
              </OdooFieldRow>
              <OdooFieldRow label="Balance by Finance">
                <TextField
                  variant="standard"
                  type="number"
                  fullWidth
                  disabled={isReadOnly}
                  value={totals.balanceByFinance}
                  onChange={(e) => setBalanceOverride(Number(e.target.value))}
                  sx={noSpinnerInputSx}
                />
              </OdooFieldRow>
            </Grid>
          </Grid>
        </Box>
      </Paper>

      {/* Products & Pricing Card */}
      <Paper
        elevation={0}
        sx={{ borderRadius: '14px', border: '1px solid #DCE3DC', overflow: 'hidden', bgcolor: '#FFFFFF' }}
      >
          <Box
            sx={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              px: 1.5,
              py: 0.75,
              bgcolor: '#F8FAF8',
              borderBottom: '1px solid #DCE3DC',
            }}
          >
            <Typography variant="caption" sx={{ fontWeight: 800, color: '#023020', letterSpacing: '0.06em' }}>
              PRODUCTS & PRICING
            </Typography>
            {!isReadOnly && (
              <Button
                size="small"
                startIcon={<Plus size={13} />}
                onClick={() => setLines((p) => [...p, emptyLine()])}
                sx={{ textTransform: 'none', fontWeight: 700, fontSize: 13.5, py: 0.25 }}
              >
                Add Line
              </Button>
            )}
          </Box>

          <Table size="small">
            <TableHead sx={{ bgcolor: '#FAFCFA' }}>
              <TableRow>
                <TableCell sx={{ fontWeight: 700, fontSize: 13.5, py: 0.75 }}>Product</TableCell>
                <TableCell width={80} sx={{ fontWeight: 700, fontSize: 13.5, py: 0.75 }}>Qty</TableCell>
                <TableCell width={115} sx={{ fontWeight: 700, fontSize: 13.5, py: 0.75 }}>Unit</TableCell>
                <TableCell width={115} sx={{ fontWeight: 700, fontSize: 13.5, py: 0.75 }}>Unit Price (₹)</TableCell>
                <TableCell width={130} sx={{ fontWeight: 700, fontSize: 13.5, py: 0.75 }}>Taxes</TableCell>
                <TableCell width={115} align="right" sx={{ fontWeight: 700, fontSize: 13.5, py: 0.75 }}>Amount (₹)</TableCell>
                {!isReadOnly && <TableCell width={36} sx={{ py: 0.75 }} />}
              </TableRow>
            </TableHead>
            <TableBody>
              {lines.map((ln, idx) => {
                const lineSub = (Number(ln.qty) || 0) * (Number(ln.unit_price) || 0);
                const lineAmt = lineSub + lineSub * ((Number(ln.tax_pct) || 0) / 100);
                return (
                  <TableRow key={idx}>
                    <TableCell sx={{ py: 0.5 }}>
                      {isReadOnly ? (
                        <TextField
                          variant="standard"
                          fullWidth
                          disabled
                          value={ln.product_name || '-'}
                          sx={odooStandardInputSx}
                        />
                      ) : (
                        (() => {
                          const activeMatch = activeItems.find(
                            (it: any) => it.id === ln.item_id && it.name === ln.product_name,
                          );
                          const selectVal = activeMatch ? ln.item_id : ln.product_name ? '__snapshot__' : '';
                          return (
                            <TextField
                              select
                              variant="standard"
                              fullWidth
                              value={selectVal}
                              onChange={(e) => {
                                if (e.target.value !== '__snapshot__') {
                                  handleItemSelect(idx, e.target.value);
                                }
                              }}
                              sx={odooStandardInputSx}
                            >
                              <MenuItem value="">Select product...</MenuItem>
                              {selectVal === '__snapshot__' && (
                                <MenuItem value="__snapshot__">{ln.product_name}</MenuItem>
                              )}
                              {activeItems.map((it: any) => (
                                <MenuItem key={it.id} value={it.id}>
                                  {it.name}
                                </MenuItem>
                              ))}
                            </TextField>
                          );
                        })()
                      )}
                      {(() => {
                        const matchedItem = items.find((it: any) => it.id === ln.item_id);
                        const isSer = matchedItem?.tracking_mode === 'BY_SERIAL_NUMBER';
                        if (!isSer && !ln.serial_numbers) return null;
                        if (docStatus !== 'CONFIRMED' && docStatus !== 'INVOICED' && !ln.serial_numbers) return null;
                        return (
                          <Typography
                            variant="caption"
                            sx={{
                              display: 'block',
                              mt: 0.25,
                              fontWeight: 600,
                              color: ln.serial_numbers ? '#067647' : '#B54708',
                            }}
                          >
                            Serial #: {ln.serial_numbers || 'Pending from Inventory'}
                          </Typography>
                        );
                      })()}
                    </TableCell>
                    <TableCell sx={{ py: 0.5 }}>
                      <TextField
                        variant="standard"
                        type="number"
                        fullWidth
                        disabled={isReadOnly}
                        value={ln.qty}
                        onChange={(e) => {
                          setLines((p) => p.map((r, i) => (i === idx ? { ...r, qty: Number(e.target.value) } : r)));
                          setBalanceOverride(null);
                        }}
                        sx={noSpinnerInputSx}
                      />
                    </TableCell>
                    <TableCell sx={{ py: 0.5 }}>
                      <TextField
                        variant="standard"
                        fullWidth
                        disabled
                        value={ln.unit_name || units.find((u: any) => u.id === ln.unit_id)?.name || '-'}
                        sx={odooStandardInputSx}
                      />
                    </TableCell>
                    <TableCell sx={{ py: 0.5 }}>
                      <TextField
                        variant="standard"
                        type="number"
                        fullWidth
                        disabled
                        value={ln.unit_price}
                        sx={noSpinnerInputSx}
                      />
                    </TableCell>
                    <TableCell sx={{ py: 0.5 }}>
                      <TextField
                        variant="standard"
                        fullWidth
                        disabled
                        value={(() => {
                          const tr = taxRates.find((x: any) => x.id === ln.tax_rate_id);
                          if (tr) return `${tr.name} (${tr.rate}%)`;
                          return `${Number(ln.tax_pct || 0)}%`;
                        })()}
                        sx={odooStandardInputSx}
                      />
                    </TableCell>
                    <TableCell align="right" sx={{ py: 0.5, fontWeight: 600, fontSize: 13.5 }}>
                      ₹{lineAmt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </TableCell>
                    {!isReadOnly && (
                      <TableCell sx={{ py: 0.5 }}>
                        <IconButton
                          size="small"
                          color="error"
                          disabled={lines.length === 1}
                          onClick={() => {
                            setLines((p) => p.filter((_, i) => i !== idx));
                            setBalanceOverride(null);
                          }}
                        >
                          <Trash2 size={13} />
                        </IconButton>
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>

          {/* Compact Notes & Totals Footer */}
          <Box
            sx={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 2,
              px: 1.5,
              py: 1,
              bgcolor: '#F8FAF8',
              borderTop: '1px solid #DCE3DC',
              flexWrap: 'wrap',
            }}
          >
            <TextField
              variant="standard"
              placeholder="Notes / Remarks..."
              disabled={isReadOnly}
              sx={{ ...odooStandardInputSx, minWidth: 240, flex: 1 }}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2.5, flexWrap: 'wrap' }}>
              <Typography variant="caption" color="text.secondary">
                Subtotal: <strong>₹{totals.subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Taxes: <strong>₹{totals.taxTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
              </Typography>
              <Typography variant="body2" fontWeight={700}>
                Grand Total: ₹{totals.grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </Typography>
              <Divider orientation="vertical" flexItem />
              <Typography variant="body2" fontWeight={700} color="primary">
                Balance Finance: ₹{totals.balanceByFinance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </Typography>
            </Box>
          </Box>
      </Paper>

      {/* Footer Actions */}
      <Stack direction="row" justifyContent="flex-end" spacing={1.25} sx={{ mt: 2 }}>
        <Button size="small" variant="outlined" onClick={onClose} sx={{ textTransform: 'none', borderRadius: '8px' }}>
          Back to List
        </Button>
        {!isReadOnly && (
          <Button
            size="small"
            variant="contained"
            onClick={handleSave}
            disabled={isCreating || isUpdating}
            sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '8px', px: 2.5 }}
          >
            {currentDoc ? 'Save Changes' : 'Save Quotation'}
          </Button>
        )}
      </Stack>
    </Box>
  );
}
