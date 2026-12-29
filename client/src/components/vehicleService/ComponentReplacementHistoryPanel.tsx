import React, { useMemo, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  IconButton,
  InputAdornment,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { AlertTriangle, Eye, Package, RefreshCw, Search, Wrench, X } from 'lucide-react';

import { useListItemsQuery } from '@/api/inventoryApi';
import { useGetVSComponentReplacementsQuery } from '@/api/vehicleServiceApi';
import type { VSReplacementWorkOrderGroup } from '@/types/vehicleService';
import { formatDate } from '@/utils/format';

export default function ComponentReplacementHistoryPanel() {
  const [selectedItemId, setSelectedItemId] = useState<number | null>(null);
  const [searchText, setSearchText] = useState('');
  const [detailGroup, setDetailGroup] = useState<VSReplacementWorkOrderGroup | null>(null);

  const { data: inventoryItems = [], isLoading: isItemsLoading } = useListItemsQuery({ is_active: true });
  const {
    data,
    isLoading,
    isError,
    refetch,
  } = useGetVSComponentReplacementsQuery({
    ...(selectedItemId !== null ? { item_id: selectedItemId } : {}),
    ...(searchText.trim() ? { search: searchText.trim() } : {}),
  });

  const selectedItem = useMemo(
    () => inventoryItems.find((i) => i.id === selectedItemId) ?? null,
    [inventoryItems, selectedItemId],
  );

  const formatItemLabel = (item: { name: string; internal_reference?: string | null }) =>
    item.internal_reference?.trim() ? `${item.internal_reference.trim()} - ${item.name}` : item.name;

  const workOrders = data?.work_orders ?? [];
  const flatItems = data?.flat_items ?? [];
  const topComponents = data?.top_components ?? [];
  const repeatVehicles = data?.repeat_vehicles ?? [];

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
      {/* Filter & Search Bar */}
      <Paper variant="outlined" sx={{ p: 2, borderRadius: 2, borderColor: '#E2E8E2' }}>
        <Grid container spacing={2} alignItems="center">
          <Grid item xs={12} md={5}>
            <Autocomplete
              size="small"
              options={inventoryItems}
              value={selectedItem}
              loading={isItemsLoading}
              getOptionLabel={(opt) => formatItemLabel(opt)}
              isOptionEqualToValue={(opt, val) => opt.id === val.id}
              onChange={(_, val) => setSelectedItemId(val ? val.id : null)}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Filter by Inventory Component"
                  placeholder="All Components"
                />
              )}
            />
          </Grid>
          <Grid item xs={12} md={5}>
            <TextField
              size="small"
              fullWidth
              label="Search"
              placeholder="Work Order No., Vehicle No., Component, Old/New Serial..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <Search size={16} color="#64748B" />
                  </InputAdornment>
                ),
                endAdornment: searchText ? (
                  <InputAdornment position="end">
                    <IconButton size="small" onClick={() => setSearchText('')}>
                      <X size={14} />
                    </IconButton>
                  </InputAdornment>
                ) : null,
              }}
            />
          </Grid>
          <Grid item xs={12} md={2} sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
            {(selectedItemId !== null || searchText.trim()) && (
              <Button
                size="small"
                variant="outlined"
                onClick={() => {
                  setSelectedItemId(null);
                  setSearchText('');
                }}
                sx={{ textTransform: 'none', fontWeight: 700, borderColor: '#CBD5E1', color: '#334155' }}
              >
                Reset
              </Button>
            )}
            <IconButton size="small" onClick={() => void refetch()} title="Refresh">
              <RefreshCw size={16} />
            </IconButton>
          </Grid>
        </Grid>
      </Paper>

      {/* KPI Strip */}
      <Grid container spacing={2}>
        <Grid item xs={12} sm={4}>
          <Paper variant="outlined" sx={{ p: 2, borderRadius: 2, borderColor: '#E2E8E2' }}>
            <Typography variant="caption" color="text.secondary" fontWeight={700} textTransform="uppercase">
              Total Replacements
            </Typography>
            <Typography variant="h5" fontWeight={900} color="#023020" sx={{ mt: 0.5 }}>
              {data?.total_replacements ?? 0}
            </Typography>
          </Paper>
        </Grid>
        <Grid item xs={12} sm={4}>
          <Paper variant="outlined" sx={{ p: 2, borderRadius: 2, borderColor: '#E2E8E2' }}>
            <Typography variant="caption" color="text.secondary" fontWeight={700} textTransform="uppercase">
              Unique Components Replaced
            </Typography>
            <Typography variant="h5" fontWeight={900} color="#023020" sx={{ mt: 0.5 }}>
              {data?.unique_components_count ?? 0}
            </Typography>
          </Paper>
        </Grid>
        <Grid item xs={12} sm={4}>
          <Paper variant="outlined" sx={{ p: 2, borderRadius: 2, borderColor: '#E2E8E2' }}>
            <Typography variant="caption" color="text.secondary" fontWeight={700} textTransform="uppercase">
              Vehicles Affected
            </Typography>
            <Typography variant="h5" fontWeight={900} color="#023020" sx={{ mt: 0.5 }}>
              {data?.affected_vehicles_count ?? 0}
            </Typography>
          </Paper>
        </Grid>
      </Grid>

      {/* Main Table */}
      <Paper variant="outlined" sx={{ borderRadius: 2, borderColor: '#E2E8E2', overflow: 'hidden' }}>
        <Box sx={{ px: 2, py: 1.5, bgcolor: '#F8FAF8', borderBottom: '1px solid #E2E8E2', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Typography variant="subtitle2" fontWeight={800} color="#023020">
            {selectedItem
              ? `REPLACEMENT RECORDS — ${formatItemLabel(selectedItem).toUpperCase()}`
              : 'WORK ORDER-WISE COMPONENT REPLACEMENT HISTORY'}
          </Typography>
          <Typography variant="caption" color="text.secondary" fontWeight={600}>
            {selectedItem ? `${flatItems.length} record(s)` : `${workOrders.length} work order(s)`}
          </Typography>
        </Box>

        {isError ? (
          <Alert severity="error" sx={{ m: 2 }}>
            Failed to load component replacement history.
          </Alert>
        ) : isLoading ? (
          <Box sx={{ py: 6, display: 'flex', justifyContent: 'center' }}>
            <CircularProgress size={28} />
          </Box>
        ) : selectedItem ? (
          flatItems.length === 0 ? (
            <Box sx={{ py: 6, textAlign: 'center', color: 'text.secondary' }}>
              <Package size={40} style={{ margin: '0 auto 8px', opacity: 0.4 }} />
              <Typography variant="subtitle2" fontWeight={700}>
                No replacements found for this component
              </Typography>
              <Typography variant="caption">
                Replacements issued via Work Orders or recorded on vehicles will appear here.
              </Typography>
            </Box>
          ) : (
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow sx={{ bgcolor: '#F8FAFC' }}>
                    <TableCell sx={{ fontWeight: 700 }}>Work Order No.</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Vehicle No.</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Date</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Component</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Old Serial No.</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>New Serial No.</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700 }}>Qty</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {flatItems.map((it) => (
                    <TableRow key={it.id} hover>
                      <TableCell sx={{ fontWeight: 700, color: '#023020' }}>{it.work_order_no || '—'}</TableCell>
                      <TableCell sx={{ fontWeight: 600 }}>{it.vehicle_number || '—'}</TableCell>
                      <TableCell>{formatDate(it.replaced_date)}</TableCell>
                      <TableCell>{it.component_name}</TableCell>
                      <TableCell sx={{ fontFamily: 'monospace', color: it.old_serial_number === 'N/A' ? 'text.secondary' : '#DC2626' }}>
                        {it.old_serial_number}
                      </TableCell>
                      <TableCell sx={{ fontFamily: 'monospace', fontWeight: 700, color: it.new_serial_number === 'N/A' ? 'text.secondary' : '#15803D' }}>
                        {it.new_serial_number}
                      </TableCell>
                      <TableCell align="right">{it.quantity}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )
        ) : workOrders.length === 0 ? (
          <Box sx={{ py: 6, textAlign: 'center', color: 'text.secondary' }}>
            <Wrench size={40} style={{ margin: '0 auto 8px', opacity: 0.4 }} />
            <Typography variant="subtitle2" fontWeight={700}>
              No component replacement records yet
            </Typography>
            <Typography variant="caption">
              Serialised and non-serialised spares issued to Work Orders will automatically appear here.
            </Typography>
          </Box>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow sx={{ bgcolor: '#F8FAFC' }}>
                  <TableCell sx={{ fontWeight: 700 }}>Work Order No.</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Vehicle No.</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Date</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Components Changed</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>Action</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {workOrders.map((wo) => (
                  <TableRow key={wo.group_key} hover>
                    <TableCell sx={{ fontWeight: 700, color: '#023020' }}>{wo.work_order_no}</TableCell>
                    <TableCell sx={{ fontWeight: 600 }}>{wo.vehicle_number}</TableCell>
                    <TableCell>{formatDate(wo.replaced_date)}</TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        clickable
                        onClick={() => setDetailGroup(wo)}
                        label={`${wo.components_changed_count} ${wo.components_changed_count === 1 ? 'Component' : 'Components'} Changed`}
                        sx={{
                          fontWeight: 700,
                          fontSize: 12,
                          bgcolor: '#E8F5E9',
                          color: '#023020',
                          '&:hover': { bgcolor: '#D1E7DD' },
                        }}
                      />
                    </TableCell>
                    <TableCell align="right">
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<Eye size={14} />}
                        onClick={() => setDetailGroup(wo)}
                        sx={{ textTransform: 'none', fontWeight: 700, fontSize: 12, borderColor: '#023020', color: '#023020' }}
                      >
                        View Details
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>

      {/* Component Failure Tracking & Analysis */}
      <Grid container spacing={2}>
        <Grid item xs={12} md={7}>
          <Paper variant="outlined" sx={{ borderRadius: 2, borderColor: '#E2E8E2', overflow: 'hidden', height: '100%' }}>
            <Box sx={{ px: 2, py: 1.25, bgcolor: '#F8FAF8', borderBottom: '1px solid #E2E8E2', display: 'flex', alignItems: 'center', gap: 1 }}>
              <AlertTriangle size={15} color="#B54708" />
              <Typography variant="subtitle2" fontWeight={800} color="#023020">
                MOST FREQUENTLY REPLACED COMPONENTS
              </Typography>
            </Box>
            {topComponents.length === 0 ? (
              <Box sx={{ p: 3, textAlign: 'center', color: 'text.secondary' }}>
                <Typography variant="caption">No failure data recorded yet.</Typography>
              </Box>
            ) : (
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow sx={{ bgcolor: '#F8FAFC' }}>
                      <TableCell sx={{ fontWeight: 700 }}>Component</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>Failures</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>Total Qty</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>Vehicles</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Work Orders</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {topComponents.map((comp) => (
                      <TableRow
                        key={comp.component_name}
                        hover
                        onClick={() => {
                          if (comp.item_id) setSelectedItemId(comp.item_id);
                          else setSearchText(comp.component_name);
                        }}
                        sx={{ cursor: 'pointer' }}
                      >
                        <TableCell sx={{ fontWeight: 700, color: '#023020' }}>{comp.component_name}</TableCell>
                        <TableCell align="right">
                          <Chip size="small" label={comp.replacement_count} color={comp.replacement_count > 1 ? 'warning' : 'default'} sx={{ height: 20, fontWeight: 700 }} />
                        </TableCell>
                        <TableCell align="right">{comp.total_quantity}</TableCell>
                        <TableCell align="right">{comp.affected_vehicles_count}</TableCell>
                        <TableCell sx={{ fontSize: 12, color: 'text.secondary' }}>
                          {comp.work_orders.join(', ') || '—'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Paper>
        </Grid>

        <Grid item xs={12} md={5}>
          <Paper variant="outlined" sx={{ borderRadius: 2, borderColor: '#E2E8E2', overflow: 'hidden', height: '100%' }}>
            <Box sx={{ px: 2, py: 1.25, bgcolor: '#F8FAF8', borderBottom: '1px solid #E2E8E2', display: 'flex', alignItems: 'center', gap: 1 }}>
              <Wrench size={15} color="#023020" />
              <Typography variant="subtitle2" fontWeight={800} color="#023020">
                VEHICLES WITH REPEATED FAILURES
              </Typography>
            </Box>
            {repeatVehicles.length === 0 ? (
              <Box sx={{ p: 3, textAlign: 'center', color: 'text.secondary' }}>
                <Typography variant="caption">No vehicle replacement data recorded yet.</Typography>
              </Box>
            ) : (
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow sx={{ bgcolor: '#F8FAFC' }}>
                      <TableCell sx={{ fontWeight: 700 }}>Vehicle No.</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>Replacements</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>Work Orders</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Top Component</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {repeatVehicles.map((v) => (
                      <TableRow
                        key={v.vehicle_number}
                        hover
                        onClick={() => setSearchText(v.vehicle_number)}
                        sx={{ cursor: 'pointer' }}
                      >
                        <TableCell sx={{ fontWeight: 700 }}>{v.vehicle_number}</TableCell>
                        <TableCell align="right">
                          <Chip size="small" label={v.replacement_count} color={v.replacement_count > 1 ? 'error' : 'default'} sx={{ height: 20, fontWeight: 700 }} />
                        </TableCell>
                        <TableCell align="right">{v.work_order_count}</TableCell>
                        <TableCell sx={{ fontSize: 12.5 }}>{v.top_component}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Paper>
        </Grid>
      </Grid>

      {/* Work Order Component Replacement Details Dialog */}
      <Dialog open={Boolean(detailGroup)} onClose={() => setDetailGroup(null)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ fontWeight: 800, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Box>
            <Typography variant="h6" fontWeight={800} color="#023020">
              Component Replacement Details — {detailGroup?.work_order_no}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Vehicle: <strong>{detailGroup?.vehicle_number}</strong> • Date:{' '}
              <strong>{detailGroup?.replaced_date ? formatDate(detailGroup.replaced_date) : '—'}</strong>
            </Typography>
          </Box>
          <IconButton size="small" onClick={() => setDetailGroup(null)}>
            <X size={18} />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers sx={{ p: 0 }}>
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow sx={{ bgcolor: '#F8FAFC' }}>
                  <TableCell sx={{ fontWeight: 700 }}>Component Name</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Old Serial No.</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>New Serial No.</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>Quantity</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(detailGroup?.items || []).map((item) => (
                  <TableRow key={item.id} hover>
                    <TableCell sx={{ fontWeight: 700 }}>{item.component_name}</TableCell>
                    <TableCell sx={{ fontFamily: 'monospace', color: item.old_serial_number === 'N/A' ? 'text.secondary' : '#DC2626' }}>
                      {item.old_serial_number}
                    </TableCell>
                    <TableCell sx={{ fontFamily: 'monospace', fontWeight: 700, color: item.new_serial_number === 'N/A' ? 'text.secondary' : '#15803D' }}>
                      {item.new_serial_number}
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700 }}>{item.quantity}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 1.5 }}>
          <Button size="small" onClick={() => setDetailGroup(null)} sx={{ textTransform: 'none', fontWeight: 700 }}>
            Close
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
