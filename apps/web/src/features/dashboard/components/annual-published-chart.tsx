import { useMemo, useState } from 'react';
import { BarChart3, TrendingUp } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export interface MonthlyChartDatum {
  month: number;
  label: string;
  count: number;
}

export interface AnnualPublishedChartProps {
  year: number;
  data: readonly MonthlyChartDatum[];
  selectedMonth?: number;
  onSelectMonth?: (month: number | undefined) => void;
  className?: string;
}

const FULL_MONTH_NAMES = [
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

/**
 * Menghitung skala sumbu-Y yang proporsional (kelipatan 4) sehingga 1 dokumen tidak menempel
 * langsung ke langit-langit grafik dan garis grid selalu berangka bulat.
 */
function computeNiceMax(maxCount: number): number {
  if (maxCount <= 4) return 4;
  if (maxCount <= 8) return 8;
  if (maxCount <= 12) return 12;
  if (maxCount <= 20) return 20;
  const magnitude = Math.pow(10, Math.floor(Math.log10(maxCount)));
  const step = magnitude / 2;
  return Math.ceil(maxCount / step) * step;
}

export function AnnualPublishedChart({
  year,
  data,
  selectedMonth,
  onSelectMonth,
  className,
}: AnnualPublishedChartProps) {
  const [hoveredMonth, setHoveredMonth] = useState<number | null>(null);

  const summary = useMemo(() => {
    const total = data.reduce((acc, item) => acc + item.count, 0);
    const maxVal = Math.max(0, ...data.map((d) => d.count));
    const peak = data.find((d) => d.count === maxVal && maxVal > 0) ?? null;
    const avg = total / Math.max(1, data.length);
    const yMax = computeNiceMax(maxVal);
    const yTicks = [
      yMax,
      Math.round((yMax * 3) / 4),
      Math.round(yMax / 2),
      Math.round(yMax / 4),
      0,
    ];
    return { total, maxVal, peak, avg, yMax, yTicks };
  }, [data]);

  const hoveredIndex = hoveredMonth !== null ? data.findIndex((d) => d.month === hoveredMonth) : -1;
  const hoveredDatum = hoveredIndex >= 0 ? data[hoveredIndex] : null;
  const prevDatum = hoveredIndex > 0 ? data[hoveredIndex - 1] : null;
  const hoveredBarPct =
    hoveredDatum && hoveredDatum.count > 0
      ? Math.max((hoveredDatum.count / summary.yMax) * 100, 6)
      : 0;

  return (
    <Card className={cn('flex min-w-0 flex-col justify-between overflow-hidden', className)}>
      <CardHeader className="space-y-3 pb-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-primary" />
              Grafik Arsip Terbit Tahunan ({year})
            </CardTitle>
            <CardDescription className="mt-0.5">
              Dokumen disetujui/diarsipkan per bulan. Arahkan kursor untuk detail atau klik batang
              untuk memfilter bulan.
            </CardDescription>
          </div>

          {selectedMonth ? (
            <button
              type="button"
              onClick={() => onSelectMonth?.(undefined)}
              className="rounded-md border border-primary/40 bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary transition-colors hover:bg-primary/20"
            >
              Filter: {FULL_MONTH_NAMES[selectedMonth - 1]} ×
            </button>
          ) : null}
        </div>

        {/* Ringkasan Statistik Cepat */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="min-w-0 rounded-md border border-border/80 bg-muted/30 px-3 py-2">
            <div className="text-[11px] text-muted-foreground">Total {year}</div>
            <div className="text-base font-bold text-foreground">
              {summary.total}{' '}
              <span className="text-[11px] font-normal text-muted-foreground">dokumen</span>
            </div>
          </div>
          <div className="min-w-0 rounded-md border border-border/80 bg-muted/30 px-3 py-2">
            <div className="text-[11px] text-muted-foreground">Rata-rata / Bulan</div>
            <div className="text-base font-bold text-foreground">{summary.avg.toFixed(1)}</div>
          </div>
          <div className="min-w-0 rounded-md border border-border/80 bg-muted/30 px-3 py-2">
            <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
              <TrendingUp className="h-3 w-3 text-success" />
              <span>Tertinggi</span>
            </div>
            <div className="truncate text-base font-bold text-foreground">
              {summary.peak ? `${summary.peak.label} (${summary.peak.count})` : '—'}
            </div>
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col justify-end pt-2">
        <div className="relative flex flex-1 flex-col justify-end">
          {/* Area Grafik + Sumbu Y + Garis Grid */}
          <div className="flex gap-3">
            {/* Label Sumbu Y */}
            <div className="flex h-56 flex-col justify-between pb-6 text-right text-[10px] tabular-nums text-muted-foreground">
              {summary.yTicks.map((tick, i) => (
                <span key={`${tick}-${i}`} className="leading-none">
                  {tick}
                </span>
              ))}
            </div>

            {/* Gridlines, Tooltip & Batang */}
            <div className="relative min-w-0 flex-1">
              {/* Tooltip Interaktif tepat di atas batang yang di-hover */}
              {hoveredDatum ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="pointer-events-none absolute z-20 w-52 rounded-lg border border-border bg-popover/95 p-2.5 text-xs text-popover-foreground shadow-lg backdrop-blur-xs transition-all duration-150"
                  style={{
                    left: `${Math.min(
                      Math.max(((hoveredIndex + 0.5) / Math.max(1, data.length)) * 100, 18),
                      82,
                    )}%`,
                    transform: 'translateX(-50%)',
                    ...(hoveredBarPct > 60
                      ? { top: '4px' }
                      : { bottom: `calc(${hoveredBarPct}% + 44px)` }),
                  }}
                >
                  <div className="flex items-center justify-between border-b border-border/70 pb-1">
                    <span className="font-semibold text-foreground">
                      {FULL_MONTH_NAMES[hoveredDatum.month - 1]} {year}
                    </span>
                    <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                      {summary.total > 0
                        ? `${Math.round((hoveredDatum.count / summary.total) * 100)}%`
                        : '0%'}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-baseline justify-between">
                    <span className="text-muted-foreground">Arsip Terbit</span>
                    <span className="text-sm font-bold text-foreground">
                      {hoveredDatum.count} dokumen
                    </span>
                  </div>
                  {prevDatum ? (
                    <div className="mt-0.5 flex items-center justify-between text-[11px]">
                      <span className="text-muted-foreground">vs {prevDatum.label}</span>
                      {(() => {
                        const diff = hoveredDatum.count - prevDatum.count;
                        if (diff > 0) {
                          return <span className="font-medium text-success">+{diff} dokumen</span>;
                        }
                        if (diff < 0) {
                          return (
                            <span className="font-medium text-destructive">{diff} dokumen</span>
                          );
                        }
                        return <span className="text-muted-foreground">Tetap (0)</span>;
                      })()}
                    </div>
                  ) : null}
                </div>
              ) : null}
              {/* Garis Grid Horizontal */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 bottom-6 flex flex-col justify-between"
              >
                {summary.yTicks.map((tick, idx) => (
                  <div
                    key={`${tick}-${idx}`}
                    className={cn(
                      'w-full border-t',
                      idx === summary.yTicks.length - 1
                        ? 'border-border'
                        : 'border-dashed border-border/50',
                    )}
                  />
                ))}
              </div>

              {/* 12 Batang Bulan */}
              <div className="relative z-10 grid h-56 grid-cols-12 items-end gap-1 sm:gap-2.5">
                {data.map((bar) => {
                  const pct = bar.count > 0 ? Math.max((bar.count / summary.yMax) * 100, 6) : 0;
                  const isHovered = hoveredMonth === bar.month;
                  const isSelected = selectedMonth === bar.month;

                  return (
                    <button
                      key={bar.month}
                      type="button"
                      onMouseEnter={() => setHoveredMonth(bar.month)}
                      onMouseLeave={() => setHoveredMonth(null)}
                      onFocus={() => setHoveredMonth(bar.month)}
                      onBlur={() => setHoveredMonth(null)}
                      onClick={() =>
                        onSelectMonth?.(selectedMonth === bar.month ? undefined : bar.month)
                      }
                      aria-label={`${FULL_MONTH_NAMES[bar.month - 1]} ${year}: ${bar.count} dokumen`}
                      className="group flex h-full min-w-0 flex-col items-center justify-end focus:outline-none"
                    >
                      {/* Area Batang */}
                      <div className="relative flex w-full flex-1 items-end justify-center pb-0.5">
                        {/* Highlight kolom halus saat hover */}
                        <div
                          className={cn(
                            'absolute inset-x-0 inset-y-0 rounded-md transition-colors duration-150',
                            isHovered || isSelected ? 'bg-primary/8' : 'bg-transparent',
                          )}
                        />

                        {/* Angka kecil di atas batang (hanya tampil jika > 0 atau sedang di-hover) */}
                        {bar.count > 0 || isHovered ? (
                          <span
                            className={cn(
                              'absolute text-[10px] font-semibold tabular-nums transition-all duration-150',
                              isHovered || isSelected ? 'text-primary' : 'text-muted-foreground',
                            )}
                            style={{ bottom: `calc(${pct}% + 6px)` }}
                          >
                            {bar.count}
                          </span>
                        ) : null}

                        {/* Batang Gradien */}
                        <div
                          className={cn(
                            'relative w-full max-w-[26px] rounded-t-md transition-all duration-300',
                            bar.count > 0
                              ? 'bg-gradient-to-t from-[#2563eb] via-[#3b82f6] to-[#38bdf8] shadow-xs shadow-primary/20'
                              : 'bg-muted-foreground/15',
                            isHovered && bar.count > 0
                              ? 'brightness-110 shadow-[0_0_14px_color-mix(in_srgb,var(--primary)_45%,transparent)]'
                              : '',
                            isSelected ? 'ring-2 ring-primary ring-offset-1 ring-offset-card' : '',
                          )}
                          style={{ height: bar.count > 0 ? `${pct}%` : '3px' }}
                        />
                      </div>

                      {/* Label Bulan */}
                      <span
                        className={cn(
                          'mt-1.5 text-[9.5px] font-medium transition-colors sm:text-[11px]',
                          isHovered || isSelected
                            ? 'font-semibold text-primary'
                            : 'text-muted-foreground',
                        )}
                      >
                        {bar.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
