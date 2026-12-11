import { describe, expect, it } from 'vitest';
import {
  createDocumentCategorySchema,
  HIERARCHY_NUMBER_FORMAT,
  validateDocumentNumberFormat,
} from '@dms/shared';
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

  it('resolves {unit_hierarchy}, {parent_unit}, and {unit_path} across root, level-2, and nested units (Opsi A)', () => {
    const date = new Date('2026-12-11T00:00:00Z');

    // Prodi TI di bawah FIT (sub-unit non-root -> FIT/TI)
    const prodiNumber = formatDocumentNumber(HIERARCHY_NUMBER_FORMAT, {
      sequenceNumber: 1,
      unitCode: 'TI',
      parentUnitCode: 'FIT',
      materializedPath: 'REKTORAT.FIT.TI',
      categoryCode: 'SK',
      date,
    });
    expect(prodiNumber).toBe('001/UNIVBI.FIT/TI/SK/XII/2026');

    // Biro BAAK di bawah WAREK1 (sub-unit non-root -> WAREK1/BAAK)
    const bureauNumber = formatDocumentNumber(HIERARCHY_NUMBER_FORMAT, {
      sequenceNumber: 5,
      unitCode: 'BAAK',
      parentUnitCode: 'WAREK1',
      materializedPath: 'REKTORAT.WAREK1.BAAK',
      categoryCode: 'BA',
      date,
    });
    expect(bureauNumber).toBe('005/UNIVBI.WAREK1/BAAK/BA/XII/2026');

    // Unit level-2 langsung di bawah REKTORAT (HUMAS -> tetap HUMAS tanpa dobel REKTORAT/)
    const level2Number = formatDocumentNumber(HIERARCHY_NUMBER_FORMAT, {
      sequenceNumber: 9,
      unitCode: 'HUMAS',
      parentUnitCode: 'REKTORAT',
      materializedPath: 'REKTORAT.HUMAS',
      categoryCode: 'ND',
      date,
    });
    expect(level2Number).toBe('009/UNIVBI.HUMAS/ND/XII/2026');

    // Root REKTORAT -> tetap REKTORAT
    const rootNumber = formatDocumentNumber(HIERARCHY_NUMBER_FORMAT, {
      sequenceNumber: 3,
      unitCode: 'REKTORAT',
      parentUnitCode: null,
      materializedPath: 'REKTORAT',
      categoryCode: 'SK',
      date,
    });
    expect(rootNumber).toBe('003/UNIVBI.REKTORAT/SK/XII/2026');

    // Placeholder Word preview & token terpisah {parent_unit}-{unit}
    const wordPreview = formatDocumentNumber(
      '{seq}/UNIVBI.{parent_unit}-{unit}/{cat}/{roman_month}/{year}',
      {
        sequenceNumber: 'placeholder',
        unitCode: 'TI',
        parentUnitCode: 'FIT',
        materializedPath: 'REKTORAT.FIT.TI',
        categoryCode: 'ARSIP',
        date,
      },
    );
    expect(wordPreview).toBe('XXX/UNIVBI.FIT-TI/ARSIP/XII/2026');
  });

  it('validates document numberFormat tokens and rejects missing {seq} or unknown typos', () => {
    expect(validateDocumentNumberFormat(HIERARCHY_NUMBER_FORMAT).valid).toBe(true);
    expect(validateDocumentNumberFormat('{seq:4}/UNIVBI.{unit_path}/{cat}/{year}').valid).toBe(
      true,
    );

    const noSeq = validateDocumentNumberFormat('UNIVBI.{unit}/{cat}/{year}');
    expect(noSeq.valid).toBe(false);
    expect(noSeq.hasSeq).toBe(false);

    const typo = validateDocumentNumberFormat('{seq}/UNIVBI.{unitt}/{cat}/{tahun}');
    expect(typo.valid).toBe(false);
    expect(typo.unknownTokens).toEqual(['{unitt}', '{tahun}']);

    const unbalanced = validateDocumentNumberFormat('{seq}/UNIVBI.{unit/{cat}');
    expect(unbalanced.valid).toBe(false);

    // Pastikan schema Zod kategori dokumen juga menolak format invalid
    const parsedInvalid = createDocumentCategorySchema.safeParse({
      name: 'Tes Kategori',
      slug: 'tes-kategori',
      code: 'TES',
      numberFormat: 'UNIVBI.{unit}/{cat}',
    });
    expect(parsedInvalid.success).toBe(false);
  });
});
