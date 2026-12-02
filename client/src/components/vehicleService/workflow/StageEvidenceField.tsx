import React, { useState } from 'react';
import { Box, Button, Chip, CircularProgress, Typography } from '@mui/material';
import { ExternalLink, Upload } from 'lucide-react';
import { useUploadVSWorkflowEvidenceMutation } from '@/api/vsWorkflowApi';
import { useToast } from '@/components/ui/ToastHost';

interface StageEvidenceFieldProps {
  label?: string;
  urls: string[];
  onChange: (nextUrls: string[]) => void;
  disabled?: boolean;
}

export default function StageEvidenceField({
  label = 'Evidence / Attachments',
  urls,
  onChange,
  disabled = false,
}: StageEvidenceFieldProps) {
  const { showToast } = useToast();
  const [uploadEvidence, { isLoading }] = useUploadVSWorkflowEvidenceMutation();
  const [inputKey, setInputKey] = useState(0);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await uploadEvidence(fd).unwrap();
      onChange([...(urls || []), res.url]);
      setInputKey((k) => k + 1);
      showToast('Evidence uploaded.', 'success');
    } catch (err: any) {
      showToast(err?.data?.detail || 'Evidence upload failed.', 'error');
    }
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <Typography variant="caption" fontWeight={700} color="text.secondary">
          {label}
        </Typography>
        <Button
          component="label"
          size="small"
          variant="outlined"
          disabled={disabled || isLoading}
          startIcon={isLoading ? <CircularProgress size={13} /> : <Upload size={13} />}
          sx={{ textTransform: 'none', fontSize: 11.5, py: 0.25 }}
        >
          Upload File
          <input key={inputKey} type="file" hidden onChange={handleFile} />
        </Button>
      </Box>
      {urls && urls.length > 0 && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
          {urls.map((u, idx) => (
            <Chip
              key={`${u}-${idx}`}
              size="small"
              label={u.split('/').pop() || `File ${idx + 1}`}
              icon={<ExternalLink size={12} />}
              onClick={() => window.open(u, '_blank', 'noopener,noreferrer')}
              onDelete={disabled ? undefined : () => onChange(urls.filter((_, i) => i !== idx))}
              sx={{ maxWidth: 220 }}
            />
          ))}
        </Box>
      )}
    </Box>
  );
}
