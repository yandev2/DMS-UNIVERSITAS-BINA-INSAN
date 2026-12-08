import { describe, expect, it } from 'vitest';
import { buildStandardDocumentPath, buildStandardLetterPath } from '../files/document-naming.js';
import { DEFAULT_NUMBER_FORMAT, formatDocumentNumber } from './document-numbering.js';

describe('Document Naming & Numbering Engine', () => {
  it('generates standardized directory and filename with max 80-char slug', () => {
    const res = buildStandardDocumentPath({
      unitCode: 'FIT',
      categoryCode: 'SK-AKD',
      title:
        'Surat Keputusan Pengangkatan Dosen Tetap & Jadwal Perkuliahan Semester Ganjil Tahun Akademik 2026/2027 Sangat Panjang Sekali',
      extension: '.PDF',
      date: new Date('2026-12-03T10:00:00Z'),
    });

    expect(res.directory).toBe('documents/2026/12/FIT');
    expect(res.fileName.startsWith('2026-FIT-SK-AKD-')).toBe(true);
    expect(res.fileName.endsWith('.pdf')).toBe(true);
    const slugPart = res.fileName.replace('2026-FIT-SK-AKD-', '').replace('.pdf', '');
    expect(slugPart.length).toBeLessThanOrEqual(80);
  });

  it('builds standardized incoming & outgoing letter paths', () => {
    const inc = buildStandardLetterPath({
      kind: 'incoming',
      unitCode: 'REKTORAT',
      subject: 'Undangan Rapat LLDIKTI',
      extension: 'pdf',
      date: new Date('2026-03-15T10:00:00Z'),
    });
    expect(inc.relativePath).toBe(
      'letters/incoming/2026/03/REKTORAT/2026-REKTORAT-SM-undangan-rapat-lldikti.pdf',
    );
  });

  it('formats number tokens {seq}, {seq:4}, {unit}, {cat}, {roman_month}, {month}, {year}', () => {
    const formatted = formatDocumentNumber(DEFAULT_NUMBER_FORMAT, {
      sequenceNumber: 7,
      unitCode: 'FIT/TI',
      categoryCode: 'SKL',
      date: new Date('2026-12-03T00:00:00Z'),
    });
    expect(formatted).toBe('007/UNIVBI.FIT/TI/SKL/XII/2026');

    const pad4 = formatDocumentNumber('{seq:4}/{unit}/{month}/{year}', {
      sequenceNumber: 12,
      unitCode: 'BAAK',
      categoryCode: 'SK',
      date: new Date('2026-02-10T00:00:00Z'),
    });
    expect(pad4).toBe('0012/BAAK/02/2026');
  });
});
