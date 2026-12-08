import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import type { LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type TableRowActionTone = 'default' | 'primary' | 'success' | 'warning' | 'danger';

export interface TableRowActionItem {
  key: string;
  label: string;
  icon: LucideIcon;
  tone?: TableRowActionTone;
  /** Tampilkan teks label di samping ikon (default: false = icon-only button dengan tooltip). */
  showLabel?: boolean;
  disabled?: boolean;
  hidden?: boolean;
  onClick?: () => void;
  /** Link internal TanStack Router (opsional). */
  to?: string;
  params?: Record<string, string>;
  /** Link eksternal / download langsung (opsional). */
  href?: string;
  target?: string;
  rel?: string;
}

export interface TableRowActionsProps {
  actions: ReadonlyArray<TableRowActionItem>;
  /** Elemen tambahan opsional di sisi kiri tombol aksi (mis. badge terkunci). */
  prefix?: ReactNode;
  className?: string;
}

const TONE_CLASS_MAP: Record<TableRowActionTone, string> = {
  default: 'bg-secondary/70 text-foreground hover:bg-accent hover:text-accent-foreground',
  primary: 'bg-primary/10 text-primary hover:bg-primary hover:text-white',
  success:
    'bg-[var(--success-bg)] text-[var(--success-fg)] border border-[var(--success-border)]/50 hover:bg-[var(--success)] hover:text-white hover:border-[var(--success)]',
  warning:
    'bg-[var(--warning-bg)] text-[var(--warning-fg)] border border-[var(--warning-border)]/60 hover:bg-[var(--warning)] hover:text-white hover:border-[var(--warning)]',
  danger:
    'bg-[var(--destructive-bg)] text-[var(--destructive-fg)] border border-[var(--destructive-border)]/50 hover:bg-destructive hover:text-white hover:border-destructive',
};

/**
 * Komponen terpusat untuk kolom Aksi pada seluruh tabel DMS UNIVBI.
 * Menyeragamkan ukuran tombol (h-8), jarak, ikon, warna semantik, dan aksesibilitas.
 */
export function TableRowActions({ actions, prefix, className }: TableRowActionsProps) {
  const visible = actions.filter((a) => !a.hidden);

  return (
    <div className={cn('inline-flex items-center justify-end gap-1', className)}>
      {prefix}
      {visible.map((action) => {
        const Icon = action.icon;
        const toneClass = TONE_CLASS_MAP[action.tone ?? 'default'];
        const btnClass = cn(action.showLabel ? 'h-8 gap-1.5 px-2.5 text-xs' : 'h-8 w-8', toneClass);

        const content = (
          <>
            <Icon className="h-3.5 w-3.5 shrink-0" />
            {action.showLabel ? <span>{action.label}</span> : null}
          </>
        );

        if (action.href && !action.disabled) {
          return (
            <a
              key={action.key}
              href={action.href}
              target={action.target}
              rel={action.rel}
              title={action.label}
              aria-label={action.label}
              className="inline-flex"
            >
              <Button
                type="button"
                variant={action.showLabel ? 'outline' : 'ghost'}
                size={action.showLabel ? 'sm' : 'icon'}
                className={btnClass}
              >
                {content}
              </Button>
            </a>
          );
        }

        if (action.to && !action.disabled) {
          return (
            <Link
              key={action.key}
              to={action.to as never}
              params={action.params as never}
              title={action.label}
              aria-label={action.label}
              className="inline-flex"
            >
              <Button
                type="button"
                variant={action.showLabel ? 'outline' : 'ghost'}
                size={action.showLabel ? 'sm' : 'icon'}
                className={btnClass}
              >
                {content}
              </Button>
            </Link>
          );
        }

        return (
          <Button
            key={action.key}
            type="button"
            variant={action.showLabel ? 'outline' : 'ghost'}
            size={action.showLabel ? 'sm' : 'icon'}
            title={action.label}
            aria-label={action.label}
            disabled={action.disabled}
            onClick={action.onClick}
            className={btnClass}
          >
            {content}
          </Button>
        );
      })}
    </div>
  );
}
