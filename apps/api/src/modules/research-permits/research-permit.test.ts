import { describe, expect, it } from 'vitest';
import {
  buildFallbackResearchPermitPdf,
  buildResearchPermitVariables,
  formatIndonesianDate,
  resolveEffectiveTemplate,
} from './research-permit.processor.js';

describe('Research Permit Processor Helpers', () => {
  it('memformat tanggal Indonesia dengan benar', () => {
    expect(formatIndonesianDate(new Date('2026-12-03T00:00:00Z'))).toBe('3 Desember 2026');
    expect(formatIndonesianDate(new Date('2026-01-15T00:00:00Z'))).toBe('15 Januari 2026');
  });

  it('memprioritaskan template Prodi dan fallback ke Fakultas induk', () => {
    const prodiWithTpl = resolveEffectiveTemplate(
      { templatePath: 'templates/ti.docx', templateName: 'ti.docx', code: 'TI' },
      { templatePath: 'templates/fit.docx', templateName: 'fit.docx', code: 'FIT' },
    );
    expect(prodiWithTpl?.source).toBe('prodi');
    expect(prodiWithTpl?.sourceUnitCode).toBe('TI');

    const fallbackFac = resolveEffectiveTemplate(
      { templatePath: null, templateName: null, code: 'TI' },
      { templatePath: 'templates/fit.docx', templateName: 'fit.docx', code: 'FIT' },
    );
    expect(fallbackFac?.source).toBe('fakultas');
    expect(fallbackFac?.sourceUnitCode).toBe('FIT');

    const none = resolveEffectiveTemplate(
      { templatePath: null, templateName: null, code: 'TI' },
      null,
    );
    expect(none).toBeNull();
  });

  it('menyusun seluruh placeholder variabel dan menghasilkan fallback PDF valid', async () => {
    const vars = buildResearchPermitVariables({
      letterNumber: '001/UNIVBI.FIT/TI/SKL/XII/2026',
      letterDate: new Date('2026-12-03T00:00:00Z'),
      requestCode: 'IP-202612-0001',
      studentName: 'Budi Santoso',
      nim: '230101001',
      prodiName: 'Teknik Informatika',
      fakultasName: 'Fakultas Ilmu Teknik',
      degreeLevel: 'S1',
      destinationAttention: 'Kepala Dinas Kominfo Kota Lubuklinggau',
      researchLocation: 'Dinas Kominfo Kota Lubuklinggau',
      researchTitle: 'Perancangan Sistem Informasi Arsip Terpadu Berbasis Web',
      academicYearName: '2026/2027 Ganjil',
    });

    expect(vars['NOMOR_SURAT']).toBe('001/UNIVBI.FIT/TI/SKL/XII/2026');
    expect(vars['TANGGAL_SURAT']).toBe('3 Desember 2026');
    expect(vars['TUJUAN_SURAT']).toBe('Kepala Dinas Kominfo Kota Lubuklinggau');

    const pdfBuf = await buildFallbackResearchPermitPdf(vars);
    expect(pdfBuf.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    expect(pdfBuf.byteLength).toBeGreaterThan(500);
  });
});
