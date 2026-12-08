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
