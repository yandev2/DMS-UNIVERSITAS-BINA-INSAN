import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface DatePickerProps {
  id?: string;
  name?: string;
  value?: string;
  onChange?: (isoDate: string) => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  'aria-label'?: string;
}

const MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

const DAY_HEADERS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const;

function parseIsoDate(iso?: string): { year: number; month: number; day: number } | null {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function toIsoDate(year: number, month: number, day: number): string {
  const mm = String(month + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

function formatDisplayDate(iso?: string): string {
  const parsed = parseIsoDate(iso);
  if (!parsed) return '';
  return `${String(parsed.day).padStart(2, '0')} ${SHORT_MONTHS[parsed.month]} ${parsed.year}`;
}

/**
 * DatePicker kalender kustom non-native (menggantikan `<input type="date">`).
 * Menampilkan kalender interaktif berbahasa Indonesia dengan navigasi bulan/tahun,
 * tombol cepat "Hari Ini" & "Hapus", serta format keluaran standar `YYYY-MM-DD`.
 */
export function DatePicker({
  id,
  name,
  value = '',
  onChange,
  placeholder = 'Pilih tanggal...',
  disabled = false,
  required = false,
  className,
  'aria-label': ariaLabel,
}: DatePickerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const today = useMemo(() => new Date(), []);
  const parsedValue = useMemo(() => parseIsoDate(value), [value]);

  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState<number>(parsedValue?.year ?? today.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(parsedValue?.month ?? today.getMonth());

  useEffect(() => {
    if (open && parsedValue) {
      setViewYear(parsedValue.year);
      setViewMonth(parsedValue.month);
    }
  }, [open, parsedValue]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const calendarCells = useMemo(() => {
    const firstDayJs = new Date(viewYear, viewMonth, 1).getDay(); // 0=Sun..6=Sat
    const mondayOffset = (firstDayJs + 6) % 7; // 0=Mon..6=Sun
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<number | null> = [];
    for (let i = 0; i < mondayOffset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    return cells;
  }, [viewYear, viewMonth]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const selectDate = (iso: string) => {
    onChange?.(iso);
    setOpen(false);
  };

  const displayLabel = formatDisplayDate(value);
  const todayIso = toIsoDate(today.getFullYear(), today.getMonth(), today.getDate());

  return (
    <div ref={containerRef} className={cn('relative inline-block w-full', className)}>
      {name ? <input type="hidden" name={name} value={value} required={required} /> : null}

      <button
        id={id}
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
        className={cn(
          'flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 py-1 text-left text-xs shadow-xs transition-colors hover:border-ring/60 hover:bg-accent/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
          open && 'border-ring ring-2 ring-ring/30',
        )}
      >
        <span
          className={cn(
            'truncate',
            displayLabel ? 'text-foreground' : 'text-[11px] text-muted-foreground',
          )}
        >
          {displayLabel || placeholder}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {displayLabel && !required && !disabled ? (
            <span
              role="button"
              tabIndex={-1}
              aria-label="Hapus tanggal"
              onClick={(e) => {
                e.stopPropagation();
                onChange?.('');
              }}
              className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </span>
          ) : null}
          <Calendar className="h-4 w-4 text-muted-foreground" />
        </span>
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Pilih tanggal"
          className="dms-animate-popover absolute left-0 top-[calc(100%+4px)] z-50 w-[272px] origin-top-left rounded-lg border border-border bg-popover p-3 text-popover-foreground shadow-xl"
        >
          {/* Navigasi Bulan & Tahun */}
          <div className="mb-2.5 flex items-center justify-between gap-1">
            <button
              type="button"
              aria-label="Bulan sebelumnya"
              onClick={goPrevMonth}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-background text-foreground transition-colors hover:bg-accent"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-1 text-xs font-semibold">
              <span>{MONTH_NAMES[viewMonth]}</span>
              <button
                type="button"
                title="Klik untuk ganti tahun (-1 / +1 dengan panah)"
                onClick={() => setViewYear((y) => y + 1)}
                className="rounded px-1 py-0.5 text-primary hover:bg-accent"
              >
                {viewYear}
              </button>
            </div>

            <button
              type="button"
              aria-label="Bulan berikutnya"
              onClick={goNextMonth}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-background text-foreground transition-colors hover:bg-accent"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Header Hari */}
          <div className="mb-1 grid grid-cols-7 text-center text-[10px] font-medium text-muted-foreground">
            {DAY_HEADERS.map((d) => (
              <div key={d} className="py-1">
                {d}
              </div>
            ))}
          </div>

          {/* Grid Tanggal */}
          <div className="grid grid-cols-7 gap-0.5 text-center text-xs">
            {calendarCells.map((day, idx) => {
              if (day === null) {
                return <div key={`empty-${idx}`} className="h-8" />;
              }
              const cellIso = toIsoDate(viewYear, viewMonth, day);
              const isSelected = value === cellIso;
              const isToday = todayIso === cellIso;

              return (
                <button
                  key={cellIso}
                  type="button"
                  onClick={() => selectDate(cellIso)}
                  className={cn(
                    'flex h-8 w-full items-center justify-center rounded-md text-xs transition-colors',
                    isSelected
                      ? 'bg-primary font-semibold text-primary-foreground shadow-xs'
                      : isToday
                        ? 'border border-primary/50 bg-primary/10 font-semibold text-primary hover:bg-primary/20'
                        : 'text-popover-foreground hover:bg-accent hover:text-accent-foreground',
                  )}
                >
                  {day}
                </button>
              );
            })}
          </div>

          {/* Footer Aksi Cepat */}
          <div className="mt-2.5 flex items-center justify-between border-t border-border pt-2 text-xs">
            <button
              type="button"
              onClick={() => selectDate(todayIso)}
              className="rounded px-2 py-1 font-medium text-primary hover:bg-accent"
            >
              Hari Ini
            </button>
            {!required ? (
              <button
                type="button"
                onClick={() => selectDate('')}
                className="rounded px-2 py-1 text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                Hapus
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
