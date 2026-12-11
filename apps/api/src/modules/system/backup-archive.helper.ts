import path from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import yauzl, { type Entry, type ZipFile } from 'yauzl';
import { BadRequestError } from '../../core/errors/app-error.js';
import { assertSafeArchiveEntry } from '../../core/files/file-validator.js';
import {
  openLocalWriteStream,
  readFileHeaderBytes,
  writeStorageFileFromStream,
} from '../../core/files/storage.js';

export interface ValidatedBackupArchiveInfo {
  entryCount: number;
  storageFileCount: number;
  totalUncompressedBytes: number;
  hasDatabaseSql: boolean;
  hasStorageEntries: boolean;
  inferredMode: 'db_only' | 'full';
  manifest: Record<string, unknown> | null;
}

const ZIP_LOCAL_HEADER_SIG = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const ZIP_EMPTY_ARCHIVE_SIG = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
const MAX_MANIFEST_BYTES = 256 * 1024; // 256 KB
const MAX_ARCHIVE_ENTRIES = 200_000;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 50 * 1024 * 1024 * 1024; // 50 GB anti Zip-Bomb

function openZipFile(absPath: string): Promise<ZipFile> {
  return new Promise((resolve, reject) => {
    yauzl.open(absPath, { lazyEntries: true, autoClose: false }, (err, zipFile) => {
      if (err || !zipFile) {
        reject(err ?? new Error('Gagal membuka berkas ZIP.'));
        return;
      }
      resolve(zipFile);
    });
  });
}

function openEntryReadStream(zipFile: ZipFile, entry: Entry): Promise<Readable> {
  return new Promise((resolve, reject) => {
    zipFile.openReadStream(entry, (err, stream) => {
      if (err || !stream) {
        reject(err ?? new Error(`Gagal membaca entri ZIP: ${entry.fileName}`));
        return;
      }
      resolve(stream);
    });
  });
}

async function readStreamToBuffer(stream: Readable, maxBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of stream) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
    total += buf.byteLength;
    if (total > maxBytes) {
      throw new BadRequestError('Ukuran metadata manifest.json terlalu besar.');
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

function isSymlinkEntry(entry: Entry): boolean {
  // Unix mode berada di 16-bit teratas externalFileAttributes; 0o120000 = S_IFLNK
  const unixMode = (entry.externalFileAttributes >>> 16) & 0o170000;
  return unixMode === 0o120000;
}

/**
 * Validasi awal 4 byte signature ZIP (PK..) tanpa membaca seluruh berkas ke RAM.
 */
export async function assertZipMagicHeader(absPath: string): Promise<void> {
  const header = await readFileHeaderBytes(absPath, 4);
  if (
    header.byteLength < 4 ||
    (!header.equals(ZIP_LOCAL_HEADER_SIG) && !header.equals(ZIP_EMPTY_ARCHIVE_SIG))
  ) {
    throw new BadRequestError('Berkas bukan arsip ZIP yang valid (signature PK tidak cocok).');
  }
}

/**
 * Inspeksi seluruh entri arsip ZIP secara streaming (membaca Central Directory saja, 0% beban RAM).
 * Memastikan:
 * - Signature ZIP valid
 * - Tidak ada symlink berbahaya
 * - Seluruh entri lolos `assertSafeArchiveEntry` (anti Zip-Slip / traversal / ekstensi berbahaya)
 * - Wajib memiliki `database.sql`
 */
export async function validateBackupZipFileStreaming(
  absZipPath: string,
): Promise<ValidatedBackupArchiveInfo> {
  await assertZipMagicHeader(absZipPath);

  let zipFile: ZipFile;
  try {
    zipFile = await openZipFile(absZipPath);
  } catch {
    throw new BadRequestError('Berkas arsip backup ZIP rusak atau tidak dapat dibaca.');
  }

  let entryCount = 0;
  let storageFileCount = 0;
  let totalUncompressedBytes = 0;
  let databaseSqlCount = 0;
  let hasStorageEntries = false;
  let manifest: Record<string, unknown> | null = null;

  try {
    await new Promise<void>((resolve, reject) => {
      zipFile.on('error', (err) => reject(err));
      zipFile.on('end', () => resolve());
      zipFile.on('entry', (entry: Entry) => {
        void (async () => {
          try {
            if (isSymlinkEntry(entry)) {
              throw new BadRequestError(
                `Entri symlink terlarang terdeteksi di dalam arsip backup: ${entry.fileName}`,
              );
            }

            const normalized = entry.fileName.replace(/\\/g, '/');
            if (normalized.endsWith('/')) {
              zipFile.readEntry();
              return;
            }

            assertSafeArchiveEntry(normalized);
            entryCount++;
            if (entryCount > MAX_ARCHIVE_ENTRIES) {
              throw new BadRequestError(
                `Jumlah berkas di dalam arsip melebihi batas aman (${MAX_ARCHIVE_ENTRIES} entri).`,
              );
            }

            totalUncompressedBytes += Math.max(0, entry.uncompressedSize);
            if (totalUncompressedBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) {
              throw new BadRequestError(
                'Ukuran total isi arsip setelah diekstrak melebihi batas aman 50 GB (indikasi Zip-Bomb).',
              );
            }

            if (normalized === 'database.sql') {
              databaseSqlCount++;
              if (databaseSqlCount > 1) {
                throw new BadRequestError(
                  'Arsip backup memuat entri database.sql ganda yang tidak valid.',
                );
              }
            } else if (
              normalized.startsWith('storage/private/') ||
              normalized.startsWith('storage/public/')
            ) {
              hasStorageEntries = true;
              storageFileCount++;
            } else if (
              normalized === 'manifest.json' &&
              entry.uncompressedSize <= MAX_MANIFEST_BYTES
            ) {
              try {
                const stream = await openEntryReadStream(zipFile, entry);
                const buf = await readStreamToBuffer(stream, MAX_MANIFEST_BYTES);
                const parsed = JSON.parse(buf.toString('utf8')) as unknown;
                if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                  manifest = parsed as Record<string, unknown>;
                }
              } catch {
                // Abaikan manifest tidak standar selama database.sql valid
              }
            }

            zipFile.readEntry();
          } catch (err) {
            reject(err);
          }
        })();
      });

      zipFile.readEntry();
    });
  } catch (err) {
    if (err instanceof BadRequestError) throw err;
    throw new BadRequestError('Berkas arsip backup ZIP rusak atau tidak valid.');
  } finally {
    zipFile.close();
  }

  if (databaseSqlCount === 0) {
    throw new BadRequestError('Arsip backup tidak memiliki database.sql yang valid.');
  }

  const manifestMode = manifest?.['mode'];
  const inferredMode: 'db_only' | 'full' =
    manifestMode === 'full' || hasStorageEntries ? 'full' : 'db_only';

  return {
    entryCount,
    storageFileCount,
    totalUncompressedBytes,
    hasDatabaseSql: true,
    hasStorageEntries,
    inferredMode,
    manifest,
  };
}

/**
 * Mengekstrak `database.sql` dari arsip ZIP secara streaming ke berkas SQL tujuan di disk.
 * Jika dump mengandung `CREATE TABLE` (hasil `pg_dump`), otomatis menyisipkan reset schema atomik
 * (`DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;`) di awal berkas agar aman di-restore.
 */
export async function extractBackupDatabaseSqlStreaming(
  absZipPath: string,
  destSqlPath: string,
): Promise<{ hasDdlSchema: boolean }> {
  // Pass 1 ringan: deteksi apakah 64 KB pertama memuat CREATE TABLE
  const detectHasDdl = async (): Promise<boolean> => {
    const zipFile = await openZipFile(absZipPath);
    try {
      return await new Promise<boolean>((resolve, reject) => {
        zipFile.on('error', (err) => reject(err));
        zipFile.on('end', () => resolve(false));
        zipFile.on('entry', (entry: Entry) => {
          const normalized = entry.fileName.replace(/\\/g, '/');
          if (normalized !== 'database.sql') {
            zipFile.readEntry();
            return;
          }
          void (async () => {
            try {
              const stream = await openEntryReadStream(zipFile, entry);
              let sample = '';
              for await (const chunk of stream) {
                sample += (
                  Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array)
                ).toString('utf8');
                if (sample.length >= 65_536) {
                  stream.destroy();
                  break;
                }
              }
              resolve(/\bCREATE\s+TABLE\b/i.test(sample));
            } catch (err) {
              reject(err);
            }
          })();
        });
        zipFile.readEntry();
      });
    } finally {
      zipFile.close();
    }
  };

  const hasDdlSchema = await detectHasDdl();

  // Pass 2: stream langsung dari ZIP entry -> destSqlPath di disk (RAM konstan)
  const zipFile = await openZipFile(absZipPath);
  try {
    await new Promise<void>((resolve, reject) => {
      let found = false;
      zipFile.on('error', (err) => reject(err));
      zipFile.on('end', () => {
        if (!found) {
          reject(new BadRequestError('Arsip backup tidak memiliki database.sql yang valid.'));
        }
      });
      zipFile.on('entry', (entry: Entry) => {
        const normalized = entry.fileName.replace(/\\/g, '/');
        if (normalized !== 'database.sql') {
          zipFile.readEntry();
          return;
        }
        found = true;
        void (async () => {
          try {
            const readStream = await openEntryReadStream(zipFile, entry);
            const out = openLocalWriteStream(destSqlPath, 'utf8');
            if (hasDdlSchema) {
              out.write('DROP SCHEMA IF EXISTS public CASCADE;\nCREATE SCHEMA public;\n');
            }
            await pipeline(readStream, out);
            resolve();
          } catch (err) {
            reject(err);
          }
        })();
      });
      zipFile.readEntry();
    });
  } finally {
    zipFile.close();
  }

  return { hasDdlSchema };
}

/**
 * Mengekstrak entri `storage/private/*` dan `storage/public/*` dari arsip ZIP secara streaming
 * satu per satu ke disk tanpa memuat seluruh arsip ke RAM.
 */
export async function extractBackupStorageEntriesStreaming(
  absZipPath: string,
  totalStorageFiles: number,
  onProgress?: (extracted: number, total: number) => Promise<void> | void,
): Promise<number> {
  if (totalStorageFiles <= 0) return 0;

  const zipFile = await openZipFile(absZipPath);
  let extracted = 0;

  try {
    await new Promise<void>((resolve, reject) => {
      zipFile.on('error', (err) => reject(err));
      zipFile.on('end', () => resolve());
      zipFile.on('entry', (entry: Entry) => {
        void (async () => {
          try {
            const normalized = entry.fileName.replace(/\\/g, '/');
            if (normalized.endsWith('/')) {
              zipFile.readEntry();
              return;
            }

            if (
              normalized.startsWith('storage/private/') ||
              normalized.startsWith('storage/public/')
            ) {
              assertSafeArchiveEntry(normalized);
              const isPrivate = normalized.startsWith('storage/private/');
              const relPath = normalized.slice(
                isPrivate ? 'storage/private/'.length : 'storage/public/'.length,
              );
              if (relPath) {
                const stream = await openEntryReadStream(zipFile, entry);
                await writeStorageFileFromStream(isPrivate ? 'private' : 'public', relPath, stream);
                extracted++;
                if (onProgress && (extracted % 10 === 0 || extracted === totalStorageFiles)) {
                  await onProgress(extracted, totalStorageFiles);
                }
              }
            }

            zipFile.readEntry();
          } catch (err) {
            reject(err);
          }
        })();
      });
      zipFile.readEntry();
    });
  } finally {
    zipFile.close();
  }

  return extracted;
}

/**
 * Menormalkan nama berkas backup unggahan eksternal agar selalu aman (`[A-Za-z0-9._-]+.zip`),
 * mempertahankan indikator mode (`-full-` atau `-db_only-`), dan menghindari tabrakan nama.
 */
export function buildSafeUploadedBackupFileName(
  rawFileName: string,
  inferredMode: 'db_only' | 'full',
): string {
  const base = path.basename(rawFileName.replace(/\\/g, '/')).replace(/\.zip$/i, '');
  const sanitized = base
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '')
    .slice(0, 80);

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const modeSegment = inferredMode === 'full' ? 'full' : 'db_only';
  const core = sanitized || 'external';
  return `backup-dms-${modeSegment}-upload-${core}-${stamp}.zip`;
}
