import { useEffect, useState, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export type AutoAlertType = 'success' | 'error' | 'info' | 'warning';

export interface AutoAlertProps {
  type?: AutoAlertType;
  title?: string;
  message: string;
  action?: ReactNode;
  durationMs?: number;
  onClose?: () => void;
  className?: string;
}

const STYLE_MAP: Record<
  AutoAlertType,
  { container: string; iconColor: string; Icon: typeof CheckCircle2 }
> = {
  success: {
    container:
      'border-[var(--success-border)] border-l-4 border-l-[var(--success)] bg-[var(--success-bg)] text-[var(--success-fg)]',
    iconColor: 'text-[var(--success)]',
    Icon: CheckCircle2,
  },
  error: {
    container:
      'border-[var(--destructive-border)] border-l-4 border-l-[var(--destructive)] bg-[var(--destructive-bg)] text-[var(--destructive-fg)]',
    iconColor: 'text-[var(--destructive)]',
    Icon: AlertCircle,
  },
  warning: {
    container:
      'border-[var(--warning-border)] border-l-4 border-l-[var(--warning)] bg-[var(--warning-bg)] text-[var(--warning-fg)]',
    iconColor: 'text-[var(--warning)]',
    Icon: AlertCircle,
  },
  info: {
    container:
      'border-[var(--info-border)] border-l-4 border-l-[var(--info)] bg-[var(--info-bg)] text-[var(--info-fg)]',
    iconColor: 'text-[var(--info)]',
    Icon: Info,
  },
};

/**
 * Alert bergaya @shadcnuikit/alert3 (border aksen kiri, ikon, tombol tutup)
 * dengan animasi smooth dari atas ke bawah dan otomatis menghilang dalam 4 detik.
 */
export function AutoAlert({
  type = 'info',
  title,
  message,
  action,
  durationMs = 4000,
  onClose,
  className,
}: AutoAlertProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const enterTimer = window.setTimeout(() => setVisible(true), 10);
    if (durationMs <= 0) {
      return () => {
        window.clearTimeout(enterTimer);
      };
    }

    const hideTimer = window.setTimeout(
      () => {
        setVisible(false);
      },
      Math.max(300, durationMs - 250),
    );
    const closeTimer = window.setTimeout(() => {
      onClose?.();
    }, durationMs);

    return () => {
      window.clearTimeout(enterTimer);
      window.clearTimeout(hideTimer);
      window.clearTimeout(closeTimer);
    };
  }, [durationMs, message, type, onClose]);

  const { container, iconColor, Icon } = STYLE_MAP[type];

  return (
    <div
      role="alert"
      className={cn(
        'dms-animate-toast flex items-start justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-xs shadow-sm transition-[opacity,transform] duration-200 ease-out',
        visible ? 'translate-y-0 opacity-100' : '-translate-y-2 opacity-0',
        container,
        className,
      )}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', iconColor)} />
        <div className="min-w-0 space-y-0.5">
          {title ? <div className="font-semibold leading-tight">{title}</div> : null}
          <div className="flex flex-wrap items-center gap-2 leading-relaxed">
            <span>{message}</span>
            {action}
          </div>
        </div>
      </div>
      {onClose ? (
        <button
          type="button"
          aria-label="Tutup notifikasi"
          onClick={() => {
            setVisible(false);
            window.setTimeout(() => onClose(), 200);
          }}
          className="shrink-0 rounded p-0.5 opacity-70 transition-opacity hover:opacity-100"
        >
          <X className="h-4 w-4" />
        </button>
      ) : null}
    </div>
  );
}
