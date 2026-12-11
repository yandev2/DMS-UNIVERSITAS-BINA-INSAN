import { toRomanMonth } from './spreadsheet-sanitizer.js';

export const DEFAULT_NUMBER_FORMAT = '{seq}/UNIVBI.{unit}/{cat}/{roman_month}/{year}';
export const HIERARCHY_NUMBER_FORMAT = '{seq}/UNIVBI.{unit_hierarchy}/{cat}/{roman_month}/{year}';

export interface DocumentNumberTokenMeta {
  readonly token: string;
  readonly label: string;
  readonly description: string;
  readonly example: string;
  readonly group: 'sequence' | 'unit' | 'meta';
}

export const DOCUMENT_NUMBER_TOKENS: readonly DocumentNumberTokenMeta[] = [
  {
    token: '{seq}',
    label: 'Nomor Urut (3 digit)',
    description: 'Nomor urut otomatis 3 digit (001, 002, ...) per unit, kategori & tahun',
    example: '001',
    group: 'sequence',
  },
  {
    token: '{seq:4}',
    label: 'Nomor Urut (4 digit)',
    description: 'Nomor urut otomatis 4 digit (0001, 0002, ...); angka 4 bisa diubah 1–10',
    example: '0001',
    group: 'sequence',
  },
  {
    token: '{unit}',
    label: 'Kode Unit',
    description: 'Kode unit pengusul saja (contoh: TI, BAAK, HUMAS)',
    example: 'TI',
    group: 'unit',
  },
  {
    token: '{unit_hierarchy}',
    label: 'Induk / Sub-Unit',
    description:
      'Gaya Izin Penelitian: {INDUK}/{UNIT} untuk sub-unit non-root (FIT/TI, WAREK1/BAAK), otomatis {UNIT} untuk unit langsung di bawah Rektorat',
    example: 'FIT/TI',
    group: 'unit',
  },
  {
    token: '{parent_unit}',
    label: 'Kode Unit Induk',
    description: 'Kode unit induk langsung dari unit pengusul (contoh: FIT, WAREK1)',
    example: 'FIT',
    group: 'unit',
  },
  {
    token: '{unit_path}',
    label: 'Jalur Hierarki Penuh',
    description: 'Seluruh rantai hierarki unit non-root dipisah garis miring (contoh: FIT/TI)',
    example: 'FIT/TI',
    group: 'unit',
  },
  {
    token: '{cat}',
    label: 'Kode Kategori',
    description: 'Kode kategori dokumen (contoh: SK, BA, ARSIP)',
    example: 'SK',
    group: 'meta',
  },
  {
    token: '{roman_month}',
    label: 'Bulan Romawi',
    description: 'Bulan terbit dalam angka Romawi (I – XII)',
    example: 'XII',
    group: 'meta',
  },
  {
    token: '{month}',
    label: 'Bulan (2 digit)',
    description: 'Bulan terbit 2 digit angka (01 – 12)',
    example: '12',
    group: 'meta',
  },
  {
    token: '{year}',
    label: 'Tahun (4 digit)',
    description: 'Tahun terbit 4 digit (contoh: 2026)',
    example: '2026',
    group: 'meta',
  },
] as const;

export interface DocumentNumberFormatPreset {
  readonly id: 'single_unit' | 'hierarchy_slash' | 'parent_and_unit';
  readonly label: string;
  readonly description: string;
  readonly template: string;
}

export const DOCUMENT_NUMBER_FORMAT_PRESETS: readonly DocumentNumberFormatPreset[] = [
  {
    id: 'single_unit',
    label: 'Unit Tunggal (Standar)',
    description: 'Hanya menampilkan kode unit pengusul (mis. UNIVBI.HUMAS atau UNIVBI.TI)',
    template: DEFAULT_NUMBER_FORMAT,
  },
  {
    id: 'hierarchy_slash',
    label: 'Induk → Sub-Unit (Gaya Izin Penelitian)',
    description:
      'Otomatis {INDUK}/{SUB_UNIT} untuk sub-unit (mis. UNIVBI.FIT/TI, UNIVBI.WAREK1/BAAK)',
    template: HIERARCHY_NUMBER_FORMAT,
  },
  {
    id: 'parent_and_unit',
    label: 'Induk & Sub-Unit Terpisah',
    description: 'Memisahkan kode induk dan kode sub-unit dengan tanda hubung (mis. UNIVBI.FIT-TI)',
    template: '{seq}/UNIVBI.{parent_unit}-{unit}/{cat}/{roman_month}/{year}',
  },
] as const;

export interface UnitHierarchyInput {
  unitCode: string;
  parentUnitCode?: string | null;
  materializedPath?: string | null;
}

export interface ResolvedUnitNumberSegments {
  unit: string;
  parentUnit: string;
  unitHierarchy: string;
  unitPath: string;
}

/**
 * Menyelesaikan segmen kode unit untuk penomoran dokumen berjenjang (Opsi A):
 * - `{unit}`: kode unit pengusul
 * - `{parent_unit}`: kode unit induk langsung (fallback ke kode unit sendiri untuk root)
 * - `{unit_hierarchy}`: `{INDUK}/{UNIT}` untuk semua sub-unit yang induknya non-root
 *   (contoh: `FIT/TI`, `WAREK1/BAAK`), dan `{UNIT}` untuk unit level-2 langsung di bawah root (`HUMAS`, `FIT`) maupun root (`REKTORAT`)
 * - `{unit_path}`: jalur lengkap dari `materializedPath` tanpa segmen root (dipisah `/`)
 */
export function resolveUnitNumberSegments(input: UnitHierarchyInput): ResolvedUnitNumberSegments {
  const unit = input.unitCode.trim() || 'UNIVBI';
  const rawSegments = (input.materializedPath ?? '')
    .split('.')
    .map((s) => s.trim())
    .filter(Boolean);

  const pathParent = rawSegments.length >= 2 ? rawSegments[rawSegments.length - 2] : null;
  const resolvedParent = input.parentUnitCode?.trim() || pathParent || null;

  // Induk dianggap root jika jalur hanya 2 tingkat (contoh: REKTORAT.HUMAS -> induknya root REKTORAT)
  // atau kode induk adalah REKTORAT ketika materializedPath tidak tersedia.
  const isParentRoot =
    rawSegments.length >= 2
      ? rawSegments.length === 2
      : resolvedParent !== null && resolvedParent.toUpperCase() === 'REKTORAT';

  const unitHierarchy =
    resolvedParent && !isParentRoot && resolvedParent !== unit ? `${resolvedParent}/${unit}` : unit;

  const nonRootPathSegments = rawSegments.length > 1 ? rawSegments.slice(1) : rawSegments;
  const unitPath = nonRootPathSegments.length > 0 ? nonRootPathSegments.join('/') : unitHierarchy;

  return {
    unit,
    parentUnit: resolvedParent || unit,
    unitHierarchy,
    unitPath,
  };
}

const KNOWN_SIMPLE_TOKENS = new Set([
  'seq',
  'unit',
  'unit_hierarchy',
  'parent_unit',
  'unit_path',
  'cat',
  'roman_month',
  'month',
  'year',
]);

export interface NumberFormatValidationResult {
  valid: boolean;
  hasSeq: boolean;
  unknownTokens: string[];
  errors: string[];
}

/**
 * Memvalidasi template format penomoran dokumen:
 * - Kurung kurawal `{` dan `}` harus seimbang.
 * - Wajib mengandung minimal satu token `{seq}` atau `{seq:N}` (`N` 1..10).
 * - Seluruh token `{...}` wajib dikenali oleh sistem (mencegah typo).
 */
export function validateDocumentNumberFormat(template: string): NumberFormatValidationResult {
  const trimmed = template.trim();
  const errors: string[] = [];
  const unknownTokens: string[] = [];

  // Cek keseimbangan kurung kurawal sederhana (tanpa nesting)
  let depth = 0;
  let unbalanced = false;
  for (const ch of trimmed) {
    if (ch === '{') {
      depth++;
      if (depth > 1) {
        unbalanced = true;
        break;
      }
    } else if (ch === '}') {
      depth--;
      if (depth < 0) {
        unbalanced = true;
        break;
      }
    }
  }
  if (depth !== 0 || unbalanced) {
    errors.push('Tanda kurung kurawal { dan } pada format penomoran tidak seimbang.');
  }

  let hasSeq = false;
  const tokenRegex = /\{([^}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(trimmed)) !== null) {
    const inner = (match[1] ?? '').trim();
    if (!inner) {
      unknownTokens.push('{}');
      continue;
    }
    const seqPadMatch = /^seq:(\d+)$/.exec(inner);
    if (inner === 'seq') {
      hasSeq = true;
      continue;
    }
    if (seqPadMatch) {
      const width = Number(seqPadMatch[1]);
      if (width >= 1 && width <= 10) {
        hasSeq = true;
        continue;
      }
      unknownTokens.push(`{${inner}}`);
      continue;
    }
    if (!KNOWN_SIMPLE_TOKENS.has(inner)) {
      unknownTokens.push(`{${inner}}`);
    }
  }

  if (!hasSeq) {
    errors.push('Format penomoran wajib mengandung token {seq} atau {seq:N} agar nomor unik.');
  }

  if (unknownTokens.length > 0) {
    errors.push(`Token tidak dikenal: ${unknownTokens.join(', ')}.`);
  }

  return {
    valid: errors.length === 0,
    hasSeq,
    unknownTokens,
    errors,
  };
}

export interface NumberFormatParams {
  /** Nomor urut numerik (untuk penerbitan resmi) atau `'placeholder'` (menghasilkan `XXX` untuk pratinjau Word). */
  sequenceNumber: number | 'placeholder';
  unitCode: string;
  parentUnitCode?: string | null;
  materializedPath?: string | null;
  categoryCode: string;
  date: Date;
}

/**
 * Memformat nomor dokumen/surat berdasarkan token resmi:
 * `{seq}`, `{seq:N}`, `{unit}`, `{unit_hierarchy}`, `{parent_unit}`, `{unit_path}`,
 * `{cat}`, `{roman_month}`, `{month}`, `{year}`.
 */
export function formatDocumentNumber(template: string, params: NumberFormatParams): string {
  const year = String(params.date.getFullYear());
  const monthNum = params.date.getMonth() + 1;
  const month = String(monthNum).padStart(2, '0');
  const romanMonth = toRomanMonth(monthNum);
  const unitSeg = resolveUnitNumberSegments({
    unitCode: params.unitCode,
    parentUnitCode: params.parentUnitCode,
    materializedPath: params.materializedPath,
  });

  return template
    .replace(/\{seq(?::(\d+))?\}/g, (_match, padRaw?: string) => {
      const padWidth = padRaw ? Math.max(1, Math.min(10, Number(padRaw))) : 3;
      if (params.sequenceNumber === 'placeholder') {
        return 'X'.repeat(padWidth);
      }
      return String(params.sequenceNumber).padStart(padWidth, '0');
    })
    .replace(/\{unit_hierarchy\}/g, unitSeg.unitHierarchy)
    .replace(/\{parent_unit\}/g, unitSeg.parentUnit)
    .replace(/\{unit_path\}/g, unitSeg.unitPath)
    .replace(/\{unit\}/g, unitSeg.unit)
    .replace(/\{cat\}/g, params.categoryCode)
    .replace(/\{roman_month\}/g, romanMonth)
    .replace(/\{month\}/g, month)
    .replace(/\{year\}/g, year);
}
