import React, { useState } from 'react';
import {
  Box,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
  Chip,
  Avatar,
  AvatarGroup,
  IconButton,
  Checkbox,
  LinearProgress,
  Tooltip,
  Select,
  MenuItem,
  TextField,
  FormControl,
  ListItemText,
  useTheme,
} from '@mui/material';
import {
  ChevronRight,
  ChevronDown,
  Clock,
  Briefcase,
  AlertCircle,
  Plus,
  Trash2,
  Lock,
  Link2,
} from 'lucide-react';
import { TaskItem, useUpdateTaskMutation, useGetStatusDefinitionsQuery } from '@/api/projectsApi';
import { useUsersQuery } from '@/api/mastersApi';
import { useToast } from '@/components/ui/ToastHost';
import { useTableSort } from '@/hooks/useTableSort';
import ErpSortHeaderCell from '@/components/ui/ErpSortHeaderCell';
import { time24To12, time12To24, getTaskIdBadgeStyle, formatDate, formatStandardDateTime } from '@/utils/format';
import StandardDateInput from '@/components/common/StandardDateInput';
import DurationInlineCell from '@/components/projects/DurationInlineCell';

const DEP_TYPE_COLORS: Record<string, { bg: string; color: string }> = {
  FS: { bg: '#D1FAE5', color: '#065F46' },
  SS: { bg: '#DBEAFE', color: '#1E40AF' },
  FF: { bg: '#EDE9FE', color: '#5B21B6' },
  SF: { bg: '#FEF3C7', color: '#92400E' },
};

interface TaskListViewProps {
  tasks: TaskItem[];
  selectedTaskIds: number[];
  onToggleSelectTask: (id: number) => void;
  onSelectAllTasks: (ids: number[]) => void;
  onOpenTaskDetail: (task: TaskItem) => void;
  onOpenTaskDetailWithDep?: (task: TaskItem, dep: any) => void;
  onDeleteTask: (id: number) => void;
}

export default function TaskListView({
  tasks,
  selectedTaskIds,
  onToggleSelectTask,
  onSelectAllTasks,
  onOpenTaskDetail,
  onOpenTaskDetailWithDep,
  onDeleteTask,
}: TaskListViewProps) {
  const [expandedTaskIds, setExpandedTaskIds] = useState<Record<number, boolean>>({});
  const [updateTask] = useUpdateTaskMutation();
  const { data: users = [] } = useUsersQuery();
  const { data: statusDefs = [] } = useGetStatusDefinitionsQuery();
  const { showToast } = useToast();
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  const tTokens = {
    cardBg: isDark ? '#181D22' : '#FFFFFF',
    subtleBg: isDark ? '#13171B' : '#F5F7F5',
    subtleHover: isDark ? '#1C232B' : '#EDF2ED',
    hoverBg: isDark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(32, 48, 32, 0.035)',
    stickyMainBg: isDark ? '#181D22' : '#FFFFFF',
    stickyNestedBg: isDark ? '#13171B' : '#F5F7F5',
    stickyHoverMain: isDark ? '#1F262E' : '#F5F7F5',
    stickyHoverNested: isDark ? '#192027' : '#EEF2EE',
    inputBgHover: isDark ? 'rgba(255, 255, 255, 0.05)' : '#EDF2ED',
    inputBgFocus: isDark ? '#1D232A' : '#FFFFFF',
    inputBorderFocus: isDark ? '#16C47F' : '#203020',
    primaryColor: isDark ? '#16C47F' : '#203020',
    primaryBtn: '#203020',
    primaryBtnHover: '#2A402A',
    borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(32, 48, 32, 0.1)',
  };

  const defaultStatuses = [
    { id: 1, name: 'To Do', color: '#64748B' },
    { id: 2, name: 'In Progress', color: '#2563EB' },
    { id: 3, name: 'In Review', color: '#D97706' },
    { id: 4, name: 'Done', color: '#16A34A' },
    { id: 5, name: 'Blocked', color: '#DC2626' },
  ];
  const activeStatuses = statusDefs.length > 0 ? statusDefs : defaultStatuses;

  const getTaskDurationDisplay = (t: TaskItem): number => {
    if (t.duration_working_days && t.duration_working_days > 0) {
      return t.duration_working_days;
    }
    if (t.start_date && t.due_date) {
      const s = new Date(t.start_date.split('T')[0]);
      const d = new Date(t.due_date.split('T')[0]);
      if (!isNaN(s.getTime()) && !isNaN(d.getTime()) && d >= s) {
        let count = 0;
        const cur = new Date(s);
        while (cur <= d) {
          const day = cur.getDay();
          if (day !== 0 && day !== 6) count++;
          cur.setDate(cur.getDate() + 1);
        }
        return count || 1;
      }
    }
    return t.duration_working_days ?? 0;
  };

  const getErrorMessage = (err: any): string => {
    if (typeof err?.data?.detail === 'string') return err.data.detail;
    if (Array.isArray(err?.data?.detail) && err.data.detail.length > 0) {
      return err.data.detail[0]?.msg || err.data.detail[0]?.message || 'Invalid value or date entered';
    }
    if (typeof err?.data?.detail === 'object' && err?.data?.detail !== null) {
      return err.data.detail.message || err.data.detail.detail || 'Invalid value or date entered';
    }
    return err?.data?.message || err?.message || 'Failed to update task';
  };

  const handleCellUpdate = async (taskId: number, field: string, value: any) => {
    try {
      await updateTask({ id: taskId, body: { [field]: value } }).unwrap();
      showToast('Task updated', 'success');
    } catch (err: any) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const toggleExpand = (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedTaskIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const safeTasks = Array.isArray(tasks) ? tasks : [];

  // Group into root tasks (parent_task_id is null/undefined)
  const rootTasks = safeTasks.filter((t) => t && !t.parent_task_id);

  const { sortState, handleSort, sortData } = useTableSort<TaskItem>({
    getValue: {
      task_title: (t) => t.title,
      start_date: (t) => t.start_date || '',
      due_date: (t) => t.due_date || '',
      status: (t) => t.status_name || '',
      completion_date: (t) => t.completion_date || t.completed_at || '',
      estimated_cost: (t) => t.estimated_cost || 0,
      actual_cost: (t) => t.actual_cost || 0,
    },
  });

  const sortedRootTasks = React.useMemo(() => sortData(rootTasks), [rootTasks, sortData]);

  const allTaskIds = tasks.map((t) => t.id);
  const isAllSelected = allTaskIds.length > 0 && selectedTaskIds.length === allTaskIds.length;

  // Map of subtasks by parent_id for quick and foolproof hierarchy resolution
  const subtasksByParentId = React.useMemo(() => {
    const map: Record<number, Map<number, TaskItem>> = {};
    safeTasks.forEach((t) => {
      if (t.parent_task_id) {
        if (!map[t.parent_task_id]) map[t.parent_task_id] = new Map();
        map[t.parent_task_id].set(t.id, t);
      }
    });
    const res: Record<number, TaskItem[]> = {};
    Object.keys(map).forEach((key) => {
      const pid = Number(key);
      res[pid] = Array.from(map[pid].values());
    });
    return res;
  }, [safeTasks]);

  const getSubtasksForTask = React.useCallback((task: TaskItem): TaskItem[] => {
    const combinedMap = new Map<number, TaskItem>();
    const directNested = task.nested_subtasks || task.subtasks || [];
    directNested.forEach((st) => {
      if (st && st.id) combinedMap.set(st.id, st);
    });
    const fromMap = subtasksByParentId[task.id] || [];
    fromMap.forEach((st) => {
      if (st && st.id) combinedMap.set(st.id, st);
    });
    return Array.from(combinedMap.values());
  }, [subtasksByParentId]);

  const renderTaskRow = (task: TaskItem, depth = 0) => {
    const subtaskList = getSubtasksForTask(task);
    const subtaskCount = task.subtask_count || subtaskList.length;
    const hasChildren = Boolean(task.is_parent || subtaskCount > 0 || subtaskList.length > 0);
    const isExpanded = !!expandedTaskIds[task.id];
    const isSelected = selectedTaskIds.includes(task.id);

    // Effective rolled-up dates and times for parent tasks if not yet saved on parent record
    let effectiveStartDate = task.start_date;
    let effectiveStartTime = task.start_time;
    let effectiveDueDate = task.due_date;
    let effectiveDueTime = task.due_time;

    if (hasChildren && subtaskList.length > 0) {
      if (!effectiveStartDate || !effectiveStartTime) {
        const withStart = [...subtaskList.filter((c) => c.start_date)];
        if (withStart.length > 0) {
          withStart.sort((a, b) => {
            const dtA = `${(a.start_date || '').split('T')[0]} ${time12To24(a.start_time || '09:00')}`;
            const dtB = `${(b.start_date || '').split('T')[0]} ${time12To24(b.start_time || '09:00')}`;
            return dtA.localeCompare(dtB);
          });
          if (!effectiveStartDate) effectiveStartDate = withStart[0].start_date;
          if (!effectiveStartTime) effectiveStartTime = withStart[0].start_time || '09:00';
        }
      }

      if (!effectiveDueDate || !effectiveDueTime) {
        const withDue = [...subtaskList.filter((c) => c.due_date)];
        if (withDue.length > 0) {
          withDue.sort((a, b) => {
            const dtA = `${(a.due_date || '').split('T')[0]} ${time12To24(a.due_time || '18:00')}`;
            const dtB = `${(b.due_date || '').split('T')[0]} ${time12To24(b.due_time || '18:00')}`;
            return dtB.localeCompare(dtA);
          });
          if (!effectiveDueDate) effectiveDueDate = withDue[0].due_date;
          if (!effectiveDueTime) effectiveDueTime = withDue[0].due_time || '18:00';
        }
      }
    }

    return (
      <React.Fragment key={task.id}>
        <TableRow
          hover
          onClick={() => onOpenTaskDetail(task)}
          sx={{
            cursor: 'pointer',
            bgcolor: isSelected ? 'action.selected' : depth > 0 ? tTokens.subtleBg : 'inherit',
            transition: 'background-color 0.15s ease',
            '&:hover': { bgcolor: depth > 0 ? tTokens.subtleHover : tTokens.hoverBg },
            '&:hover .sticky-cell': { bgcolor: depth > 0 ? tTokens.stickyHoverNested : tTokens.stickyHoverMain },
          }}
        >
          {/* Checkbox (Sticky) */}
          <TableCell
            className="sticky-cell"
            padding="checkbox"
            onClick={(e) => e.stopPropagation()}
            sx={{
              position: 'sticky',
              left: 0,
              zIndex: 1,
              bgcolor: depth > 0 ? tTokens.stickyNestedBg : tTokens.stickyMainBg,
              whiteSpace: 'nowrap',
              transition: 'background-color 0.15s ease',
            }}
          >
            <Checkbox
              size="small"
              checked={isSelected}
              onChange={() => onToggleSelectTask(task.id)}
              sx={{ color: 'text.secondary', '&.Mui-checked': { color: tTokens.primaryColor } }}
            />
          </TableCell>

          {/* 1. Name (Sticky & Inline Editable) */}
          <TableCell
            className="sticky-cell"
            sx={{
              position: 'sticky',
              left: 48,
              zIndex: 1,
              bgcolor: depth > 0 ? tTokens.stickyNestedBg : tTokens.stickyMainBg,
              whiteSpace: 'nowrap',
              borderRight: '1px solid',
              borderColor: 'divider',
              minWidth: 360,
              width: 360,
              transition: 'background-color 0.15s ease',
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, pl: depth * 3, width: '100%' }}>
              {hasChildren ? (
                <Typography
                  component="span"
                  onClick={(e) => toggleExpand(task.id, e)}
                  sx={{
                    cursor: 'pointer',
                    userSelect: 'none',
                    fontWeight: 'bold',
                    fontSize: '0.875rem',
                    color: isExpanded ? tTokens.primaryColor : 'text.secondary',
                    mr: 0.25,
                    display: 'inline-flex',
                    alignItems: 'center',
                    transition: 'color 0.15s ease',
                    '&:hover': { color: tTokens.primaryColor },
                  }}
                  title={isExpanded ? 'Collapse subtasks' : 'Expand subtasks'}
                >
                  {isExpanded ? '▼' : '▶'}
                </Typography>
              ) : (
                <Box sx={{ width: 14 }} />
              )}

              <Chip
                label={task.task_number ? task.task_number.replace(/0+([1-9]\d*)$/, '$1') : `TASK-${task.id}`}
                size="small"
                sx={{
                  height: 20,
                  fontSize: '0.8125rem',
                  ...getTaskIdBadgeStyle(depth),
                }}
              />

              <TextField
                size="small"
                variant="standard"
                defaultValue={task.title}
                onClick={(e) => e.stopPropagation()}
                onBlur={(e) => {
                  const val = e.target.value.trim();
                  if (val && val !== task.title) {
                    handleCellUpdate(task.id, 'title', val);
                  }
                }}
                onKeyDown={(e: any) => {
                  if (e.key === 'Enter') e.target.blur();
                }}
                InputProps={{ disableUnderline: true }}
                sx={{
                  flex: 1,
                  minWidth: 180,
                  '& .MuiInputBase-input': {
                    fontWeight: depth === 0 ? 700 : 500,
                    fontSize: '0.875rem',
                    color: task.is_completed
                      ? 'text.secondary'
                      : depth === 0
                      ? isDark
                        ? '#C4B5FD'
                        : '#6D28D9'
                      : 'text.primary',
                    textDecoration: task.is_completed ? 'line-through' : 'none',
                    px: 0.5,
                    py: 0.25,
                    borderRadius: '4px',
                    transition: 'all 0.15s ease',
                    '&:hover': { bgcolor: tTokens.inputBgHover },
                    '&:focus': { bgcolor: tTokens.inputBgFocus, outline: `1px solid ${tTokens.inputBorderFocus}` },
                  },
                }}
              />

              {task.is_blocked && (
                <Chip
                  label="BLOCKED"
                  size="small"
                  sx={{ height: 18, fontSize: '0.75rem', fontWeight: 800, bgcolor: '#FEE2E2', color: '#DC2626', flexShrink: 0 }}
                />
              )}

              {task.subtask_count !== undefined && task.subtask_count > 0 && (
                <Chip
                  label={`${task.completed_subtask_count || 0}/${task.subtask_count} subtasks`}
                  size="small"
                  sx={{ height: 18, fontSize: '0.75rem', fontWeight: 700, bgcolor: tTokens.subtleBg, color: 'text.secondary', flexShrink: 0 }}
                />
              )}
            </Box>
          </TableCell>

          {/* 2. Dependencies */}
          <TableCell sx={{ whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
            {task.dependencies && task.dependencies.length > 0 ? (
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.4, maxWidth: 180 }}>
                {task.dependencies.slice(0, 2).map((dep) => {
                  const dt = dep.dep_type || 'FS';
                  const colors = DEP_TYPE_COLORS[dt] || DEP_TYPE_COLORS.FS;
                  const num = dep.predecessor_task_number || dep.depends_on_task_number || `TASK-${dep.depends_on_task_id}`;
                  return (
                    <Tooltip
                      key={dep.id}
                      title={`${dep.predecessor_task_title || dep.depends_on_task_title || 'Task'} · ${dt}${dep.lag_days ? ` +${dep.lag_days}d` : ''}${dep.lag_hours ? ` +${dep.lag_hours}h` : ''}`}
                    >
                      <Chip
                        icon={<Link2 size={9} color={colors.color} />}
                        label={`${num.replace(/0+([1-9]\d*)$/, '$1')} (${dt})`}
                        size="small"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onOpenTaskDetailWithDep) {
                            onOpenTaskDetailWithDep(task, dep);
                          } else {
                            onOpenTaskDetail(task);
                          }
                        }}
                        sx={{
                          height: 18,
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          fontFamily: 'monospace',
                          bgcolor: colors.bg,
                          color: colors.color,
                          cursor: 'pointer',
                          '& .MuiChip-icon': { ml: 0.5 },
                        }}
                      />
                    </Tooltip>
                  );
                })}
                {task.dependencies.length > 2 && (
                  <Typography variant="caption" sx={{ fontSize: 11.5, color: 'text.secondary', alignSelf: 'center' }}>
                    +{task.dependencies.length - 2}
                  </Typography>
                )}
              </Box>
            ) : (
              <Typography
                variant="caption"
                onClick={() => onOpenTaskDetail(task)}
                sx={{ color: 'text.disabled', fontSize: 12.5, cursor: 'pointer', '&:hover': { color: tTokens.primaryColor, textDecoration: 'underline' } }}
              >
                —
              </Typography>
            )}
          </TableCell>

          {/* 3. Assigned To (Inline Select) */}
          <TableCell sx={{ whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
            <FormControl size="small" variant="standard">
              <Select
                multiple
                displayEmpty
                value={(task.assignees || []).map((a) => a.user_id)}
                onChange={(e) => {
                  const val = e.target.value as number[];
                  handleCellUpdate(task.id, 'assignee_ids', val);
                }}
                renderValue={(selected) => {
                  const selectedIds = selected as number[];
                  if (selectedIds.length === 0) return <Typography variant="caption" color="textSecondary">Unassigned</Typography>;
                  const matched = users.filter((u) => selectedIds.includes(u.id));
                  return (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexWrap: 'nowrap' }}>
                      {matched.map((u) => (
                        <Chip
                          key={u.id}
                          avatar={
                            <Avatar sx={{ width: 18, height: 18, fontSize: '0.75rem', bgcolor: isDark ? '#2A402A' : '#203020', color: '#fff' }}>
                              {(u.full_name || u.email || '?').charAt(0).toUpperCase()}
                            </Avatar>
                          }
                          label={u.full_name || u.email}
                          size="small"
                          variant="outlined"
                          sx={{ height: 22, fontSize: '0.8125rem', fontWeight: 600 }}
                        />
                      ))}
                    </Box>
                  );
                }}
                disableUnderline
                sx={{
                  fontSize: '0.875rem',
                  '& .MuiSelect-select': { py: 0.25, px: 0.5, borderRadius: '4px', '&:hover': { bgcolor: tTokens.inputBgHover } },
                }}
              >
                {users.map((u) => (
                  <MenuItem key={u.id} value={u.id}>
                    <Checkbox size="small" checked={(task.assignees || []).some((a) => a.user_id === u.id)} />
                    <ListItemText primary={u.full_name || u.email} primaryTypographyProps={{ fontSize: 14 }} />
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </TableCell>

          {/* 4. Start Date & Time */}
          <TableCell sx={{ whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
            <Tooltip title={effectiveStartDate ? (hasChildren ? `Summary Task: Earliest Start ${formatStandardDateTime(effectiveStartDate, effectiveStartTime, '09:00')} calculated from child tasks` : `Start: ${formatStandardDateTime(effectiveStartDate, effectiveStartTime, '09:00')}`) : (hasChildren ? 'Calculated from child tasks' : 'Set start date and time')}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                <StandardDateInput
                  value={effectiveStartDate}
                  disabled={hasChildren}
                  onChange={(val) => {
                    if (hasChildren) return;
                    handleCellUpdate(task.id, 'start_date', val);
                  }}
                />
                <TextField
                  key={`st-${task.id}-${effectiveStartTime}`}
                  type="time"
                  size="small"
                  variant="standard"
                  disabled={hasChildren}
                  defaultValue={time12To24(effectiveStartTime || '')}
                  onBlur={(e) => {
                    if (hasChildren) return;
                    const val = e.target.value ? time24To12(e.target.value) : '';
                    if (val !== (effectiveStartTime || '')) {
                      handleCellUpdate(task.id, 'start_time', val || null);
                    }
                  }}
                  onKeyDown={(e: any) => {
                    if (e.key === 'Enter') e.target.blur();
                  }}
                  InputProps={{ disableUnderline: true }}
                  sx={{
                    '& .MuiInputBase-input': {
                      fontSize: '0.8125rem',
                      color: 'text.secondary',
                      py: 0.25,
                      px: 0.25,
                      borderRadius: '4px',
                      fontFamily: 'monospace',
                      cursor: hasChildren ? 'default' : 'pointer',
                      transition: 'all 0.15s ease',
                      '&:hover': hasChildren ? {} : { bgcolor: tTokens.inputBgHover, color: 'text.primary' },
                      '&:focus': hasChildren ? {} : { bgcolor: tTokens.inputBgFocus, outline: `1px solid ${tTokens.inputBorderFocus}`, color: 'text.primary' },
                    },
                  }}
                />
              </Box>
            </Tooltip>
          </TableCell>

          {/* 5. End Date & Time */}
          <TableCell sx={{ whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
            <Tooltip title={effectiveDueDate ? (hasChildren ? `Summary Task: Latest Due ${formatStandardDateTime(effectiveDueDate, effectiveDueTime, '18:00')} calculated from child tasks` : `Due: ${formatStandardDateTime(effectiveDueDate, effectiveDueTime, '18:00')}`) : (hasChildren ? 'Calculated from child tasks' : 'Set due date and time')}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                <StandardDateInput
                  value={effectiveDueDate}
                  disabled={hasChildren}
                  onChange={(val) => {
                    if (hasChildren) return;
                    handleCellUpdate(task.id, 'due_date', val);
                  }}
                />
                <TextField
                  key={`dt-${task.id}-${effectiveDueTime}`}
                  type="time"
                  size="small"
                  variant="standard"
                  disabled={hasChildren}
                  defaultValue={time12To24(effectiveDueTime || '')}
                  onBlur={(e) => {
                    if (hasChildren) return;
                    const val = e.target.value ? time24To12(e.target.value) : '';
                    if (val !== (effectiveDueTime || '')) {
                      handleCellUpdate(task.id, 'due_time', val || null);
                    }
                  }}
                  onKeyDown={(e: any) => {
                    if (e.key === 'Enter') e.target.blur();
                  }}
                  InputProps={{ disableUnderline: true }}
                  sx={{
                    '& .MuiInputBase-input': {
                      fontSize: '0.8125rem',
                      color: 'text.secondary',
                      py: 0.25,
                      px: 0.25,
                      borderRadius: '4px',
                      fontFamily: 'monospace',
                      cursor: hasChildren ? 'default' : 'pointer',
                      transition: 'all 0.15s ease',
                      '&:hover': hasChildren ? {} : { bgcolor: tTokens.inputBgHover, color: 'text.primary' },
                      '&:focus': hasChildren ? {} : { bgcolor: tTokens.inputBgFocus, outline: `1px solid ${tTokens.inputBorderFocus}`, color: 'text.primary' },
                    },
                  }}
                />
              </Box>
            </Tooltip>
          </TableCell>

          {/* 6. Duration (Inline D - H Edit) */}
          <TableCell sx={{ whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
            <DurationInlineCell task={task} />
          </TableCell>

          {/* 7. Status (Inline Edit Dropdown) */}
          <TableCell sx={{ whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
            <FormControl size="small" variant="standard">
              <Select
                value={task.status_id || 1}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  handleCellUpdate(task.id, 'status_id', val);
                }}
                disableUnderline
                renderValue={(stId) => {
                  const st = activeStatuses.find((s) => s.id === stId);
                  return (
                    <Chip
                      label={st?.name || task.status_name || 'To Do'}
                      size="small"
                      sx={{
                        height: 22,
                        fontSize: '0.8125rem',
                        fontWeight: 700,
                        bgcolor: st?.color || task.status_color || '#64748B',
                        color: '#FFFFFF',
                        cursor: 'pointer',
                      }}
                    />
                  );
                }}
                sx={{
                  '& .MuiSelect-select': { p: 0 },
                }}
              >
                {activeStatuses.map((st) => (
                  <MenuItem key={st.id} value={st.id}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: st.color }} />
                      <Typography variant="body2">{st.name}</Typography>
                    </Box>
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </TableCell>

          {/* 8. Completion Date & Time (Inline Edit) */}
          <TableCell sx={{ whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <StandardDateInput
                value={task.completion_date || task.completed_at}
                onChange={(val) => handleCellUpdate(task.id, 'completion_date', val || null)}
              />
              <TextField
                key={`ct-${task.id}-${task.completion_time}`}
                type="time"
                size="small"
                variant="standard"
                defaultValue={time12To24(task.completion_time || '')}
                onBlur={(e) => {
                  const val = e.target.value ? time24To12(e.target.value) : '';
                  if (val !== (task.completion_time || '')) {
                    handleCellUpdate(task.id, 'completion_time', val || null);
                  }
                }}
                onKeyDown={(e: any) => {
                  if (e.key === 'Enter') e.target.blur();
                }}
                InputProps={{ disableUnderline: true }}
                sx={{
                  width: 70,
                  '& .MuiInputBase-input': {
                    fontSize: '0.8125rem',
                    color: 'text.secondary',
                    py: 0.25,
                    px: 0.25,
                    borderRadius: '4px',
                    fontFamily: 'monospace',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                    '&:hover': { bgcolor: tTokens.inputBgHover, color: 'text.primary' },
                    '&:focus': { bgcolor: tTokens.inputBgFocus, outline: `1px solid ${tTokens.inputBorderFocus}`, color: 'text.primary' },
                  },
                }}
              />
            </Box>
          </TableCell>

          {/* 9. Estimated Cost (Inline Edit) */}
          <TableCell sx={{ whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25 }}>
              <Typography variant="caption" sx={{ fontFamily: 'monospace', color: 'text.secondary' }}>₹</Typography>
              <TextField
                key={`ec-${task.id}-${task.estimated_cost || 0}`}
                type="number"
                size="small"
                variant="standard"
                defaultValue={task.estimated_cost || 0}
                onBlur={(e) => {
                  const val = Number(e.target.value);
                  if (val !== (task.estimated_cost || 0)) {
                    handleCellUpdate(task.id, 'estimated_cost', val);
                  }
                }}
                onKeyDown={(e: any) => {
                  if (e.key === 'Enter') e.target.blur();
                }}
                InputProps={{ disableUnderline: true }}
                sx={{
                  width: 80,
                  '& .MuiInputBase-input': {
                    fontSize: '0.875rem',
                    fontFamily: 'monospace',
                    color: 'text.primary',
                    py: 0.25,
                    px: 0.5,
                    borderRadius: '4px',
                    transition: 'all 0.15s ease',
                    '&:hover': { bgcolor: tTokens.inputBgHover },
                    '&:focus': { bgcolor: tTokens.inputBgFocus, outline: `1px solid ${tTokens.inputBorderFocus}` },
                  },
                  '& input::-webkit-outer-spin-button, & input::-webkit-inner-spin-button': {
                    WebkitAppearance: 'none',
                    margin: 0,
                  },
                  '& input[type=number]': {
                    MozAppearance: 'textfield',
                  },
                }}
              />
            </Box>
          </TableCell>

          {/* 10. Actual Cost (Inline Edit) */}
          <TableCell sx={{ whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25 }}>
              <Typography variant="caption" sx={{ fontFamily: 'monospace', color: 'text.secondary' }}>₹</Typography>
              <TextField
                key={`ac-${task.id}-${task.actual_cost || 0}`}
                type="number"
                size="small"
                variant="standard"
                defaultValue={task.actual_cost || 0}
                onBlur={(e) => {
                  const val = Number(e.target.value);
                  if (val !== (task.actual_cost || 0)) {
                    handleCellUpdate(task.id, 'actual_cost', val);
                  }
                }}
                onKeyDown={(e: any) => {
                  if (e.key === 'Enter') e.target.blur();
                }}
                InputProps={{ disableUnderline: true }}
                sx={{
                  width: 80,
                  '& .MuiInputBase-input': {
                    fontSize: '0.875rem',
                    fontFamily: 'monospace',
                    color: 'text.primary',
                    py: 0.25,
                    px: 0.5,
                    borderRadius: '4px',
                    transition: 'all 0.15s ease',
                    '&:hover': { bgcolor: tTokens.inputBgHover },
                    '&:focus': { bgcolor: tTokens.inputBgFocus, outline: `1px solid ${tTokens.inputBorderFocus}` },
                  },
                  '& input::-webkit-outer-spin-button, & input::-webkit-inner-spin-button': {
                    WebkitAppearance: 'none',
                    margin: 0,
                  },
                  '& input[type=number]': {
                    MozAppearance: 'textfield',
                  },
                }}
              />
            </Box>
          </TableCell>

          {/* Actions */}
          <TableCell align="right" sx={{ whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
            <IconButton size="small" onClick={() => onDeleteTask(task.id)} sx={{ color: '#DC2626' }}>
              <Trash2 size={15} />
            </IconButton>
          </TableCell>
        </TableRow>

        {/* Recursive Subtasks */}
        {hasChildren &&
          isExpanded &&
          subtaskList.map((subtask) => renderTaskRow(subtask, depth + 1))}
      </React.Fragment>
    );
  };

  return (
    <TableContainer
      component={Paper}
      elevation={0}
      sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '12px', bgcolor: 'background.paper', overflowX: 'auto' }}
    >
      <Table size="small" sx={{ minWidth: 1200 }}>
        <TableHead>
          <TableRow sx={{ bgcolor: 'background.default' }}>
            <TableCell
              padding="checkbox"
              sx={{
                position: 'sticky',
                left: 0,
                zIndex: 3,
                bgcolor: 'background.default',
                whiteSpace: 'nowrap',
              }}
            >
              <Checkbox
                size="small"
                checked={isAllSelected}
                onChange={() => onSelectAllTasks(isAllSelected ? [] : allTaskIds)}
                sx={{ color: 'text.secondary', '&.Mui-checked': { color: tTokens.primaryColor } }}
              />
            </TableCell>
            <ErpSortHeaderCell
              variant="mui"
              field="task_title"
              label="NAME"
              sortState={sortState}
              onSort={handleSort}
              sx={{
                position: 'sticky',
                left: 48,
                zIndex: 3,
                bgcolor: 'background.default',
                whiteSpace: 'nowrap',
                borderRight: '1px solid',
                borderColor: 'divider',
                minWidth: 360,
                width: 360,
                py: 1.5,
              }}
            />
            <ErpSortHeaderCell variant="mui" label="DEPENDENCIES" sortable={false} sx={{ whiteSpace: 'nowrap' }} />
            <ErpSortHeaderCell variant="mui" label="ASSIGNED TO" sortable={false} sx={{ whiteSpace: 'nowrap' }} />
            <ErpSortHeaderCell variant="mui" field="start_date" label="START DATE" sortState={sortState} onSort={handleSort} sx={{ whiteSpace: 'nowrap' }} />
            <ErpSortHeaderCell variant="mui" field="due_date" label="END DATE" sortState={sortState} onSort={handleSort} sx={{ whiteSpace: 'nowrap' }} />
            <ErpSortHeaderCell variant="mui" label="DURATION" sortable={false} sx={{ whiteSpace: 'nowrap' }} />
            <ErpSortHeaderCell variant="mui" field="status" label="STATUS" sortState={sortState} onSort={handleSort} sx={{ whiteSpace: 'nowrap' }} />
            <ErpSortHeaderCell variant="mui" field="completion_date" label="COMPLETION DATE" sortState={sortState} onSort={handleSort} sx={{ whiteSpace: 'nowrap' }} />
            <ErpSortHeaderCell variant="mui" field="estimated_cost" label="ESTIMATED COST" sortState={sortState} onSort={handleSort} sx={{ whiteSpace: 'nowrap' }} />
            <ErpSortHeaderCell variant="mui" field="actual_cost" label="ACTUAL COST" sortState={sortState} onSort={handleSort} sx={{ whiteSpace: 'nowrap' }} />
            <ErpSortHeaderCell variant="mui" label="ACTIONS" align="right" sortable={false} sx={{ whiteSpace: 'nowrap' }} />
          </TableRow>
        </TableHead>
        <TableBody>
          {sortedRootTasks.length === 0 ? (
            <TableRow>
              <TableCell colSpan={12} align="center" sx={{ py: 6 }}>
                <Typography variant="body2" color="textSecondary">
                  No tasks found in this view.
                </Typography>
              </TableCell>
            </TableRow>
          ) : (
            sortedRootTasks.map((task) => renderTaskRow(task, 0))
          )}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
