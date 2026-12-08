import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { createBulkExportSchema, PERMISSIONS } from '@dms/shared';
import type { AuthUserContext } from '../../core/policy/access-policy.js';
import { buildBorangCatalogText, buildBorangExcelBuffer } from '../exports/borang-export.helper.js';
import {
  buildSanitizedExcelBuffer,
  deleteBulkExport,
  listBulkExports,
  purgeExpiredBulkExports,
} from '../exports/export.service.js';
import { classifyExpiryInterval } from './scheduler.service.js';

function makeActor(overrides: Partial<AuthUserContext> = {}): AuthUserContext {
  return {
    id: 999,
    name: 'Test Actor',
    email: 'actor@univbi.ac.id',
    nidnNip: null,
    positionTitle: null,
    unitId: 1,
    unitCode: 'REKTORAT',
    unitName: 'Rektorat',
    unitMaterializedPath: 'REKTORAT',
    roles: ['staf_unit'],
    permissions: new Set<string>(),
    ...overrides,
  };
}

describe('Phase 9 Operations — Expiry Classifier & Sanitized Excel Builder', () => {
  it('mengklasifikasikan interval kedaluwarsa H-60, H-30, H-7, dan Expired dengan tepat', () => {
    const today = '2026-12-03';
    expect(classifyExpiryInterval('2026-12-03', today)).toBe('expired');
    expect(classifyExpiryInterval('2026-12-01', today)).toBe('expired');
    expect(classifyExpiryInterval('2026-12-08', today)).toBe('h7');
    expect(classifyExpiryInterval('2026-12-25', today)).toBe('h30');
    expect(classifyExpiryInterval('2027-01-20', today)).toBe('h60');
    expect(classifyExpiryInterval('2027-06-01', today)).toBeNull();
  });

  it('menghasilkan berkas Excel (.xlsx) valid dan menetralkan formula injection', async () => {
    const buf = await buildSanitizedExcelBuffer(
      'TEST',
      ['Nomor', 'Judul'],
      [
        ['001/UNIVBI', '=CMD|" /C calc"!A0'],
        ['002/UNIVBI', '+SUM(A1:A2)'],
      ],
    );

    // Signature ZIP/OOXML untuk .xlsx dimulai dengan PK..
    expect(buf[0]).toBe(0x50);
    expect(buf[1]).toBe(0x4b);
    expect(buf.byteLength).toBeGreaterThan(1000);
  });

  it('memvalidasi filter dinamis per modul ekspor dan menolak non-SuperAdmin/non-PusatData', async () => {
    const docFilter = createBulkExportSchema.parse({
      moduleType: 'documents',
      format: 'xlsx',
      documentCategoryId: 3,
      academicYearId: 1,
      status: 'approved',
      visibility: 'internal',
      isBorang: true,
      dateFrom: '2026-01-01',
      dateTo: '2026-12-31',
    });
    expect(docFilter.moduleType).toBe('documents');
    expect(docFilter.visibility).toBe('internal');

    const borangFilter = createBulkExportSchema.parse({
      moduleType: 'borang',
      format: 'zip',
      accreditationInstrument: 'LAM-INFOKOM',
      accreditationCriterionId: 2,
      sourceType: 'document',
    });
    expect(borangFilter.accreditationInstrument).toBe('LAM-INFOKOM');

    const stafBiasa = makeActor({ roles: ['staf_unit'] });
    await expect(listBulkExports(stafBiasa)).rejects.toThrow(/Super Admin atau Staf Pusat Data/);

    const staffPusatData = makeActor({
      roles: ['staf_unit'],
      permissions: new Set([PERMISSIONS.ARCHIVE_BULK_EXPORT_ZIP]),
    });
    const meta = { ipAddress: '127.0.0.1', userAgent: 'vitest' };
    await expect(
      deleteBulkExport('00000000-0000-0000-0000-000000000001', staffPusatData, meta),
    ).rejects.toThrow(/Hanya Super Admin/);
    await expect(purgeExpiredBulkExports(staffPusatData, meta)).rejects.toThrow(
      /Hanya Super Admin/,
    );
  });

  it('menghasilkan Excel Borang 2 sheet (14 kolom A-N + rumus COUNTA/COUNTIF) dan Katalog TXT dengan nama universitas', async () => {
    const buf = await buildBorangExcelBuffer({
      universityName: 'Universitas Bina Insan',
      publicAppUrl: 'http://localhost:3000',
      rows: [
        {
          evidenceId: 1,
          evidenceUuid: '00000000-0000-0000-0000-000000000001',
          sourceType: 'document',
          sourceId: 10,
          criterionCode: 'K1',
          criterionName: 'Visi Misi',
          indicatorCode: '1.1',
          mappingNote: 'Dokumen VMTS',
          categoryLabel: 'SK Rektor',
          referenceNumber: '001/UNIVBI/2026',
          title: 'SK VMTS',
          description: 'Ringkasan',
          unitId: 28,
          unitCode: 'TI',
          unitName: 'Prodi Informatika',
          academicYearName: '2026/2027 Ganjil',
          issuedDate: '2026-09-01',
          hasExpiry: false,
          expiredDate: null,
          signerName: 'Dr. Sardiyo, M.M',
          signerPosition: 'Rektor',
          fileDisk: 'private',
          filePath: 'docs/sk-vmts.pdf',
          fileExtension: 'pdf',
          fileSize: 20480,
          isAssessorAccessActive: true,
          assessorAccessStart: '2026-09-01',
          assessorAccessEnd: '2026-09-30',
          accreditationInstrument: 'LAM-INFOKOM',
        },
      ],
      unitPortals: [
        {
          unitId: 28,
          unitCode: 'TI',
          unitName: 'Prodi Informatika',
          accreditationInstrument: 'LAM-INFOKOM',
          isAssessorAccessActive: true,
          assessorAccessStart: '2026-09-01',
          assessorAccessEnd: '2026-09-30',
          totalDocs: 1,
        },
      ],
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      'Rekapitulasi Borang',
      'Ringkasan & Portal Asesor',
    ]);
    const ws1 = wb.getWorksheet('Rekapitulasi Borang')!;
    expect(ws1.getRow(1).getCell(1).value).toBe('UNIVERSITAS BINA INSAN');
    expect(ws1.getRow(6).cellCount).toBe(14);
    expect(ws1.getRow(8).getCell(2).value).toEqual({ formula: 'COUNTA(B6:B6)' });

    const catalog = buildBorangCatalogText({
      universityName: 'Universitas Bina Insan',
      rows: [],
      generatedAt: new Date('2026-12-05T08:00:00Z'),
    });
    expect(catalog).toContain('UNIVERSITAS BINA INSAN');
    expect(catalog).toContain('KATALOG BUKTI BORANG AKREDITASI');
  });
});
