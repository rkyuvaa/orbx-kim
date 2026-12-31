import { useMemo, useState } from 'react';
import {
  Autocomplete,
  Box,
  Button,
  Chip,
  IconButton,
  MenuItem,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { Package, Plus, Trash2, Wrench } from 'lucide-react';

import { useToast } from '@/components/ui/ToastHost';
import {
  useCancelIssueMutation,
  useCreateIssueMutation,
  useListItemsQuery,
  useListIssuesQuery,
  useSubmitIssueMutation,
  useUpdateIssueMutation,
} from '@/api/inventoryApi';
import {
  useAddVSServiceCostMutation,
  useDeleteVSServiceCostMutation,
  useGetVSServicesQuery,
} from '@/api/vehicleServiceApi';
import type { VSKitComponentType, VSServiceCost, VSVehicleComponent } from '@/types/vehicleService';

const money = (v: number) => `₹${v.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const formatSpareLabel = (item: { name: string; internal_reference?: string | null }) =>
  item.internal_reference?.trim() ? `${item.internal_reference.trim()} - ${item.name}` : item.name;

const standardInputSx = {
  '& .MuiInputBase-root': { fontSize: 14 },
  '& .MuiInput-underline:before': { borderBottomColor: '#CBD5E1' },
  '& .MuiInput-underline:hover:not(.Mui-disabled):before': { borderBottomColor: '#023020' },
  '& .MuiInput-underline:after': { borderBottomColor: '#023020' },
  '& input[type=number]': { MozAppearance: 'textfield' },
  '& input[type=number]::-webkit-outer-spin-button, & input[type=number]::-webkit-inner-spin-button': {
    WebkitAppearance: 'none',
    margin: 0,
  },
};

const SPARE_GRID_COLS = '164px minmax(120px, 1fr) minmax(140px, 1fr) 64px 92px 104px 96px';
const SERVICE_GRID_COLS = '40px minmax(180px, 1fr) 68px 92px 76px 104px 104px';

type DraftLine = { item_id: number | ''; qty: number; search?: string; open?: boolean };
type DraftServiceLine = { service_id: number | ''; service_name: string; qty: number; rate: number; tax_pct: number };

export default function ComponentsPanel({
  mode = 'all',
  complaintId,
  costs = [],
  vehicleComponents = [],
  kitComponents = [],
  onCostsUpdated,
}: {
  mode?: 'spares' | 'services' | 'all';
  complaintId: number;
  costs?: VSServiceCost[];
  vehicleComponents?: VSVehicleComponent[];
  kitComponents?: VSKitComponentType[];
  onCostsUpdated?: (nextCosts: VSServiceCost[]) => void;
}) {
  const { showToast } = useToast();
  const { data: issues = [], isLoading } = useListIssuesQuery({ complaint_id: complaintId });
  const { data: allItems = [] } = useListItemsQuery();
  const items = useMemo(() => allItems.filter((i) => i.is_active), [allItems]);
  const { data: catalogServices = [] } = useGetVSServicesQuery({ is_active: true });
  const [createIssue] = useCreateIssueMutation();
  const [updateIssue] = useUpdateIssueMutation();
  const [submitIssue] = useSubmitIssueMutation();
  const [cancelIssue] = useCancelIssueMutation();
  const [addServiceCost] = useAddVSServiceCostMutation();
  const [deleteServiceCost] = useDeleteVSServiceCostMutation();

  const itemMap = useMemo(
    () => Object.fromEntries(allItems.map((i) => [i.id, i])),
    [allItems],
  );
  const serviceMap = useMemo(
    () => Object.fromEntries(catalogServices.map((s) => [s.id, s])),
    [catalogServices],
  );

  const [drafts, setDrafts] = useState<DraftLine[]>([{ item_id: '', qty: 1, search: '', open: false }]);
  const [savingDraft, setSavingDraft] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submittingIssueId, setSubmittingIssueId] = useState<number | null>(null);

  const [serviceDrafts, setServiceDrafts] = useState<DraftServiceLine[]>([
    { service_id: '', service_name: '', qty: 1, rate: 0, tax_pct: 0 },
  ]);
  const [savingServices, setSavingServices] = useState(false);

  const getSpareUnitPrice = (item?: { sales_price?: number; purchase_price?: number } | null) => {
    if (!item) return 0;
    const salesPrice = Number(item.sales_price ?? 0);
    if (salesPrice > 0) return salesPrice;
    return Number(item.purchase_price ?? 0);
  };

  const getCurrentSerialNumber = (item?: { name: string; internal_reference?: string | null } | null) => {
    if (!item) return '';
    const itemName = item.name.trim().toLowerCase();
    const itemRef = (item.internal_reference || '').trim().toLowerCase();
    const fromVehicle = vehicleComponents.find(
      (vc) =>
        vc.is_active &&
        ((vc.component_label || '').trim().toLowerCase() === itemName ||
          (itemRef && (vc.component_type || '').trim().toLowerCase() === itemRef)),
    );
    if (fromVehicle?.serial_number) return fromVehicle.serial_number;
    const fromKit = kitComponents.find(
      (kc) =>
        (kc.label || '').trim().toLowerCase() === itemName ||
        (itemRef && (kc.component_type || '').trim().toLowerCase() === itemRef),
    );
    return fromKit?.serial_number || '';
  };

  const draftTotal = drafts.reduce((sum, d) => {
    const price = d.item_id ? getSpareUnitPrice(itemMap[d.item_id as number]) : 0;
    return sum + price * Number(d.qty || 0);
  }, 0);

  const addDraft = () => setDrafts((prev) => [...prev, { item_id: '', qty: 1, search: '', open: false }]);
  const updateDraft = (idx: number, patch: Partial<DraftLine>) =>
    setDrafts((prev) => prev.map((d, i) => (i === idx ? { ...d, ...patch } : d)));
  const removeDraft = (idx: number) =>
    setDrafts((prev) => (prev.length === 1 ? prev : prev.filter((_, i) => i !== idx)));

  const buildIssueLines = (valid: DraftLine[]) =>
    valid.map((d) => {
      const item = itemMap[d.item_id as number];
      return {
        item_id: Number(d.item_id),
        qty: Number(d.qty),
        unit_cost: getSpareUnitPrice(item),
        batch_no: '',
        serial_no: '',
      };
    });

  const toExistingLinesPayload = (issue: (typeof issues)[number]) =>
    issue.lines.map((l) => ({
      item_id: l.item_id,
      qty: Number(l.qty),
      unit_cost: Number(l.unit_cost),
      batch_no: l.batch_no || '',
      serial_no: l.serial_no || '',
      store_id: l.store_id ?? undefined,
      location_id: l.location_id ?? undefined,
    }));

  const saveDraftSpares = async () => {
    const valid = drafts.filter((d) => d.item_id !== '' && Number(d.qty) > 0);
    if (valid.length === 0) {
      showToast('Add at least one spare to save.', 'error');
      return;
    }
    setSavingDraft(true);
    try {
      const existingDraft = issues.find((i) => i.status === 'DRAFT');
      const newLines = buildIssueLines(valid);
      if (existingDraft) {
        await updateIssue({
          id: existingDraft.id,
          body: { lines: [...toExistingLinesPayload(existingDraft), ...newLines] },
        }).unwrap();
      } else {
        await createIssue({
          complaint_id: complaintId,
          issue_date: new Date().toISOString().slice(0, 10),
          lines: newLines,
        }).unwrap();
      }
      showToast('Spares saved as draft.', 'success');
      setDrafts([{ item_id: '', qty: 1, search: '', open: false }]);
    } catch (e: any) {
      showToast(e?.data?.detail || 'Failed to save draft spares.', 'error');
    } finally {
      setSavingDraft(false);
    }
  };

  const indent = async () => {
    const valid = drafts.filter((d) => d.item_id !== '' && Number(d.qty) > 0);
    const draftIssues = issues.filter((i) => i.status === 'DRAFT');
    if (valid.length === 0 && draftIssues.length === 0) {
      showToast('Add or save at least one spare.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (draftIssues.length > 0) {
        const primaryDraft = draftIssues[0];
        if (valid.length > 0) {
          await updateIssue({
            id: primaryDraft.id,
            body: { lines: [...toExistingLinesPayload(primaryDraft), ...buildIssueLines(valid)] },
          }).unwrap();
        }
        for (const draftIssue of draftIssues) {
          await submitIssue(draftIssue.id).unwrap();
        }
        if (valid.length > 0) {
          setDrafts([{ item_id: '', qty: 1, search: '', open: false }]);
        }
      } else if (valid.length > 0) {
        const created = await createIssue({
          complaint_id: complaintId,
          issue_date: new Date().toISOString().slice(0, 10),
          lines: buildIssueLines(valid),
        }).unwrap();
        await submitIssue(created.id).unwrap();
        setDrafts([{ item_id: '', qty: 1, search: '', open: false }]);
      }
      showToast('Spares indent sent to inventory.', 'success');
    } catch (e: any) {
      showToast(e?.data?.detail || 'Failed to indent spares.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitSingleDraft = async (issueId: number) => {
    setSubmittingIssueId(issueId);
    try {
      await submitIssue(issueId).unwrap();
      showToast('Spares indent sent to inventory.', 'success');
    } catch (e: any) {
      showToast(e?.data?.detail || 'Failed to indent spares.', 'error');
    } finally {
      setSubmittingIssueId(null);
    }
  };

  const handleCancelDraft = async (issueId: number) => {
    try {
      await cancelIssue(issueId).unwrap();
      showToast('Draft spares removed.', 'success');
    } catch (e: any) {
      showToast(e?.data?.detail || 'Failed to remove draft spares.', 'error');
    }
  };

  const addServiceDraft = () =>
    setServiceDrafts((prev) => [...prev, { service_id: '', service_name: '', qty: 1, rate: 0, tax_pct: 0 }]);

  const updateServiceDraft = (idx: number, patch: Partial<DraftServiceLine>) =>
    setServiceDrafts((prev) => prev.map((d, i) => (i === idx ? { ...d, ...patch } : d)));

  const removeServiceDraft = (idx: number) =>
    setServiceDrafts((prev) => (prev.length === 1 ? prev : prev.filter((_, i) => i !== idx)));

  const handleSelectService = (idx: number, rawId: string) => {
    if (rawId === '') {
      updateServiceDraft(idx, { service_id: '', service_name: '', qty: 1, rate: 0, tax_pct: 0 });
      return;
    }
    const id = Number(rawId);
    const svc = serviceMap[id];
    updateServiceDraft(idx, {
      service_id: id,
      service_name: svc?.name ?? '',
      rate: Number(svc?.rate ?? 0),
      tax_pct: Number(svc?.tax_pct ?? 0),
    });
  };

  const serviceDraftTotal = serviceDrafts.reduce((sum, d) => {
    const lineTotal = Number(d.qty || 0) * Number(d.rate || 0) * (1 + Number(d.tax_pct || 0) / 100);
    return sum + (d.service_name ? lineTotal : 0);
  }, 0);

  const savedServicesTotal = costs.reduce((sum, c) => sum + Number(c.total_price || 0), 0);

  const handleSaveServices = async () => {
    const valid = serviceDrafts.filter((d) => d.service_name.trim() !== '' && Number(d.qty) > 0);
    if (valid.length === 0) {
      showToast('Select at least one service with valid quantity.', 'error');
      return;
    }
    setSavingServices(true);
    try {
      const createdList: VSServiceCost[] = [];
      for (const d of valid) {
        const res = await addServiceCost({
          complaintId,
          body: {
            item_name: d.service_name.trim(),
            quantity: Number(d.qty),
            unit_price: Number(d.rate || 0),
            tax_pct: Number(d.tax_pct || 0),
          },
        }).unwrap();
        createdList.push(res);
      }
      onCostsUpdated?.([...costs, ...createdList]);
      setServiceDrafts([{ service_id: '', service_name: '', qty: 1, rate: 0, tax_pct: 0 }]);
      showToast('Services saved.', 'success');
    } catch (e: any) {
      showToast(e?.data?.detail || 'Failed to save services.', 'error');
    } finally {
      setSavingServices(false);
    }
  };

  const handleDeleteSavedService = async (costId: number) => {
    try {
      await deleteServiceCost({ complaintId, costId }).unwrap();
      onCostsUpdated?.(costs.filter((c) => c.id !== costId));
      showToast('Service removed.', 'success');
    } catch (e: any) {
      showToast(e?.data?.detail || 'Failed to remove service.', 'error');
    }
  };

  if (isLoading) return null;

  const activeIssues = issues.filter((i) => i.status !== 'CANCELLED');
  const savedSparesTotal = activeIssues.reduce(
    (sum, issue) =>
      sum + issue.lines.reduce((lineSum, l) => lineSum + Number(l.unit_cost) * Number(l.qty), 0),
    0,
  );
  const showSpares = mode !== 'services';
  const showServices = mode !== 'spares';

  return (
    <Box sx={{ p: 2, display: 'flex', flexDirection: 'column', gap: 3 }}>
      {showSpares && (
        <Box>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.25 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
              <Package size={15} color="#023020" />
              <Typography variant="subtitle2" fontWeight={800} color="#023020">
                SPARES
              </Typography>
            </Box>
            <Typography variant="caption" color="text.secondary" fontWeight={600}>
              Spares total: {money(savedSparesTotal + draftTotal)}
            </Typography>
          </Box>

          <Box sx={{ overflowX: 'auto' }}>
            <Box sx={{ minWidth: 680 }}>
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: SPARE_GRID_COLS,
                  gap: 1.5,
                  alignItems: 'center',
                  pb: 0.75,
                  borderBottom: '1px solid #DCE3DC',
                }}
              >
                <Typography variant="caption" sx={{ fontWeight: 800, color: '#023020', textTransform: 'uppercase' }}>
                  Indent
                </Typography>
                <Typography variant="caption" sx={{ fontWeight: 800, color: '#023020', textTransform: 'uppercase' }}>
                  Spare
                </Typography>
                <Typography variant="caption" sx={{ fontWeight: 800, color: '#023020', textTransform: 'uppercase' }}>
                  Serial Number
                </Typography>
                <Typography variant="caption" sx={{ fontWeight: 800, color: '#023020', textTransform: 'uppercase', textAlign: 'right' }}>
                  Qty
                </Typography>
                <Typography variant="caption" sx={{ fontWeight: 800, color: '#023020', textTransform: 'uppercase', textAlign: 'right' }}>
                  Unit Cost
                </Typography>
                <Typography variant="caption" sx={{ fontWeight: 800, color: '#023020', textTransform: 'uppercase', textAlign: 'right' }}>
                  Line Total
                </Typography>
                <Typography variant="caption" sx={{ fontWeight: 800, color: '#023020', textTransform: 'uppercase', textAlign: 'right' }}>
                  Action
                </Typography>
              </Box>

              {activeIssues.map((issue) => {
                const isDraft = issue.status === 'DRAFT';
                return issue.lines.map((l, lineIdx) => {
                  const spareItem = itemMap[l.item_id];
                  const allocatedSn = (l.serial_no || '').trim();
                  const currentSn = getCurrentSerialNumber(spareItem);
                  return (
                  <Box
                    key={`${issue.id}-${l.id}`}
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: SPARE_GRID_COLS,
                      gap: 1.5,
                      alignItems: 'center',
                      py: 0.75,
                      borderBottom: '1px solid #F1F5F9',
                      bgcolor: isDraft ? '#FAFCFA' : 'transparent',
                    }}
                  >
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0 }}>
                      {lineIdx === 0 ? (
                        <>
                          <Typography variant="body2" sx={{ fontSize: 13.5, fontWeight: 700, color: '#1E293B' }}>
                            {issue.issue_number}
                          </Typography>
                          {isDraft && (
                            <Chip
                              size="small"
                              label="DRAFT"
                              sx={{
                                height: 18,
                                fontSize: 11.5,
                                fontWeight: 700,
                                bgcolor: '#EEF2F0',
                                color: '#667085',
                              }}
                            />
                          )}
                        </>
                      ) : (
                        <Typography variant="caption" color="text.disabled">
                          ↳
                        </Typography>
                      )}
                    </Box>

                    <Typography variant="body2" sx={{ fontSize: 14, color: '#1E293B', overflowWrap: 'anywhere' }}>
                      {spareItem ? formatSpareLabel(spareItem) : l.item_id}
                    </Typography>

                    <Box sx={{ minWidth: 0 }}>
                      {allocatedSn ? (
                        <Typography variant="body2" sx={{ fontSize: 13.5, fontFamily: 'monospace', color: '#0F172A', overflowWrap: 'anywhere' }}>
                          {allocatedSn}
                        </Typography>
                      ) : null}
                      {currentSn && currentSn !== allocatedSn ? (
                        <Typography variant="caption" sx={{ display: 'block', fontSize: 12.5, fontFamily: 'monospace', color: '#64748B', overflowWrap: 'anywhere' }}>
                          Curr: {currentSn}
                        </Typography>
                      ) : null}
                      {!allocatedSn && !currentSn && (
                        <Typography variant="body2" sx={{ fontSize: 13.5, color: '#94A3B8' }}>
                          —
                        </Typography>
                      )}
                    </Box>

                    <Typography variant="body2" sx={{ fontSize: 14, textAlign: 'right', color: '#475569' }}>
                      {l.qty}
                    </Typography>

                    <Typography variant="body2" sx={{ fontSize: 14, textAlign: 'right', color: '#475569' }}>
                      {money(Number(l.unit_cost))}
                    </Typography>

                    <Typography variant="body2" sx={{ fontSize: 14, fontWeight: 700, textAlign: 'right', color: '#0F172A' }}>
                      {money(Number(l.unit_cost) * Number(l.qty))}
                    </Typography>

                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 0.5 }}>
                      {isDraft ? (
                        lineIdx === 0 ? (
                          <>
                            <Button
                              size="small"
                              variant="text"
                              disabled={submittingIssueId === issue.id}
                              onClick={() => handleSubmitSingleDraft(issue.id)}
                              sx={{ textTransform: 'none', fontWeight: 700, fontSize: 12.5, py: 0.25, px: 0.75, color: '#023020', minWidth: 0 }}
                            >
                              {submittingIssueId === issue.id ? 'Sending...' : 'Indent'}
                            </Button>
                            <Tooltip title="Remove draft">
                              <IconButton size="small" color="error" onClick={() => handleCancelDraft(issue.id)}>
                                <Trash2 size={14} />
                              </IconButton>
                            </Tooltip>
                          </>
                        ) : null
                      ) : l.is_done ? (
                        <Chip size="small" label="Issued" sx={{ height: 18, fontSize: 11.5, fontWeight: 700, bgcolor: '#E7F7EF', color: '#067647' }} />
                      ) : (
                        <Chip size="small" label="Pending" sx={{ height: 18, fontSize: 11.5, fontWeight: 700, bgcolor: '#FEF3E7', color: '#B54708' }} />
                      )}
                    </Box>
                  </Box>
                  );
                });
              })}

              {drafts.map((d, idx) => {
                const price = d.item_id ? getSpareUnitPrice(itemMap[d.item_id as number]) : 0;
                const selectedItem = d.item_id ? (itemMap[d.item_id as number] ?? null) : null;
                return (
                  <Box
                    key={`draft-${idx}`}
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: SPARE_GRID_COLS,
                      gap: 1.5,
                      alignItems: 'center',
                      py: 0.65,
                      borderBottom: '1px solid #F1F5F9',
                    }}
                  >
                    <Typography variant="caption" sx={{ color: '#94A3B8', fontWeight: 600 }}>
                      New
                    </Typography>

                    <Autocomplete
                      size="small"
                      options={items}
                      value={selectedItem}
                      inputValue={d.search ?? (selectedItem ? formatSpareLabel(selectedItem) : '')}
                      open={Boolean(d.open && (d.search || '').trim().length > 0)}
                      openOnFocus={false}
                      getOptionLabel={(opt) => formatSpareLabel(opt)}
                      isOptionEqualToValue={(opt, val) => opt.id === val.id}
                      filterOptions={(opts, { inputValue }) => {
                        const q = inputValue.trim().toLowerCase();
                        if (!q) return [];
                        return opts.filter(
                          (o) =>
                            o.name.toLowerCase().includes(q) ||
                            (o.internal_reference || '').toLowerCase().includes(q),
                        );
                      }}
                      onInputChange={(_, newInput, reason) => {
                        if (reason === 'input') {
                          updateDraft(idx, {
                            search: newInput,
                            item_id: '',
                            open: newInput.trim().length > 0,
                          });
                        } else if (reason === 'clear') {
                          updateDraft(idx, { search: '', item_id: '', open: false });
                        }
                      }}
                      onChange={(_, selected) => {
                        updateDraft(idx, {
                          item_id: selected ? selected.id : '',
                          search: selected ? formatSpareLabel(selected) : '',
                          open: false,
                        });
                      }}
                      onClose={() => updateDraft(idx, { open: false })}
                      noOptionsText="No matching spares"
                      renderInput={(params) => (
                        <TextField
                          {...params}
                          variant="standard"
                          placeholder="Type to search spare..."
                          sx={standardInputSx}
                        />
                      )}
                    />

                    <Typography variant="body2" sx={{ fontSize: 13.5, fontFamily: 'monospace', color: '#64748B', overflowWrap: 'anywhere' }}>
                      {selectedItem ? (getCurrentSerialNumber(selectedItem) ? `Curr: ${getCurrentSerialNumber(selectedItem)}` : '—') : '—'}
                    </Typography>

                    <TextField
                      variant="standard"
                      size="small"
                      type="number"
                      value={d.qty}
                      onChange={(e) => updateDraft(idx, { qty: Number(e.target.value) })}
                      inputProps={{ min: 1, style: { textAlign: 'right' } }}
                      sx={standardInputSx}
                    />

                    <Typography variant="body2" sx={{ fontSize: 14, textAlign: 'right', color: '#475569' }}>
                      {money(price)}
                    </Typography>

                    <Typography variant="body2" sx={{ fontSize: 14, fontWeight: 700, textAlign: 'right', color: '#0F172A' }}>
                      {money(price * Number(d.qty || 0))}
                    </Typography>

                    <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <IconButton size="small" color="error" onClick={() => removeDraft(idx)}>
                        <Trash2 size={14} />
                      </IconButton>
                    </Box>
                  </Box>
                );
              })}
            </Box>
          </Box>

          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 1.5 }}>
            <Button size="small" startIcon={<Plus size={14} />} onClick={addDraft} sx={{ textTransform: 'none', fontWeight: 700, color: '#023020' }}>
              Add Line
            </Button>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Button
                size="small"
                variant="outlined"
                disabled={savingDraft || saving}
                onClick={saveDraftSpares}
                sx={{ textTransform: 'none', fontWeight: 700, borderColor: '#023020', color: '#023020' }}
              >
                {savingDraft ? 'Saving...' : 'Save'}
              </Button>
              <Button
                size="small"
                variant="contained"
                disabled={saving || savingDraft}
                onClick={indent}
                sx={{ textTransform: 'none', fontWeight: 700, bgcolor: '#023020' }}
              >
                {saving ? 'Sending...' : 'Indent to Inventory'}
              </Button>
            </Box>
          </Box>
        </Box>
      )}

      {showServices && (
        <Box>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.25 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
              <Wrench size={15} color="#023020" />
              <Typography variant="subtitle2" fontWeight={800} color="#023020">
                SERVICES
              </Typography>
            </Box>
            <Typography variant="caption" color="text.secondary" fontWeight={600}>
              Services total: {money(savedServicesTotal + serviceDraftTotal)}
            </Typography>
          </Box>

          <Box sx={{ overflowX: 'auto' }}>
            <Box sx={{ minWidth: 680 }}>
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: SERVICE_GRID_COLS,
                  gap: 1.5,
                  alignItems: 'center',
                  pb: 0.75,
                  borderBottom: '1px solid #DCE3DC',
                }}
              >
                <Typography variant="caption" sx={{ fontWeight: 800, color: '#475569' }}>
                  #
                </Typography>
                <Typography variant="caption" sx={{ fontWeight: 800, color: '#023020', textTransform: 'uppercase' }}>
                  Service
                </Typography>
                <Typography variant="caption" sx={{ fontWeight: 800, color: '#023020', textTransform: 'uppercase', textAlign: 'right' }}>
                  Qty
                </Typography>
                <Typography variant="caption" sx={{ fontWeight: 800, color: '#023020', textTransform: 'uppercase', textAlign: 'right' }}>
                  Rate
                </Typography>
                <Typography variant="caption" sx={{ fontWeight: 800, color: '#023020', textTransform: 'uppercase', textAlign: 'right' }}>
                  Tax (%)
                </Typography>
                <Typography variant="caption" sx={{ fontWeight: 800, color: '#023020', textTransform: 'uppercase', textAlign: 'right' }}>
                  Line Total
                </Typography>
                <Typography variant="caption" sx={{ fontWeight: 800, color: '#023020', textTransform: 'uppercase', textAlign: 'right' }}>
                  Action
                </Typography>
              </Box>

              {costs.map((c, index) => (
                <Box
                  key={c.id}
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: SERVICE_GRID_COLS,
                    gap: 1.5,
                    alignItems: 'center',
                    py: 0.75,
                    borderBottom: '1px solid #F1F5F9',
                  }}
                >
                  <Typography variant="body2" sx={{ fontSize: 13.5, fontWeight: 700, color: 'text.secondary' }}>
                    {index + 1}.
                  </Typography>
                  <Typography variant="body2" sx={{ fontSize: 14, color: '#1E293B', overflowWrap: 'anywhere' }}>
                    {c.item_name}
                  </Typography>
                  <Typography variant="body2" sx={{ fontSize: 14, textAlign: 'right', color: '#475569' }}>
                    {c.quantity}
                  </Typography>
                  <Typography variant="body2" sx={{ fontSize: 14, textAlign: 'right', color: '#475569' }}>
                    {money(Number(c.unit_price || 0))}
                  </Typography>
                  <Typography variant="body2" sx={{ fontSize: 14, textAlign: 'right', color: '#475569' }}>
                    {Number(c.tax_pct ?? 0)}%
                  </Typography>
                  <Typography variant="body2" sx={{ fontSize: 14, fontWeight: 700, textAlign: 'right', color: '#0F172A' }}>
                    {money(Number(c.total_price || 0))}
                  </Typography>
                  <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <Tooltip title="Remove service">
                      <IconButton size="small" color="error" onClick={() => void handleDeleteSavedService(c.id)}>
                        <Trash2 size={14} />
                      </IconButton>
                    </Tooltip>
                  </Box>
                </Box>
              ))}

              {serviceDrafts.map((d, idx) => {
                const lineTotal = Number(d.qty || 0) * Number(d.rate || 0) * (1 + Number(d.tax_pct || 0) / 100);
                return (
                  <Box
                    key={`svc-draft-${idx}`}
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: SERVICE_GRID_COLS,
                      gap: 1.5,
                      alignItems: 'center',
                      py: 0.65,
                      borderBottom: '1px solid #F1F5F9',
                    }}
                  >
                    <Typography variant="caption" sx={{ color: '#94A3B8', fontWeight: 600 }}>
                      {costs.length + idx + 1}.
                    </Typography>

                    <TextField
                      select
                      variant="standard"
                      size="small"
                      fullWidth
                      value={d.service_id}
                      onChange={(e) => handleSelectService(idx, e.target.value)}
                      SelectProps={{ displayEmpty: true }}
                      sx={standardInputSx}
                    >
                      <MenuItem value="">Select service</MenuItem>
                      {catalogServices.map((s) => (
                        <MenuItem key={s.id} value={s.id}>
                          {s.name}
                        </MenuItem>
                      ))}
                    </TextField>

                    <TextField
                      variant="standard"
                      size="small"
                      type="number"
                      value={d.qty}
                      onChange={(e) => updateServiceDraft(idx, { qty: Number(e.target.value) })}
                      inputProps={{ min: 1, style: { textAlign: 'right' } }}
                      sx={standardInputSx}
                    />

                    <Typography variant="body2" sx={{ fontSize: 14, textAlign: 'right', color: '#475569' }}>
                      {money(Number(d.rate || 0))}
                    </Typography>

                    <Typography variant="body2" sx={{ fontSize: 14, textAlign: 'right', color: '#475569' }}>
                      {Number(d.tax_pct || 0)}%
                    </Typography>

                    <Typography variant="body2" sx={{ fontSize: 14, fontWeight: 700, textAlign: 'right', color: '#0F172A' }}>
                      {money(lineTotal)}
                    </Typography>

                    <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <IconButton size="small" color="error" onClick={() => removeServiceDraft(idx)}>
                        <Trash2 size={14} />
                      </IconButton>
                    </Box>
                  </Box>
                );
              })}
            </Box>
          </Box>

          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 1.5 }}>
            <Button size="small" startIcon={<Plus size={14} />} onClick={addServiceDraft} sx={{ textTransform: 'none', fontWeight: 700, color: '#023020' }}>
              Add Line
            </Button>
            <Button
              size="small"
              variant="contained"
              disabled={savingServices}
              onClick={() => void handleSaveServices()}
              sx={{ textTransform: 'none', fontWeight: 700, bgcolor: '#023020' }}
            >
              {savingServices ? 'Saving...' : 'Save Services'}
            </Button>
          </Box>
        </Box>
      )}
    </Box>
  );
}
