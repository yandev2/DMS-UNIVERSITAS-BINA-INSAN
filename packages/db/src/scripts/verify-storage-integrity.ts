import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { eq, isNull } from 'drizzle-orm';
import { createDb, createDbPool } from '../client.js';
import { documentFiles, incomingLetters, outgoingLetters } from '../schema/index.js';

dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

export type ChecksumStatus = 'ok' | 'unhashed' | 'missing' | 'mismatch';

export interface FileVerificationResult {
  status: ChecksumStatus;
  actualHash: string | null;
  expectedHash: string | null;
  sizeBytes: number | null;
}

/**
 * Memverifikasi keberadaan berkas fisik di disk dan membandingkan SHA-256 aktual dengan hash tersimpan.
 */
export async function verifyFileChecksum(
  absoluteFilePath: string,
  expectedHash: string | null | undefined,
): Promise<FileVerificationResult> {
  try {
    const buffer = await fs.readFile(absoluteFilePath);
    const actualHash = crypto.createHash('sha256').update(buffer).digest('hex');

    if (!expectedHash) {
      return {
        status: 'unhashed',
        actualHash,
        expectedHash: null,
        sizeBytes: buffer.length,
      };
    }

    const expectedNorm = expectedHash.trim().toLowerCase();
    if (actualHash !== expectedNorm) {
      return {
        status: 'mismatch',
        actualHash,
        expectedHash: expectedNorm,
        sizeBytes: buffer.length,
      };
    }

    return {
      status: 'ok',
      actualHash,
      expectedHash: expectedNorm,
      sizeBytes: buffer.length,
    };
  } catch {
    return {
      status: 'missing',
      actualHash: null,
      expectedHash: expectedHash ?? null,
      sizeBytes: null,
    };
  }
}

function resolveDiskFilePath(disk: string, relPath: string): string {
  const cleanRel = relPath.replace(/^[/\\]+/, '');
  const currentFileDir = path.dirname(fileURLToPath(import.meta.url));
  const apiDir = path.resolve(currentFileDir, '../../../../apps/api');

  const rawPrivate =
    process.env['STORAGE_PRIVATE_DIR'] ??
    process.env['STORAGE_PRIVATE_ROOT'] ??
    './storage/private';
  const rawPublic =
    process.env['STORAGE_PUBLIC_DIR'] ?? process.env['STORAGE_PUBLIC_ROOT'] ?? './storage/public';

  const basePrivate = path.isAbsolute(rawPrivate) ? rawPrivate : path.resolve(apiDir, rawPrivate);
  const basePublic = path.isAbsolute(rawPublic) ? rawPublic : path.resolve(apiDir, rawPublic);
  const root = disk === 'public' ? basePublic : basePrivate;
  return path.resolve(root, cleanRel);
}

export interface StorageIntegrityReport {
  checkedAt: string;
  backfillHashes: boolean;
  totals: {
    checked: number;
    ok: number;
    unhashed: number;
    backfilled: number;
    missing: number;
    mismatch: number;
  };
  anomalies: Array<{
    source: string;
    recordId: number;
    field: string;
    relPath: string;
    status: 'missing' | 'mismatch';
    expectedHash: string | null;
    actualHash: string | null;
  }>;
}

export async function runStorageIntegrityCli(
  argv: readonly string[],
): Promise<StorageIntegrityReport> {
  const backfillHashes = argv.includes('--backfill-hashes');
  const jsonOutput = argv.includes('--json');
  const targetDbUrl = process.env['DATABASE_URL'];

  if (!targetDbUrl) {
    throw new Error('DATABASE_URL tidak ditemukan di environment.');
  }

  const pool = createDbPool(targetDbUrl);
  const db = createDb(pool);

  const report: StorageIntegrityReport = {
    checkedAt: new Date().toISOString(),
    backfillHashes,
    totals: {
      checked: 0,
      ok: 0,
      unhashed: 0,
      backfilled: 0,
      missing: 0,
      mismatch: 0,
    },
    anomalies: [],
  };

  try {
    // 1. Cek document_files (originalFilePath + stampedFilePath)
    const files = await db.select().from(documentFiles);
    for (const f of files) {
      // Original file
      report.totals.checked++;
      const origAbs = resolveDiskFilePath(f.disk, f.originalFilePath);
      const origRes = await verifyFileChecksum(origAbs, f.fileHashSha256);

      if (origRes.status === 'ok') {
        report.totals.ok++;
      } else if (origRes.status === 'unhashed') {
        report.totals.unhashed++;
        if (backfillHashes && origRes.actualHash) {
          await db
            .update(documentFiles)
            .set({ fileHashSha256: origRes.actualHash, updatedAt: new Date() })
            .where(eq(documentFiles.id, f.id));
          report.totals.backfilled++;
        }
      } else {
        report.totals[origRes.status]++;
        report.anomalies.push({
          source: 'document_files',
          recordId: f.id,
          field: 'original_file_path',
          relPath: f.originalFilePath,
          status: origRes.status,
          expectedHash: origRes.expectedHash,
          actualHash: origRes.actualHash,
        });
      }

      // Stamped file (bila ada)
      if (f.stampedFilePath) {
        report.totals.checked++;
        const stampAbs = resolveDiskFilePath(f.disk, f.stampedFilePath);
        const stampRes = await verifyFileChecksum(stampAbs, f.stampedFileHashSha256);

        if (stampRes.status === 'ok') {
          report.totals.ok++;
        } else if (stampRes.status === 'unhashed') {
          report.totals.unhashed++;
          if (backfillHashes && stampRes.actualHash) {
            await db
              .update(documentFiles)
              .set({ stampedFileHashSha256: stampRes.actualHash, updatedAt: new Date() })
              .where(eq(documentFiles.id, f.id));
            report.totals.backfilled++;
          }
        } else {
          report.totals[stampRes.status]++;
          report.anomalies.push({
            source: 'document_files',
            recordId: f.id,
            field: 'stamped_file_path',
            relPath: f.stampedFilePath,
            status: stampRes.status,
            expectedHash: stampRes.expectedHash,
            actualHash: stampRes.actualHash,
          });
        }
      }
    }

    // 2. Cek keberadaan berkas fisik incoming_letters
    const inLetters = await db
      .select({
        id: incomingLetters.id,
        originalFilePath: incomingLetters.originalFilePath,
        stampedFilePath: incomingLetters.stampedFilePath,
      })
      .from(incomingLetters)
      .where(isNull(incomingLetters.deletedAt));

    for (const l of inLetters) {
      for (const [field, rel] of [
        ['original_file_path', l.originalFilePath],
        ['stamped_file_path', l.stampedFilePath],
      ] as const) {
        if (!rel) continue;
        report.totals.checked++;
        const res = await verifyFileChecksum(resolveDiskFilePath('private', rel), null);
        if (res.status === 'missing') {
          report.totals.missing++;
          report.anomalies.push({
            source: 'incoming_letters',
            recordId: l.id,
            field,
            relPath: rel,
            status: 'missing',
            expectedHash: null,
            actualHash: null,
          });
        } else {
          report.totals.ok++;
        }
      }
    }

    // 3. Cek keberadaan berkas fisik outgoing_letters
    const outLetters = await db
      .select({
        id: outgoingLetters.id,
        originalFilePath: outgoingLetters.originalFilePath,
        stampedFilePath: outgoingLetters.stampedFilePath,
      })
      .from(outgoingLetters)
      .where(isNull(outgoingLetters.deletedAt));

    for (const l of outLetters) {
      for (const [field, rel] of [
        ['original_file_path', l.originalFilePath],
        ['stamped_file_path', l.stampedFilePath],
      ] as const) {
        if (!rel) continue;
        report.totals.checked++;
        const res = await verifyFileChecksum(resolveDiskFilePath('private', rel), null);
        if (res.status === 'missing') {
          report.totals.missing++;
          report.anomalies.push({
            source: 'outgoing_letters',
            recordId: l.id,
            field,
            relPath: rel,
            status: 'missing',
            expectedHash: null,
            actualHash: null,
          });
        } else {
          report.totals.ok++;
        }
      }
    }

    if (jsonOutput) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log('[VERIFY STORAGE SHA-256] Ringkasan:', JSON.stringify(report.totals));
      if (report.anomalies.length > 0) {
        console.error(
          `[VERIFY STORAGE SHA-256] Ditemukan ${report.anomalies.length} anomali berkas:`,
          JSON.stringify(report.anomalies.slice(0, 20), null, 2),
        );
      } else {
        console.log('[VERIFY STORAGE SHA-256] Semua berkas fisik valid & cocok.');
      }
    }

    return report;
  } finally {
    await pool.end();
  }
}

const isDirectRun =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  runStorageIntegrityCli(process.argv.slice(2))
    .then((report) => {
      if (report.totals.missing > 0 || report.totals.mismatch > 0) {
        process.exit(1);
      }
    })
    .catch((err) => {
      console.error('[VERIFY STORAGE SHA-256] Gagal:', err);
      process.exit(1);
    });
}
