import { useMemo, useState } from 'react';
import { Award, Building2, FileText, Mail, PieChart, Send } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export type UnitActivityMetric = 'all' | 'documents' | 'incomingLetters' | 'outgoingLetters';

export interface UnitActivityChartItem {
  unitId: number;
  unitCode: string;
  unitName: string;
  documents: number;
  incomingLetters: number;
  outgoingLetters: number;
  total: number;
}

export interface UnitActivityChartPayload {
  scope: 'global' | 'subtree' | 'unit';
  totals: {
    documents: number;
    incomingLetters: number;
    outgoingLetters: number;
    all: number;
  };
  units: readonly UnitActivityChartItem[];
}

export interface UnitDonutSlice {
  key: string;
  unitCode: string;
  unitName: string;
  value: number;
  percentage: number;
  documents: number;
  incomingLetters: number;
  outgoingLetters: number;
  colorVar: string;
  isOther: boolean;
  unitCount: number;
}

export interface UnitActivityDonutChartProps {
  year: number;
  month?: number | null;
  data: UnitActivityChartPayload;
  className?: string;
}

const SLICE_COLOR_VARS = [
  'var(--chart-slice-1)',
  'var(--chart-slice-2)',
  'var(--chart-slice-3)',
  'var(--chart-slice-4)',
  'var(--chart-slice-5)',
  'var(--chart-slice-6)',
  'var(--chart-slice-7)',
  'var(--chart-slice-8)',
] as const;

const METRIC_META: Record<
  UnitActivityMetric,
  { readonly label: string; readonly shortUnit: string }
> = {
  all: { label: 'Semua', shortUnit: 'pengajuan' },
  documents: { label: 'Dokumen', shortUnit: 'dokumen' },
  incomingLetters: { label: 'Surat Masuk', shortUnit: 'surat masuk' },
  outgoingLetters: { label: 'Surat Keluar', shortUnit: 'surat keluar' },
};

const METRIC_ORDER: readonly UnitActivityMetric[] = [
  'all',
  'documents',
  'incomingLetters',
  'outgoingLetters',
];

const SCOPE_LABELS: Record<UnitActivityChartPayload['scope'], string> = {
  global: 'Seluruh Universitas',
  subtree: 'Subtree Komando',
  unit: 'Unit Kerja',
};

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

function readMetricValue(item: UnitActivityChartItem, metric: UnitActivityMetric): number {
  switch (metric) {
    case 'documents':
      return item.documents;
    case 'incomingLetters':
      return item.incomingLetters;
    case 'outgoingLetters':
      return item.outgoingLetters;
    default:
      return item.total;
  }
}

/**
 * Mengelompokkan data unit menjadi maksimal `maxVisible` unit paling aktif + 1 irisan "Unit Lainnya"
 * bila jumlah unit aktif melebihi batas agar visualisasi donut tetap mudah dibaca.
 */
export function buildUnitDonutSlices(
  units: readonly UnitActivityChartItem[],
  metric: UnitActivityMetric,
  maxVisible = 7,
): { total: number; slices: UnitDonutSlice[] } {
  const ranked = units
    .map((u) => ({
      item: u,
      value: readMetricValue(u, metric),
    }))
    .filter((entry) => entry.value > 0)
    .sort(
      (a, b) =>
        b.value - a.value ||
        b.item.total - a.item.total ||
        a.item.unitName.localeCompare(b.item.unitName, 'id'),
    );

  const total = ranked.reduce((acc, entry) => acc + entry.value, 0);
  if (total === 0) {
    return { total: 0, slices: [] };
  }

  const head = ranked.slice(0, maxVisible);
  const tail = ranked.slice(maxVisible);

  const slices: UnitDonutSlice[] = head.map((entry, idx) => ({
    key: `unit-${entry.item.unitId}`,
    unitCode: entry.item.unitCode,
    unitName: entry.item.unitName,
    value: entry.value,
    percentage: (entry.value / total) * 100,
    documents: entry.item.documents,
    incomingLetters: entry.item.incomingLetters,
    outgoingLetters: entry.item.outgoingLetters,
    colorVar: SLICE_COLOR_VARS[idx % (SLICE_COLOR_VARS.length - 1)] ?? 'var(--chart-slice-1)',
    isOther: false,
    unitCount: 1,
  }));

  if (tail.length > 0) {
    const otherValue = tail.reduce((acc, e) => acc + e.value, 0);
    const otherDocs = tail.reduce((acc, e) => acc + e.item.documents, 0);
    const otherInc = tail.reduce((acc, e) => acc + e.item.incomingLetters, 0);
    const otherOut = tail.reduce((acc, e) => acc + e.item.outgoingLetters, 0);

    slices.push({
      key: 'unit-other',
      unitCode: `+${tail.length}`,
      unitName: `Unit Lainnya (${tail.length} unit)`,
      value: otherValue,
      percentage: (otherValue / total) * 100,
      documents: otherDocs,
      incomingLetters: otherInc,
      outgoingLetters: otherOut,
      colorVar: SLICE_COLOR_VARS[7],
      isOther: true,
      unitCount: tail.length,
    });
  }

  return { total, slices };
}

export function UnitActivityDonutChart({
  year,
  month,
  data,
  className,
}: UnitActivityDonutChartProps) {
  const [metric, setMetric] = useState<UnitActivityMetric>('all');
  const [activeKey, setActiveKey] = useState<string | null>(null);

  const { total, slices } = useMemo(
    () => buildUnitDonutSlices(data.units, metric, 7),
    [data.units, metric],
  );

  const activeSlice = useMemo(
    () => (activeKey ? (slices.find((s) => s.key === activeKey) ?? null) : null),
    [activeKey, slices],
  );

  const topUnit = slices[0] && !slices[0].isOther ? slices[0] : null;
  const activeMetricMeta = METRIC_META[metric];
  const periodLabel =
    month && month >= 1 && month <= 12 ? `${FULL_MONTH_NAMES[month - 1]} ${year}` : `Tahun ${year}`;

  // Geometri SVG Donut (r = 96, keliling ≈ 603.19)
  const radius = 96;
  const circumference = 2 * Math.PI * radius;
  const gapPx = slices.length > 1 ? 3 : 0;

  let cumulativeLength = 0;
  const geometry = slices.map((slice) => {
    const rawLength = (slice.value / Math.max(1, total)) * circumference;
    const dashLength = Math.max(rawLength - gapPx, 1.5);
    const dashOffset = -cumulativeLength;
    cumulativeLength += rawLength;
    return { slice, dashLength, dashOffset };
  });

  return (
    <Card className={cn('min-w-0 overflow-hidden', className)}>
      <CardHeader className="space-y-3 pb-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="flex items-center gap-2">
                <PieChart className="h-4 w-4 text-primary" />
                Monitoring Keaktifan Unit (Dokumen &amp; Persuratan)
              </CardTitle>
              <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                <Building2 className="h-3 w-3 text-primary" />
                {SCOPE_LABELS[data.scope]}
              </span>
            </div>
            <CardDescription>
              Distribusi pengajuan dokumen arsip, surat masuk, dan surat keluar per unit pada{' '}
              <span className="font-medium text-foreground">{periodLabel}</span>.
            </CardDescription>
          </div>

          {/* Switcher Metrik */}
          <div
            role="tablist"
            aria-label="Filter metrik aktivitas unit"
            className="inline-flex w-full flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1 sm:w-auto"
          >
            {METRIC_ORDER.map((metricId) => {
              const isSelected = metric === metricId;
              return (
                <button
                  key={metricId}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => {
                    setMetric(metricId);
                    setActiveKey(null);
                  }}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-xs font-medium transition-all duration-200 motion-reduce:transition-none',
                    isSelected
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'text-muted-foreground hover:bg-card hover:text-foreground',
                  )}
                >
                  {METRIC_META[metricId].label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Ringkasan KPI 4 Kartu Mini */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-md border border-border/80 bg-muted/30 px-3 py-2">
            <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
              <FileText className="h-3 w-3 text-primary" />
              <span>Dokumen Arsip</span>
            </div>
            <div className="mt-0.5 text-base font-bold tabular-nums text-foreground">
              {data.totals.documents}
            </div>
          </div>
          <div className="rounded-md border border-border/80 bg-muted/30 px-3 py-2">
            <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
              <Mail className="h-3 w-3 text-info-fg" />
              <span>Surat Masuk</span>
            </div>
            <div className="mt-0.5 text-base font-bold tabular-nums text-foreground">
              {data.totals.incomingLetters}
            </div>
          </div>
          <div className="rounded-md border border-border/80 bg-muted/30 px-3 py-2">
            <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
              <Send className="h-3 w-3 text-success-fg" />
              <span>Surat Keluar</span>
            </div>
            <div className="mt-0.5 text-base font-bold tabular-nums text-foreground">
              {data.totals.outgoingLetters}
            </div>
          </div>
          <div className="rounded-md border border-primary/30 bg-primary/5 px-3 py-2">
            <div className="flex items-center gap-1 text-[11px] text-primary">
              <Award className="h-3 w-3" />
              <span>Unit Paling Aktif</span>
            </div>
            <div
              className="mt-0.5 truncate text-sm font-bold text-foreground"
              title={topUnit ? `${topUnit.unitName} (${topUnit.value})` : undefined}
            >
              {topUnit ? `${topUnit.unitCode} (${topUnit.value})` : '—'}
            </div>
          </div>
        </div>
      </CardHeader>

      <CardContent className="pt-2">
        {slices.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-muted/20 px-6 py-12 text-center">
            <PieChart className="h-8 w-8 text-muted-foreground/60" />
            <p className="mt-2 text-sm font-medium text-foreground">
              Belum ada aktivitas {activeMetricMeta.shortUnit} pada {periodLabel}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Pilih periode tahun/bulan lain atau kategori metrik lain untuk melihat distribusi
              unit.
            </p>
          </div>
        ) : (
          <div className="grid items-center gap-6 lg:grid-cols-12">
            {/* Donut SVG Interaktif */}
            <div className="flex min-w-0 flex-col items-center justify-center lg:col-span-5">
              <div className="relative aspect-square w-full max-w-[260px] sm:max-w-[300px] lg:max-w-[340px]">
                <svg
                  viewBox="0 0 260 260"
                  role="img"
                  aria-label={`Diagram donut ${activeMetricMeta.label} per unit (${periodLabel}), total ${total} ${activeMetricMeta.shortUnit}`}
                  className="h-full w-full -rotate-90 overflow-visible"
                >
                  {/* Lingkaran latar belakang */}
                  <circle
                    cx="130"
                    cy="130"
                    r={radius}
                    fill="none"
                    stroke="var(--muted)"
                    strokeWidth="34"
                    opacity="0.45"
                  />

                  {geometry.map(({ slice, dashLength, dashOffset }) => {
                    const isFocused = activeKey === slice.key;
                    const isDimmed = activeKey !== null && !isFocused;

                    return (
                      <circle
                        key={slice.key}
                        cx="130"
                        cy="130"
                        r={radius}
                        fill="none"
                        stroke={slice.colorVar}
                        strokeWidth={isFocused ? 40 : 34}
                        strokeDasharray={`${dashLength} ${circumference}`}
                        strokeDashoffset={dashOffset}
                        strokeLinecap="butt"
                        opacity={isDimmed ? 0.35 : 1}
                        className="cursor-pointer transition-all duration-300 ease-out motion-reduce:transition-none"
                        onMouseEnter={() => setActiveKey(slice.key)}
                        onMouseLeave={() => setActiveKey(null)}
                        onClick={() =>
                          setActiveKey((prev) => (prev === slice.key ? null : slice.key))
                        }
                      >
                        <title>
                          {slice.unitName}: {slice.value} {activeMetricMeta.shortUnit} (
                          {slice.percentage.toFixed(1)}%)
                        </title>
                      </circle>
                    );
                  })}
                </svg>

                {/* Label Tengah Donut */}
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-12 text-center">
                  {activeSlice ? (
                    <>
                      <span className="max-w-full truncate rounded-full bg-muted px-2.5 py-0.5 font-mono text-xs font-semibold text-foreground">
                        {activeSlice.unitCode}
                      </span>
                      <span className="mt-1.5 text-3xl font-bold tabular-nums leading-tight text-foreground sm:text-4xl">
                        {activeSlice.value}
                      </span>
                      <span className="text-xs font-semibold tabular-nums text-primary">
                        {activeSlice.percentage.toFixed(1)}%
                      </span>
                      <span className="mt-1 line-clamp-2 max-w-full text-[11px] leading-snug text-muted-foreground">
                        {activeSlice.unitName}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="text-xs font-medium text-muted-foreground">
                        Total {activeMetricMeta.label}
                      </span>
                      <span className="mt-1 text-4xl font-bold tabular-nums leading-tight text-foreground sm:text-5xl">
                        {total}
                      </span>
                      <span className="mt-1 text-xs text-muted-foreground">
                        {data.units.length} unit aktif
                      </span>
                    </>
                  )}
                </div>
              </div>
              <p className="mt-3 text-center text-xs text-muted-foreground">
                Arahkan kursor atau klik irisan/unit untuk menyorot rincian.
              </p>
            </div>

            {/* Peringkat & Legenda Interaktif */}
            <div className="min-w-0 space-y-2 lg:col-span-7">
              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                <span className="truncate">Peringkat Keaktifan Unit</span>
                <span className="shrink-0">Jumlah &amp; Proporsi</span>
              </div>

              <div className="space-y-1.5">
                {slices.map((slice, idx) => {
                  const isFocused = activeKey === slice.key;
                  const isDimmed = activeKey !== null && !isFocused;

                  return (
                    <button
                      key={slice.key}
                      type="button"
                      onMouseEnter={() => setActiveKey(slice.key)}
                      onMouseLeave={() => setActiveKey(null)}
                      onFocus={() => setActiveKey(slice.key)}
                      onBlur={() => setActiveKey(null)}
                      onClick={() =>
                        setActiveKey((prev) => (prev === slice.key ? null : slice.key))
                      }
                      aria-pressed={isFocused}
                      className={cn(
                        'flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition-all duration-200 ease-out motion-reduce:transition-none',
                        isFocused
                          ? 'border-primary/60 bg-primary/5 shadow-xs'
                          : 'border-border/80 bg-card hover:border-border hover:bg-muted/40',
                        isDimmed && 'opacity-55',
                      )}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <span className="w-5 shrink-0 font-mono text-[11px] font-semibold tabular-nums text-muted-foreground">
                          {slice.isOther ? '••' : `#${idx + 1}`}
                        </span>
                        <span
                          aria-hidden="true"
                          className="h-3 w-3 shrink-0 rounded-full ring-2 ring-background"
                          style={{ backgroundColor: slice.colorVar }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-semibold text-foreground">
                              {slice.unitCode}
                            </span>
                            <span className="truncate text-xs font-semibold text-foreground">
                              {slice.unitName}
                            </span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[10.5px] tabular-nums text-muted-foreground">
                            <span>Dok: {slice.documents}</span>
                            <span aria-hidden="true">•</span>
                            <span>SM: {slice.incomingLetters}</span>
                            <span aria-hidden="true">•</span>
                            <span>SK: {slice.outgoingLetters}</span>
                          </div>
                        </div>
                      </div>

                      <div className="shrink-0 text-right tabular-nums">
                        <div className="text-xs font-bold text-foreground">{slice.value}</div>
                        <div className="text-[11px] font-medium text-primary">
                          {slice.percentage.toFixed(1)}%
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
