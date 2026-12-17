import { useState, useEffect } from 'react';
import {
  Box,
  Button,
  CircularProgress,
  FormControlLabel,
  FormLabel,
  MenuItem,
  Paper,
  Select,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { Save, Upload, FileText, Download, Eye, Camera, FolderArchive } from 'lucide-react';

import { useAllTabFieldsQuery, useFinanceCompaniesQuery, useTabFieldsQuery } from '@/api/mastersApi';
import { useCustomFieldValuesQuery, useSaveCustomFieldValuesMutation } from '@/api/applicationsApi';
import { useToast } from '@/components/ui/ToastHost';
import { useAppSelector } from '@/app/hooks';
import { usePermission } from '@/context/AuthPermissionContext';
import DocumentPreviewDialog, { type PreviewFileMeta } from '@/components/ui/DocumentPreviewDialog';
import { AppDropdown } from '@/components/ui/AppDropdown';
import { evaluateCustomFieldState } from '@/utils/conditionalFieldRules';
import { compressImageFile } from '@/utils/imageCompressor';
import { downloadCustomerDocumentsZip } from '@/utils/documentZipDownload';
import type { CrmTabFieldConfig } from '@/types';

interface Props {
  tabId: number;
  tabCode?: string;
  applicationId: number;
  customerName?: string;
  currentStageKey: string;
  defaultFinancierName?: string | null;
  hideIfEmpty?: boolean;
}

function isFinancierCustomField(f: CrmTabFieldConfig): boolean {
  if (!['dropdown', 'text'].includes((f.field_type || '').toLowerCase())) return false;
  const text = `${f.name || ''} ${f.label || ''}`.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const excluded = ['document', 'remark', 'note', 'status', 'date', 'amount', 'score', 'email', 'phone', 'comment'];
  if (excluded.some((tok) => text.includes(tok))) return false;
  return ['financier', 'finance company', 'finance partner'].some((tok) => text.includes(tok));
}

export default function DynamicFieldEngine({
  tabId,
  tabCode: _tabCode,
  applicationId,
  customerName,
  currentStageKey,
  defaultFinancierName,
  hideIfEmpty = false,
}: Props) {
  const { showToast } = useToast();
  const { isAdmin } = usePermission();
  const user = useAppSelector((state) => state.auth.user);
  const accessToken = useAppSelector((state) => state.auth.token);
  const isFinancierLocked = Boolean(user?.finance_company_id && !isAdmin);

  const { data: fields = [], isLoading: loadingFields } = useTabFieldsQuery(tabId, { skip: !tabId });
  const { data: allTabFields = [] } = useAllTabFieldsQuery();
  const { data: financeCompanies = [] } = useFinanceCompaniesQuery();
  const { data: storedValues = [], isLoading: loadingValues } = useCustomFieldValuesQuery(applicationId, { skip: !applicationId });
  const [saveValues, { isLoading: isSaving }] = useSaveCustomFieldValuesMutation();
  const evaluationFields = allTabFields.length > 0 ? allTabFields : fields;

  const [formState, setFormState] = useState<Record<number, string>>({});
  const [fileMetadataState, setFileMetadataState] = useState<Record<number, any>>({});
  const [previewFile, setPreviewFile] = useState<PreviewFileMeta | null>(null);
  const [isDownloadingZip, setIsDownloadingZip] = useState(false);

  useEffect(() => {
    const vals: Record<number, string> = {};
    const files: Record<number, any> = {};
    if (storedValues && storedValues.length > 0) {
      storedValues.forEach((item) => {
        if (item.value !== null && item.value !== undefined) {
          vals[item.field_id] = item.value;
        }
        if (item.file_metadata) {
          files[item.field_id] = item.file_metadata;
        }
      });
    }
    if (defaultFinancierName && fields.length > 0) {
      const defNorm = defaultFinancierName.trim().toLowerCase();
      for (const f of fields) {
        if (isFinancierCustomField(f) && !vals[f.id]) {
          const matchedOpt = (f.options || []).find(
            (o) =>
              o.label.trim().toLowerCase() === defNorm ||
              String(o.value).trim().toLowerCase() === defNorm,
          );
          vals[f.id] = matchedOpt ? matchedOpt.value : defaultFinancierName;
        }
      }
    }
    setFormState(vals);
    setFileMetadataState(files);
  }, [storedValues, fields, defaultFinancierName]);

  const handleTextChange = (fieldId: number, val: string) => {
    setFormState((prev) => ({ ...prev, [fieldId]: val }));
  };

  const handleFileUploadSimulated = async (field: CrmTabFieldConfig, file: File | null) => {
    if (!file) return;

    try {
      showToast(`Processing & optimizing ${file.name}…`, 'info');
      const { dataUrl, size } = await compressImageFile(file);

      const meta = {
        file_name: file.name,
        file_path: dataUrl,
        file_size: size,
        mime_type: file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
      };

      setFileMetadataState((prev) => ({ ...prev, [field.id]: meta }));
      setFormState((prev) => ({ ...prev, [field.id]: file.name }));
      showToast(`Uploaded ${file.name}`, 'success');
    } catch (err) {
      showToast('Failed to process uploaded file', 'error');
    }
  };

  const handleRemoveFile = (fieldId: number) => {
    setFileMetadataState((prev) => {
      const copy = { ...prev };
      delete copy[fieldId];
      return copy;
    });
    setFormState((prev) => {
      const copy = { ...prev };
      delete copy[fieldId];
      return copy;
    });
  };

  const userRole = user?.role || 'ADMIN';

  const getFieldState = (f: CrmTabFieldConfig) =>
    evaluateCustomFieldState(f, {
      formState,
      storedValues,
      fileMetadataState,
      currentStageKey,
      userRole,
      isFinancierLocked: isFinancierCustomField(f) && isFinancierLocked,
      allFields: evaluationFields,
    });

  const handleSave = async () => {
    const conditionallyHiddenIds = new Set<number>();

    for (const f of fields) {
      const state = getFieldState(f);
      if (state.conditionallyHidden) {
        conditionallyHiddenIds.add(f.id);
      }
      if (state.visible && state.required) {
        const hasValue =
          f.field_type === 'file'
            ? Boolean(fileMetadataState[f.id])
            : Boolean(formState[f.id] && formState[f.id].trim() !== '');
        if (!hasValue) {
          showToast(`Field '${f.label}' is mandatory`, 'error');
          return;
        }
      }
    }

    // Clear values of fields hidden by conditional rules when saving
    const payload = fields.map((f) => {
      if (conditionallyHiddenIds.has(f.id)) {
        return { field_id: f.id, value: null, file_metadata: null };
      }
      return {
        field_id: f.id,
        value: formState[f.id] ?? null,
        file_metadata: fileMetadataState[f.id] ?? null,
      };
    });

    try {
      await saveValues({ appId: applicationId, body: payload }).unwrap();
      if (conditionallyHiddenIds.size > 0) {
        setFormState((prev) => {
          const next = { ...prev };
          conditionallyHiddenIds.forEach((fid) => delete next[fid]);
          return next;
        });
        setFileMetadataState((prev) => {
          const next = { ...prev };
          conditionallyHiddenIds.forEach((fid) => delete next[fid]);
          return next;
        });
      }
      showToast('Custom field values saved successfully', 'success');
    } catch (err: any) {
      const detail = err?.data?.detail;
      showToast(typeof detail === 'string' ? detail : 'Failed to save field values', 'error');
    }
  };

  if (loadingFields || loadingValues) {
    return <Typography sx={{ p: 3, textAlign: 'center', color: '#7A8B80' }}>Loading dynamic fields...</Typography>;
  }

  // Filter fields based on role, stage visibility, and dynamic conditional rules
  const visibleFields = fields.filter((f) => getFieldState(f).visible);

  if (visibleFields.length === 0) {
    if (hideIfEmpty) return null;
    const hasConditionallyHidden = fields.some((f) => !f.is_archived && getFieldState(f).conditionallyHidden);
    return (
      <Paper sx={{ p: 4, textAlign: 'center', background: '#F8FAF8', border: '1px dashed #C9E0C6', borderRadius: 3 }}>
        <Typography variant="h6" sx={{ fontWeight: 700, color: '#16231B' }}>
          {hasConditionallyHidden
            ? 'No conditional fields apply for the current selection'
            : 'No custom fields configured for this tab stage'}
        </Typography>
        <Typography variant="body2" sx={{ color: '#7A8B80', mt: 0.5 }}>
          {hasConditionallyHidden
            ? 'Fields on this tab will appear automatically when their trigger condition matches.'
            : (
              <>
                Admin can configure custom fields and stage rules in <b>Configuration &gt; Module Tabs &gt; Configure Fields</b>.
              </>
            )}
        </Typography>
      </Paper>
    );
  }

  const hasFileFields = fields.some((f) => !f.is_archived && f.field_type === 'file');
  const totalUploadedDocs = (() => {
    const fileFieldIds = new Set<number>(
      storedValues.filter((v) => Boolean(v.file_metadata)).map((v) => v.field_id),
    );
    fields.forEach((f) => {
      if (fileMetadataState[f.id]) fileFieldIds.add(f.id);
      else if (f.field_type === 'file') fileFieldIds.delete(f.id);
    });
    return fileFieldIds.size;
  })();

  const handleDownloadAllZip = async () => {
    setIsDownloadingZip(true);
    try {
      const hasDirtyFiles = fields.some((f) => {
        const oldMeta = storedValues.find((v) => v.field_id === f.id)?.file_metadata ?? null;
        const curMeta = fileMetadataState[f.id] ?? null;
        return JSON.stringify(oldMeta) !== JSON.stringify(curMeta);
      });
      if (hasDirtyFiles) {
        const hasMissingRequired = fields.some((f) => {
          const state = getFieldState(f);
          if (!state.visible || !state.required) return false;
          return f.field_type === 'file'
            ? !fileMetadataState[f.id]
            : !formState[f.id] || formState[f.id].trim() === '';
        });
        if (!hasMissingRequired) {
          const payload = fields.map((f) => {
            const state = getFieldState(f);
            if (state.conditionallyHidden) {
              return { field_id: f.id, value: null, file_metadata: null };
            }
            return {
              field_id: f.id,
              value: formState[f.id] ?? null,
              file_metadata: fileMetadataState[f.id] ?? null,
            };
          });
          await saveValues({ appId: applicationId, body: payload }).unwrap();
        }
      }
      const downloadedName = await downloadCustomerDocumentsZip({
        appId: applicationId,
        customerName,
        accessToken,
      });
      showToast(`Downloaded ${downloadedName}`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to download documents ZIP', 'error');
    } finally {
      setIsDownloadingZip(false);
    }
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
      {(hasFileFields || totalUploadedDocs > 0) && (
        <Paper
          elevation={0}
          sx={{
            px: 2,
            py: 1.25,
            border: '1px solid #C9E0C6',
            borderRadius: '10px',
            background: '#F4FAF4',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 1.5,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <FolderArchive size={18} color="#16C47F" />
            <Typography variant="body2" sx={{ fontWeight: 700, color: '#023020' }}>
              Uploaded Documents ({totalUploadedDocs})
            </Typography>
          </Box>
          <Tooltip
            title={
              totalUploadedDocs > 0
                ? `Download all uploaded documents as "${(customerName || 'Customer').trim()}.zip"`
                : 'Upload documents first to download as ZIP'
            }
          >
            <span>
              <Button
                variant="contained"
                size="small"
                color="primary"
                startIcon={
                  isDownloadingZip ? (
                    <CircularProgress size={14} color="inherit" />
                  ) : (
                    <Download size={16} />
                  )
                }
                onClick={handleDownloadAllZip}
                disabled={isDownloadingZip || isSaving || totalUploadedDocs === 0}
                sx={{
                  textTransform: 'none',
                  fontWeight: 700,
                  borderRadius: '8px',
                  boxShadow: 'none',
                }}
              >
                {isDownloadingZip ? 'Preparing ZIP...' : 'Download All Docs (ZIP)'}
              </Button>
            </span>
          </Tooltip>
        </Paper>
      )}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' }, gap: 2 }}>
        {visibleFields.map((f) => {
          const fieldState = getFieldState(f);
          const isReq = fieldState.required;
          const isFinancierField = isFinancierCustomField(f);
          const isReadonly = fieldState.readonly;
          const val = formState[f.id] ?? f.default_value ?? '';
          const fileMeta = fileMetadataState[f.id];
          const dropdownOptions = (() => {
            const base = (f.options || []).map((o) => ({ value: o.value, label: o.label }));
            if (!isFinancierField || financeCompanies.length === 0) return base;
            const seenLabels = new Set(base.map((o) => o.label.trim().toLowerCase()));
            const seenValues = new Set(base.map((o) => String(o.value).trim().toLowerCase()));
            const merged = [...base];
            for (const fc of financeCompanies) {
              const nameNorm = fc.name.trim().toLowerCase();
              if (!seenLabels.has(nameNorm) && !seenValues.has(nameNorm)) {
                merged.push({ value: fc.name, label: fc.name });
                seenLabels.add(nameNorm);
              }
            }
            return merged;
          })();

          return (
            <Paper key={f.id} sx={{ p: 2, border: '1px solid #E4EBE1', borderRadius: '10px', background: '#FFFFFF', minWidth: 0, overflow: 'hidden' }}>
              <FormLabel sx={{ fontWeight: 700, fontSize: 13, color: '#16231B', display: 'block', mb: 1 }}>
                {f.label} {isReq && <span style={{ color: 'red' }}>*</span>}
              </FormLabel>

              {f.field_type === 'text' && (
                <TextField
                  size="small"
                  fullWidth
                  value={val}
                  placeholder={f.placeholder || `Enter ${f.label}`}
                  disabled={isReadonly}
                  onChange={(e) => handleTextChange(f.id, e.target.value)}
                />
              )}

              {f.field_type === 'numeric' && (
                <TextField
                  size="small"
                  type="number"
                  fullWidth
                  value={val}
                  placeholder={f.placeholder || '0'}
                  disabled={isReadonly}
                  onChange={(e) => handleTextChange(f.id, e.target.value)}
                />
              )}

              {f.field_type === 'date' && (
                <TextField
                  size="small"
                  type="date"
                  fullWidth
                  value={val}
                  disabled={isReadonly}
                  onChange={(e) => handleTextChange(f.id, e.target.value)}
                  InputLabelProps={{ shrink: true }}
                />
              )}

              {f.field_type === 'boolean' && (
                <Box sx={{ display: 'flex', gap: 1 }}>
                  <Button
                    variant={val === 'Yes' ? 'contained' : 'outlined'}
                    color="primary"
                    size="small"
                    disabled={isReadonly}
                    onClick={() => handleTextChange(f.id, 'Yes')}
                  >
                    Yes
                  </Button>
                  <Button
                    variant={val === 'No' ? 'contained' : 'outlined'}
                    color="inherit"
                    size="small"
                    disabled={isReadonly}
                    onClick={() => handleTextChange(f.id, 'No')}
                  >
                    No
                  </Button>
                </Box>
              )}

              {f.field_type === 'toggle' && (
                <FormControlLabel
                  control={
                    <Switch
                      checked={val === 'true' || val === 'ON'}
                      disabled={isReadonly}
                      onChange={(e) => handleTextChange(f.id, e.target.checked ? 'ON' : 'OFF')}
                    />
                  }
                  label={val === 'true' || val === 'ON' ? 'ON' : 'OFF'}
                />
              )}

              {f.field_type === 'dropdown' && (
                <AppDropdown
                  fullWidth
                  value={val}
                  disabled={isReadonly}
                  placeholder="Select option"
                  options={dropdownOptions}
                  onChange={(newVal) => handleTextChange(f.id, String(newVal))}
                />
              )}

              {f.field_type === 'file' && (
                <Box sx={{ minWidth: 0 }}>
                  {fileMeta ? (
                    <Paper sx={{ p: 1.5, border: '1px solid #C9E0C6', background: '#F8FAF8', borderRadius: 2, minWidth: 0, overflow: 'hidden' }}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1.5 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0, flex: '1 1 180px', overflow: 'hidden' }}>
                          <FileText size={18} color="#16C47F" style={{ flexShrink: 0 }} />
                          <div style={{ minWidth: 0, overflow: 'hidden' }}>
                            <div style={{ fontSize: 12.5, fontWeight: 700, color: '#16231B', wordBreak: 'break-all' }}>{fileMeta.file_name}</div>
                            <div style={{ fontSize: 10.5, color: '#7A8B80' }}>
                              {(fileMeta.file_size / 1024).toFixed(1)} KB
                            </div>
                          </div>
                        </Box>
                        <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
                          <Button
                            size="small"
                            variant="contained"
                            color="primary"
                            startIcon={<Eye size={14} />}
                            onClick={() =>
                              setPreviewFile({
                                file_name: fileMeta.file_name,
                                file_path: fileMeta.file_path,
                                file_size: fileMeta.file_size,
                                mime_type: fileMeta.mime_type,
                                field_label: f.label,
                              })
                            }
                            sx={{ textTransform: 'none', fontSize: 11.5, fontWeight: 700 }}
                          >
                            Preview
                          </Button>
                          <Button
                            size="small"
                            variant="text"
                            startIcon={<Download size={14} />}
                            href={fileMeta.file_path}
                            target="_blank"
                            download={fileMeta.file_name}
                            sx={{ textTransform: 'none', fontSize: 11.5 }}
                          >
                            Download
                          </Button>
                          <Button size="small" color="error" onClick={() => handleRemoveFile(f.id)} sx={{ textTransform: 'none', fontSize: 11.5 }}>
                            Delete
                          </Button>
                        </Box>
                      </Box>
                    </Paper>
                  ) : (
                    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                      <Button
                        variant="contained"
                        color="primary"
                        component="label"
                        startIcon={<Camera size={16} />}
                        disabled={isReadonly}
                        sx={{ textTransform: 'none', fontSize: 12.5, fontWeight: 700 }}
                      >
                        Take Photo (Camera)
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          hidden
                          onChange={(e) => {
                            const file = e.target.files?.[0] || null;
                            handleFileUploadSimulated(f, file);
                          }}
                        />
                      </Button>
                      <Button
                        variant="outlined"
                        component="label"
                        startIcon={<Upload size={16} />}
                        disabled={isReadonly}
                        sx={{ textTransform: 'none', fontSize: 12.5 }}
                      >
                        Choose File / PDF
                        <input
                          type="file"
                          accept="image/*,application/pdf,.pdf,.png,.jpg,.jpeg"
                          hidden
                          onChange={(e) => {
                            const file = e.target.files?.[0] || null;
                            handleFileUploadSimulated(f, file);
                          }}
                        />
                      </Button>
                    </Box>
                  )}
                </Box>
              )}

              {f.help_text && (
                <Typography variant="caption" sx={{ color: '#7A8B80', display: 'block', mt: 0.5 }}>
                  {f.help_text}
                </Typography>
              )}
            </Paper>
          );
        })}
      </Box>

      <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 1 }}>
        <Button
          variant="contained"
          startIcon={<Save size={16} />}
          onClick={handleSave}
          disabled={isSaving}
        >
          Save Custom Fields
        </Button>
      </Box>

      {previewFile && (
        <DocumentPreviewDialog
          open={Boolean(previewFile)}
          file={previewFile}
          onClose={() => setPreviewFile(null)}
        />
      )}
    </Box>
  );
}
