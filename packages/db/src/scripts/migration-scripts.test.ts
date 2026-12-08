import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeMaterializedPaths,
  inferCategoryDomain,
  mapLegacyRoleName,
  mapLegacyUnitCode,
} from './migrate-from-legacy.js';
import { verifyFileChecksum } from './verify-storage-integrity.js';

describe('Fase 10 — Legacy ETL Mapping & SHA-256 Integrity Verification', () => {
  it('memetakan kode unit sistem Laravel lama (SDM-KEU, PUSKOM, LPPM, PERPUS) secara tepat', () => {
    expect(mapLegacyUnitCode('PUSKOM')).toBe('UPT-LABKOM');
    expect(mapLegacyUnitCode('LPPM')).toBe('UPT-LPPM');
    expect(mapLegacyUnitCode('PERPUS')).toBe('UPT-PERPUS');

    // Pemecahan SDM-KEU menjadi SDM vs TLK berbasis konteks
    expect(mapLegacyUnitCode('SDM-KEU', { title: 'SK Pengangkatan Dosen Tetap' })).toBe('SDM');
    expect(
      mapLegacyUnitCode('SDM-KEU', {
        title: 'MoU Kerjasama & Pengelolaan Sarpras Kampus',
      }),
    ).toBe('TLK');
    expect(mapLegacyUnitCode('HUMAS')).toBe('HUMAS');
  });

  it('memetakan role legacy warek ke warek_1 atau warek_2 serta menormalisasi role lama', () => {
    expect(mapLegacyRoleName('warek', { unitCode: 'WAREK1' })).toBe('warek_1');
    expect(mapLegacyRoleName('warek', { unitCode: 'WAREK2' })).toBe('warek_2');
    expect(
      mapLegacyRoleName('warek', {
        email: 'wakhid@univbinainsan.ac.id',
        warekOverrides: { 'wakhid@univbinainsan.ac.id': 'warek_2' },
      }),
    ).toBe('warek_2');
    expect(mapLegacyRoleName('spmi')).toBe('ketua_spmi');
    expect(mapLegacyRoleName('kepala_biro')).toBe('kepala_unit');
    expect(mapLegacyRoleName('staf')).toBe('staf_unit');
  });

  it('menghitung materialized_path hierarki unit dan menyimpulkan CategoryDomain secara akurat', () => {
    const paths = computeMaterializedPaths([
      { id: 1, code: 'REKTORAT', parentId: null },
      { id: 2, code: 'WAREK1', parentId: 1 },
      { id: 3, code: 'BAAK', parentId: 2 },
      { id: 4, code: 'FESH', parentId: 1 },
      { id: 5, code: 'PRODI-MNJ', parentId: 4 },
    ]);

    expect(paths.get(1)).toBe('REKTORAT');
    expect(paths.get(2)).toBe('REKTORAT.WAREK1');
    expect(paths.get(3)).toBe('REKTORAT.WAREK1.BAAK');
    expect(paths.get(5)).toBe('REKTORAT.FESH.PRODI-MNJ');

    expect(inferCategoryDomain('Peraturan Senat Universitas')).toBe('senate_policy');
    expect(inferCategoryDomain('Dokumen AMI & Standar SPMI')).toBe('quality_assurance');
    expect(inferCategoryDomain('SK Penelitian & Pengabdian LPPM')).toBe('research_community');
    expect(inferCategoryDomain('Nota Kesepahaman MoU Kerjasama')).toBe('governance_cooperation');
    expect(inferCategoryDomain('SK Kepegawaian & Honor Dosen')).toBe('hr_finance');
  });

  it('memverifikasi integritas SHA-256 berkas fisik (ok, mismatch, unhashed, missing)', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dms-sha-test-'));
    try {
      const sampleFile = path.join(tmpDir, 'sample.pdf');
      const content = Buffer.from('%PDF-1.4\nDMS UNIVBI Integrity Test\n');
      await fs.writeFile(sampleFile, content);

      const expectedHash = crypto.createHash('sha256').update(content).digest('hex');

      const okRes = await verifyFileChecksum(sampleFile, expectedHash);
      expect(okRes.status).toBe('ok');
      expect(okRes.actualHash).toBe(expectedHash);

      const unhashedRes = await verifyFileChecksum(sampleFile, null);
      expect(unhashedRes.status).toBe('unhashed');
      expect(unhashedRes.actualHash).toBe(expectedHash);

      const mismatchRes = await verifyFileChecksum(sampleFile, '0'.repeat(64));
      expect(mismatchRes.status).toBe('mismatch');

      const missingRes = await verifyFileChecksum(path.join(tmpDir, 'not-found.pdf'), expectedHash);
      expect(missingRes.status).toBe('missing');
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
