import { describe, expect, it } from 'vitest';
import {
  sanitizeSpreadsheetCell,
  sanitizeSpreadsheetUrl,
  toRomanMonth,
} from './spreadsheet-sanitizer.js';

describe('SpreadsheetSanitizer', () => {
  it('escapes dangerous Excel formula prefixes', () => {
    expect(sanitizeSpreadsheetCell('=SUM(A1:A5)')).toBe("'=SUM(A1:A5)");
    expect(sanitizeSpreadsheetCell('+cmd|/C calc')).toBe("'+cmd|/C calc");
    expect(sanitizeSpreadsheetCell('-2+3')).toBe("'-2+3");
    expect(sanitizeSpreadsheetCell('@SUM(1,2)')).toBe("'@SUM(1,2)");
    expect(sanitizeSpreadsheetCell('\tpayload')).toBe("'\tpayload");
    expect(sanitizeSpreadsheetCell('\rpayload')).toBe("'\rpayload");
  });

  it('leaves safe values untouched', () => {
    expect(sanitizeSpreadsheetCell('SK Mengajar 2026')).toBe('SK Mengajar 2026');
    expect(sanitizeSpreadsheetCell('001/UNIVBI.FIT/TI/SKL/XII/2026')).toBe(
      '001/UNIVBI.FIT/TI/SKL/XII/2026',
    );
    expect(sanitizeSpreadsheetCell(null)).toBe('');
    expect(sanitizeSpreadsheetCell(undefined)).toBe('');
  });

  it('validates spreadsheet URLs strictly to http/https', () => {
    expect(sanitizeSpreadsheetUrl('https://univbi.ac.id/verify/123')).toBe(
      'https://univbi.ac.id/verify/123',
    );
    expect(sanitizeSpreadsheetUrl('http://localhost:3000')).toBe('http://localhost:3000');
    expect(sanitizeSpreadsheetUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeSpreadsheetUrl('file:///etc/passwd')).toBeNull();
    expect(sanitizeSpreadsheetUrl('')).toBeNull();
  });

  it('converts 1-based month numbers to Roman numerals', () => {
    expect(toRomanMonth(1)).toBe('I');
    expect(toRomanMonth(12)).toBe('XII');
    expect(() => toRomanMonth(0)).toThrow(RangeError);
    expect(() => toRomanMonth(13)).toThrow(RangeError);
  });
});
