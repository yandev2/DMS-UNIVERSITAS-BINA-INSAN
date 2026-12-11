import type { ChangeEvent, InputHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';
import { DatePicker } from './date-picker';
import { TimePicker } from './time-picker';

export type InputProps = InputHTMLAttributes<HTMLInputElement>;

export function Input({ className, type = 'text', value, onChange, ...props }: InputProps) {
  if (type === 'date') {
    return (
      <DatePicker
        id={props.id}
        name={props.name}
        value={typeof value === 'string' ? value : ''}
        placeholder={props.placeholder ?? 'Pilih tanggal...'}
        disabled={props.disabled}
        required={props.required}
        aria-label={props['aria-label']}
        className={className}
        onChange={(nextIso) => {
          if (onChange) {
            const syntheticEvent = {
              target: { value: nextIso, name: props.name ?? '' },
              currentTarget: { value: nextIso, name: props.name ?? '' },
            } as ChangeEvent<HTMLInputElement>;
            onChange(syntheticEvent);
          }
        }}
      />
    );
  }

  if (type === 'time') {
    return (
      <TimePicker
        id={props.id}
        name={props.name}
        value={typeof value === 'string' ? value : ''}
        disabled={props.disabled}
        required={props.required}
        aria-label={props['aria-label']}
        className={className}
        onChange={(nextTime) => {
          if (onChange) {
            const syntheticEvent = {
              target: { value: nextTime, name: props.name ?? '' },
              currentTarget: { value: nextTime, name: props.name ?? '' },
            } as ChangeEvent<HTMLInputElement>;
            onChange(syntheticEvent);
          }
        }}
      />
    );
  }

  return (
    <input
      type={type}
      value={value}
      onChange={onChange}
      className={cn(
        'flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-xs shadow-xs transition-colors placeholder:text-[11px] placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
}
