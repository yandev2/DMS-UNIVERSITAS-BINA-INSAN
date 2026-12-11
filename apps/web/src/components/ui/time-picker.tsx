import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Clock } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface TimePickerProps {
  id?: string;
  name?: string;
  value?: string;
  onChange?: (timeValue: string) => void;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  'aria-label'?: string;
}

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = Array.from({ length: 60 }, (_, i) => i);

const pad2 = (n: number) => String(n).padStart(2, '0');

function parseTimeValue(value?: string): { hour: number; minute: number } {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value?.trim() ?? '');
  if (!m) return { hour: 2, minute: 30 };
  return { hour: Number(m[1]), minute: Number(m[2]) };
}

function getCurrentJakartaTime(): { hour: number; minute: number } {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(new Date());
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return { hour, minute };
}

/**
 * TimePicker 24-jam bergaya `@shadcnuikit/time-picker1`:
 * - Segmen Jam (`HH`) & Menit (`MM`) yang bisa langsung diketik angka atau diatur dengan tombol panah.
 * - Popover dual-column scrollable picker (Jam 00–23 & Menit 00–59) dengan shortcut "Sekarang (WIB)".
 */
export function TimePicker({
  id,
  name,
  value = '02:30',
  onChange,
  disabled = false,
  required = false,
  className,
  'aria-label': ariaLabel = 'Pilih waktu (WIB)',
}: TimePickerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const hourSegRef = useRef<HTMLDivElement>(null);
  const minuteSegRef = useRef<HTMLDivElement>(null);
  const hourListRef = useRef<HTMLDivElement>(null);
  const minuteListRef = useRef<HTMLDivElement>(null);
  const typedBufferRef = useRef<{ segment: 'hour' | 'minute'; digit: string; ts: number } | null>(
    null,
  );

  const [open, setOpen] = useState(false);
  const parsed = useMemo(() => parseTimeValue(value), [value]);

  const commit = (nextHour: number, nextMinute: number) => {
    const h = ((nextHour % 24) + 24) % 24;
    const m = ((nextMinute % 60) + 60) % 60;
    onChange?.(`${pad2(h)}:${pad2(m)}`);
  };

  // Tutup popover saat klik di luar atau tekan Escape
  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  // Gulir pilihan aktif ke tengah kolom saat popover dibuka
  useEffect(() => {
    if (!open) return;
    const scrollToActive = (listEl: HTMLDivElement | null, index: number) => {
      if (!listEl) return;
      const itemEl = listEl.children[index] as HTMLElement | undefined;
      if (itemEl) {
        listEl.scrollTop = Math.max(
          0,
          itemEl.offsetTop - listEl.clientHeight / 2 + itemEl.clientHeight / 2,
        );
      }
    };
    scrollToActive(hourListRef.current, parsed.hour);
    scrollToActive(minuteListRef.current, parsed.minute);
  }, [open, parsed.hour, parsed.minute]);

  const handleSegmentKeyDown = (segment: 'hour' | 'minute', e: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      typedBufferRef.current = null;
      if (segment === 'hour') commit(parsed.hour + 1, parsed.minute);
      else commit(parsed.hour, parsed.minute + 1);
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      typedBufferRef.current = null;
      if (segment === 'hour') commit(parsed.hour - 1, parsed.minute);
      else commit(parsed.hour, parsed.minute - 1);
      return;
    }

    if (e.key === 'ArrowRight' || e.key === ':') {
      if (segment === 'hour') {
        e.preventDefault();
        typedBufferRef.current = null;
        minuteSegRef.current?.focus();
      }
      return;
    }

    if (e.key === 'ArrowLeft') {
      if (segment === 'minute') {
        e.preventDefault();
        typedBufferRef.current = null;
        hourSegRef.current?.focus();
      }
      return;
    }

    if (/^\d$/.test(e.key)) {
      e.preventDefault();
      const now = Date.now();
      const prev = typedBufferRef.current;
      const isContinuation = prev !== null && prev.segment === segment && now - prev.ts < 900;

      if (segment === 'hour') {
        if (isContinuation) {
          const combined = Number(`${prev.digit}${e.key}`);
          typedBufferRef.current = null;
          if (combined <= 23) {
            commit(combined, parsed.minute);
            minuteSegRef.current?.focus();
            return;
          }
        }
        const single = Number(e.key);
        commit(single, parsed.minute);
        if (single >= 3) {
          typedBufferRef.current = null;
          minuteSegRef.current?.focus();
        } else {
          typedBufferRef.current = { segment: 'hour', digit: e.key, ts: now };
        }
      } else {
        if (isContinuation) {
          const combined = Number(`${prev.digit}${e.key}`);
          typedBufferRef.current = null;
          if (combined <= 59) {
            commit(parsed.hour, combined);
            return;
          }
        }
        const single = Number(e.key);
        commit(parsed.hour, single);
        if (single >= 6) {
          typedBufferRef.current = null;
        } else {
          typedBufferRef.current = { segment: 'minute', digit: e.key, ts: now };
        }
      }
    }
  };

  const formattedValue = `${pad2(parsed.hour)}:${pad2(parsed.minute)}`;

  return (
    <div ref={containerRef} className={cn('relative w-full', className)}>
      {name ? <input type="hidden" name={name} value={formattedValue} required={required} /> : null}

      <div
        role="group"
        aria-label={ariaLabel}
        data-slot="time-input"
        className={cn(
          'flex h-9 w-full items-center justify-between rounded-md border border-input bg-background px-2.5 text-xs tabular-nums shadow-xs transition-colors',
          'focus-within:outline-none focus-within:ring-2 focus-within:ring-ring',
          disabled && 'cursor-not-allowed opacity-50',
        )}
      >
        <div className="flex items-center gap-0.5">
          <div
            id={id}
            ref={hourSegRef}
            role="spinbutton"
            tabIndex={disabled ? -1 : 0}
            aria-label="Jam (00 hingga 23)"
            aria-valuemin={0}
            aria-valuemax={23}
            aria-valuenow={parsed.hour}
            aria-valuetext={pad2(parsed.hour)}
            onKeyDown={(e) => handleSegmentKeyDown('hour', e)}
            className="flex h-6 w-[calc(2ch+6px)] cursor-text items-center justify-center rounded-sm px-0.5 font-mono text-xs font-medium text-foreground caret-transparent outline-none select-none focus:bg-primary focus:text-primary-foreground"
          >
            {pad2(parsed.hour)}
          </div>
          <span aria-hidden="true" className="px-0.5 font-mono text-muted-foreground select-none">
            :
          </span>
          <div
            ref={minuteSegRef}
            role="spinbutton"
            tabIndex={disabled ? -1 : 0}
            aria-label="Menit (00 hingga 59)"
            aria-valuemin={0}
            aria-valuemax={59}
            aria-valuenow={parsed.minute}
            aria-valuetext={pad2(parsed.minute)}
            onKeyDown={(e) => handleSegmentKeyDown('minute', e)}
            className="flex h-6 w-[calc(2ch+6px)] cursor-text items-center justify-center rounded-sm px-0.5 font-mono text-xs font-medium text-foreground caret-transparent outline-none select-none focus:bg-primary focus:text-primary-foreground"
          >
            {pad2(parsed.minute)}
          </div>
          <span className="ml-1 text-[10.5px] font-medium text-muted-foreground select-none">
            WIB
          </span>
        </div>

        <button
          type="button"
          disabled={disabled}
          aria-label="Buka pemilih jam dan menit"
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
          className="inline-flex h-6 w-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none"
        >
          <Clock className="h-3.5 w-3.5" />
        </button>
      </div>

      {open && !disabled ? (
        <div
          role="dialog"
          aria-label="Pemilih Jam dan Menit"
          className="absolute right-0 z-50 mt-1.5 w-52 overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-xl"
        >
          <div className="grid grid-cols-2 divide-x divide-border border-b border-border bg-muted/30 text-center text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
            <div className="py-1.5">Jam</div>
            <div className="py-1.5">Menit</div>
          </div>

          <div className="grid grid-cols-2 divide-x divide-border">
            <div
              ref={hourListRef}
              role="listbox"
              aria-label="Pilih jam"
              className="h-44 overflow-y-auto p-1 [scrollbar-width:thin]"
            >
              {HOURS.map((h) => {
                const selected = h === parsed.hour;
                return (
                  <button
                    key={h}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => commit(h, parsed.minute)}
                    className={cn(
                      'flex h-7 w-full items-center justify-center rounded-md font-mono text-xs tabular-nums transition-colors',
                      selected
                        ? 'bg-primary font-semibold text-primary-foreground shadow-2xs'
                        : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                    )}
                  >
                    {pad2(h)}
                  </button>
                );
              })}
            </div>

            <div
              ref={minuteListRef}
              role="listbox"
              aria-label="Pilih menit"
              className="h-44 overflow-y-auto p-1 [scrollbar-width:thin]"
            >
              {MINUTES.map((m) => {
                const selected = m === parsed.minute;
                return (
                  <button
                    key={m}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => commit(parsed.hour, m)}
                    className={cn(
                      'flex h-7 w-full items-center justify-center rounded-md font-mono text-xs tabular-nums transition-colors',
                      selected
                        ? 'bg-primary font-semibold text-primary-foreground shadow-2xs'
                        : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                    )}
                  >
                    {pad2(m)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-border bg-muted/20 px-2.5 py-2">
            <button
              type="button"
              onClick={() => {
                const now = getCurrentJakartaTime();
                commit(now.hour, now.minute);
              }}
              className="rounded px-2 py-1 text-[11px] font-medium text-primary transition-colors hover:bg-primary/10"
            >
              Sekarang
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-md bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
            >
              Selesai
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
