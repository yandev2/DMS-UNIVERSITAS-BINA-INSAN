import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import crypto from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export type ManagedStorageDisk = 'private' | 'public' | 'backups';

export class StorageSecurityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StorageSecurityError';
  }
}

export interface StorageDiskRoots {
  privateDir: string;
  publicDir: string;
  backupDir: string;
}

export interface WriteStorageResult {
  fullPath: string;
  relativePath: string;
  size: number;
  sha256: string;
}

export interface StorageDriver {
  readonly driverName: 'local' | 's3';
  write(
    disk: ManagedStorageDisk,
    relativePath: string,
    data: Buffer | Uint8Array,
  ): Promise<WriteStorageResult>;
  read(disk: ManagedStorageDisk, relativePath: string): Promise<Buffer>;
  exists(disk: ManagedStorageDisk, relativePath: string): Promise<boolean>;
  delete(disk: ManagedStorageDisk, relativePath: string): Promise<void>;
  getSignedDownloadUrl?(
    disk: ManagedStorageDisk,
    relativePath: string,
    expiresInSeconds?: number,
  ): Promise<string | null>;
}

export interface S3StorageConfig {
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  endpoint?: string;
  forcePathStyle?: boolean;
}

export interface TempWorkspaceHandle {
  readonly dir: string;
  resolve(...segments: string[]): string;
  mkdir(relativeDir: string): Promise<string>;
  writeFile(relativePath: string, data: Buffer | Uint8Array): Promise<string>;
  readFile(relativePath: string): Promise<Buffer>;
}

export function resolveDiskRoot(roots: StorageDiskRoots, disk: ManagedStorageDisk): string {
  const configured =
    disk === 'private' ? roots.privateDir : disk === 'public' ? roots.publicDir : roots.backupDir;
  return path.resolve(process.cwd(), configured);
}

export function assertSafeRelativePath(relativePath: string): string {
  if (!relativePath || relativePath.includes('\0')) {
    throw new StorageSecurityError('Path berkas tidak valid.');
  }
  if (
    /^[a-zA-Z]:/.test(relativePath) ||
    relativePath.startsWith('/') ||
    relativePath.startsWith('\\')
  ) {
    throw new StorageSecurityError('Path berkas harus relatif terhadap root storage.');
  }

  const normalized = relativePath.replace(/\\/g, '/').replace(/\/+/g, '/');
  const segments = normalized.split('/');
  if (segments.some((seg) => seg === '..' || seg === '.')) {
    throw new StorageSecurityError('Path traversal terdeteksi dan ditolak.');
  }

  return normalized;
}

export function resolveStoragePath(
  roots: StorageDiskRoots,
  disk: ManagedStorageDisk,
  relativePath: string,
): string {
  const safeRel = assertSafeRelativePath(relativePath);
  const root = resolveDiskRoot(roots, disk);
  const fullPath = path.resolve(root, safeRel);

  const normalizedRoot = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
  if (!fullPath.startsWith(normalizedRoot) && fullPath !== root) {
    throw new StorageSecurityError('Akses path di luar direktori storage ditolak.');
  }
  return fullPath;
}

export function buildS3ObjectKey(disk: ManagedStorageDisk, relativePath: string): string {
  const safeRel = assertSafeRelativePath(relativePath);
  return `${disk}/${safeRel}`;
}

export function computeSha256(buffer: Buffer | Uint8Array): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

async function assertNoSymlinkEscape(root: string, targetPath: string): Promise<void> {
  const realRoot = await fs.realpath(root);
  const normalizedRealRoot = realRoot.endsWith(path.sep) ? realRoot : `${realRoot}${path.sep}`;
  const realTarget = await fs.realpath(targetPath);

  if (realTarget !== realRoot && !realTarget.startsWith(normalizedRealRoot)) {
    throw new StorageSecurityError('Akses symlink di luar direktori storage ditolak.');
  }
}

export class LocalDiskStorageDriver implements StorageDriver {
  public readonly driverName = 'local' as const;

  constructor(private readonly roots: StorageDiskRoots) {}

  async write(
    disk: ManagedStorageDisk,
    relativePath: string,
    data: Buffer | Uint8Array,
  ): Promise<WriteStorageResult> {
    const safeRel = assertSafeRelativePath(relativePath);
    const root = resolveDiskRoot(this.roots, disk);
    const fullPath = resolveStoragePath(this.roots, disk, safeRel);
    const parentDir = path.dirname(fullPath);

    await fs.mkdir(root, { recursive: true });
    await fs.mkdir(parentDir, { recursive: true });
    await assertNoSymlinkEscape(root, parentDir);

    const tmpPath = path.join(parentDir, `.tmp-${crypto.randomUUID()}`);
    try {
      await fs.writeFile(tmpPath, data);
      await fs.rename(tmpPath, fullPath);
    } catch (err) {
      await fs.unlink(tmpPath).catch(() => undefined);
      throw err;
    }

    return {
      fullPath,
      relativePath: safeRel,
      size: data.byteLength,
      sha256: computeSha256(data),
    };
  }

  async read(disk: ManagedStorageDisk, relativePath: string): Promise<Buffer> {
    const root = resolveDiskRoot(this.roots, disk);
    const fullPath = resolveStoragePath(this.roots, disk, relativePath);
    await assertNoSymlinkEscape(root, fullPath);
    return fs.readFile(fullPath);
  }

  async exists(disk: ManagedStorageDisk, relativePath: string): Promise<boolean> {
    try {
      const root = resolveDiskRoot(this.roots, disk);
      const fullPath = resolveStoragePath(this.roots, disk, relativePath);
      await fs.access(fullPath);
      await assertNoSymlinkEscape(root, fullPath);
      return true;
    } catch {
      return false;
    }
  }

  async delete(disk: ManagedStorageDisk, relativePath: string): Promise<void> {
    try {
      const root = resolveDiskRoot(this.roots, disk);
      const fullPath = resolveStoragePath(this.roots, disk, relativePath);
      await assertNoSymlinkEscape(root, fullPath);
      await fs.unlink(fullPath);
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
        throw err;
      }
    }
  }

  async getSignedDownloadUrl(): Promise<string | null> {
    return null;
  }
}

export class S3StorageDriver implements StorageDriver {
  public readonly driverName = 's3' as const;
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(config: S3StorageConfig) {
    this.bucket = config.bucket;
    this.client = new S3Client({
      region: config.region,
      ...(config.endpoint ? { endpoint: config.endpoint } : {}),
      forcePathStyle: config.forcePathStyle ?? true,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }

  async write(
    disk: ManagedStorageDisk,
    relativePath: string,
    data: Buffer | Uint8Array,
  ): Promise<WriteStorageResult> {
    const safeRel = assertSafeRelativePath(relativePath);
    const key = buildS3ObjectKey(disk, safeRel);
    const sha256 = computeSha256(data);

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: data,
        Metadata: { sha256 },
      }),
    );

    return {
      fullPath: `s3://${this.bucket}/${key}`,
      relativePath: safeRel,
      size: data.byteLength,
      sha256,
    };
  }

  async read(disk: ManagedStorageDisk, relativePath: string): Promise<Buffer> {
    const key = buildS3ObjectKey(disk, relativePath);
    const res = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    if (!res.Body) {
      throw new StorageSecurityError(`Objek storage '${key}' kosong atau tidak ditemukan.`);
    }
    const bytes = await res.Body.transformToByteArray();
    return Buffer.from(bytes);
  }

  async exists(disk: ManagedStorageDisk, relativePath: string): Promise<boolean> {
    const key = buildS3ObjectKey(disk, relativePath);
    try {
      await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return true;
    } catch {
      return false;
    }
  }

  async delete(disk: ManagedStorageDisk, relativePath: string): Promise<void> {
    const key = buildS3ObjectKey(disk, relativePath);
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  async getSignedDownloadUrl(
    disk: ManagedStorageDisk,
    relativePath: string,
    expiresInSeconds = 300,
  ): Promise<string | null> {
    const key = buildS3ObjectKey(disk, relativePath);
    const command = new GetObjectCommand({ Bucket: this.bucket, Key: key });
    return getSignedUrl(this.client, command, { expiresIn: expiresInSeconds });
  }
}

export async function withTempWorkspace<T>(
  prefix: string,
  fn: (workspace: TempWorkspaceHandle) => Promise<T>,
): Promise<T> {
  const safePrefix = prefix.replace(/[^A-Za-z0-9_-]/g, '-');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), safePrefix));

  const workspace: TempWorkspaceHandle = {
    dir,
    resolve: (...segments: string[]) => path.join(dir, ...segments),
    mkdir: async (relativeDir: string) => {
      const target = path.join(dir, assertSafeRelativePath(relativeDir));
      await fs.mkdir(target, { recursive: true });
      return target;
    },
    writeFile: async (relativePath: string, data: Buffer | Uint8Array) => {
      const target = path.join(dir, assertSafeRelativePath(relativePath));
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, data);
      return target;
    },
    readFile: async (relativePath: string) => {
      const target = path.join(dir, assertSafeRelativePath(relativePath));
      return fs.readFile(target);
    },
  };

  try {
    return await fn(workspace);
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function checkDiskWritable(
  roots: StorageDiskRoots,
  disk: ManagedStorageDisk,
): Promise<boolean> {
  try {
    const dir = resolveDiskRoot(roots, disk);
    await fs.mkdir(dir, { recursive: true });
    await fs.access(dir, fsConstants.R_OK | fsConstants.W_OK);
    return true;
  } catch {
    return false;
  }
}

export async function measureDiskStats(
  roots: StorageDiskRoots,
  disk: ManagedStorageDisk,
): Promise<{ files: number; bytes: number }> {
  const root = resolveDiskRoot(roots, disk);
  let files = 0;
  let bytes = 0;

  async function walk(dir: string): Promise<void> {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        await walk(full);
      } else if (ent.isFile()) {
        files++;
        const st = await fs.stat(full).catch(() => null);
        if (st) bytes += st.size;
      }
    }
  }

  await walk(root);
  return { files, bytes };
}

export async function getDiskCapacity(
  roots: StorageDiskRoots,
  disk: ManagedStorageDisk,
): Promise<{ totalBytes: number; freeBytes: number; usedBytes: number; usedPct: number }> {
  const root = resolveDiskRoot(roots, disk);
  let totalBytes = 0;
  let freeBytes = 0;
  try {
    const st = await fs.statfs(root);
    totalBytes = Number(st.blocks) * Number(st.bsize);
    freeBytes = Number(st.bavail) * Number(st.bsize);
  } catch {
    // Fallback if statfs unsupported
  }
  const usedBytes = Math.max(0, totalBytes - freeBytes);
  const usedPct = totalBytes > 0 ? Math.round((usedBytes / totalBytes) * 1000) / 10 : 0;
  return { totalBytes, freeBytes, usedBytes, usedPct };
}

export async function listDiskRootFiles(
  roots: StorageDiskRoots,
  disk: ManagedStorageDisk,
  extension?: string,
): Promise<Array<{ name: string; sizeBytes: number; mtimeMs: number; mtimeIso: string }>> {
  const root = resolveDiskRoot(roots, disk);
  let entries;
  try {
    entries = await fs.readdir(root, { withFileTypes: true });
  } catch {
    return [];
  }

  const items: Array<{ name: string; sizeBytes: number; mtimeMs: number; mtimeIso: string }> = [];
  for (const ent of entries) {
    if (!ent.isFile()) continue;
    if (extension && !ent.name.endsWith(extension)) continue;
    const st = await fs.stat(path.join(root, ent.name)).catch(() => null);
    if (!st) continue;
    items.push({
      name: ent.name,
      sizeBytes: st.size,
      mtimeMs: st.mtimeMs,
      mtimeIso: st.mtime.toISOString(),
    });
  }
  return items;
}
