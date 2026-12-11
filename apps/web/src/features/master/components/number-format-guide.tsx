import { useMemo, useState } from 'react';
import {
  DOCUMENT_NUMBER_FORMAT_PRESETS,
  DOCUMENT_NUMBER_TOKENS,
  formatDocumentNumber,
  resolveUnitNumberSegments,
  validateDocumentNumberFormat,
} from '@dms/shared';
import { AlertCircle, CheckCircle2, Info, Sparkles } from 'lucide-react';
import { Select } from '@/components/ui/select';
import { cn } from '@/lib/utils';

export interface GuideUnitOption {
  id: number;
  code: string;
  name: string;
  parentId: number | null;
  materializedPath: string;
}

export interface NumberFormatGuideProps {
  value: string;
  categoryCode: string;
  units: readonly GuideUnitOption[];
  onChangeFormat: (nextFormat: string) => void;
  onInsertToken: (token: string) => void;
}

export function NumberFormatGuide({
  value,
  categoryCode,
  units,
  onChangeFormat,
  onInsertToken,
}: NumberFormatGuideProps) {
  const unitById = useMemo(() => {
    const map = new Map<number, GuideUnitOption>();
    for (const u of units) map.set(u.id, u);
    return map;
  }, [units]);

  // Pilih default unit yang punya induk non-root (mis. Prodi TI di bawah FIT) agar efek {unit_hierarchy} langsung tampak
  const defaultPreviewUnitId = useMemo(() => {
    const nested = units.find((u) => {
      const segs = u.materializedPath.split('.').filter(Boolean);
      return segs.length >= 3;
    });
    return String(nested?.id ?? units[0]?.id ?? '');
  }, [units]);

  const [previewUnitId, setPreviewUnitId] = useState<string>('');
  const effectiveUnitId = previewUnitId || defaultPreviewUnitId;
  const previewUnit = units.find((u) => String(u.id) === effectiveUnitId) ?? null;
  const parentUnit = previewUnit?.parentId ? (unitById.get(previewUnit.parentId) ?? null) : null;

  const validation = useMemo(() => validateDocumentNumberFormat(value), [value]);

  const previewResult = useMemo(() => {
    const safeCat = categoryCode.trim() || 'SK';
    const unitCode = previewUnit?.code ?? 'TI';
    const parentUnitCode = previewUnit ? (parentUnit?.code ?? null) : 'FIT';
    const materializedPath = previewUnit ? previewUnit.materializedPath : 'REKTORAT.FIT.TI';

    const rendered = formatDocumentNumber(
      value || '{seq}/UNIVBI.{unit}/{cat}/{roman_month}/{year}',
      {
        sequenceNumber: 1,
        unitCode,
        parentUnitCode,
        materializedPath,
        categoryCode: safeCat,
        date: new Date(),
      },
    );
    const segments = resolveUnitNumberSegments({
      unitCode,
      parentUnitCode,
      materializedPath,
    });
    return { rendered, segments };
  }, [value, categoryCode, previewUnit, parentUnit]);

  return (
    <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-3 text-xs">
      {/* Header & Validasi Real-Time */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-foreground">
          <Sparkles className="h-3.5 w-3.5 text-primary" />
          <span>Panduan &amp; Simulator Format Penomoran</span>
        </div>
        {validation.valid ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-success-bg px-2 py-0.5 text-[10.5px] font-medium text-success-fg">
            <CheckCircle2 className="h-3 w-3" />
            Format Valid
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-destructive-bg px-2 py-0.5 text-[10.5px] font-medium text-destructive-fg">
            <AlertCircle className="h-3 w-3" />
            Periksa Format
          </span>
        )}
      </div>

      {/* Preset Pola Cepat 1-Klik */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-medium text-muted-foreground">
          Preset Pola Cepat (klik untuk menerapkan):
        </div>
        <div className="grid gap-1.5 sm:grid-cols-3">
          {DOCUMENT_NUMBER_FORMAT_PRESETS.map((preset) => {
            const isActive = value.trim() === preset.template;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onChangeFormat(preset.template)}
                title={preset.description}
                className={cn(
                  'rounded-md border px-2.5 py-2 text-left transition-colors',
                  isActive
                    ? 'border-primary bg-primary/10 text-foreground ring-1 ring-primary/25'
                    : 'border-border bg-card text-foreground hover:border-primary/40 hover:bg-accent/40',
                )}
              >
                <div className="text-[11px] font-semibold leading-tight">{preset.label}</div>
                <div className="mt-1 truncate font-mono text-[10px] text-muted-foreground">
                  {preset.template}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Daftar Token Klik-untuk-Sisip */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-medium text-muted-foreground">
          Sisipkan Token (klik untuk menyisipkan di posisi kursor):
        </div>
        <div className="flex flex-wrap gap-1.5">
          {DOCUMENT_NUMBER_TOKENS.map((item) => (
            <button
              key={item.token}
              type="button"
              onClick={() => onInsertToken(item.token)}
              title={`${item.label}: ${item.description} (contoh: ${item.example})`}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] transition-colors',
                item.group === 'unit'
                  ? 'border-primary/35 bg-primary/5 text-foreground hover:border-primary hover:bg-primary/10'
                  : 'border-border bg-card text-foreground hover:border-primary/50 hover:bg-accent/40',
              )}
            >
              <code className="font-mono font-semibold text-primary">{item.token}</code>
              <span className="text-[10.5px] text-muted-foreground">{item.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Keterangan Ringkas Token Hierarki */}
      <div className="flex items-start gap-2 rounded-md border border-info-border/50 bg-info-bg/40 px-2.5 py-2 text-[11px] leading-relaxed text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-info-fg" />
        <div>
          Gunakan{' '}
          <code className="font-mono font-semibold text-foreground">{'{unit_hierarchy}'}</code> agar
          sub-unit otomatis memakai pola <strong className="text-foreground">Induk/Sub-Unit</strong>{' '}
          seperti Surat Izin Penelitian (contoh:{' '}
          <code className="font-mono text-foreground">FIT/TI</code> atau{' '}
          <code className="font-mono text-foreground">WAREK1/BAAK</code>), sementara unit langsung
          di bawah Rektorat tetap memakai kodenya sendiri (contoh:{' '}
          <code className="font-mono text-foreground">HUMAS</code>,{' '}
          <code className="font-mono text-foreground">FIT</code>).
        </div>
      </div>

      {/* Simulator Pratinjau Real-Time */}
      <div className="grid gap-2.5 rounded-md border border-border bg-card p-2.5 sm:grid-cols-12 sm:items-center">
        <div className="space-y-1 sm:col-span-5">
          <label
            htmlFor="cat-format-preview-unit"
            className="block text-[10.5px] font-medium text-muted-foreground"
          >
            Uji Pratinjau dengan Unit:
          </label>
          <Select
            id="cat-format-preview-unit"
            value={effectiveUnitId}
            onChange={(e) => setPreviewUnitId(e.target.value)}
            className="h-8 text-xs"
          >
            {units.length === 0 ? (
              <option value="">TI — Prodi Informatika (Induk: FIT)</option>
            ) : (
              units.map((u) => {
                const parent = u.parentId ? unitById.get(u.parentId) : null;
                return (
                  <option key={u.id} value={String(u.id)}>
                    {u.code} — {u.name}
                    {parent ? ` (Induk: ${parent.code})` : ''}
                  </option>
                );
              })
            )}
          </Select>
        </div>

        <div className="min-w-0 space-y-1 sm:col-span-7">
          <div className="text-[10.5px] font-medium text-muted-foreground">
            Simulasi Hasil Nomor Resmi:
          </div>
          <div className="truncate rounded-md border border-primary/25 bg-primary/5 px-2.5 py-1.5 font-mono text-xs font-bold text-primary">
            {previewResult.rendered}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-muted-foreground">
            <span>
              <code>{'{unit}'}</code>:{' '}
              <strong className="text-foreground">{previewResult.segments.unit}</strong>
            </span>
            <span>
              <code>{'{unit_hierarchy}'}</code>:{' '}
              <strong className="text-foreground">{previewResult.segments.unitHierarchy}</strong>
            </span>
            <span>
              <code>{'{parent_unit}'}</code>:{' '}
              <strong className="text-foreground">{previewResult.segments.parentUnit}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Pesan Error Validasi Inline */}
      {!validation.valid ? (
        <div className="space-y-0.5 rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-2 text-[11px] text-destructive">
          {validation.errors.map((err) => (
            <div key={err}>• {err}</div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
