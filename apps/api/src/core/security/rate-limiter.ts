import { createHash } from 'node:crypto';
import type { Context, MiddlewareHandler } from 'hono';
import { recordAuditLog } from '../audit/audit-logger.js';
import { getClientMeta, type ClientMeta } from '../auth/middleware.js';
import { cacheClient } from '../cache/cache-client.js';
import { env } from '../env.js';
import { ForbiddenError, TooManyRequestsError } from '../errors/app-error.js';

export interface RateLimiterOptions {
  /** Namespace unik untuk rule rate limit ini (mis. 'api:global', 'auth:login:burst') */
  namespace: string;
  /** Jumlah permintaan maksimum dalam jendela waktu */
  maxRequests: number;
  /** Durasi jendela waktu dalam detik */
  windowSeconds: number;
  /** Pesan error ramah pengguna saat batas terlampaui */
  message?: string;
  /** Fungsi penentu kunci rate limit (default: IP klien) */
  keyGenerator?: (c: Context) => string;
  /** Skip middleware untuk kondisi tertentu */
  skip?: (c: Context) => boolean;
}

export function formatIndonesianDuration(totalSeconds: number): string {
  const safe = Math.max(1, Math.ceil(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  if (minutes <= 0) return `${seconds} detik`;
  if (seconds === 0) return `${minutes} menit`;
  return `${minutes} menit ${seconds} detik`;
}

function hashKeySegment(raw: string): string {
  return createHash('sha256').update(raw).digest('hex').slice(0, 32);
}

export function resolveRateLimitIp(c: Context): string {
  const meta = getClientMeta(c);
  return meta.ipAddress ?? 'unknown';
}

/**
 * Middleware rate limiter berbasis sliding/fixed window dengan backing Valkey/Redis
 * (dan fallback in-memory bounded). Menyertakan header standar X-RateLimit-* & Retry-After.
 */
export function createRateLimiter(options: RateLimiterOptions): MiddlewareHandler {
  return async (c, next) => {
    if (!env.RATE_LIMIT_ENABLED || options.skip?.(c)) {
      await next();
      return;
    }

    const rawKey = options.keyGenerator ? options.keyGenerator(c) : resolveRateLimitIp(c);
    const cacheKey = `rl:${options.namespace}:${hashKeySegment(rawKey)}`;
    const { count, ttlSeconds } = await cacheClient.incrWithWindow(cacheKey, options.windowSeconds);

    const remaining = Math.max(0, options.maxRequests - count);
    const resetEpoch = Math.floor(Date.now() / 1000) + ttlSeconds;

    c.header('X-RateLimit-Limit', String(options.maxRequests));
    c.header('X-RateLimit-Remaining', String(remaining));
    c.header('X-RateLimit-Reset', String(resetEpoch));

    if (count > options.maxRequests) {
      c.header('Retry-After', String(ttlSeconds));
      const baseMessage =
        options.message ?? 'Terlalu banyak permintaan dari alamat Anda. Silakan coba lagi nanti.';
      throw new TooManyRequestsError(
        `${baseMessage} Coba lagi dalam ${formatIndonesianDuration(ttlSeconds)}.`,
        ttlSeconds,
        {
          retryAfterSeconds: ttlSeconds,
          scope: options.namespace,
          limit: options.maxRequests,
          windowSeconds: options.windowSeconds,
        },
      );
    }

    await next();
  };
}

/** Layer 1: Anti-DDoS global untuk semua endpoint API (kecuali health & internal worker) */
export const globalApiRateLimiter = createRateLimiter({
  namespace: 'api:global',
  maxRequests: 300,
  windowSeconds: 60,
  message: 'Lalu lintas permintaan Anda terlalu tinggi.',
  skip: (c) =>
    c.req.path === '/api/v1/health' ||
    c.req.path.startsWith('/api/v1/health/') ||
    c.req.path.startsWith('/api/v1/internal/') ||
    (c.req.method === 'PUT' &&
      c.req.path.startsWith('/api/v1/system/backups/upload/') &&
      c.req.path.includes('/chunk/')),
});

/** Layer 2A: Burst guard per IP pada endpoint login (menahan flood scrypt CPU DoS) */
export const loginIpBurstLimiter = createRateLimiter({
  namespace: 'auth:login:burst',
  maxRequests: 8,
  windowSeconds: 60,
  message: 'Terlalu banyak percobaan masuk dalam waktu singkat.',
});

/** Layer 2B: Sustained guard per IP pada endpoint login (menahan password spraying) */
export const loginIpSustainedLimiter = createRateLimiter({
  namespace: 'auth:login:ip15m',
  maxRequests: 25,
  windowSeconds: 15 * 60,
  message: 'Aktivitas masuk dari perangkat Anda dibatasi sementara.',
});

/** Layer 4: Rate limiter pada perubahan kata sandi agar currentPassword tidak bisa ditebak */
export const changePasswordRateLimiter = createRateLimiter({
  namespace: 'auth:change-password',
  maxRequests: 5,
  windowSeconds: 15 * 60,
  message: 'Terlalu banyak percobaan ubah kata sandi.',
});

// ======================== LAYER 3: ACCOUNT BRUTE-FORCE LOCKOUT ========================

export const LOGIN_MAX_FAILED_ATTEMPTS = 5;
export const LOGIN_FAIL_WINDOW_SECONDS = 15 * 60; // 15 menit
export const LOGIN_BASE_LOCKOUT_SECONDS = 15 * 60; // 15 menit
export const LOGIN_ESCALATED_LOCKOUT_SECONDS = 30 * 60; // 30 menit jika berulang dalam 24 jam
const LOCKOUT_STRIKE_WINDOW_SECONDS = 24 * 60 * 60; // 24 jam

function normalizeIdentifierKey(identifier: string): string {
  return identifier.trim().toLowerCase();
}

function buildAccountLockKeys(identifier: string, ipAddress: string | null) {
  const idHash = hashKeySegment(normalizeIdentifierKey(identifier));
  const ipHash = hashKeySegment(ipAddress ?? 'unknown');
  return {
    accountFailKey: `auth:fail:id:${idHash}`,
    pairFailKey: `auth:fail:pair:${ipHash}:${idHash}`,
    accountLockKey: `auth:lock:id:${idHash}`,
    pairLockKey: `auth:lock:pair:${ipHash}:${idHash}`,
    strikeKey: `auth:strike:id:${idHash}`,
    auditThrottleKey: `auth:lockaudit:${ipHash}:${idHash}`,
  };
}

/**
 * Memastikan akun/kombinasi IP+akun tidak sedang dalam masa lockout brute-force.
 * Dipanggil SEBELUM verifikasi scrypt agar penyerang tidak dapat membebani CPU.
 */
export async function assertLoginNotLocked(identifier: string, meta: ClientMeta): Promise<void> {
  if (!env.RATE_LIMIT_ENABLED) return;

  const keys = buildAccountLockKeys(identifier, meta.ipAddress);
  const [accountTtl, pairTtl] = await Promise.all([
    cacheClient.ttl(keys.accountLockKey),
    cacheClient.ttl(keys.pairLockKey),
  ]);

  const activeTtl = Math.max(accountTtl, pairTtl);
  if (activeTtl > 0) {
    const auditCount = await cacheClient.incrWithTtl(keys.auditThrottleKey, 60);
    if (auditCount === 1) {
      await recordAuditLog({
        logName: 'auth_audit',
        event: 'login_rate_limited',
        description: `Percobaan masuk diblokir sementara (lockout aktif) untuk '${normalizeIdentifierKey(identifier)}'`,
        properties: {
          identifier: normalizeIdentifierKey(identifier),
          retryAfterSeconds: activeTtl,
          reason: 'brute_force_lockout',
        },
        context: { ipAddress: meta.ipAddress, userAgent: meta.userAgent },
      });
    }

    throw new TooManyRequestsError(
      `Terlalu banyak percobaan masuk yang gagal. Akun dikunci sementara demi keamanan. Coba lagi dalam ${formatIndonesianDuration(activeTtl)}.`,
      activeTtl,
      {
        retryAfterSeconds: activeTtl,
        scope: 'auth:login:lockout',
      },
    );
  }
}

/**
 * Mencatat kegagalan login untuk identifier dan pasangan IP+identifier.
 * Jika mencapai batas maksimum, langsung mengaktifkan lockout progresif (15 -> 30 menit).
 */
export async function recordFailedLoginAttempt(
  identifier: string,
  meta: ClientMeta,
): Promise<{ locked: boolean; retryAfterSeconds: number; attemptsRemaining: number }> {
  if (!env.RATE_LIMIT_ENABLED) {
    return {
      locked: false,
      retryAfterSeconds: 0,
      attemptsRemaining: LOGIN_MAX_FAILED_ATTEMPTS,
    };
  }

  const keys = buildAccountLockKeys(identifier, meta.ipAddress);
  const [accountFail, pairFail] = await Promise.all([
    cacheClient.incrWithWindow(keys.accountFailKey, LOGIN_FAIL_WINDOW_SECONDS),
    cacheClient.incrWithWindow(keys.pairFailKey, LOGIN_FAIL_WINDOW_SECONDS),
  ]);

  const highestCount = Math.max(accountFail.count, pairFail.count);

  if (highestCount >= LOGIN_MAX_FAILED_ATTEMPTS) {
    const strikes = await cacheClient.incrWithTtl(keys.strikeKey, LOCKOUT_STRIKE_WINDOW_SECONDS);
    const lockDuration =
      strikes >= 2 ? LOGIN_ESCALATED_LOCKOUT_SECONDS : LOGIN_BASE_LOCKOUT_SECONDS;

    await Promise.all([
      cacheClient.set(keys.accountLockKey, '1', lockDuration),
      cacheClient.set(keys.pairLockKey, '1', lockDuration),
      cacheClient.del(keys.accountFailKey),
      cacheClient.del(keys.pairFailKey),
    ]);

    await recordAuditLog({
      logName: 'auth_audit',
      event: 'login_lockout_triggered',
      description: `Lockout keamanan diaktifkan (${formatIndonesianDuration(lockDuration)}) setelah ${highestCount}x gagal masuk untuk '${normalizeIdentifierKey(identifier)}'`,
      properties: {
        identifier: normalizeIdentifierKey(identifier),
        failedAttempts: highestCount,
        lockoutSeconds: lockDuration,
        strikesIn24h: strikes,
      },
      context: { ipAddress: meta.ipAddress, userAgent: meta.userAgent },
    });

    return { locked: true, retryAfterSeconds: lockDuration, attemptsRemaining: 0 };
  }

  return {
    locked: false,
    retryAfterSeconds: 0,
    attemptsRemaining: Math.max(0, LOGIN_MAX_FAILED_ATTEMPTS - highestCount),
  };
}

/**
 * Membersihkan counter kegagalan & lockout saat pengguna berhasil masuk.
 */
export async function clearFailedLoginAttempts(
  identifier: string,
  ipAddress: string | null,
): Promise<void> {
  const keys = buildAccountLockKeys(identifier, ipAddress);
  await Promise.all([
    cacheClient.del(keys.accountFailKey),
    cacheClient.del(keys.pairFailKey),
    cacheClient.del(keys.accountLockKey),
    cacheClient.del(keys.pairLockKey),
    cacheClient.del(keys.auditThrottleKey),
  ]);
}

// ======================== ORIGIN & NO-CACHE GUARDS ========================

/**
 * Mencegah browser/proxy menyimpan cache data sensitif pada endpoint autentikasi.
 */
export const noStoreAuthHeaders: MiddlewareHandler = async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  c.header('Pragma', 'no-cache');
};

/**
 * Validasi header Origin untuk mencegah serangan Cross-Site Request Forgery (CSRF)
 * pada mutasi endpoint autentikasi (login, logout, change-password, profile).
 */
export const requireTrustedOrigin: MiddlewareHandler = async (c, next) => {
  const method = c.req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    await next();
    return;
  }

  // Endpoint internal worker menggunakan HMAC token (bukan browser cookie)
  if (c.req.path.startsWith('/api/v1/internal/')) {
    await next();
    return;
  }

  const allowedOrigins = env.CORS_ORIGIN.split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  const origin = c.req.header('origin');
  if (origin) {
    const normalizedOrigin = origin.trim().replace(/\/+$/, '');
    if (!allowedOrigins.includes(normalizedOrigin)) {
      throw new ForbiddenError('Origin permintaan tidak diizinkan.');
    }
    await next();
    return;
  }

  const referer = c.req.header('referer');
  if (referer) {
    try {
      const refererOrigin = new URL(referer).origin.replace(/\/+$/, '');
      if (!allowedOrigins.includes(refererOrigin)) {
        throw new ForbiddenError('Referer permintaan tidak diizinkan.');
      }
    } catch (err) {
      if (err instanceof ForbiddenError) throw err;
      throw new ForbiddenError('Referer permintaan tidak valid.');
    }
  }

  const secFetchSite = c.req.header('sec-fetch-site')?.toLowerCase();
  const hasCookie = Boolean(c.req.header('cookie'));
  if (hasCookie && secFetchSite === 'cross-site') {
    throw new ForbiddenError('Permintaan lintas situs (cross-site) ditolak demi keamanan.');
  }

  await next();
};
