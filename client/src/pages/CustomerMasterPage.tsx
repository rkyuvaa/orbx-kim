import { useEffect, useMemo, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Grid,
  IconButton,
  InputAdornment,
  Paper,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material';
import {
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';

import {
  useCreateCustomerMasterMutation,
  useDeleteCustomerMasterMutation,
  useGetCustomerMasterQuery,
  useListCustomerMastersQuery,
  useSyncCustomersFromSalesMutation,
  useUpdateCustomerMasterMutation,
} from '@/api/customerMasterApi';
import EmptyState from '@/components/ui/EmptyState';
import { ErrorState, PageLoader } from '@/components/ui/PageState';
import { useToast } from '@/components/ui/ToastHost';
import {
  OdooFieldRow,
  OdooSectionHeader,
  odooStandardInputSx,
} from '@/components/vehicleService/WorkOrderForm';
import type { CustomerMaster } from '@/types/customerMaster';

export function CustomerMasterPage() {
  const toast = useToast();
  const isSmallMobile = useMediaQuery('(max-width:600px)');

  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const rowsPerPage = 20;

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<CustomerMaster | null>(null);
  const [detailTab, setDetailTab] = useState(0);

  const [customerName, setCustomerName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [chassisNumber, setChassisNumber] = useState('');
  const [vehicleYear, setVehicleYear] = useState('');

  const {
    data: customers = [],
    isLoading,
    error,
    refetch,
  } = useListCustomerMastersQuery(search.trim() ? { q: search.trim() } : undefined);

  const { data: detail, isFetching: isFetchingDetail } = useGetCustomerMasterQuery(editing?.id ?? 0, {
    skip: !editorOpen || !editing?.id,
  });

  const [createCustomer, { isLoading: isCreating }] = useCreateCustomerMasterMutation();
  const [updateCustomer, { isLoading: isUpdating }] = useUpdateCustomerMasterMutation();
  const [deleteCustomer] = useDeleteCustomerMasterMutation();
  const [syncFromSales, { isLoading: isSyncing }] = useSyncCustomersFromSalesMutation();

  const totalPages = Math.max(1, Math.ceil(customers.length / rowsPerPage));
  const pagedCustomers = useMemo(
    () => customers.slice(page * rowsPerPage, (page + 1) * rowsPerPage),
    [customers, page],
  );

  useEffect(() => {
    if (!editorOpen) return;
    setDetailTab(0);
    if (editing) {
      setCustomerName(editing.customer_name || '');
      setPhoneNumber(editing.phone_number || '');
      setAddress(editing.address || '');
      setCity(editing.city || '');
      setPinCode(editing.pin_code || '');
      setVehicleNumber(editing.vehicle_number || '');
      setChassisNumber(editing.chassis_number || '');
      setVehicleYear(editing.vehicle_year || '');
    } else {
      setCustomerName('');
      setPhoneNumber('');
      setAddress('');
      setCity('');
      setPinCode('');
      setVehicleNumber('');
      setChassisNumber('');
      setVehicleYear('');
    }
  }, [editorOpen, editing]);

  const handleSave = async () => {
    if (!customerName.trim()) {
      toast.showError('Customer Name is required');
      return;
    }
    const payload = {
      customer_name: customerName.trim(),
      phone_number: phoneNumber.trim() || null,
      address: address.trim() || null,
      city: city.trim() || null,
      pin_code: pinCode.trim() || null,
      vehicle_number: vehicleNumber.trim() || null,
      chassis_number: chassisNumber.trim() || null,
      vehicle_year: vehicleYear.trim() || null,
    };
    try {
      if (editing) {
        await updateCustomer({ id: editing.id, body: payload }).unwrap();
        toast.showSuccess('Customer Master updated');
      } else {
        await createCustomer(payload).unwrap();
        toast.showSuccess('Customer Master created');
      }
      setEditorOpen(false);
    } catch (err: any) {
      toast.showError(err?.data?.detail || 'Failed to save customer');
    }
  };

  const handleDelete = async (e: React.MouseEvent, c: CustomerMaster) => {
    e.stopPropagation();
    try {
      await deleteCustomer(c.id).unwrap();
      toast.showSuccess(`Customer ${c.customer_name} removed`);
    } catch (err: any) {
      toast.showError(err?.data?.detail || 'Failed to delete customer');
    }
  };

  const handleSync = async () => {
    try {
      const res = await syncFromSales().unwrap();
      toast.showSuccess(`Synced ${res.synced} sales record(s) to Customer Master`);
    } catch (err: any) {
      toast.showError(err?.data?.detail || 'Failed to sync from sales');
    }
  };

  // Inline KIT-Installation-style Detail/Edit View
  if (editorOpen) {
    const invoices = detail?.invoices ?? [];
    const installations = detail?.installations ?? [];
    const serviceHistory = detail?.service_history ?? [];

    return (
      <Box sx={{ width: '100%' }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2, flexWrap: 'wrap', gap: 1.5 }}>
          <Typography variant="h6" fontWeight={700} color="#0F172A">
            {editing ? `${editing.customer_code} — ${editing.customer_name}` : 'New Customer Master'}
          </Typography>
          <IconButton size="small" onClick={() => setEditorOpen(false)} aria-label="Close">
            <X size={18} />
          </IconButton>
        </Stack>

        <Paper
          elevation={0}
          sx={{ border: '1px solid #DCE3DC', borderRadius: '14px', bgcolor: '#FFFFFF', overflow: 'hidden', mb: 2 }}
        >
          <Box sx={{ p: { xs: 2, sm: 3 } }}>
            <Grid container spacing={{ xs: 2.5, md: 4 }}>
              <Grid item xs={12} md={6}>
                <OdooSectionHeader title="CUSTOMER DETAILS" />
                <OdooFieldRow label="Customer Name" required>
                  <TextField
                    variant="standard"
                    fullWidth
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    sx={odooStandardInputSx}
                  />
                </OdooFieldRow>
                <OdooFieldRow label="Phone Number">
                  <TextField
                    variant="standard"
                    fullWidth
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    sx={odooStandardInputSx}
                  />
                </OdooFieldRow>
                <OdooFieldRow label="Address" alignTop>
                  <TextField
                    variant="standard"
                    fullWidth
                    multiline
                    minRows={1}
                    maxRows={3}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    sx={odooStandardInputSx}
                  />
                </OdooFieldRow>
                <OdooFieldRow label="City / Pin Code">
                  <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: 1.5, width: '100%' }}>
                    <TextField
                      variant="standard"
                      placeholder="City"
                      fullWidth
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      sx={odooStandardInputSx}
                    />
                    <TextField
                      variant="standard"
                      placeholder="Pin Code"
                      fullWidth
                      value={pinCode}
                      onChange={(e) => setPinCode(e.target.value)}
                      sx={odooStandardInputSx}
                    />
                  </Box>
                </OdooFieldRow>
              </Grid>

              <Grid item xs={12} md={6}>
                <OdooSectionHeader title="VEHICLE & LINKED REFERENCES" />
                <OdooFieldRow label="Vehicle / Chassis">
                  <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr 90px', gap: 1.5, width: '100%' }}>
                    <TextField
                      variant="standard"
                      placeholder="Vehicle No"
                      fullWidth
                      value={vehicleNumber}
                      onChange={(e) => setVehicleNumber(e.target.value)}
                      sx={odooStandardInputSx}
                    />
                    <TextField
                      variant="standard"
                      placeholder="Chassis No"
                      fullWidth
                      value={chassisNumber}
                      onChange={(e) => setChassisNumber(e.target.value)}
                      sx={odooStandardInputSx}
                    />
                    <TextField
                      variant="standard"
                      placeholder="Year"
                      fullWidth
                      value={vehicleYear}
                      onChange={(e) => setVehicleYear(e.target.value)}
                      sx={odooStandardInputSx}
                    />
                  </Box>
                </OdooFieldRow>
                <OdooFieldRow label="Invoice Number">
                  <TextField
                    variant="standard"
                    fullWidth
                    disabled
                    value={
                      detail?.invoice_numbers?.length
                        ? detail.invoice_numbers.join(', ')
                        : editing?.latest_invoice_no || '-'
                    }
                    sx={odooStandardInputSx}
                  />
                </OdooFieldRow>
                <OdooFieldRow label="Installation Number">
                  <TextField
                    variant="standard"
                    fullWidth
                    disabled
                    value={
                      detail?.installation_numbers?.length
                        ? detail.installation_numbers.join(', ')
                        : '-'
                    }
                    sx={odooStandardInputSx}
                  />
                </OdooFieldRow>
                <OdooFieldRow label="Service History">
                  <TextField
                    variant="standard"
                    fullWidth
                    disabled
                    value={`${detail?.service_count ?? editing?.service_count ?? 0} work order(s)`}
                    sx={odooStandardInputSx}
                  />
                </OdooFieldRow>
              </Grid>
            </Grid>
          </Box>
        </Paper>

        {editing && (
          <Paper
            elevation={0}
            sx={{ border: '1px solid #DCE3DC', borderRadius: '14px', bgcolor: '#FFFFFF', overflow: 'hidden', mb: 2 }}
          >
            <Tabs
              value={detailTab}
              onChange={(_, v) => setDetailTab(v)}
              sx={{
                borderBottom: '1px solid #DCE3DC',
                px: 2,
                bgcolor: '#F8FAF8',
                '& .MuiTab-root': { textTransform: 'none', fontWeight: 700, fontSize: 13.5 },
              }}
            >
              <Tab label={`Invoices / Sales (${invoices.length})`} />
              <Tab label={`Installation Numbers (${installations.length})`} />
              <Tab label={`Service History (${serviceHistory.length})`} />
            </Tabs>

            {isFetchingDetail ? (
              <PageLoader />
            ) : detailTab === 0 ? (
              invoices.length === 0 ? (
                <EmptyState title="No sales or invoices linked yet" />
              ) : (
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 700 }}>Quote #</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Order #</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Invoice #</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Date</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Vehicle / Chassis</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>Total (₹)</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {invoices.map((inv) => (
                      <TableRow key={inv.id}>
                        <TableCell sx={{ fontWeight: 600 }}>{inv.quote_no}</TableCell>
                        <TableCell>{inv.order_no || '-'}</TableCell>
                        <TableCell sx={{ fontWeight: 700, color: '#023020' }}>{inv.invoice_no || '-'}</TableCell>
                        <TableCell>{inv.quote_date}</TableCell>
                        <TableCell>{[inv.vehicle_number, inv.chassis_number].filter(Boolean).join(' / ') || '-'}</TableCell>
                        <TableCell align="right">₹{Number(inv.grand_total).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</TableCell>
                        <TableCell><Chip size="small" label={inv.status} /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )
            ) : detailTab === 1 ? (
              installations.length === 0 ? (
                <EmptyState title="No KIT installations linked yet" />
              ) : (
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 700 }}>Installation #</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Product</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Vehicle / Chassis</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Invoice #</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Completed On</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {installations.map((inst) => (
                      <TableRow key={inst.id}>
                        <TableCell sx={{ fontWeight: 700 }}>{inst.installation_number}</TableCell>
                        <TableCell>{inst.product_name || '-'}</TableCell>
                        <TableCell>{[inst.vehicle_number, inst.chassis_number].filter(Boolean).join(' / ') || '-'}</TableCell>
                        <TableCell>{inst.invoice_number || '-'}</TableCell>
                        <TableCell>{inst.installation_completed_on || inst.installation_scheduled || '-'}</TableCell>
                        <TableCell><Chip size="small" label={inst.status} /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )
            ) : serviceHistory.length === 0 ? (
              <EmptyState title="No service history found" />
            ) : (
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700 }}>Work Order #</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Vehicle / Chassis</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Description</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Date</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {serviceHistory.map((sh) => (
                    <TableRow key={sh.id}>
                      <TableCell sx={{ fontWeight: 700 }}>{sh.complaint_no}</TableCell>
                      <TableCell>{[sh.vehicle_number, sh.chassis_number].filter(Boolean).join(' / ') || '-'}</TableCell>
                      <TableCell>{sh.description || '-'}</TableCell>
                      <TableCell>{sh.created_at?.slice(0, 10) || '-'}</TableCell>
                      <TableCell><Chip size="small" label={sh.status} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Paper>
        )}

        <Stack direction="row" justifyContent="flex-end" spacing={1.25}>
          <Button size="small" variant="outlined" onClick={() => setEditorOpen(false)} sx={{ textTransform: 'none', borderRadius: '8px' }}>
            Back to List
          </Button>
          <Button
            size="small"
            variant="contained"
            onClick={handleSave}
            disabled={isCreating || isUpdating}
            sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '8px', px: 2.5 }}
          >
            {editing ? 'Save Changes' : 'Save Customer'}
          </Button>
        </Stack>
      </Box>
    );
  }

  return (
    <div>
      {/* Action Row */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 14,
          flexWrap: 'wrap',
          gap: 10,
          width: '100%',
        }}
      >
        <TextField
          size="small"
          placeholder="Search Customers (code, name, phone, city, vehicle, chassis, invoice #)..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <Search size={16} color="#64748B" />
              </InputAdornment>
            ),
            endAdornment: search ? (
              <InputAdornment position="end">
                <IconButton
                  size="small"
                  onClick={() => {
                    setSearch('');
                    setPage(0);
                  }}
                >
                  <X size={14} />
                </IconButton>
              </InputAdornment>
            ) : null,
          }}
          sx={{
            bgcolor: '#ffffff',
            borderRadius: '8px',
            flex: isSmallMobile ? '1 1 100%' : '1 1 240px',
            maxWidth: isSmallMobile ? '100%' : 400,
            minWidth: isSmallMobile ? '100%' : 200,
            '& .MuiOutlinedInput-root': {
              borderRadius: '8px',
              fontSize: '14px',
              height: 38,
            },
          }}
        />

        <Stack direction="row" spacing={1}>
          <Button
            variant="outlined"
            startIcon={<RefreshCw size={15} />}
            onClick={handleSync}
            disabled={isSyncing}
            sx={{ height: 38, borderRadius: '10px', px: 2, textTransform: 'none', fontWeight: 600 }}
          >
            Sync from Sales
          </Button>
          <Button
            variant="contained"
            startIcon={<Plus size={16} />}
            onClick={() => {
              setEditing(null);
              setEditorOpen(true);
            }}
            sx={{ height: 38, borderRadius: '10px', px: 2.5, textTransform: 'none', fontWeight: 700 }}
          >
            New Customer
          </Button>
        </Stack>
      </div>

      {/* Main List Card */}
      <Paper sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '14px', overflow: 'hidden' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '10px 16px',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>
            Customer Master ({customers.length})
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <IconButton
              size="small"
              aria-label="Previous page"
              disabled={page <= 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              <ChevronLeft size={16} />
            </IconButton>
            <span style={{ fontSize: 13.5, color: 'var(--text-secondary)', fontWeight: 600 }}>
              Page {page + 1} of {totalPages}
            </span>
            <IconButton
              size="small"
              aria-label="Next page"
              disabled={page + 1 >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            >
              <ChevronRight size={16} />
            </IconButton>
          </div>
        </div>

        {isLoading ? (
          <PageLoader />
        ) : error ? (
          <ErrorState onRetry={refetch} />
        ) : pagedCustomers.length === 0 ? (
          <EmptyState
            title="No customers in Customer Master yet"
            hint="Customers are added automatically when you create a Sale, or click Sync from Sales / New Customer."
          />
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead sx={{ backgroundColor: '#F8FAF7' }}>
                <TableRow>
                  <TableCell sx={{ fontWeight: 700, fontSize: 13.5, py: 1 }}>Code</TableCell>
                  <TableCell sx={{ fontWeight: 700, fontSize: 13.5, py: 1 }}>Customer Name</TableCell>
                  <TableCell sx={{ fontWeight: 700, fontSize: 13.5, py: 1 }}>Phone</TableCell>
                  <TableCell sx={{ fontWeight: 700, fontSize: 13.5, py: 1 }}>City / Pin</TableCell>
                  <TableCell sx={{ fontWeight: 700, fontSize: 13.5, py: 1 }}>Vehicle / Chassis</TableCell>
                  <TableCell sx={{ fontWeight: 700, fontSize: 13.5, py: 1 }}>Invoice #</TableCell>
                  <TableCell sx={{ fontWeight: 700, fontSize: 13.5, py: 1 }}>Installation #</TableCell>
                  <TableCell sx={{ fontWeight: 700, fontSize: 13.5, py: 1 }}>Service History</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700, fontSize: 13.5, py: 1 }}>Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {pagedCustomers.map((c) => (
                  <TableRow
                    key={c.id}
                    hover
                    onClick={() => {
                      setEditing(c);
                      setEditorOpen(true);
                    }}
                    sx={{ cursor: 'pointer' }}
                  >
                    <TableCell sx={{ fontWeight: 700, fontSize: 13.5, py: 0.75 }}>{c.customer_code}</TableCell>
                    <TableCell sx={{ py: 0.75 }}>
                      <Typography variant="body2" fontWeight={600} sx={{ fontSize: 13.5 }}>{c.customer_name}</Typography>
                      {c.address && (
                        <Typography variant="caption" color="text.secondary" sx={{ fontSize: 12.5 }}>
                          {c.address}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell sx={{ fontSize: 13.5, py: 0.75 }}>{c.phone_number || '-'}</TableCell>
                    <TableCell sx={{ fontSize: 13.5, py: 0.75 }}>
                      {[c.city, c.pin_code].filter(Boolean).join(' - ') || '-'}
                    </TableCell>
                    <TableCell sx={{ fontSize: 13.5, py: 0.75 }}>
                      {[c.vehicle_number, c.chassis_number].filter(Boolean).join(' / ') || '-'}
                    </TableCell>
                    <TableCell sx={{ fontSize: 13.5, py: 0.75 }}>
                      {c.invoice_numbers.length > 0 ? c.invoice_numbers.join(', ') : c.latest_invoice_no || '-'}
                    </TableCell>
                    <TableCell sx={{ fontSize: 13.5, py: 0.75 }}>
                      {c.installation_numbers.length > 0 ? c.installation_numbers.join(', ') : '-'}
                    </TableCell>
                    <TableCell sx={{ py: 0.75 }}>
                      <Chip
                        size="small"
                        label={`${c.service_count} record${c.service_count === 1 ? '' : 's'}`}
                        color={c.service_count > 0 ? 'info' : 'default'}
                        sx={{ height: 20, fontSize: 11.5, fontWeight: 700 }}
                      />
                    </TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap', py: 0.75 }}>
                      <Tooltip title="Open / Edit">
                        <IconButton
                          size="small"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditing(c);
                            setEditorOpen(true);
                          }}
                        >
                          <Pencil size={14} />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Delete">
                        <IconButton size="small" color="error" onClick={(e) => handleDelete(e, c)}>
                          <Trash2 size={14} />
                        </IconButton>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>
    </div>
  );
}
