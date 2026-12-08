import fs from 'node:fs/promises';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  assertSafeRelativePath,
  buildS3ObjectKey,
  deleteStorageFile,
  getStorageRoot,
  readStorageFile,
  S3StorageDriver,
  storageFileExists,
  withTempWorkspace,
  writeStorageFile,
} from './storage.js';

const TEST_SUBDIR = `__phase2-storage-test-${Date.now()}`;

describe('Storage Layer Hardening (Atomic Write & Path Guard)', () => {
  afterAll(async () => {
    const dir = path.join(getStorageRoot('private'), TEST_SUBDIR);
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  });

  it('writes atomically without leaving .tmp files, reads back identically, and deletes cleanly', async () => {
    const relPath = `${TEST_SUBDIR}/sample.txt`;
    const payload = Buffer.from('DMS UNIVBI Phase 2 Atomic Storage Test', 'utf8');

    const written = await writeStorageFile('private', relPath, payload);
    expect(written.size).toBe(payload.byteLength);
    expect(written.sha256).toHaveLength(64);
    expect(await storageFileExists('private', relPath)).toBe(true);

    const entries = await fs.readdir(path.join(getStorageRoot('private'), TEST_SUBDIR));
    expect(entries.some((name) => name.startsWith('.tmp-'))).toBe(false);

    const readBack = await readStorageFile('private', relPath);
    expect(readBack.equals(payload)).toBe(true);

    await deleteStorageFile('private', relPath);
    expect(await storageFileExists('private', relPath)).toBe(false);
  });

  it('rejects path traversal, absolute paths, Windows drive letters, and null bytes', () => {
    expect(() => assertSafeRelativePath('../secret.txt')).toThrow();
    expect(() => assertSafeRelativePath('a/../../b.txt')).toThrow();
    expect(() => assertSafeRelativePath('/etc/passwd')).toThrow();
    expect(() => assertSafeRelativePath('C:\\Windows\\system.ini')).toThrow();
    expect(() => assertSafeRelativePath('bad\0name.pdf')).toThrow();
  });

  it('creates and auto-cleans isolated temp workspace without leaking directories', async () => {
    let capturedDir = '';
    const content = await withTempWorkspace('dms-test-ws-', async (ws) => {
      capturedDir = ws.dir;
      await ws.writeFile('sub/hello.txt', Buffer.from('hello-ws', 'utf8'));
      return (await ws.readFile('sub/hello.txt')).toString('utf8');
    });

    expect(content).toBe('hello-ws');
    await expect(fs.access(capturedDir)).rejects.toThrow();
  });

  it('builds safe S3 object keys and generates signed download URLs via S3StorageDriver', async () => {
    expect(buildS3ObjectKey('private', 'documents/2026/sk.pdf')).toBe(
      'private/documents/2026/sk.pdf',
    );
    expect(() => buildS3ObjectKey('private', '../escape.pdf')).toThrow();

    const s3 = new S3StorageDriver({
      bucket: 'dms-univbi-test',
      region: 'auto',
      endpoint: 'https://example.r2.cloudflarestorage.com',
      accessKeyId: 'test-access-key',
      secretAccessKey: 'test-secret-key',
      forcePathStyle: true,
    });
    const signedUrl = await s3.getSignedDownloadUrl('private', 'documents/2026/sk.pdf', 120);
    expect(signedUrl).toContain('dms-univbi-test/private/documents/2026/sk.pdf');
    expect(signedUrl).toContain('X-Amz-Signature=');
  });
});
