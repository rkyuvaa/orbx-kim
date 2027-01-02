import { Autocomplete, TextField } from '@mui/material';
import type { SxProps, Theme } from '@mui/material/styles';

export interface SearchableOption {
  value: string | number;
  label: string;
}

interface SearchableSelectProps {
  label: string;
  options: SearchableOption[];
  value: string | number | null | undefined;
  onChange: (value: string) => void;
  size?: 'small' | 'medium';
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
  sx?: SxProps<Theme>;
}

export default function SearchableSelect({
  label,
  options,
  value,
  onChange,
  size = 'medium',
  disabled = false,
  required = false,
  placeholder,
  sx,
}: SearchableSelectProps) {
  const selected = options.find((o) => String(o.value) === String(value ?? '')) || null;

  return (
    <Autocomplete
      size={size}
      disabled={disabled}
      options={options}
      value={selected}
      onChange={(_, opt) => onChange(opt ? String(opt.value) : '')}
      getOptionLabel={(opt) => opt.label}
      isOptionEqualToValue={(opt, val) => String(opt.value) === String(val.value)}
      filterOptions={(opts, { inputValue }) => {
        const q = inputValue.trim().toLowerCase();
        if (!q) return opts;
        return opts.filter((o) => o.label.toLowerCase().includes(q));
      }}
      renderOption={(props, opt) => (
        <li {...props} key={String(opt.value)}>
          {opt.label}
        </li>
      )}
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          required={required}
          placeholder={placeholder}
        />
      )}
      sx={sx}
    />
  );
}
