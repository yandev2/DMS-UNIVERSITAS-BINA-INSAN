import { Badge, type BadgeProps } from '@/components/ui/badge';

export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

const TONE_TO_VARIANT: Record<StatusTone, BadgeProps['variant']> = {
  neutral: 'secondary',
  info: 'info',
  success: 'success',
  warning: 'warning',
  danger: 'destructive',
};

const TONE_DOT_CLASS: Record<StatusTone, string> = {
  neutral: 'bg-muted-foreground',
  info: 'bg-[var(--info)]',
  success: 'bg-[var(--success)]',
  warning: 'bg-[var(--warning)]',
  danger: 'bg-[var(--destructive)]',
};

export interface StatusBadgeProps {
  label: string;
  tone?: StatusTone;
  className?: string;
}

export function StatusBadge({ label, tone = 'neutral', className }: StatusBadgeProps) {
  return (
    <Badge variant={TONE_TO_VARIANT[tone]} className={className}>
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${TONE_DOT_CLASS[tone]}`}
      />
      <span>{label}</span>
    </Badge>
  );
}
