import React, { useRef } from 'react';
import { Box, Typography, TextField, InputAdornment, useTheme } from '@mui/material';
import { Calendar } from 'lucide-react';
import { formatDate, formatDateTime } from '@/utils/format';

export interface StandardDateInputProps {
  value?: string | null;
  onChange: (val: string) => void;
  label?: string;
  placeholder?: string;
  variant?: 'inline' | 'standard' | 'outlined';
  size?: 'small' | 'medium';
  fullWidth?: boolean;
  required?: boolean;
  disabled?: boolean;
  showTime?: boolean;
  min?: string;
  max?: string;
  startAdornment?: React.ReactNode;
  InputLabelProps?: any;
  inputProps?: any;
  sx?: any;
}

export const StandardDateInput: React.FC<StandardDateInputProps> = ({
  value,
  onChange,
  label,
  placeholder,
  variant,
  size = 'small',
  fullWidth = false,
  required = false,
  disabled = false,
  showTime = false,
  min,
  max,
  startAdornment,
  InputLabelProps,
  inputProps,
  sx,
}) => {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const inputRef = useRef<HTMLInputElement>(null);

  const raw = value ? String(value).trim() : '';
  const cleanIsoDate = showTime
    ? raw
      ? raw.replace(' ', 'T').slice(0, 16)
      : ''
    : raw
      ? raw.split('T')[0].split(' ')[0]
      : '';
  const displayFormatted = cleanIsoDate
    ? showTime
      ? formatDateTime(cleanIsoDate)
      : formatDate(cleanIsoDate)
    : '';
  const effectivePlaceholder = placeholder || (showTime ? 'dd-mm-yyyy, hh:mm' : 'dd-mm-yyyy');

  const openPicker = () => {
    if (!disabled && inputRef.current) {
      if (typeof inputRef.current.showPicker === 'function') {
        try {
          inputRef.current.showPicker();
        } catch {
          inputRef.current.focus();
        }
      } else {
        inputRef.current.focus();
      }
    }
  };

  const useInline = variant === 'inline' || (!variant && !label && !fullWidth && !startAdornment && !showTime);

  if (useInline) {
    return (
      <Box
        sx={{
          position: 'relative',
          display: 'inline-flex',
          alignItems: 'center',
          cursor: disabled ? 'default' : 'pointer',
          py: 0.25,
          px: 0.5,
          borderRadius: '4px',
          transition: 'all 0.15s ease',
          '&:hover': disabled
            ? {}
            : {
                bgcolor: isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.04)',
              },
          ...sx,
        }}
        onClick={openPicker}
      >
        <Typography
          component="span"
          sx={{
            fontSize: '0.875rem',
            fontFamily: 'monospace',
            color: displayFormatted ? 'text.secondary' : 'text.disabled',
            whiteSpace: 'nowrap',
            userSelect: 'none',
            pointerEvents: 'none',
          }}
        >
          {displayFormatted || effectivePlaceholder}
        </Typography>

        <TextField
          type="date"
          size="small"
          variant="standard"
          inputRef={inputRef}
          disabled={disabled}
          value={cleanIsoDate}
          inputProps={{ min, max, ...inputProps }}
          onChange={(e) => onChange(e.target.value || '')}
          InputProps={{ disableUnderline: true }}
          sx={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            opacity: 0,
            cursor: disabled ? 'default' : 'pointer',
            '& .MuiInputBase-root, & input': {
              width: '100%',
              height: '100%',
              cursor: disabled ? 'default' : 'pointer',
              p: 0,
            },
          }}
        />
      </Box>
    );
  }

  const tfVariant: 'standard' | 'outlined' = variant === 'standard' ? 'standard' : 'outlined';

  return (
    <Box
      sx={{
        position: 'relative',
        display: fullWidth ? 'block' : 'inline-block',
        width: fullWidth ? '100%' : undefined,
        ...sx,
      }}
      onClick={openPicker}
    >
      <TextField
        label={label}
        variant={tfVariant}
        size={size}
        fullWidth={fullWidth}
        required={required}
        disabled={disabled}
        value={displayFormatted}
        placeholder={effectivePlaceholder}
        InputLabelProps={label ? { shrink: true, ...InputLabelProps } : InputLabelProps}
        InputProps={{
          readOnly: true,
          startAdornment,
          endAdornment: (
            <InputAdornment position="end" sx={{ pointerEvents: 'none', color: 'action.active' }}>
              <Calendar size={15} />
            </InputAdornment>
          ),
        }}
        sx={{
          width: '100%',
          '& input': { cursor: disabled ? 'default' : 'pointer' },
        }}
      />
      <input
        ref={inputRef}
        type={showTime ? 'datetime-local' : 'date'}
        disabled={disabled}
        value={cleanIsoDate}
        min={min}
        max={max}
        onChange={(e) => onChange(e.target.value || '')}
        aria-label={label || effectivePlaceholder}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          opacity: 0,
          cursor: disabled ? 'default' : 'pointer',
          border: 0,
          padding: 0,
          margin: 0,
        }}
      />
    </Box>
  );
};

export default StandardDateInput;
