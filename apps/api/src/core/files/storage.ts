import crypto from 'node:crypto';
import { createReadStream, createWriteStream, type ReadStream, type WriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {
  assertSafeRelativePath as rawAssertSafeRelativePath,
  buildS3ObjectKey as rawBuildS3ObjectKey,
  checkDiskWritable,
  computeSha256,
  getDiskCapacity,
  listDiskRootFiles,
  LocalDiskStorageDriver,
  measureDiskStats,
  resolveDiskRoot,
  resolveStoragePath as rawResolveStoragePath,
  S3StorageDriver,
  StorageSecurityError,
  withTempWorkspace,
  type ManagedStorageDisk,
  type S3StorageConfig,
  type StorageDiskRoots,
  type StorageDriver,
  type TempWorkspaceHandle,
  type WriteStorageResult,
} from '@dms/storage';
import { env } from '../env.js';
import { BadRequestError } from '../errors/app-error.js';

export {
  computeSha256,
  LocalDiskStorageDriver,
  S3StorageDriver,
  withTempWorkspace,
  type ManagedStorageDisk,
  type S3StorageConfig,
  type StorageDriver,
  type TempWorkspaceHandle,
  type WriteStorageResult,
};

function getDiskRoots(): StorageDiskRoots {
  return {
    privateDir: env.STORAGE_PRIVATE_DIR,
    publicDir: env.STORAGE_PUBLIC_DIR,
    backupDir: env.STORAGE_BACKUP_DIR,
  };
}

function wrapSecurityError<T>(fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    if (err instanceof StorageSecurityError) {
      throw new BadRequestError(err.message);
    }
    throw err;
  }
}

async function wrapAsyncSecurityError<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof StorageSecurityError) {
      throw new BadRequestError(err.message);
    }
    throw err;
  }
}

export function getStorageRoot(disk: ManagedStorageDisk): string {
  return resolveDiskRoot(getDiskRoots(), disk);
}

export function assertSafeRelativePath(relativePath: string): string {
  return wrapSecurityError(() => rawAssertSafeRelativePath(relativePath));
}

export function resolveStoragePath(disk: ManagedStorageDisk, relativePath: string): string {
  return wrapSecurityError(() => rawResolveStoragePath(getDiskRoots(), disk, relativePath));
}

export function buildS3ObjectKey(disk: ManagedStorageDisk, relativePath: string): string {
  return wrapSecurityError(() => rawBuildS3ObjectKey(disk, relativePath));
}

function createActiveStorageDriver(): StorageDriver {
  if (
    env.STORAGE_DRIVER !== 'local' &&
    env.STORAGE_S3_BUCKET &&
    env.STORAGE_S3_ACCESS_KEY_ID &&
    env.STORAGE_S3_SECRET_ACCESS_KEY
  ) {
    return new S3StorageDriver({
      bucket: env.STORAGE_S3_BUCKET,
      region: env.STORAGE_S3_REGION,
      accessKeyId: env.STORAGE_S3_ACCESS_KEY_ID,
      secretAccessKey: env.STORAGE_S3_SECRET_ACCESS_KEY,
      endpoint: env.STORAGE_S3_ENDPOINT,
      forcePathStyle: env.STORAGE_S3_FORCE_PATH_STYLE,
    });
  }
  return new LocalDiskStorageDriver(getDiskRoots());
}

export const storageDriver: StorageDriver = createActiveStorageDriver();

export async function writeStorageFile(
  disk: ManagedStorageDisk,
  relativePath: string,
  data: Buffer | Uint8Array,
): Promise<WriteStorageResult> {
  return wrapAsyncSecurityError(() => storageDriver.write(disk, relativePath, data));
}

export async function readStorageFile(
  disk: ManagedStorageDisk,
  relativePath: string,
): Promise<Buffer> {
  return wrapAsyncSecurityError(() => storageDriver.read(disk, relativePath));
}

export async function storageFileExists(
  disk: ManagedStorageDisk,
  relativePath: string,
): Promise<boolean> {
  return storageDriver.exists(disk, relativePath);
}

export async function deleteStorageFile(
  disk: ManagedStorageDisk,
  relativePath: string,
): Promise<void> {
  return wrapAsyncSecurityError(() => storageDriver.delete(disk, relativePath));
}

export async function getSignedStorageDownloadUrl(
  disk: ManagedStorageDisk,
  relativePath: string,
  expiresInSeconds = 300,
): Promise<string | null> {
  if (!storageDriver.getSignedDownloadUrl) return null;
  return wrapAsyncSecurityError(() =>
    storageDriver.getSignedDownloadUrl!(disk, relativePath, expiresInSeconds),
  );
}

export async function checkStorageDiskWritable(disk: ManagedStorageDisk): Promise<boolean> {
  return checkDiskWritable(getDiskRoots(), disk);
}

export async function measureStorageDiskStats(
  disk: ManagedStorageDisk,
): Promise<{ files: number; bytes: number }> {
  return measureDiskStats(getDiskRoots(), disk);
}

export async function getStorageDiskCapacity(disk: ManagedStorageDisk): Promise<{
  totalBytes: number;
  freeBytes: number;
  usedBytes: number;
  usedPct: number;
}> {
  return getDiskCapacity(getDiskRoots(), disk);
}

export async function listStorageRootFiles(
  disk: ManagedStorageDisk,
  extension?: string,
): Promise<Array<{ name: string; sizeBytes: number; mtimeMs: number; mtimeIso: string }>> {
  return listDiskRootFiles(getDiskRoots(), disk, extension);
}

export async function pruneStorageRootFiles(
  disk: ManagedStorageDisk,
  options: { cutoffMs: number; extension?: string; keepFileName?: string },
): Promise<number> {
  const files = await listStorageRootFiles(disk, options.extension);
  let pruned = 0;
  for (const f of files) {
    if (options.keepFileName && f.name === options.keepFileName) continue;
    if (f.mtimeMs < options.cutoffMs) {
      await deleteStorageFile(disk, f.name).catch(() => undefined);
      pruned++;
    }
  }
  return pruned;
}

export async function statStorageFile(
  disk: ManagedStorageDisk,
  relativePath: string,
): Promise<{ sizeBytes: number; mtimeMs: number; mtimeIso: string; absPath: string }> {
  const absPath = resolveStoragePath(disk, relativePath);
  const st = await fs.stat(absPath);
  return {
    sizeBytes: st.size,
    mtimeMs: st.mtimeMs,
    mtimeIso: st.mtime.toISOString(),
    absPath,
  };
}

export function openStorageReadStream(
  disk: ManagedStorageDisk,
  relativePath: string,
  options?: { start?: number; end?: number },
): ReadStream {
  const absPath = resolveStoragePath(disk, relativePath);
  return createReadStream(absPath, options);
}

export async function writeStorageFileFromStream(
  disk: ManagedStorageDisk,
  relativePath: string,
  source: Readable,
): Promise<{ sizeBytes: number; absPath: string }> {
  const absPath = resolveStoragePath(disk, relativePath);
  await fs.mkdir(path.dirname(absPath), { recursive: true });
  const tempPath = `${absPath}.part-${Date.now()}-${Math.floor(Math.random() * 10_000)}`;
  try {
    await pipeline(source, createWriteStream(tempPath));
    await fs.rename(tempPath, absPath);
    const st = await fs.stat(absPath);
    return { sizeBytes: st.size, absPath };
  } catch (err) {
    await fs.rm(tempPath, { force: true }).catch(() => undefined);
    throw err;
  }
}

export async function moveFileToStorage(
  sourceAbsPath: string,
  disk: ManagedStorageDisk,
  relativePath: string,
): Promise<{ sizeBytes: number; absPath: string }> {
  const absPath = resolveStoragePath(disk, relativePath);
  await fs.mkdir(path.dirname(absPath), { recursive: true });
  try {
    await fs.rename(sourceAbsPath, absPath);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'EXDEV') {
      await fs.copyFile(sourceAbsPath, absPath);
      await fs.rm(sourceAbsPath, { force: true }).catch(() => undefined);
    } else {
      throw err;
    }
  }
  const st = await fs.stat(absPath);
  return { sizeBytes: st.size, absPath };
}

export async function ensureBackupUploadStagingRoot(): Promise<string> {
  const root = path.join(getStorageRoot('backups'), '.uploads');
  await fs.mkdir(root, { recursive: true });
  return root;
}

export async function cleanupStaleBackupUploadDirs(maxAgeMs = 6 * 60 * 60 * 1000): Promise<number> {
  const root = path.join(getStorageRoot('backups'), '.uploads');
  let entries: string[];
  try {
    entries = await fs.readdir(root);
  } catch {
    return 0;
  }
  const cutoff = Date.now() - maxAgeMs;
  let removed = 0;
  for (const name of entries) {
    const dirPath = path.join(root, name);
    try {
      const st = await fs.stat(dirPath);
      if (st.mtimeMs < cutoff) {
        await fs.rm(dirPath, { recursive: true, force: true });
        removed++;
      }
    } catch {
      // Abaikan entri yang sudah terhapus paralel
    }
  }
  return removed;
}

export async function readFileHeaderBytes(absPath: string, length: number): Promise<Buffer> {
  const fh = await fs.open(absPath, 'r');
  try {
    const buf = Buffer.alloc(length);
    const { bytesRead } = await fh.read(buf, 0, length, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await fh.close();
  }
}

export function openLocalWriteStream(absPath: string, encoding?: BufferEncoding): WriteStream {
  return createWriteStream(absPath, encoding ? { encoding } : undefined);
}

export async function readLocalUtf8File(absPath: string): Promise<string> {
  return fs.readFile(absPath, 'utf8');
}

export async function writeLocalUtf8File(absPath: string, content: string): Promise<void> {
  await fs.writeFile(absPath, content, 'utf8');
}

export async function computeFileSha256Streaming(absPath: string): Promise<string> {
  const hash = crypto.createHash('sha256');
  await new Promise<void>((resolve, reject) => {
    const stream = createReadStream(absPath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', resolve);
  });
  return hash.digest('hex');
}

export async function createBackupUploadSessionFiles(
  uploadId: string,
  metaJson: string,
): Promise<string> {
  const root = await ensureBackupUploadStagingRoot();
  const sessionDir = path.join(root, uploadId);
  await fs.mkdir(path.join(sessionDir, 'received'), { recursive: true });
  await fs.writeFile(path.join(sessionDir, 'meta.json'), metaJson, 'utf8');
  const partHandle = await fs.open(path.join(sessionDir, 'archive.part'), 'w');
  await partHandle.close();
  return sessionDir;
}

export async function readBackupUploadSessionMetaJson(uploadId: string): Promise<{
  sessionDir: string;
  partPath: string;
  rawMeta: string;
} | null> {
  const root = await ensureBackupUploadStagingRoot();
  const sessionDir = path.join(root, uploadId);
  const partPath = path.join(sessionDir, 'archive.part');
  try {
    const rawMeta = await fs.readFile(path.join(sessionDir, 'meta.json'), 'utf8');
    return { sessionDir, partPath, rawMeta };
  } catch {
    return null;
  }
}

export async function writeBackupUploadChunkAtOffset(
  sessionDir: string,
  chunkIndex: number,
  offset: number,
  chunkBuffer: Buffer,
): Promise<void> {
  const partPath = path.join(sessionDir, 'archive.part');
  const fh = await fs.open(partPath, 'r+');
  try {
    await fh.write(chunkBuffer, 0, chunkBuffer.byteLength, offset);
  } finally {
    await fh.close();
  }
  await fs.writeFile(path.join(sessionDir, 'received', String(chunkIndex)), '1', 'utf8');
}

export async function inspectBackupUploadSessionState(sessionDir: string): Promise<{
  receivedChunkNames: string[];
  partSizeBytes: number;
  partPath: string;
}> {
  const partPath = path.join(sessionDir, 'archive.part');
  const [receivedChunkNames, st] = await Promise.all([
    fs.readdir(path.join(sessionDir, 'received')),
    fs.stat(partPath),
  ]);
  return {
    receivedChunkNames,
    partSizeBytes: st.size,
    partPath,
  };
}

export async function removeBackupUploadSessionDir(sessionDir: string): Promise<void> {
  await fs.rm(sessionDir, { recursive: true, force: true }).catch(() => undefined);
}
