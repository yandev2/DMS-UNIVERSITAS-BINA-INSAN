import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { AppError, TooManyRequestsError } from '../errors/app-error.js';
import { fail, ok } from '../http/response.js';
import {
  assertLoginNotLocked,
  clearFailedLoginAttempts,
  createRateLimiter,
  formatIndonesianDuration,
  LOGIN_BASE_LOCKOUT_SECONDS,
  LOGIN_ESCALATED_LOCKOUT_SECONDS,
  LOGIN_MAX_FAILED_ATTEMPTS,
  recordFailedLoginAttempt,
  requireTrustedOrigin,
} from './rate-limiter.js';

function createTestApp(maxRequests: number, windowSeconds: number, namespace: string) {
  const app = new Hono();
  app.onError((err, c) => {
    if (err instanceof TooManyRequestsError && err.retryAfterSeconds) {
      c.header('Retry-After', String(err.retryAfterSeconds));
    }
    if (err instanceof AppError) {
      return c.json(fail(err.code, err.message, err.details), err.statusCode);
    }
    return c.json(fail('INTERNAL_ERROR', 'Internal error'), 500);
  });

  app.post(
    '/login',
    requireTrustedOrigin,
    createRateLimiter({
      namespace,
      maxRequests,
      windowSeconds,
      keyGenerator: (c) => c.req.header('x-test-ip') ?? '127.0.0.1',
    }),
    (c) => c.json(ok({ ok: true })),
  );

  return app;
}

describe('Security Rate Limiter & Brute-Force Protection', () => {
  it('memformat durasi bahasa Indonesia secara akurat', () => {
    expect(formatIndonesianDuration(45)).toBe('45 detik');
    expect(formatIndonesianDuration(60)).toBe('1 menit');
    expect(formatIndonesianDuration(95)).toBe('1 menit 35 detik');
  });

  it('menghitung X-RateLimit-* dan menolak permintaan berlebih dengan HTTP 429 + Retry-After', async () => {
    const app = createTestApp(3, 60, `test:ip:${Date.now()}`);

    for (let i = 1; i <= 3; i++) {
      const res = await app.request('/login', {
        method: 'POST',
        headers: { 'x-test-ip': '10.0.0.55' },
      });
      expect(res.status).toBe(200);
      expect(res.headers.get('X-RateLimit-Limit')).toBe('3');
      expect(res.headers.get('X-RateLimit-Remaining')).toBe(String(3 - i));
    }

    const blocked = await app.request('/login', {
      method: 'POST',
      headers: { 'x-test-ip': '10.0.0.55' },
    });
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThan(0);

    // IP lain tetap diizinkan
    const otherIp = await app.request('/login', {
      method: 'POST',
      headers: { 'x-test-ip': '10.0.0.99' },
    });
    expect(otherIp.status).toBe(200);
  });

  it('menolak Origin yang tidak terdaftar pada CORS_ORIGIN (proteksi CSRF)', async () => {
    const app = createTestApp(10, 60, `test:origin:${Date.now()}`);

    const badOrigin = await app.request('/login', {
      method: 'POST',
      headers: { Origin: 'https://evil-phishing.example' },
    });
    expect(badOrigin.status).toBe(403);

    const allowedOrigin = await app.request('/login', {
      method: 'POST',
      headers: { Origin: 'http://localhost:3000' },
    });
    expect(allowedOrigin.status).toBe(200);
  });

  it('mengunci akun setelah batas kegagalan login tercapai, eskalasi lockout, dan reset saat berhasil', async () => {
    const testEmail = `locktest-${Date.now()}@univbinainsan.ac.id`;
    const meta = { ipAddress: '127.0.0.1', userAgent: 'Vitest' };

    for (let i = 1; i < LOGIN_MAX_FAILED_ATTEMPTS; i++) {
      const res = await recordFailedLoginAttempt(testEmail, meta);
      expect(res.locked).toBe(false);
      expect(res.attemptsRemaining).toBe(LOGIN_MAX_FAILED_ATTEMPTS - i);
    }

    // Kegagalan ke-5 mengaktifkan lockout dasar (15 menit)
    const fifth = await recordFailedLoginAttempt(testEmail, meta);
    expect(fifth.locked).toBe(true);
    expect(fifth.retryAfterSeconds).toBe(LOGIN_BASE_LOCKOUT_SECONDS);

    // assertLoginNotLocked harus langsung menolak dengan TooManyRequestsError
    await expect(assertLoginNotLocked(testEmail, meta)).rejects.toBeInstanceOf(
      TooManyRequestsError,
    );

    // Reset saat login berhasil
    await clearFailedLoginAttempts(testEmail, meta.ipAddress);
    await expect(assertLoginNotLocked(testEmail, meta)).resolves.toBeUndefined();

    // Lockout kedua dalam 24 jam harus tereskalasi menjadi 30 menit
    for (let i = 1; i < LOGIN_MAX_FAILED_ATTEMPTS; i++) {
      await recordFailedLoginAttempt(testEmail, meta);
    }
    const escalated = await recordFailedLoginAttempt(testEmail, meta);
    expect(escalated.locked).toBe(true);
    expect(escalated.retryAfterSeconds).toBe(LOGIN_ESCALATED_LOCKOUT_SECONDS);

    // Bersihkan kunci uji
    await clearFailedLoginAttempts(testEmail, meta.ipAddress);
  });
});
