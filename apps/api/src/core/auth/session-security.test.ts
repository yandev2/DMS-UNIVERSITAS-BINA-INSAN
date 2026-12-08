import { describe, expect, it } from 'vitest';
import { changePasswordSchema, loginSchema, restoreBackupSchema } from '@dms/shared';
import { buildIdempotentJobId } from '../queue/queue-manager.js';
import { hashSessionToken, isSessionIdleExpired, SESSION_IDLE_TIMEOUT_MS } from './session.js';

describe('Phase 2 Security & Idempotency Hardening', () => {
  it('hashes session tokens deterministically with SHA-256 prefix and never stores plaintext', () => {
    const raw = 'raw-session-token-example-48-chars-abcdef1234567890';
    const hashedA = hashSessionToken(raw);
    const hashedB = hashSessionToken(raw);

    expect(hashedA).toBe(hashedB);
    expect(hashedA.startsWith('sha256:')).toBe(true);
    expect(hashedA).not.toContain(raw);
    expect(hashedA).toHaveLength(7 + 64);
  });

  it('enforces 24h sliding idle timeout accurately', () => {
    const now = new Date('2026-12-07T12:00:00Z');
    const active23h = new Date(now.getTime() - (SESSION_IDLE_TIMEOUT_MS - 60_000));
    const idle24hPlus = new Date(now.getTime() - (SESSION_IDLE_TIMEOUT_MS + 1_000));

    expect(isSessionIdleExpired(active23h, now)).toBe(false);
    expect(isSessionIdleExpired(idle24hPlus, now)).toBe(true);
  });

  it('builds deterministic BullMQ jobIds without timestamp suffixes', () => {
    const id1 = buildIdempotentJobId('bulk-export', 42);
    const id2 = buildIdempotentJobId('bulk-export', 42);
    expect(id1).toBe('bulk-export-42');
    expect(id1).toBe(id2);
    expect(buildIdempotentJobId('system-restore', 'backup:2026/12.zip')).toBe(
      'system-restore-backup_2026_12.zip',
    );
  });

  it('rejects unexpected extra fields on strict sensitive Zod schemas', () => {
    expect(
      loginSchema.safeParse({
        identifier: 'admin@univbi.ac.id',
        password: 'password123',
        isAdmin: true,
      }).success,
    ).toBe(false);

    expect(
      changePasswordSchema.safeParse({
        currentPassword: 'oldpassword',
        newPassword: 'newpassword123',
        confirmPassword: 'newpassword123',
        role: 'super_admin',
      }).success,
    ).toBe(false);

    expect(
      restoreBackupSchema.safeParse({
        fileName: 'backup-2026.zip',
        currentPassword: 'secret',
        bypassCheck: true,
      }).success,
    ).toBe(false);
  });
});
