import { useState, useEffect } from 'react';
import {
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  FormControlLabel,
  FormLabel,
  IconButton,
  ListSubheader,
  MenuItem,
  Paper,
  Select,
  Switch,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import {
  Plus,
  Trash2,
  Edit2,
  ArrowUp,
  ArrowDown,
  FileText,
  Hash,
  Calendar,
  CheckSquare,
  ToggleLeft,
  List,
  Upload,
  Eye,
  Settings2,
  Layers,
  GitBranch,
} from 'lucide-react';

import {
  useTabFieldsQuery,
  useAllTabFieldsQuery,
  useFinanceCompaniesQuery,
  useCreateTabFieldMutation,
  useUpdateTabFieldMutation,
  useDeleteTabFieldMutation,
  useReorderTabFieldsMutation,
  useStagesQuery,
} from '@/api/mastersApi';
import { useToast } from '@/components/ui/ToastHost';
import { normalizeDependentRules } from '@/utils/conditionalFieldRules';
import type {
  CrmConditionalAction,
  CrmConditionalCondition,
  CrmConditionalRuleItem,
  CrmDependentRulesConfig,
  CrmTabFieldConfig,
  CrmTabFieldOption,
} from '@/types';

const FIELD_TYPES = [
  { key: 'text', label: 'Single-line Text', icon: FileText, desc: 'Text input with optional character limit' },
  { key: 'numeric', label: 'Numeric Number', icon: Hash, desc: 'Integer or decimal numbers with min/max' },
  { key: 'date', label: 'Date Picker', icon: Calendar, desc: 'Date picker with configurable format' },
  { key: 'boolean', label: 'Yes / No Choice', icon: CheckSquare, desc: 'Boolean Yes/No choice buttons' },
  { key: 'toggle', label: 'ON / OFF Toggle', icon: ToggleLeft, desc: 'Toggle switch with default state' },
  { key: 'dropdown', label: 'Dropdown Select', icon: List, desc: 'Select single option from configurable list' },
  { key: 'file', label: 'File / Binary Upload', icon: Upload, desc: 'File upload with preview, size display & download' },
];

const ROLES = [
  { key: 'ADMIN', label: 'Admin' },
  { key: 'SALES_EXECUTIVE', label: 'Sales Executive' },
  { key: 'FINANCE_OFFICER', label: 'Finance Officer' },
  { key: 'DELIVERY_TEAM', label: 'Delivery Team' },
];

interface Props {
  open: boolean;
  tabId: number;
  tabName: string;
  onClose: () => void;
}

export default function FieldBuilderModal({ open, tabId, tabName, onClose }: Props) {
  const { showToast } = useToast();
  const { data: fields = [], isLoading } = useTabFieldsQuery(tabId, { skip: !open || !tabId });
  const { data: allTabFields = [] } = useAllTabFieldsQuery(undefined, { skip: !open });
  const { data: financeCompanies = [] } = useFinanceCompaniesQuery(undefined, { skip: !open });
  const { data: stages = [] } = useStagesQuery();

  const [createField] = useCreateTabFieldMutation();
  const [updateField] = useUpdateTabFieldMutation();
  const [deleteField] = useDeleteTabFieldMutation();
  const [reorderFields] = useReorderTabFieldsMutation();

  const [editingField, setEditingField] = useState<CrmTabFieldConfig | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [activeTab, setActiveTab] = useState(0);

  // Form State
  const [name, setName] = useState('');
  const [label, setLabel] = useState('');
  const [fieldType, setFieldType] = useState<string>('text');
  const [isRequired, setIsRequired] = useState(false);
  const [isVisible, setIsVisible] = useState(true);
  const [isReadonly, setIsReadonly] = useState(false);
  const [placeholder, setPlaceholder] = useState('');
  const [helpText, setHelpText] = useState('');
  const [defaultValue, setDefaultValue] = useState('');

  // Dropdown Options
  const [options, setOptions] = useState<CrmTabFieldOption[]>([
    { label: 'Option 1', value: 'option_1' },
    { label: 'Option 2', value: 'option_2' },
  ]);
  const [newOptLabel, setNewOptLabel] = useState('');

  // File Options
  const [allowedExtensions, setAllowedExtensions] = useState('.pdf,.png,.jpg,.jpeg');
  const [maxSizeMb, setMaxSizeMb] = useState(10);

  // Role Permissions
  const [rolePermissions, setRolePermissions] = useState<Record<string, { view?: boolean; edit?: boolean; required?: boolean; readonly?: boolean }>>({
    ADMIN: { view: true, edit: true },
    SALES_EXECUTIVE: { view: true, edit: true },
    FINANCE_OFFICER: { view: true, edit: true },
    DELIVERY_TEAM: { view: true, edit: true },
  });

  // Stage Rules
  const [stageRules, setStageRules] = useState<Record<string, { visible?: boolean; required?: boolean; readonly?: boolean }>>({});

  // Conditional Rules (dependent_rules)
  const [conditionalEnabled, setConditionalEnabled] = useState(false);
  const [conditionalRules, setConditionalRules] = useState<CrmConditionalRuleItem[]>([]);

  useEffect(() => {
    if (editingField) {
      setName(editingField.name);
      setLabel(editingField.label);
      setFieldType(editingField.field_type);
      setIsRequired(editingField.is_required);
      setIsVisible(editingField.is_visible);
      setIsReadonly(editingField.is_readonly);
      setPlaceholder(editingField.placeholder || '');
      setHelpText(editingField.help_text || '');
      setDefaultValue(editingField.default_value || '');
      setOptions(editingField.options || []);
      setAllowedExtensions(editingField.file_config?.allowed_extensions?.join(',') || '.pdf,.png,.jpg');
      setMaxSizeMb(editingField.file_config?.max_size_mb || 10);
      setRolePermissions((editingField.field_permissions as any) || {
        ADMIN: { view: true, edit: true },
        SALES_EXECUTIVE: { view: true, edit: true },
        FINANCE_OFFICER: { view: true, edit: true },
        DELIVERY_TEAM: { view: true, edit: true },
      });
      setStageRules((editingField.stage_rules as any) || {});
      const normDep = normalizeDependentRules(editingField.dependent_rules);
      setConditionalEnabled(normDep.enabled);
      setConditionalRules(normDep.rules);
    } else {
      resetForm();
    }
  }, [editingField]);

  const resetForm = () => {
    setActiveTab(0);
    setName('');
    setLabel('');
    setFieldType('text');
    setIsRequired(false);
    setIsVisible(true);
    setIsReadonly(false);
    setPlaceholder('');
    setHelpText('');
    setDefaultValue('');
    setOptions([
      { label: 'Option 1', value: 'option_1' },
      { label: 'Option 2', value: 'option_2' },
    ]);
    setAllowedExtensions('.pdf,.png,.jpg');
    setMaxSizeMb(10);
    setRolePermissions({
      ADMIN: { view: true, edit: true },
      SALES_EXECUTIVE: { view: true, edit: true },
      FINANCE_OFFICER: { view: true, edit: true },
      DELIVERY_TEAM: { view: true, edit: true },
    });
    setStageRules({});
    setConditionalEnabled(false);
    setConditionalRules([]);
  };

  const handleOpenAdd = () => {
    setEditingField(null);
    resetForm();
    setIsFormOpen(true);
  };

  const handleEdit = (f: CrmTabFieldConfig) => {
    setActiveTab(0);
    setEditingField(f);
    setIsFormOpen(true);
  };

  const currentTabTriggerFields = fields.filter((other) => other.id !== editingField?.id && !other.is_archived);
  const otherTabTriggerFields = allTabFields.filter(
    (other) => other.tab_id !== tabId && other.id !== editingField?.id && !other.is_archived,
  );
  const allTriggerFields = [...currentTabTriggerFields, ...otherTabTriggerFields];

  const getTriggerOptions = (parentField?: CrmTabFieldConfig): CrmTabFieldOption[] => {
    if (!parentField) return [];
    if (parentField.field_type === 'boolean') {
      return [
        { label: 'Yes', value: 'Yes' },
        { label: 'No', value: 'No' },
      ];
    }
    if (parentField.field_type === 'toggle') {
      return [
        { label: 'ON', value: 'ON' },
        { label: 'OFF', value: 'OFF' },
      ];
    }
    if (parentField.field_type === 'dropdown') {
      const base = parentField.options || [];
      const text = `${parentField.name || ''} ${parentField.label || ''}`.toLowerCase();
      if (base.length === 0 && (text.includes('financier') || text.includes('finance company'))) {
        return financeCompanies.map((fc) => ({ label: fc.name, value: fc.name }));
      }
      return base;
    }
    return [];
  };

  const handleAddConditionalRule = () => {
    const defaultTrigger = currentTabTriggerFields[0] || allTriggerFields[0];
    setConditionalRules((prev) => [
      ...prev,
      {
        depends_on_field_id: defaultTrigger?.id ?? null,
        depends_on_field_name: defaultTrigger?.name ?? null,
        condition: 'equals',
        value: '',
        values: [],
        action: 'show_and_require',
      },
    ]);
  };

  const handleUpdateConditionalRule = (idx: number, patch: Partial<CrmConditionalRuleItem>) => {
    setConditionalRules((prev) =>
      prev.map((rule, i) => (i === idx ? { ...rule, ...patch } : rule)),
    );
  };

  const handleRemoveConditionalRule = (idx: number) => {
    setConditionalRules((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveField = async () => {
    if (!label.trim()) {
      showToast('Field Label is required', 'error');
      return;
    }

    let dependentRulesPayload: CrmDependentRulesConfig | null = null;
    if (conditionalEnabled && conditionalRules.length > 0) {
      for (let i = 0; i < conditionalRules.length; i += 1) {
        const r = conditionalRules[i];
        if (!r.depends_on_field_id) {
          setActiveTab(4);
          showToast(`Conditional Rule #${i + 1}: Please select a Trigger Field`, 'error');
          return;
        }
        const cond = r.condition || 'equals';
        const needsValue = !['is_filled', 'is_empty'].includes(cond);
        const hasSingleVal = r.value !== undefined && r.value !== null && String(r.value).trim() !== '';
        const hasMultiVals = Array.isArray(r.values) && r.values.length > 0;
        if (needsValue && !hasSingleVal && !hasMultiVals) {
          setActiveTab(4);
          showToast(`Conditional Rule #${i + 1}: Please specify the condition value`, 'error');
          return;
        }
      }

      const normalizedRules: CrmConditionalRuleItem[] = conditionalRules.map((r) => {
        const parent = allTriggerFields.find((tf) => tf.id === r.depends_on_field_id);
        return {
          depends_on_field_id: r.depends_on_field_id ?? null,
          depends_on_field_name: parent?.name || r.depends_on_field_name || null,
          condition: r.condition || 'equals',
          value: r.value ?? null,
          values: r.values ?? [],
          action: r.action || 'show',
        };
      });
      const firstRule = normalizedRules[0];
      dependentRulesPayload = {
        enabled: true,
        depends_on_field_id: firstRule.depends_on_field_id,
        depends_on_field_name: firstRule.depends_on_field_name,
        condition: firstRule.condition,
        value: firstRule.value,
        values: firstRule.values,
        action: firstRule.action,
        rules: normalizedRules,
      };
    }

    const fieldName = name.trim() || label.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_-]/g, '');

    const payload = {
      name: fieldName,
      label,
      field_type: fieldType,
      is_required: isRequired,
      is_visible: isVisible,
      is_readonly: isReadonly,
      is_searchable: true,
      is_filterable: true,
      is_sortable: true,
      display_order: editingField ? editingField.display_order : fields.length,
      placeholder: placeholder || undefined,
      help_text: helpText || undefined,
      default_value: defaultValue || undefined,
      options: fieldType === 'dropdown' ? options : undefined,
      file_config: fieldType === 'file' ? {
        allowed_extensions: allowedExtensions.split(',').map((s) => s.trim()),
        max_size_mb: Number(maxSizeMb),
      } : undefined,
      field_permissions: rolePermissions,
      stage_rules: stageRules,
      dependent_rules: dependentRulesPayload,
    };

    try {
      if (editingField) {
        await updateField({ tabId, fieldId: editingField.id, body: payload }).unwrap();
        showToast(`Field '${label}' updated successfully`, 'success');
      } else {
        await createField({ tabId, body: payload }).unwrap();
        showToast(`Field '${label}' created successfully`, 'success');
      }
      setIsFormOpen(false);
      resetForm();
    } catch (err: any) {
      showToast(err?.data?.detail || 'Failed to save field', 'error');
    }
  };

  const handleDelete = async (fieldId: number, fieldLabel: string) => {
    if (window.confirm(`Are you sure you want to archive field '${fieldLabel}'? Existing data will be preserved safely.`)) {
      try {
        await deleteField({ tabId, fieldId }).unwrap();
        showToast(`Field '${fieldLabel}' archived`, 'success');
      } catch (err: any) {
        showToast('Failed to archive field', 'error');
      }
    }
  };

  const handleMove = async (index: number, direction: 'up' | 'down') => {
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= fields.length) return;

    const newFields = [...fields];
    const [moved] = newFields.splice(index, 1);
    newFields.splice(targetIdx, 0, moved);

    const reorderedIds = newFields.map((f) => f.id);
    try {
      await reorderFields({ tabId, fieldIds: reorderedIds }).unwrap();
    } catch (err) {
      showToast('Failed to reorder fields', 'error');
    }
  };

  const addOption = () => {
    if (!newOptLabel.trim()) return;
    const val = newOptLabel.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_-]/g, '');
    setOptions((prev) => [...prev, { label: newOptLabel.trim(), value: val }]);
    setNewOptLabel('');
  };

  const removeOption = (idx: number) => {
    setOptions((prev) => prev.filter((_, i) => i !== idx));
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="lg">
      <DialogTitle sx={{ fontWeight: 800, color: '#023020', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Settings2 size={22} color="#16C47F" />
          <span>Dynamic Field Builder: {tabName}</span>
        </Box>
        {!isFormOpen && (
          <Button variant="contained" startIcon={<Plus size={16} />} onClick={handleOpenAdd}>
            Add Custom Field
          </Button>
        )}
      </DialogTitle>

      <DialogContent dividers sx={{ minHeight: 480 }}>
        {!isFormOpen ? (
          <div>
            {isLoading ? (
              <Typography sx={{ p: 4, textAlign: 'center', color: '#7A8B80' }}>Loading fields...</Typography>
            ) : fields.length === 0 ? (
              <Paper sx={{ p: 6, textAlign: 'center', background: '#F8FAF8', border: '1px dashed #C9E0C6', borderRadius: 3 }}>
                <Layers size={36} color="#16C47F" style={{ margin: '0 auto 12px' }} />
                <Typography variant="h6" sx={{ fontWeight: 700, color: '#16231B' }}>No Custom Fields Configured</Typography>
                <Typography variant="body2" sx={{ color: '#7A8B80', mt: 0.5, mb: 2 }}>
                  Click "Add Custom Field" to create dynamic form controls, dropdowns, and file upload fields for this tab.
                </Typography>
                <Button variant="contained" startIcon={<Plus size={16} />} onClick={handleOpenAdd}>
                  Add Custom Field
                </Button>
              </Paper>
            ) : (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                {fields.map((f, idx) => {
                  const IconComp = FIELD_TYPES.find((t) => t.key === f.field_type)?.icon || FileText;
                  return (
                    <Paper
                      key={f.id}
                      sx={{
                        p: 2,
                        display: 'flex',
                        alignItems: 'center',
                        justify: 'space-between',
                        border: '1px solid #E4EBE1',
                        borderRadius: '10px',
                        '&:hover': { borderColor: '#16C47F', boxShadow: '0 2px 8px rgba(0,0,0,0.04)' },
                      }}
                    >
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                        <Box sx={{ p: 1.2, background: '#EAF6E8', borderRadius: 2, color: '#16C47F', display: 'flex' }}>
                          <IconComp size={20} />
                        </Box>
                        <div>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 700, fontSize: 14, color: '#16231B' }}>{f.label}</span>
                            <Chip label={f.field_type.toUpperCase()} size="small" sx={{ height: 18, fontSize: 11, fontWeight: 700 }} />
                            {f.is_required && <Chip label="Required" color="error" size="small" sx={{ height: 18, fontSize: 11 }} />}
                            {normalizeDependentRules(f.dependent_rules).enabled && (
                              <Chip
                                icon={<GitBranch size={11} />}
                                label="Conditional"
                                size="small"
                                sx={{
                                  height: 18,
                                  fontSize: 11,
                                  fontWeight: 700,
                                  background: '#EAF6E8',
                                  color: '#04552B',
                                }}
                              />
                            )}
                          </Box>
                          <span style={{ fontSize: 13.5, color: '#7A8B80' }}>Key: <code>{f.name}</code></span>
                        </div>
                      </Box>

                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <IconButton size="small" disabled={idx === 0} onClick={() => handleMove(idx, 'up')}>
                          <ArrowUp size={16} />
                        </IconButton>
                        <IconButton size="small" disabled={idx === fields.length - 1} onClick={() => handleMove(idx, 'down')}>
                          <ArrowDown size={16} />
                        </IconButton>
                        <IconButton size="small" color="primary" onClick={() => handleEdit(f)}>
                          <Edit2 size={16} />
                        </IconButton>
                        <IconButton size="small" color="error" onClick={() => handleDelete(f.id, f.label)}>
                          <Trash2 size={16} />
                        </IconButton>
                      </Box>
                    </Paper>
                  );
                })}
              </Box>
            )}
          </div>
        ) : (
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: 3 }}>
            <Box>
              <Box sx={{ borderBottom: 1, borderColor: '#E4EBE1', mb: 2 }}>
                <Tabs value={activeTab} onChange={(_, v) => setActiveTab(v)} variant="scrollable" scrollButtons="auto">
                  <Tab label="1. Basic & Type" />
                  <Tab label="2. Dropdown / File Config" />
                  <Tab label="3. Permissions (RBAC)" />
                  <Tab label="4. Stage Rules" />
                  <Tab
                    label={
                      conditionalEnabled && conditionalRules.length > 0
                        ? `5. Conditional Rules (${conditionalRules.length})`
                        : '5. Conditional Rules'
                    }
                  />
                </Tabs>
              </Box>

              {activeTab === 0 && (
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <TextField
                    label="Field Label *"
                    value={label}
                    onChange={(e) => {
                      setLabel(e.target.value);
                      if (!editingField) {
                        setName(e.target.value.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_-]/g, ''));
                      }
                    }}
                    required
                    fullWidth
                    placeholder="e.g. CIBIL Score or Aadhaar Card"
                  />
                  <TextField
                    label="Field Key / Identifier *"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    fullWidth
                    placeholder="e.g. cibil_score"
                    helperText="Unique database key for this custom field"
                  />
                  <FormControl fullWidth>
                    <FormLabel sx={{ fontWeight: 700, mb: 1, color: '#16231B' }}>Select Field Type</FormLabel>
                    <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
                      {FIELD_TYPES.map((t) => {
                        const IconC = t.icon;
                        const isSel = fieldType === t.key;
                        return (
                          <Paper
                            key={t.key}
                            onClick={() => setFieldType(t.key)}
                            sx={{
                              p: 1.5,
                              cursor: 'pointer',
                              border: isSel ? '2px solid #16C47F' : '1px solid #E4EBE1',
                              background: isSel ? '#F4F9F2' : '#FFFFFF',
                              borderRadius: 2,
                              display: 'flex',
                              gap: 1.2,
                              alignItems: 'flex-start',
                            }}
                          >
                            <IconC size={20} color={isSel ? '#16C47F' : '#7A8B80'} />
                            <div>
                              <div style={{ fontWeight: 700, fontSize: 14, color: '#16231B' }}>{t.label}</div>
                              <div style={{ fontSize: 12.5, color: '#7A8B80' }}>{t.desc}</div>
                            </div>
                          </Paper>
                        );
                      })}
                    </Box>
                  </FormControl>

                  <div style={{ display: 'flex', gap: 16 }}>
                    <FormControlLabel control={<Switch checked={isRequired} onChange={(e) => setIsRequired(e.target.checked)} />} label="Required" />
                    <FormControlLabel control={<Switch checked={isVisible} onChange={(e) => setIsVisible(e.target.checked)} />} label="Visible" />
                    <FormControlLabel control={<Switch checked={isReadonly} onChange={(e) => setIsReadonly(e.target.checked)} />} label="Read Only" />
                  </div>

                  <TextField label="Placeholder" value={placeholder} onChange={(e) => setPlaceholder(e.target.value)} fullWidth />
                  <TextField label="Help Text / Description" value={helpText} onChange={(e) => setHelpText(e.target.value)} fullWidth multiline rows={2} />
                </Box>
              )}

              {activeTab === 1 && (
                <Box>
                  {fieldType === 'dropdown' ? (
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <FormLabel sx={{ fontWeight: 700, color: '#16231B' }}>Configure Dropdown Select Options</FormLabel>
                      <Box sx={{ display: 'flex', gap: 1 }}>
                        <TextField size="small" label="Add Option Label" value={newOptLabel} onChange={(e) => setNewOptLabel(e.target.value)} fullWidth />
                        <Button variant="contained" startIcon={<Plus size={16} />} onClick={addOption}>
                          Add
                        </Button>
                      </Box>
                      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, mt: 1 }}>
                        {options.map((opt, i) => (
                          <Paper key={i} sx={{ p: 1.2, display: 'flex', justifyContent: 'space-between', alignItems: 'center', border: '1px solid #E4EBE1' }}>
                            <span style={{ fontSize: 14, fontWeight: 600 }}>{opt.label} (<code>{opt.value}</code>)</span>
                            <IconButton size="small" color="error" onClick={() => removeOption(i)}>
                              <Trash2 size={16} />
                            </IconButton>
                          </Paper>
                        ))}
                      </Box>
                    </Box>
                  ) : fieldType === 'file' ? (
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <FormLabel sx={{ fontWeight: 700, color: '#16231B' }}>Configure File Upload Settings</FormLabel>
                      <TextField
                        label="Allowed File Extensions"
                        value={allowedExtensions}
                        onChange={(e) => setAllowedExtensions(e.target.value)}
                        fullWidth
                        helperText="Comma separated list e.g. .pdf,.png,.jpg,.jpeg,.doc"
                      />
                      <TextField
                        label="Maximum File Size (MB)"
                        type="number"
                        value={maxSizeMb}
                        onChange={(e) => setMaxSizeMb(Number(e.target.value))}
                        fullWidth
                      />
                    </Box>
                  ) : (
                    <Typography sx={{ color: '#7A8B80', p: 3, textAlign: 'center' }}>
                      No special option configuration required for <b>{fieldType.toUpperCase()}</b> fields.
                    </Typography>
                  )}
                </Box>
              )}

              {activeTab === 2 && (
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <FormLabel sx={{ fontWeight: 700, color: '#16231B' }}>Role-Based Access Control (RBAC)</FormLabel>
                  {ROLES.map((r) => {
                    const perm = rolePermissions[r.key] || { view: true, edit: true };
                    return (
                      <Paper key={r.key} sx={{ p: 1.5, display: 'flex', justifyContent: 'space-between', alignItems: 'center', border: '1px solid #E4EBE1' }}>
                        <span style={{ fontSize: 14, fontWeight: 700 }}>{r.label}</span>
                        <Box sx={{ display: 'flex', gap: 2 }}>
                          <FormControlLabel
                            control={
                              <Checkbox
                                checked={perm.view}
                                onChange={(e) => setRolePermissions({ ...rolePermissions, [r.key]: { ...perm, view: e.target.checked } })}
                              />
                            }
                            label="Can View"
                          />
                          <FormControlLabel
                            control={
                              <Checkbox
                                checked={perm.edit}
                                onChange={(e) => setRolePermissions({ ...rolePermissions, [r.key]: { ...perm, edit: e.target.checked } })}
                              />
                            }
                            label="Can Edit"
                          />
                        </Box>
                      </Paper>
                    );
                  })}
                </Box>
              )}

              {activeTab === 4 && (
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
                    <div>
                      <FormLabel sx={{ fontWeight: 700, color: '#16231B', display: 'block' }}>
                        Conditional Visibility &amp; Mandatory Rules
                      </FormLabel>
                      <Typography variant="caption" sx={{ color: '#7A8B80' }}>
                        Optionally show, hide, or require this field based on another field&apos;s selected value (e.g., show Rejection Reason &amp; make it mandatory when Finance Status = Rejected).
                      </Typography>
                    </div>
                    <FormControlLabel
                      control={
                        <Switch
                          checked={conditionalEnabled}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setConditionalEnabled(checked);
                            if (checked && conditionalRules.length === 0) {
                              handleAddConditionalRule();
                            }
                          }}
                        />
                      }
                      label={conditionalEnabled ? 'Enabled' : 'Disabled'}
                    />
                  </Box>

                  {!conditionalEnabled ? (
                    <Paper sx={{ p: 3, textAlign: 'center', background: '#F8FAF8', border: '1px dashed #C9E0C6', borderRadius: 2 }}>
                      <GitBranch size={28} color="#7A8B80" style={{ margin: '0 auto 8px' }} />
                      <Typography variant="body2" sx={{ fontWeight: 600, color: '#44584C' }}>
                        Conditional Rules are OFF (Normal Flow)
                      </Typography>
                      <Typography variant="caption" sx={{ color: '#7A8B80', display: 'block', mt: 0.5 }}>
                        Turn ON above to configure rules like &ldquo;If Finance Status is Rejected &rarr; Show &amp; Make Mandatory&rdquo;.
                      </Typography>
                    </Paper>
                  ) : allTriggerFields.length === 0 ? (
                    <Paper sx={{ p: 3, textAlign: 'center', background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 2 }}>
                      <Typography variant="body2" sx={{ fontWeight: 600, color: '#92400E' }}>
                        Create a parent field first (such as a dropdown or Yes/No field) before adding conditional rules.
                      </Typography>
                    </Paper>
                  ) : (
                    <>
                      {conditionalRules.map((rule, idx) => {
                        const parentField = allTriggerFields.find((tf) => tf.id === rule.depends_on_field_id);
                        const triggerOptions = getTriggerOptions(parentField);
                        const cond = rule.condition || 'equals';
                        const needsValue = !['is_filled', 'is_empty'].includes(cond);
                        const isMultiCond = cond === 'in' || cond === 'not_in';
                        const action = rule.action || 'show_and_require';
                        const actionLabels: Record<string, string> = {
                          show: 'Show Field',
                          show_and_require: 'Show & Make Mandatory',
                          require: 'Make Mandatory Only',
                          hide: 'Hide Field',
                        };
                        const condLabels: Record<string, string> = {
                          equals: 'equals',
                          not_equals: 'does not equal',
                          in: 'is any of',
                          not_in: 'is none of',
                          is_filled: 'is filled / uploaded',
                          is_empty: 'is empty',
                          greater_than: 'is greater than',
                          less_than: 'is less than',
                        };
                        const valSummary = isMultiCond
                          ? (rule.values || [])
                              .map((v) => triggerOptions.find((o) => o.value === v)?.label || v)
                              .join(', ')
                          : triggerOptions.find((o) => o.value === rule.value)?.label || rule.value || '';

                        return (
                          <Paper
                            key={idx}
                            sx={{ p: 2, border: '1px solid #C9E0C6', borderRadius: '10px', background: '#FAFDF9', display: 'flex', flexDirection: 'column', gap: 1.5 }}
                          >
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <Typography variant="caption" sx={{ fontWeight: 800, color: '#04552B' }}>
                                CONDITION RULE #{idx + 1}
                              </Typography>
                              <IconButton size="small" color="error" onClick={() => handleRemoveConditionalRule(idx)}>
                                <Trash2 size={15} />
                              </IconButton>
                            </Box>

                            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.5 }}>
                              <FormControl size="small" fullWidth>
                                <FormLabel sx={{ fontSize: 12.5, fontWeight: 700, mb: 0.5 }}>If Field (Trigger)</FormLabel>
                                <Select
                                  value={rule.depends_on_field_id || ''}
                                  onChange={(e) => {
                                    const nextId = Number(e.target.value) || null;
                                    const nextParent = allTriggerFields.find((tf) => tf.id === nextId);
                                    handleUpdateConditionalRule(idx, {
                                      depends_on_field_id: nextId,
                                      depends_on_field_name: nextParent?.name || null,
                                      value: '',
                                      values: [],
                                    });
                                  }}
                                >
                                  {currentTabTriggerFields.length > 0 && (
                                    <ListSubheader>Current Tab ({tabName})</ListSubheader>
                                  )}
                                  {currentTabTriggerFields.map((tf) => (
                                    <MenuItem key={tf.id} value={tf.id}>
                                      {tf.label} ({tf.field_type})
                                    </MenuItem>
                                  ))}
                                  {otherTabTriggerFields.length > 0 && (
                                    <ListSubheader>Other CRM Tabs</ListSubheader>
                                  )}
                                  {otherTabTriggerFields.map((tf) => (
                                    <MenuItem key={tf.id} value={tf.id}>
                                      [{tf.tab_name || `Tab ${tf.tab_id}`}] {tf.label} ({tf.field_type})
                                    </MenuItem>
                                  ))}
                                </Select>
                              </FormControl>

                              <FormControl size="small" fullWidth>
                                <FormLabel sx={{ fontSize: 12.5, fontWeight: 700, mb: 0.5 }}>Condition</FormLabel>
                                <Select
                                  value={cond}
                                  onChange={(e) =>
                                    handleUpdateConditionalRule(idx, {
                                      condition: e.target.value as CrmConditionalCondition,
                                    })
                                  }
                                >
                                  <MenuItem value="equals">Equals</MenuItem>
                                  <MenuItem value="not_equals">Does Not Equal</MenuItem>
                                  <MenuItem value="in">Is Any Of (Multi)</MenuItem>
                                  <MenuItem value="not_in">Is None Of (Multi)</MenuItem>
                                  <MenuItem value="is_filled">Is Filled / Uploaded</MenuItem>
                                  <MenuItem value="is_empty">Is Empty</MenuItem>
                                  <MenuItem value="greater_than">Greater Than (&gt;)</MenuItem>
                                  <MenuItem value="less_than">Less Than (&lt;)</MenuItem>
                                </Select>
                              </FormControl>
                            </Box>

                            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: needsValue ? '1fr 1fr' : '1fr' }, gap: 1.5 }}>
                              {needsValue && (
                                <FormControl size="small" fullWidth>
                                  <FormLabel sx={{ fontSize: 12.5, fontWeight: 700, mb: 0.5 }}>
                                    Target Value{isMultiCond ? 's' : ''}
                                  </FormLabel>
                                  {triggerOptions.length > 0 && isMultiCond ? (
                                    <Select
                                      multiple
                                      value={rule.values || []}
                                      onChange={(e) =>
                                        handleUpdateConditionalRule(idx, {
                                          values:
                                            typeof e.target.value === 'string'
                                              ? e.target.value.split(',')
                                              : (e.target.value as string[]),
                                        })
                                      }
                                      renderValue={(selected) =>
                                        (selected as string[])
                                          .map((v) => triggerOptions.find((o) => o.value === v)?.label || v)
                                          .join(', ')
                                      }
                                    >
                                      {triggerOptions.map((opt) => (
                                        <MenuItem key={opt.value} value={opt.value}>
                                          <Checkbox size="small" checked={(rule.values || []).includes(opt.value)} />
                                          {opt.label}
                                        </MenuItem>
                                      ))}
                                    </Select>
                                  ) : triggerOptions.length > 0 ? (
                                    <Select
                                      value={rule.value || ''}
                                      displayEmpty
                                      onChange={(e) =>
                                        handleUpdateConditionalRule(idx, { value: String(e.target.value) })
                                      }
                                    >
                                      <MenuItem value="" disabled>
                                        Select {parentField?.label || 'option'}
                                      </MenuItem>
                                      {triggerOptions.map((opt) => (
                                        <MenuItem key={opt.value} value={opt.value}>
                                          {opt.label}
                                        </MenuItem>
                                      ))}
                                    </Select>
                                  ) : isMultiCond ? (
                                    <TextField
                                      size="small"
                                      placeholder="Comma-separated values (e.g. val1, val2)"
                                      value={(rule.values || []).join(', ')}
                                      onChange={(e) =>
                                        handleUpdateConditionalRule(idx, {
                                          values: e.target.value
                                            .split(',')
                                            .map((s) => s.trim())
                                            .filter(Boolean),
                                        })
                                      }
                                    />
                                  ) : (
                                    <TextField
                                      size="small"
                                      type={
                                        parentField?.field_type === 'numeric'
                                          ? 'number'
                                          : parentField?.field_type === 'date'
                                          ? 'date'
                                          : 'text'
                                      }
                                      placeholder="Enter expected value..."
                                      value={rule.value || ''}
                                      onChange={(e) =>
                                        handleUpdateConditionalRule(idx, { value: e.target.value })
                                      }
                                    />
                                  )}
                                </FormControl>
                              )}

                              <FormControl size="small" fullWidth>
                                <FormLabel sx={{ fontSize: 12.5, fontWeight: 700, mb: 0.5 }}>
                                  Then Behavior on &ldquo;{label || 'This Field'}&rdquo;
                                </FormLabel>
                                <Select
                                  value={action}
                                  onChange={(e) =>
                                    handleUpdateConditionalRule(idx, {
                                      action: e.target.value as CrmConditionalAction,
                                    })
                                  }
                                >
                                  <MenuItem value="show_and_require">Show Field &amp; Make Mandatory (*)</MenuItem>
                                  <MenuItem value="show">Show Field (Visible when matched)</MenuItem>
                                  <MenuItem value="require">Make Mandatory Only (*)</MenuItem>
                                  <MenuItem value="hide">Hide Field</MenuItem>
                                </Select>
                              </FormControl>
                            </Box>

                            <Divider />
                            <Typography variant="caption" sx={{ color: '#04552B', fontWeight: 600 }}>
                              Rule Summary: When <b>{parentField?.label || '...'}</b> {condLabels[cond] || cond}{' '}
                              {needsValue ? <b>{valSummary || '...'}</b> : null} &rarr;{' '}
                              <b>{actionLabels[action] || action}</b>
                            </Typography>
                          </Paper>
                        );
                      })}

                      <Button
                        variant="outlined"
                        size="small"
                        startIcon={<Plus size={15} />}
                        onClick={handleAddConditionalRule}
                        sx={{ alignSelf: 'flex-start', textTransform: 'none', fontWeight: 700 }}
                      >
                        Add Another Condition
                      </Button>
                    </>
                  )}
                </Box>
              )}

              {activeTab === 3 && (
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <FormLabel sx={{ fontWeight: 700, color: '#16231B' }}>Stage-Based Dynamic Field Rules</FormLabel>
                  <Typography variant="caption" sx={{ color: '#7A8B80' }}>
                    Configure whether this field is required or hidden during specific pipeline stages.
                  </Typography>
                  {stages.map((st) => {
                    const rule = stageRules[st.key] || { visible: true, required: isRequired, readonly: isReadonly };
                    return (
                      <Paper key={st.id} sx={{ p: 1.5, display: 'flex', justifyContent: 'space-between', alignItems: 'center', border: '1px solid #E4EBE1' }}>
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 700, color: '#16231B' }}>{st.label}</div>
                          <div style={{ fontSize: 12.5, color: '#7A8B80' }}>Key: {st.key}</div>
                        </div>
                        <Box sx={{ display: 'flex', gap: 1 }}>
                          <FormControlLabel
                            control={
                              <Checkbox
                                checked={rule.visible}
                                onChange={(e) => setStageRules({ ...stageRules, [st.key]: { ...rule, visible: e.target.checked } })}
                              />
                            }
                            label="Visible"
                          />
                          <FormControlLabel
                            control={
                              <Checkbox
                                checked={rule.required}
                                onChange={(e) => setStageRules({ ...stageRules, [st.key]: { ...rule, required: e.target.checked } })}
                              />
                            }
                            label="Required"
                          />
                        </Box>
                      </Paper>
                    );
                  })}
                </Box>
              )}

              {activeTab === 4 && (
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
                    <div>
                      <FormLabel sx={{ fontWeight: 700, color: '#16231B', display: 'block' }}>
                        Conditional Visibility &amp; Mandatory Rules
                      </FormLabel>
                      <Typography variant="caption" sx={{ color: '#7A8B80' }}>
                        Optionally show, hide, or require this field based on another field&apos;s selected value (e.g., show Rejection Reason &amp; make it mandatory when Finance Status = Rejected).
                      </Typography>
                    </div>
                    <FormControlLabel
                      control={
                        <Switch
                          checked={conditionalEnabled}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setConditionalEnabled(checked);
                            if (checked && conditionalRules.length === 0) {
                              handleAddConditionalRule();
                            }
                          }}
                        />
                      }
                      label={conditionalEnabled ? 'Enabled' : 'Disabled'}
                    />
                  </Box>

                  {!conditionalEnabled ? (
                    <Paper sx={{ p: 3, textAlign: 'center', background: '#F8FAF8', border: '1px dashed #C9E0C6', borderRadius: 2 }}>
                      <GitBranch size={28} color="#7A8B80" style={{ margin: '0 auto 8px' }} />
                      <Typography variant="body2" sx={{ fontWeight: 600, color: '#44584C' }}>
                        Conditional Rules are OFF (Normal Flow)
                      </Typography>
                      <Typography variant="caption" sx={{ color: '#7A8B80', display: 'block', mt: 0.5 }}>
                        Turn ON above to configure rules like &ldquo;If Finance Status is Rejected &rarr; Show &amp; Make Mandatory&rdquo;.
                      </Typography>
                    </Paper>
                  ) : allTriggerFields.length === 0 ? (
                    <Paper sx={{ p: 3, textAlign: 'center', background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 2 }}>
                      <Typography variant="body2" sx={{ fontWeight: 600, color: '#92400E' }}>
                        Create a parent field first (such as a dropdown or Yes/No field) before adding conditional rules.
                      </Typography>
                    </Paper>
                  ) : (
                    <>
                      {conditionalRules.map((rule, idx) => {
                        const parentField = allTriggerFields.find((tf) => tf.id === rule.depends_on_field_id);
                        const triggerOptions = getTriggerOptions(parentField);
                        const cond = rule.condition || 'equals';
                        const needsValue = !['is_filled', 'is_empty'].includes(cond);
                        const isMultiCond = cond === 'in' || cond === 'not_in';
                        const action = rule.action || 'show_and_require';
                        const actionLabels: Record<string, string> = {
                          show: 'Show Field',
                          show_and_require: 'Show & Make Mandatory',
                          require: 'Make Mandatory Only',
                          hide: 'Hide Field',
                        };
                        const condLabels: Record<string, string> = {
                          equals: 'equals',
                          not_equals: 'does not equal',
                          in: 'is any of',
                          not_in: 'is none of',
                          is_filled: 'is filled / uploaded',
                          is_empty: 'is empty',
                          greater_than: 'is greater than',
                          less_than: 'is less than',
                        };
                        const valSummary = isMultiCond
                          ? (rule.values || [])
                              .map((v) => triggerOptions.find((o) => o.value === v)?.label || v)
                              .join(', ')
                          : triggerOptions.find((o) => o.value === rule.value)?.label || rule.value || '';

                        return (
                          <Paper
                            key={idx}
                            sx={{ p: 2, border: '1px solid #C9E0C6', borderRadius: '10px', background: '#FAFDF9', display: 'flex', flexDirection: 'column', gap: 1.5 }}
                          >
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <Typography variant="caption" sx={{ fontWeight: 800, color: '#04552B' }}>
                                CONDITION RULE #{idx + 1}
                              </Typography>
                              <IconButton size="small" color="error" onClick={() => handleRemoveConditionalRule(idx)}>
                                <Trash2 size={15} />
                              </IconButton>
                            </Box>

                            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.5 }}>
                              <FormControl size="small" fullWidth>
                                <FormLabel sx={{ fontSize: 12.5, fontWeight: 700, mb: 0.5 }}>If Field (Trigger)</FormLabel>
                                <Select
                                  value={rule.depends_on_field_id || ''}
                                  onChange={(e) => {
                                    const nextId = Number(e.target.value) || null;
                                    const nextParent = allTriggerFields.find((tf) => tf.id === nextId);
                                    handleUpdateConditionalRule(idx, {
                                      depends_on_field_id: nextId,
                                      depends_on_field_name: nextParent?.name || null,
                                      value: '',
                                      values: [],
                                    });
                                  }}
                                >
                                  {currentTabTriggerFields.length > 0 && (
                                    <ListSubheader>Current Tab ({tabName})</ListSubheader>
                                  )}
                                  {currentTabTriggerFields.map((tf) => (
                                    <MenuItem key={tf.id} value={tf.id}>
                                      {tf.label} ({tf.field_type})
                                    </MenuItem>
                                  ))}
                                  {otherTabTriggerFields.length > 0 && (
                                    <ListSubheader>Other CRM Tabs</ListSubheader>
                                  )}
                                  {otherTabTriggerFields.map((tf) => (
                                    <MenuItem key={tf.id} value={tf.id}>
                                      [{tf.tab_name || `Tab ${tf.tab_id}`}] {tf.label} ({tf.field_type})
                                    </MenuItem>
                                  ))}
                                </Select>
                              </FormControl>

                              <FormControl size="small" fullWidth>
                                <FormLabel sx={{ fontSize: 12.5, fontWeight: 700, mb: 0.5 }}>Condition</FormLabel>
                                <Select
                                  value={cond}
                                  onChange={(e) =>
                                    handleUpdateConditionalRule(idx, {
                                      condition: e.target.value as CrmConditionalCondition,
                                    })
                                  }
                                >
                                  <MenuItem value="equals">Equals</MenuItem>
                                  <MenuItem value="not_equals">Does Not Equal</MenuItem>
                                  <MenuItem value="in">Is Any Of (Multi)</MenuItem>
                                  <MenuItem value="not_in">Is None Of (Multi)</MenuItem>
                                  <MenuItem value="is_filled">Is Filled / Uploaded</MenuItem>
                                  <MenuItem value="is_empty">Is Empty</MenuItem>
                                  <MenuItem value="greater_than">Greater Than (&gt;)</MenuItem>
                                  <MenuItem value="less_than">Less Than (&lt;)</MenuItem>
                                </Select>
                              </FormControl>
                            </Box>

                            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: needsValue ? '1fr 1fr' : '1fr' }, gap: 1.5 }}>
                              {needsValue && (
                                <FormControl size="small" fullWidth>
                                  <FormLabel sx={{ fontSize: 12.5, fontWeight: 700, mb: 0.5 }}>
                                    Target Value{isMultiCond ? 's' : ''}
                                  </FormLabel>
                                  {triggerOptions.length > 0 && isMultiCond ? (
                                    <Select
                                      multiple
                                      value={rule.values || []}
                                      onChange={(e) =>
                                        handleUpdateConditionalRule(idx, {
                                          values:
                                            typeof e.target.value === 'string'
                                              ? e.target.value.split(',')
                                              : (e.target.value as string[]),
                                        })
                                      }
                                      renderValue={(selected) =>
                                        (selected as string[])
                                          .map((v) => triggerOptions.find((o) => o.value === v)?.label || v)
                                          .join(', ')
                                      }
                                    >
                                      {triggerOptions.map((opt) => (
                                        <MenuItem key={opt.value} value={opt.value}>
                                          <Checkbox size="small" checked={(rule.values || []).includes(opt.value)} />
                                          {opt.label}
                                        </MenuItem>
                                      ))}
                                    </Select>
                                  ) : triggerOptions.length > 0 ? (
                                    <Select
                                      value={rule.value || ''}
                                      displayEmpty
                                      onChange={(e) =>
                                        handleUpdateConditionalRule(idx, { value: String(e.target.value) })
                                      }
                                    >
                                      <MenuItem value="" disabled>
                                        Select {parentField?.label || 'option'}
                                      </MenuItem>
                                      {triggerOptions.map((opt) => (
                                        <MenuItem key={opt.value} value={opt.value}>
                                          {opt.label}
                                        </MenuItem>
                                      ))}
                                    </Select>
                                  ) : isMultiCond ? (
                                    <TextField
                                      size="small"
                                      placeholder="Comma-separated values (e.g. val1, val2)"
                                      value={(rule.values || []).join(', ')}
                                      onChange={(e) =>
                                        handleUpdateConditionalRule(idx, {
                                          values: e.target.value
                                            .split(',')
                                            .map((s) => s.trim())
                                            .filter(Boolean),
                                        })
                                      }
                                    />
                                  ) : (
                                    <TextField
                                      size="small"
                                      type={
                                        parentField?.field_type === 'numeric'
                                          ? 'number'
                                          : parentField?.field_type === 'date'
                                          ? 'date'
                                          : 'text'
                                      }
                                      placeholder="Enter expected value..."
                                      value={rule.value || ''}
                                      onChange={(e) =>
                                        handleUpdateConditionalRule(idx, { value: e.target.value })
                                      }
                                    />
                                  )}
                                </FormControl>
                              )}

                              <FormControl size="small" fullWidth>
                                <FormLabel sx={{ fontSize: 12.5, fontWeight: 700, mb: 0.5 }}>
                                  Then Behavior on &ldquo;{label || 'This Field'}&rdquo;
                                </FormLabel>
                                <Select
                                  value={action}
                                  onChange={(e) =>
                                    handleUpdateConditionalRule(idx, {
                                      action: e.target.value as CrmConditionalAction,
                                    })
                                  }
                                >
                                  <MenuItem value="show_and_require">Show Field &amp; Make Mandatory (*)</MenuItem>
                                  <MenuItem value="show">Show Field (Visible when matched)</MenuItem>
                                  <MenuItem value="require">Make Mandatory Only (*)</MenuItem>
                                  <MenuItem value="hide">Hide Field</MenuItem>
                                </Select>
                              </FormControl>
                            </Box>

                            <Divider />
                            <Typography variant="caption" sx={{ color: '#04552B', fontWeight: 600 }}>
                              Rule Summary: When <b>{parentField?.label || '...'}</b> {condLabels[cond] || cond}{' '}
                              {needsValue ? <b>{valSummary || '...'}</b> : null} &rarr;{' '}
                              <b>{actionLabels[action] || action}</b>
                            </Typography>
                          </Paper>
                        );
                      })}

                      <Button
                        variant="outlined"
                        size="small"
                        startIcon={<Plus size={15} />}
                        onClick={handleAddConditionalRule}
                        sx={{ alignSelf: 'flex-start', textTransform: 'none', fontWeight: 700 }}
                      >
                        Add Another Condition
                      </Button>
                    </>
                  )}
                </Box>
              )}
            </Box>

            {/* Live Interactive Preview Pane */}
            <Paper sx={{ p: 2.5, background: '#F8FAF8', border: '1px dashed #C9E0C6', borderRadius: '12px', height: 'fit-content' }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2, color: '#04552B', fontWeight: 800 }}>
                <Eye size={18} /> Live Preview
              </Box>

              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                <FormLabel sx={{ fontWeight: 700, fontSize: 14, color: '#16231B' }}>
                  {label || 'Field Label'} {isRequired && <span style={{ color: 'red' }}>*</span>}
                </FormLabel>

                {fieldType === 'text' && <TextField size="small" placeholder={placeholder || 'Enter text...'} disabled={isReadonly} fullWidth />}
                {fieldType === 'numeric' && <TextField size="small" type="number" placeholder={placeholder || '0'} disabled={isReadonly} fullWidth />}
                {fieldType === 'date' && <TextField size="small" placeholder="dd-mm-yyyy" disabled fullWidth />}
                {fieldType === 'boolean' && (
                  <Box sx={{ display: 'flex', gap: 1 }}>
                    <Button variant="outlined" size="small" color="primary">Yes</Button>
                    <Button variant="outlined" size="small" color="inherit">No</Button>
                  </Box>
                )}
                {fieldType === 'toggle' && <Switch defaultChecked disabled={isReadonly} />}
                {fieldType === 'dropdown' && (
                  <Select size="small" fullWidth defaultValue="">
                    {options.map((o, idx) => (
                      <MenuItem key={idx} value={o.value}>{o.label}</MenuItem>
                    ))}
                  </Select>
                )}
                {fieldType === 'file' && (
                  <Box sx={{ p: 2, border: '1px dashed #16C47F', borderRadius: 2, background: '#FFFFFF', textAlign: 'center' }}>
                    <Upload size={20} color="#16C47F" style={{ margin: '0 auto 4px' }} />
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: '#16231B' }}>Upload {label || 'File'}</div>
                    <div style={{ fontSize: 11.5, color: '#7A8B80' }}>Allowed: {allowedExtensions} (Max {maxSizeMb}MB)</div>
                  </Box>
                )}

                {helpText && <Typography variant="caption" sx={{ color: '#7A8B80' }}>{helpText}</Typography>}
                {conditionalEnabled && conditionalRules.length > 0 && (
                  <Chip
                    icon={<GitBranch size={12} />}
                    label={`Conditional Rules Active (${conditionalRules.length})`}
                    size="small"
                    sx={{
                      alignSelf: 'flex-start',
                      background: '#EAF6E8',
                      color: '#04552B',
                      fontWeight: 700,
                      fontSize: 12.5,
                    }}
                  />
                )}
              </Box>
            </Paper>
          </Box>
        )}
      </DialogContent>

      <DialogActions sx={{ p: 2.5 }}>
        {isFormOpen ? (
          <>
            <Button variant="outlined" onClick={() => setIsFormOpen(false)}>
              Cancel
            </Button>
            <Button variant="contained" onClick={handleSaveField}>
              Save Custom Field
            </Button>
          </>
        ) : (
          <Button variant="outlined" onClick={onClose}>
            Close
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
