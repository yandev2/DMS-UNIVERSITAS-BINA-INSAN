import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SegmentedTabItem<T extends string> {
  id: T;
  label: string;
  icon?: LucideIcon;
  badge?: number | string;
}

export interface SegmentedTabsProps<T extends string> {
  items: readonly SegmentedTabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  className?: string;
}

/**
 * Komponen Tab Bar terpadu (gaya segmented pill-container dengan sudut rounded-xl & item rounded-lg,
 * border aktif lembut, ikon, serta lencana angka opsional).
 */
export function SegmentedTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel = 'Navigasi tab',
  className,
}: SegmentedTabsProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-border bg-card/85 p-1 shadow-2xs',
        className,
      )}
    >
      {items.map((item) => {
        const active = item.id === value;
        const Icon = item.icon;
        const hasBadge = item.badge !== undefined && item.badge !== null && item.badge !== '';

        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={cn(
              'inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all',
              active
                ? 'border-primary bg-primary font-semibold text-primary-foreground shadow-sm shadow-primary/25'
                : 'border-transparent text-muted-foreground hover:bg-accent hover:text-accent-foreground',
            )}
          >
            {Icon ? (
              <Icon
                className={cn(
                  'h-3.5 w-3.5 shrink-0',
                  active ? 'text-primary-foreground' : 'text-muted-foreground',
                )}
              />
            ) : null}
            <span className="whitespace-nowrap">{item.label}</span>
            {hasBadge ? (
              <span
                className={cn(
                  'inline-flex min-w-[20px] items-center justify-center rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold leading-none tabular-nums',
                  active ? 'bg-white/20 text-white' : 'bg-muted text-muted-foreground',
                )}
              >
                {item.badge}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
