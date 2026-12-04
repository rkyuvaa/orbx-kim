import { Controller, type Control, type FieldPath, type FieldValues } from 'react-hook-form';
import { TextField, type TextFieldProps } from '@mui/material';

export type ControlledTextFieldProps<TFieldValues extends FieldValues> = Omit<
  TextFieldProps,
  'name' | 'value' | 'onChange' | 'onBlur' | 'defaultValue'
> & {
  name: FieldPath<TFieldValues>;
  control: Control<TFieldValues>;
};

/**
 * Binds MUI TextField to react-hook-form via Controller so asynchronous reset()
 * and setValue() updates drive MUI's filled state and keep floating labels from
 * overlapping field values.
 */
export default function ControlledTextField<TFieldValues extends FieldValues>({
  name,
  control,
  error,
  helperText,
  ...textFieldProps
}: ControlledTextFieldProps<TFieldValues>) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field: { ref, value, ...field }, fieldState }) => {
        const normalizedValue =
          typeof value === 'number' && Number.isNaN(value) ? '' : (value ?? '');

        return (
          <TextField
            {...field}
            {...textFieldProps}
            inputRef={ref}
            value={normalizedValue}
            error={error ?? Boolean(fieldState.error)}
            helperText={helperText ?? fieldState.error?.message}
          />
        );
      }}
    />
  );
}
