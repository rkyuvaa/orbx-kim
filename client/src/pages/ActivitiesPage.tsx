import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box,
  Button,
  Chip,
  IconButton,
  InputAdornment,
  MenuItem,
  Paper,
  TablePagination,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Search,
  X,
} from 'lucide-react';

import {
  useGlobalPlannedActivitiesQuery,
  useUpdatePlannedActivityMutation,
} from '@/api/applicationsApi';
import { useActivityTypesQuery, useUsersQuery } from '@/api/mastersApi';
import { usePermission } from '@/context/AuthPermissionContext';
import { useToast } from '@/components/ui/ToastHost';
import EmptyState from '@/components/ui/EmptyState';
import { formatDateTime } from '@/utils/format';
import type { GlobalPlannedActivityItem } from '@/types';

type StatusTab = 'PLANNED' | 'COMPLETED';
type BucketType = 'overdue' | 'today' | 'upcoming' | undefined;

export default function ActivitiesPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { can } = usePermission();
  const canEditActivities = can('edit', 'activities');

  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(20);
  const [statusFilter, setStatusFilter] = useState<StatusTab>('PLANNED');
  const [bucket, setBucket] = useState<BucketType>(undefined);
  const [moduleFilter, setModuleFilter] = useState<'ALL' | 'LEAD' | 'OPPORTUNITY'>('ALL');
  const [activityTypeFilter, setActivityTypeFilter] = useState<string>('');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('');
  const [searchInput, setSearchInput] = useState('');

  const { data, isFetching, isError, refetch } = useGlobalPlannedActivitiesQuery({
    page: page + 1,
    page_size: rowsPerPage,
    status: statusFilter,
    bucket: statusFilter === 'PLANNED' ? bucket : undefined,
    module: moduleFilter !== 'ALL' ? moduleFilter : undefined,
    activity_type_name: activityTypeFilter || undefined,
    assigned_to_ids: assigneeFilter || undefined,
    q: searchInput.trim() || undefined,
  });

  const { data: activityTypes = [] } = useActivityTypesQuery();
  const { data: users = [] } = useUsersQuery();
  const [updatePlannedActivity, { isLoading: isUpdating }] = useUpdatePlannedActivityMutation();

  const rows: GlobalPlannedActivityItem[] = data?.items ?? [];
  const counts = data?.counts ?? { planned: 0, overdue: 0, today: 0, upcoming: 0, completed: 0 };
  const total = data?.total ?? 0;

  const isOverdue = (item: GlobalPlannedActivityItem) => {
    if (item.status === 'COMPLETED' || !item.due_date) return false;
    const due = new Date(item.due_date);
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    return due.getTime() < startOfToday.getTime();
  };

  const isDueToday = (item: GlobalPlannedActivityItem) => {
    if (item.status === 'COMPLETED' || !item.due_date) return false;
    const due = new Date(item.due_date);
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const endOfToday = new Date(startOfToday);
    endOfToday.setDate(endOfToday.getDate() + 1);
    return due.getTime() >= startOfToday.getTime() && due.getTime() < endOfToday.getTime();
  };

  const handleMarkDone = async (e: React.MouseEvent, item: GlobalPlannedActivityItem) => {
    e.stopPropagation();
    try {
      await updatePlannedActivity({
        appId: item.application_id,
        actId: item.id,
        body: { status: 'COMPLETED' },
      }).unwrap();
      showToast(`Marked "${item.subject}" as completed`, 'success');
    } catch {
      showToast('Could not update activity status', 'error');
    }
  };

  const openRecord = (item: GlobalPlannedActivityItem) => {
    const prefix = item.module === 'OPPORTUNITY' ? '/opportunities' : '/leads';
    navigate(`${prefix}/${item.application_id}`);
  };

  const summaryPills: Array<{
    key: string;
    label: string;
    count: number;
    active: boolean;
    color: string;
    bg: string;
    border: string;
    onClick: () => void;
  }> = [
    {
      key: 'planned',
      label: 'Scheduled',
      count: counts.planned ?? 0,
      active: statusFilter === 'PLANNED' && !bucket,
      color: '#04552B',
      bg: '#EAF6E8',
      border: '#A7F3D0',
      onClick: () => {
        setStatusFilter('PLANNED');
        setBucket(undefined);
        setPage(0);
      },
    },
    {
      key: 'overdue',
      label: 'Overdue',
      count: counts.overdue ?? 0,
      active: statusFilter === 'PLANNED' && bucket === 'overdue',
      color: '#B91C1C',
      bg: '#FEF2F2',
      border: '#FECACA',
      onClick: () => {
        setStatusFilter('PLANNED');
        setBucket((prev) => (prev === 'overdue' ? undefined : 'overdue'));
        setPage(0);
      },
    },
    {
      key: 'today',
      label: 'Today',
      count: counts.today ?? 0,
      active: statusFilter === 'PLANNED' && bucket === 'today',
      color: '#B45309',
      bg: '#FFFBEB',
      border: '#FDE68A',
      onClick: () => {
        setStatusFilter('PLANNED');
        setBucket((prev) => (prev === 'today' ? undefined : 'today'));
        setPage(0);
      },
    },
    {
      key: 'upcoming',
      label: 'Upcoming',
      count: counts.upcoming ?? 0,
      active: statusFilter === 'PLANNED' && bucket === 'upcoming',
      color: '#1D4ED8',
      bg: '#EFF6FF',
      border: '#BFDBFE',
      onClick: () => {
        setStatusFilter('PLANNED');
        setBucket((prev) => (prev === 'upcoming' ? undefined : 'upcoming'));
        setPage(0);
      },
    },
    {
      key: 'completed',
      label: 'Completed',
      count: counts.completed ?? 0,
      active: statusFilter === 'COMPLETED',
      color: '#475569',
      bg: '#F8FAFC',
      border: '#CBD5E1',
      onClick: () => {
        setStatusFilter('COMPLETED');
        setBucket(undefined);
        setPage(0);
      },
    },
  ];

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {/* Summary Filter Pills */}
      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
        {summaryPills.map((pill) => (
          <Paper
            key={pill.key}
            elevation={0}
            onClick={pill.onClick}
            sx={{
              px: 2.2,
              py: 1.2,
              minWidth: 130,
              cursor: 'pointer',
              borderRadius: '12px',
              background: pill.bg,
              border: pill.active ? `2px solid ${pill.color}` : `1px solid ${pill.border}`,
              transition: 'all 0.15s ease',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: 18, fontWeight: 800, color: pill.color, lineHeight: 1.1 }}>
              {pill.count}
            </div>
            <div
              style={{
                fontSize: 11.5,
                fontWeight: 700,
                color: pill.color,
                textTransform: 'uppercase',
                letterSpacing: 0.5,
                marginTop: 4,
              }}
            >
              {pill.label}
            </div>
          </Paper>
        ))}
      </Box>

      {/* Filter Bar */}
      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center' }}>
        <TextField
          size="small"
          placeholder="Search customer, phone, App ID, or activity subject..."
          value={searchInput}
          onChange={(e) => {
            setSearchInput(e.target.value);
            setPage(0);
          }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <Search size={16} color="#64748B" />
              </InputAdornment>
            ),
            endAdornment: searchInput ? (
              <InputAdornment position="end">
                <IconButton
                  size="small"
                  onClick={() => {
                    setSearchInput('');
                    setPage(0);
                  }}
                >
                  <X size={14} />
                </IconButton>
              </InputAdornment>
            ) : null,
          }}
          sx={{
            bgcolor: '#FFFFFF',
            borderRadius: '8px',
            flex: '1 1 260px',
            maxWidth: 380,
            '& .MuiOutlinedInput-root': { borderRadius: '8px', fontSize: 14, height: 38 },
          }}
        />

        <TextField
          select
          size="small"
          label="Module"
          value={moduleFilter}
          onChange={(e) => {
            setModuleFilter(e.target.value as 'ALL' | 'LEAD' | 'OPPORTUNITY');
            setPage(0);
          }}
          sx={{ minWidth: 165, bgcolor: '#FFFFFF' }}
        >
          <MenuItem value="ALL">All (Leads &amp; Opps)</MenuItem>
          <MenuItem value="LEAD">Leads Only</MenuItem>
          <MenuItem value="OPPORTUNITY">Opportunities Only</MenuItem>
        </TextField>

        <TextField
          select
          size="small"
          label="Activity Type"
          value={activityTypeFilter}
          onChange={(e) => {
            setActivityTypeFilter(e.target.value);
            setPage(0);
          }}
          sx={{ minWidth: 160, bgcolor: '#FFFFFF' }}
        >
          <MenuItem value="">All Types</MenuItem>
          {activityTypes.map((at) => (
            <MenuItem key={at.id} value={at.name}>
              {at.name}
            </MenuItem>
          ))}
        </TextField>

        <TextField
          select
          size="small"
          label="Responsible"
          value={assigneeFilter}
          onChange={(e) => {
            setAssigneeFilter(e.target.value);
            setPage(0);
          }}
          sx={{ minWidth: 170, bgcolor: '#FFFFFF' }}
        >
          <MenuItem value="">All Users</MenuItem>
          {users.map((u) => (
            <MenuItem key={u.id} value={String(u.id)}>
              {u.full_name}
            </MenuItem>
          ))}
        </TextField>
      </Box>

      {/* Activities Table */}
      <Paper sx={{ border: '1px solid #E4EBE1', borderRadius: '14px', overflow: 'hidden' }}>
        <Box
          sx={{
            px: 2.5,
            py: 1.5,
            borderBottom: '1px solid #E4EBE1',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            background: '#FAFDF9',
          }}
        >
          <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#023020' }}>
            {statusFilter === 'COMPLETED' ? 'Completed Activities' : 'Scheduled / Planned Activities'} ({total})
          </Typography>
          <Typography variant="caption" sx={{ color: '#7A8B80' }}>
            Showing only Leads &amp; Opportunities with scheduled activities
          </Typography>
        </Box>

        {isError ? (
          <Box sx={{ p: 4, textAlign: 'center' }}>
            <AlertCircle size={28} color="#DC2626" style={{ margin: '0 auto 8px' }} />
            <Typography variant="body2" color="error" sx={{ mb: 1.5 }}>
              Failed to load scheduled activities
            </Typography>
            <Button size="small" variant="outlined" onClick={() => refetch()}>
              Retry
            </Button>
          </Box>
        ) : !isFetching && rows.length === 0 ? (
          <Box sx={{ p: 4 }}>
            <EmptyState
              title={
                statusFilter === 'COMPLETED'
                  ? 'No completed activities found'
                  : 'No scheduled activities found'
              }
              hint="Open any Lead or Opportunity and click Plan Activity to schedule calls, follow-ups, or meetings."
            />
          </Box>
        ) : (
          <>
            <div className="table-scroll-wrap scroll-touch" style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 14 }}>
                <thead>
                  <tr
                    style={{
                      background: 'var(--primary-lighter, #F4FAF4)',
                      borderBottom: '1px solid #E4EBE1',
                      color: '#64748B',
                      fontSize: 11.5,
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: 0.6,
                    }}
                  >
                    <th style={{ padding: '11px 16px' }}>Type</th>
                    <th style={{ padding: '11px 16px' }}>Subject &amp; Notes</th>
                    <th style={{ padding: '11px 16px' }}>Module</th>
                    <th style={{ padding: '11px 16px' }}>Customer</th>
                    <th style={{ padding: '11px 16px' }}>Stage</th>
                    <th style={{ padding: '11px 16px' }}>Due Date</th>
                    <th style={{ padding: '11px 16px' }}>Responsible</th>
                    <th style={{ padding: '11px 16px' }}>Status</th>
                    <th style={{ padding: '11px 16px', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((item) => {
                    const overdue = isOverdue(item);
                    const dueToday = isDueToday(item);
                    return (
                      <tr
                        key={item.id}
                        onClick={() => openRecord(item)}
                        style={{
                          cursor: 'pointer',
                          borderBottom: '1px solid #E4EBE1',
                          transition: 'background 0.15s ease',
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = '#F8FAF8')}
                        onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                      >
                        <td style={{ padding: '12px 16px', whiteSpace: 'nowrap' }}>
                          <Chip
                            size="small"
                            icon={<Clock size={12} />}
                            label={item.activity_type_name}
                            sx={{
                              fontWeight: 700,
                              fontSize: 12.5,
                              background: '#EAF6E8',
                              color: '#04552B',
                              height: 22,
                            }}
                          />
                        </td>
                        <td style={{ padding: '12px 16px', maxWidth: 280 }}>
                          <div style={{ fontWeight: 700, color: '#16231B', fontSize: 14 }}>
                            {item.subject}
                          </div>
                          {item.notes && (
                            <div
                              style={{
                                fontSize: 12.5,
                                color: '#64748B',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                              title={item.notes}
                            >
                              {item.notes}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '12px 16px', whiteSpace: 'nowrap' }}>
                          <Chip
                            size="small"
                            label={item.module === 'OPPORTUNITY' ? 'Opportunity' : 'Lead'}
                            sx={{
                              fontWeight: 700,
                              fontSize: 11.5,
                              height: 20,
                              background: item.module === 'OPPORTUNITY' ? '#EFF6FF' : '#FEF3C7',
                              color: item.module === 'OPPORTUNITY' ? '#1D4ED8' : '#B45309',
                            }}
                          />
                        </td>
                        <td style={{ padding: '12px 16px' }}>
                          <div style={{ fontWeight: 700, color: '#16231B' }}>{item.customer_name}</div>
                          <div style={{ fontSize: 12.5, color: '#64748B' }}>
                            {item.app_no} • {item.customer_phone}
                          </div>
                        </td>
                        <td style={{ padding: '12px 16px', whiteSpace: 'nowrap' }}>
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '3px 10px',
                              borderRadius: 999,
                              fontSize: 12.5,
                              fontWeight: 700,
                              background: '#F0F4EE',
                              color: '#04552B',
                              border: '1px solid #D8E2D5',
                              textTransform: 'capitalize',
                            }}
                          >
                            {(item.stage_key || item.app_status).replace(/[_-]+/g, ' ')}
                          </span>
                        </td>
                        <td style={{ padding: '12px 16px', whiteSpace: 'nowrap' }}>
                          {item.due_date ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                              <span
                                style={{
                                  fontWeight: 700,
                                  fontSize: 13.5,
                                  color: overdue ? '#DC2626' : dueToday ? '#B45309' : '#16231B',
                                }}
                              >
                                {formatDateTime(item.due_date)}
                              </span>
                              {overdue && (
                                <span style={{ fontSize: 11.5, fontWeight: 800, color: '#DC2626' }}>
                                  OVERDUE
                                </span>
                              )}
                              {dueToday && (
                                <span style={{ fontSize: 11.5, fontWeight: 800, color: '#B45309' }}>
                                  DUE TODAY
                                </span>
                              )}
                            </div>
                          ) : (
                            <span style={{ color: '#94A3B8', fontSize: 13.5 }}>No due date</span>
                          )}
                        </td>
                        <td style={{ padding: '12px 16px', color: '#44584C', fontSize: 13.5 }}>
                          {item.assignee_name || 'Unassigned'}
                        </td>
                        <td style={{ padding: '12px 16px', whiteSpace: 'nowrap' }}>
                          <Chip
                            size="small"
                            label={item.status === 'COMPLETED' ? 'Completed' : 'Planned'}
                            color={item.status === 'COMPLETED' ? 'success' : 'warning'}
                            sx={{ fontWeight: 700, fontSize: 11.5, height: 20 }}
                          />
                        </td>
                        <td
                          style={{ padding: '12px 16px', textAlign: 'right', whiteSpace: 'nowrap' }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
                            {item.status !== 'COMPLETED' && canEditActivities && (
                              <Tooltip title="Mark Completed">
                                <Button
                                  size="small"
                                  variant="outlined"
                                  color="success"
                                  disabled={isUpdating}
                                  startIcon={<CheckCircle2 size={14} />}
                                  onClick={(e) => handleMarkDone(e, item)}
                                  sx={{
                                    textTransform: 'none',
                                    fontSize: 12.5,
                                    fontWeight: 700,
                                    borderRadius: '8px',
                                    py: 0.3,
                                  }}
                                >
                                  Done
                                </Button>
                              </Tooltip>
                            )}
                            <Tooltip title={`Open ${item.module === 'OPPORTUNITY' ? 'Opportunity' : 'Lead'}`}>
                              <IconButton
                                size="small"
                                onClick={() => openRecord(item)}
                                sx={{
                                  border: '1px solid #C9E0C6',
                                  borderRadius: '8px',
                                  color: '#04552B',
                                }}
                              >
                                <ExternalLink size={14} />
                              </IconButton>
                            </Tooltip>
                          </Box>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <TablePagination
              component="div"
              count={total}
              page={page}
              onPageChange={(_e, newPage) => setPage(newPage)}
              rowsPerPage={rowsPerPage}
              onRowsPerPageChange={(e) => {
                setRowsPerPage(parseInt(e.target.value, 10));
                setPage(0);
              }}
              rowsPerPageOptions={[10, 20, 50]}
            />
          </>
        )}
      </Paper>
    </Box>
  );
}
