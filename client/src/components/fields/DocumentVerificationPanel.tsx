import { useState } from 'react';
import {
  Box,
  Chip,
  IconButton,
  Paper,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  CheckCircle2,
  Eye,
  FileText,
  ShieldCheck,
} from 'lucide-react';

import {
  useVerificationDocumentsQuery,
  useToggleVerifyDocumentMutation,
} from '@/api/applicationsApi';
import DocumentPreviewDialog, { type PreviewFileMeta } from '@/components/ui/DocumentPreviewDialog';
import { useToast } from '@/components/ui/ToastHost';
import { formatDate } from '@/utils/format';
import type { VerificationDocument } from '@/types';

interface Props {
  applicationId: number;
}

function MiniScoreGauge({ score }: { score: number }) {
  const color = score >= 80 ? '#16C47F' : score >= 50 ? '#D97706' : '#DC2626';
  const label = score >= 80 ? 'Excellent' : score >= 50 ? 'Moderate' : 'Low';

  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
      <svg width="40" height="24" viewBox="0 0 40 24" style={{ overflow: 'visible', flexShrink: 0 }}>
        <path
          d="M 4 20 A 16 16 0 0 1 36 20"
          fill="none"
          stroke="#E4EBE1"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path
          d="M 4 20 A 16 16 0 0 1 36 20"
          fill="none"
          stroke={color}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray="50.2"
          strokeDashoffset={50.2 - (50.2 * Math.min(score, 100)) / 100}
        />
      </svg>
      <Box sx={{ whiteSpace: 'nowrap' }}>
        <div style={{ fontSize: 12, fontWeight: 800, color, lineHeight: 1 }}>{score}/100</div>
        <div style={{ fontSize: 9, fontWeight: 700, color: '#7A8B80', marginTop: 1 }}>{label}</div>
      </Box>
    </Box>
  );
}

export default function DocumentVerificationPanel({ applicationId }: Props) {
  const { showToast } = useToast();
  const { data: documents = [], isLoading, refetch } = useVerificationDocumentsQuery(applicationId, {
    skip: !applicationId,
  });
  const [toggleVerify, { isLoading: isToggling }] = useToggleVerifyDocumentMutation();

  const [previewFile, setPreviewFile] = useState<PreviewFileMeta | null>(null);

  const handleToggle = async (doc: VerificationDocument, targetVerified: boolean) => {
    try {
      await toggleVerify({
        appId: applicationId,
        valId: doc.id,
        isVerified: targetVerified,
      }).unwrap();

      showToast(
        targetVerified
          ? `Document '${doc.field_label}' marked as VERIFIED`
          : `Document '${doc.field_label}' set to PENDING VERIFICATION`,
        targetVerified ? 'success' : 'info'
      );
      refetch();
    } catch (err: any) {
      showToast('Failed to update verification status', 'error');
    }
  };

  if (isLoading) {
    return <Typography sx={{ p: 4, textAlign: 'center', color: '#7A8B80' }}>Loading verification documents...</Typography>;
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {/* Verification Document List */}
      {documents.length === 0 ? (
        <Paper sx={{ p: 3, textAlign: 'center', background: '#F8FAF8', border: '1px dashed #C9E0C6', borderRadius: 3 }}>
          <ShieldCheck size={32} color="#16C47F" style={{ margin: '0 auto 8px' }} />
          <Typography variant="body2" sx={{ fontWeight: 600, color: '#7A8B80' }}>
            No documents uploaded yet.
          </Typography>
        </Paper>
      ) : (
        <TableContainer component={Paper} className="scroll-touch" sx={{ border: '1px solid #E4EBE1', borderRadius: '12px', overflowX: 'auto' }}>
          <Table size="small">
            <TableHead sx={{ background: '#F8FAF8' }}>
              <TableRow>
                <TableCell sx={{ fontWeight: 700, fontSize: 12, color: '#44584C' }}>Document Name</TableCell>
                <TableCell sx={{ fontWeight: 700, fontSize: 12, color: '#44584C' }}>Type</TableCell>
                <TableCell sx={{ fontWeight: 700, fontSize: 12, color: '#44584C' }}>Quality Score</TableCell>
                <TableCell sx={{ fontWeight: 700, fontSize: 12, color: '#44584C' }}>Status</TableCell>
                <TableCell align="center" sx={{ fontWeight: 700, fontSize: 12, color: '#44584C' }}>Verified</TableCell>
                <TableCell align="right" sx={{ fontWeight: 700, fontSize: 12, color: '#44584C' }}>Action</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {documents.map((doc) => {
                const score = doc.quality_score ?? 85;
                const ext = doc.file_name.split('.').pop()?.toUpperCase() || 'DOC';

                return (
                  <TableRow key={doc.id} sx={{ '&:hover': { background: '#FAFDF9' } }}>
                    <TableCell sx={{ maxWidth: 220 }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, minWidth: 0 }}>
                        <FileText size={18} color="#16C47F" style={{ flexShrink: 0 }} />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 12.5, fontWeight: 700, color: '#16231B' }}>{doc.field_label}</div>
                          <div style={{ fontSize: 10.5, color: '#7A8B80', wordBreak: 'break-all' }}>
                            {doc.file_name} {doc.file_size ? `• ${(doc.file_size / 1024).toFixed(1)} KB` : ''}
                          </div>
                        </div>
                      </Box>
                    </TableCell>

                    <TableCell>
                      <Chip label={ext} size="small" sx={{ fontWeight: 700, fontSize: 9.5, height: 18 }} />
                    </TableCell>

                    <TableCell>
                      <MiniScoreGauge score={score} />
                    </TableCell>

                    <TableCell>
                      {doc.is_verified ? (
                        <Box>
                          <Chip
                            icon={<CheckCircle2 size={12} />}
                            label="Verified"
                            color="success"
                            size="small"
                            sx={{ fontWeight: 700, fontSize: 10.5, height: 20 }}
                          />
                          {doc.verified_by_name && (
                            <div style={{ fontSize: 9.5, color: '#7A8B80', marginTop: 2 }}>
                              By {doc.verified_by_name} {doc.verified_at ? `on ${formatDate(doc.verified_at)}` : ''}
                            </div>
                          )}
                        </Box>
                      ) : (
                        <Chip
                          label="Pending Verification"
                          color="warning"
                          size="small"
                          sx={{ fontWeight: 700, fontSize: 10.5, height: 20 }}
                        />
                      )}
                    </TableCell>

                    <TableCell align="center">
                      <Tooltip title="Toggle to verify document after review">
                        <Switch
                          checked={doc.is_verified}
                          disabled={isToggling}
                          onChange={(e) => handleToggle(doc, e.target.checked)}
                          color="success"
                          size="small"
                        />
                      </Tooltip>
                    </TableCell>

                    <TableCell align="right">
                      <Tooltip title="Preview Document">
                        <IconButton
                          size="small"
                          color="primary"
                          onClick={() =>
                            setPreviewFile({
                              file_name: doc.file_name,
                              file_path: doc.file_path,
                              file_size: doc.file_size,
                              mime_type: doc.mime_type,
                              field_label: doc.field_label,
                            })
                          }
                          sx={{
                            border: '1px solid #C9E0C6',
                            borderRadius: '8px',
                            p: 0.7,
                            color: '#16C47F',
                            '&:hover': { background: '#EAF6E8', borderColor: '#16C47F' },
                          }}
                        >
                          <Eye size={15} />
                        </IconButton>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}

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
