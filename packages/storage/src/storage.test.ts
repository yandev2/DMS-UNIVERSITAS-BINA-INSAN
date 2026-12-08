import { describe, expect, it } from 'vitest';
import {
  assertSafeRelativePath,
  buildS3ObjectKey,
  computeSha256,
  StorageSecurityError,
} from './index.js';

describe('@dms/storage core guards', () => {
  it('blocks traversal and builds safe S3 object keys', () => {
    expect(buildS3ObjectKey('public', 'posts/2026/photo.webp')).toBe(
      'public/posts/2026/photo.webp',
    );
    expect(() => assertSafeRelativePath('../etc/passwd')).toThrow(StorageSecurityError);
    expect(computeSha256(Buffer.from('dms'))).toHaveLength(64);
  });
});
