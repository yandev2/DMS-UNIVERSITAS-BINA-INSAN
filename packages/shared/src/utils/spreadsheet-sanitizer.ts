const FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;
const ALLOWED_URL_PROTOCOL_REGEX = /^https?:\/\//i;

/**
 * Menetralkan potensi CSV/Excel Formula Injection pada setiap sel string.
 * Wajib diterapkan pada seluruh ekspor Excel (.xlsx) & CSV.
 */
export function sanitizeSpreadsheetCell(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  const str = String(value);
  if (str.length === 0) {
    return '';
  }
  if (FORMULA_PREFIX_REGEX.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Memvalidasi URL hyperlink Excel agar hanya mengizinkan protokol http:// atau https://.
 */
export function sanitizeSpreadsheetUrl(url: string | null | undefined): string | null {
  if (!url) {
    return null;
  }
  const trimmed = url.trim();
  if (!ALLOWED_URL_PROTOCOL_REGEX.test(trimmed)) {
    return null;
  }
  return trimmed;
}

const ROMAN_MONTHS = [
  'I',
  'II',
  'III',
  'IV',
  'V',
  'VI',
  'VII',
  'VIII',
  'IX',
  'X',
  'XI',
  'XII',
] as const;

export function toRomanMonth(month1Based: number): string {
  if (!Number.isInteger(month1Based) || month1Based < 1 || month1Based > 12) {
    throw new RangeError(`Bulan harus antara 1 sampai 12, diterima: ${month1Based}`);
  }
  return ROMAN_MONTHS[month1Based - 1]!;
}
