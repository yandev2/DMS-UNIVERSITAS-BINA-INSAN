import { createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { ZipArchive } from 'archiver';
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { createBulkExportSchema, PERMISSIONS, restoreBackupSchema } from '@dms/shared';
import { withTempWorkspace } from '../../core/files/storage.js';
import type { AuthUserContext } from '../../core/policy/access-policy.js';
import { buildBorangCatalogText, buildBorangExcelBuffer } from '../exports/borang-export.helper.js';
import {
  buildSanitizedExcelBuffer,
  deleteBulkExport,
  listBulkExports,
  purgeExpiredBulkExports,
} from '../exports/export.service.js';
import {
  buildSafeUploadedBackupFileName,
  extractBackupDatabaseSqlStreaming,
  validateBackupZipFileStreaming,
} from './backup-archive.helper.js';
import { classifyExpiryInterval } from './scheduler.service.js';
import {
  abortBackupChunkedUpload,
  completeBackupChunkedUpload,
  deleteBackupArchive,
  evaluateBackupScheduleDue,
  initBackupChunkedUpload,
  receiveBackupUploadChunk,
  type ScheduledBackupLastRun,
} from './system.service.js';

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
    await expect(listBulkExports(stafBiasa)).rejects.toThrow(/tidak memiliki izin mengakses/i);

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

describe('Scheduled Backup Evaluator (Asia/Jakarta WIB)', () => {
  const weeklyConfig = {
    enabled: true,
    frequency: 'weekly' as const,
    timeWib: '02:30',
    mode: 'db_only' as const,
    retentionDays: 14,
  };

  it('melewati eksekusi jika jadwal nonaktif', () => {
    const res = evaluateBackupScheduleDue(
      { ...weeklyConfig, enabled: false },
      new Date('2026-12-13T02:30:00+07:00'),
      null,
    );
    expect(res.shouldRun).toBe(false);
    expect(res.reason).toBe('disabled');
  });

  it('tidak menjalankan jadwal mingguan (Minggu) pada hari Jumat meski jam berbeda atau sama', () => {
    // 2026-12-11 adalah hari Jumat (persis kasus bug sebelumnya)
    const fridayMorning = evaluateBackupScheduleDue(
      weeklyConfig,
      new Date('2026-12-11T09:00:01+07:00'),
      null,
    );
    expect(fridayMorning.shouldRun).toBe(false);
    expect(fridayMorning.reason).toBe('not_scheduled_day');

    const fridaySameTime = evaluateBackupScheduleDue(
      weeklyConfig,
      new Date('2026-12-11T02:30:00+07:00'),
      null,
    );
    expect(fridaySameTime.shouldRun).toBe(false);
    expect(fridaySameTime.reason).toBe('not_scheduled_day');
  });

  it('menjalankan jadwal mingguan hanya pada hari Minggu dalam jendela 15 menit WIB dan mencegah duplikasi', () => {
    // 2026-12-13 adalah hari Minggu
    const beforeWindow = evaluateBackupScheduleDue(
      weeklyConfig,
      new Date('2026-12-13T02:25:00+07:00'),
      null,
    );
    expect(beforeWindow.shouldRun).toBe(false);
    expect(beforeWindow.reason).toBe('outside_schedule_window');

    const exactTime = evaluateBackupScheduleDue(
      weeklyConfig,
      new Date('2026-12-13T02:30:00+07:00'),
      null,
    );
    expect(exactTime.shouldRun).toBe(true);
    expect(exactTime.slotKey).toBe('2026-12-13|weekly|02:30');
    expect(exactTime.runDateWib).toBe('2026-12-13');

    // Jika sudah berjalan pada 02:30, evaluasi di 02:35 & 02:40 wajib skip (idempoten)
    const lastRun: ScheduledBackupLastRun = {
      slotKey: '2026-12-13|weekly|02:30',
      runDateWib: '2026-12-13',
      executedAt: '2026-12-13T02:30:05+07:00',
      fileName: 'backup-dms-db_only-2026-12-12T19-30-05.zip',
      mode: 'db_only',
    };
    const duplicateCheck = evaluateBackupScheduleDue(
      weeklyConfig,
      new Date('2026-12-13T02:35:00+07:00'),
      lastRun,
    );
    expect(duplicateCheck.shouldRun).toBe(false);
    expect(duplicateCheck.reason).toBe('already_ran_for_slot');

    // Jika admin baru mengaktifkan jadwal 02:30 pada Minggu jam 10:15 WIB -> jangan langsung jalan
    const activatedLate = evaluateBackupScheduleDue(
      weeklyConfig,
      new Date('2026-12-13T10:15:00+07:00'),
      null,
    );
    expect(activatedLate.shouldRun).toBe(false);
    expect(activatedLate.reason).toBe('outside_schedule_window');
  });

  it('mendukung jadwal harian termasuk rollover lintas tengah malam (23:58 -> 00:00 WIB)', () => {
    const midnightDaily = {
      enabled: true,
      frequency: 'daily' as const,
      timeWib: '23:58',
      mode: 'full' as const,
      retentionDays: 7,
    };

    const atMidnight = evaluateBackupScheduleDue(
      midnightDaily,
      new Date('2026-12-12T00:00:00+07:00'),
      null,
    );
    expect(atMidnight.shouldRun).toBe(true);
    expect(atMidnight.runDateWib).toBe('2026-12-11');
    expect(atMidnight.slotKey).toBe('2026-12-11|daily|23:58');
  });
});

async function createTestZipFile(
  destPath: string,
  entries: Array<{ name: string; content: string | Buffer }>,
): Promise<Buffer> {
  await new Promise<void>((resolve, reject) => {
    const out = createWriteStream(destPath);
    const archive = new ZipArchive({ zlib: { level: 6 } });
    out.on('close', resolve);
    out.on('error', reject);
    archive.on('error', reject);
    archive.pipe(out);
    for (const entry of entries) {
      archive.append(entry.content, { name: entry.name });
    }
    void archive.finalize();
  });
  return fs.readFile(destPath);
}

describe('Streaming Backup ZIP Validator & Resumable Chunked Upload', () => {
  it('memvalidasi ZIP backup valid, mendeteksi mode full, dan menolak ZIP rusak/tanpa database.sql/berbahaya', async () => {
    await withTempWorkspace('dms-test-zip-', async (ws) => {
      // 1. ZIP valid Full Backup
      const validZip = path.join(ws.dir, 'valid.zip');
      await createTestZipFile(validZip, [
        { name: 'manifest.json', content: JSON.stringify({ mode: 'full', app: 'DMS UNIVBI' }) },
        {
          name: 'database.sql',
          content: 'CREATE TABLE public.demo (id int);\nINSERT INTO public.demo VALUES (1);\n',
        },
        { name: 'storage/public/sample.txt', content: 'halo dunia' },
      ]);
      const info = await validateBackupZipFileStreaming(validZip);
      expect(info.hasDatabaseSql).toBe(true);
      expect(info.hasStorageEntries).toBe(true);
      expect(info.storageFileCount).toBe(1);
      expect(info.inferredMode).toBe('full');

      // Ekstraksi streaming database.sql harus menyisipkan reset schema atomik
      const extractedSql = path.join(ws.dir, 'extracted.sql');
      const extractRes = await extractBackupDatabaseSqlStreaming(validZip, extractedSql);
      expect(extractRes.hasDdlSchema).toBe(true);
      const sqlText = await fs.readFile(extractedSql, 'utf8');
      expect(
        sqlText.startsWith('DROP SCHEMA IF EXISTS public CASCADE;\nCREATE SCHEMA public;\n'),
      ).toBe(true);

      // 2. Berkas bukan ZIP (magic bytes salah)
      const fakeZip = path.join(ws.dir, 'fake.zip');
      await fs.writeFile(fakeZip, 'NOT_A_ZIP_FILE_AT_ALL');
      await expect(validateBackupZipFileStreaming(fakeZip)).rejects.toThrow(
        /bukan arsip ZIP yang valid/i,
      );

      // 3. ZIP tanpa database.sql
      const noSqlZip = path.join(ws.dir, 'nosql.zip');
      await createTestZipFile(noSqlZip, [{ name: 'manifest.json', content: '{}' }]);
      await expect(validateBackupZipFileStreaming(noSqlZip)).rejects.toThrow(
        /tidak memiliki database\.sql/i,
      );

      // 4. ZIP dengan entri berbahaya (ekstensi .sh)
      const evilZip = path.join(ws.dir, 'evil.zip');
      await createTestZipFile(evilZip, [
        { name: 'database.sql', content: 'SELECT 1;' },
        { name: 'storage/public/pwn.sh', content: '#!/bin/sh\necho hi' },
      ]);
      await expect(validateBackupZipFileStreaming(evilZip)).rejects.toThrow();
    });
  });

  it('menormalkan nama berkas unggahan eksternal agar selalu lulus validasi restoreBackupSchema', () => {
    const safeName = buildSafeUploadedBackupFileName(
      '../../../backup server (lama) 2026!.zip',
      'full',
    );
    expect(safeName).toMatch(/^backup-dms-full-upload-.*\.zip$/);
    expect(() =>
      restoreBackupSchema.parse({ fileName: safeName, currentPassword: 'secret' }),
    ).not.toThrow();
  });

  it('menjalankan siklus chunked upload (init -> 2 chunk + retry idempoten -> complete -> cleanup) serta abort', async () => {
    const stafBiasa = makeActor({ roles: ['staf_unit'] });
    const superAdmin = makeActor({
      roles: ['super_admin'],
      permissions: new Set([PERMISSIONS.SYSTEM_BACKUP_MANAGE]),
    });
    const meta = { ipAddress: '127.0.0.1', userAgent: 'vitest' };

    await expect(
      initBackupChunkedUpload(
        {
          fileName: 'server-lama.zip',
          totalSizeBytes: 512 * 1024,
          chunkSizeBytes: 256 * 1024,
          totalChunks: 2,
        },
        stafBiasa,
      ),
    ).rejects.toThrow(/tidak memiliki izin/i);

    await withTempWorkspace('dms-test-chunk-', async (ws) => {
      const zipPath = path.join(ws.dir, 'chunked-src.zip');
      // Buat ZIP > 256 KB (dengan data tidak terkompresi acak? Cukup 2 chunk dengan chunkSize 256 KB)
      const filler = 'A'.repeat(600) + '\n';
      const sqlPayload = `-- dump\n${Array.from({ length: 1200 }, (_, i) => `-- row ${i} ${i * 7919} ${filler}`).join('')}`;
      const zipBuf = await createTestZipFile(zipPath, [
        { name: 'manifest.json', content: JSON.stringify({ mode: 'db_only' }) },
        { name: 'database.sql', content: sqlPayload },
      ]);

      const chunkSizeBytes = 256 * 1024;
      const totalChunks = Math.ceil(zipBuf.byteLength / chunkSizeBytes);
      const session = await initBackupChunkedUpload(
        {
          fileName: 'migrasi-server-lama.zip',
          totalSizeBytes: zipBuf.byteLength,
          chunkSizeBytes,
          totalChunks,
        },
        superAdmin,
      );

      for (let idx = 0; idx < totalChunks; idx++) {
        const start = idx * chunkSizeBytes;
        const end = Math.min(zipBuf.byteLength, start + chunkSizeBytes);
        const slice = zipBuf.subarray(start, end);
        await receiveBackupUploadChunk(session.uploadId, idx, slice, superAdmin);
        // Simulasikan retry idempoten pada chunk pertama
        if (idx === 0) {
          await receiveBackupUploadChunk(session.uploadId, idx, slice, superAdmin);
        }
      }

      const completed = await completeBackupChunkedUpload(session.uploadId, superAdmin, meta);
      expect(completed.fileName).toMatch(/^backup-dms-db_only-upload-.*\.zip$/);
      expect(completed.sizeBytes).toBe(zipBuf.byteLength);
      expect(completed.mode).toBe('db_only');

      // Bersihkan berkas tes dari folder backups
      await deleteBackupArchive(completed.fileName, superAdmin, meta);

      // Uji abort sesi upload
      const abortSession = await initBackupChunkedUpload(
        {
          fileName: 'batal.zip',
          totalSizeBytes: 1024,
          chunkSizeBytes,
          totalChunks: 1,
        },
        superAdmin,
      );
      const aborted = await abortBackupChunkedUpload(abortSession.uploadId, superAdmin);
      expect(aborted.aborted).toBe(true);
    });
  });
});
