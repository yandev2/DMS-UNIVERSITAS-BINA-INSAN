import path from 'node:path';
import { z } from 'zod';
import { findMonorepoRoot, loadRootEnv } from './load.js';
import {
  isWeakProductionSecret,
  logLevelSchema,
  nodeEnvSchema,
  optionalTrimmedString,
} from './shared.js';

const optionalBooleanFlag = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .optional()
  .transform((v) => (v === undefined ? undefined : v === true || v === 'true' || v === '1'));

function firstNonEmpty(...values: Array<string | undefined>): string | undefined {
  for (const val of values) {
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return undefined;
}

function resolvePathFromRoot(rootDir: string, target: string): string {
  return path.isAbsolute(target) ? target : path.resolve(rootDir, target);
}

const rawApiEnvSchema = z.object({
  NODE_ENV: nodeEnvSchema,
  APP_NAME: z.string().min(1).default('DMS UNIVBI'),
  LOG_LEVEL: logLevelSchema,

  // Ports & Origins (utama mengikuti pola absensi-tanstack + fallback nama lama)
  API_HOST: z.string().min(1).default('0.0.0.0'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  WEB_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  CORS_ALLOWED_ORIGINS: optionalTrimmedString,
  CORS_ORIGIN: optionalTrimmedString,
  VITE_APP_URL: optionalTrimmedString,
  WEB_PUBLIC_URL: optionalTrimmedString,

  // Database (PostgreSQL)
  DATABASE_URL: z
    .string()
    .default('postgresql://dms_user:dms_secret_dev@localhost:5432/dms_univbi'),
  DB_POOL_MAX_API: z.coerce.number().int().min(2).max(100).default(20),
  DB_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(300_000).default(30_000),
  DB_LOCK_TIMEOUT_MS: z.coerce.number().int().min(500).max(60_000).default(5_000),

  // Queue & Cache (Redis / Valkey)
  REDIS_URL: optionalTrimmedString,
  VALKEY_URL: optionalTrimmedString,

  // Security, Auth & Separated Cryptographic Keys
  AUTH_SECRET: optionalTrimmedString,
  BETTER_AUTH_SECRET: optionalTrimmedString,
  STORAGE_SIGNING_SECRET: optionalTrimmedString,
  INTERNAL_WORKER_SECRET: optionalTrimmedString,
  ASSESSOR_SESSION_SECRET: optionalTrimmedString,
  COOKIE_SECURE: optionalBooleanFlag,
  COOKIE_DOMAIN: optionalTrimmedString,
  TRUST_PROXY: optionalBooleanFlag,
  RATE_LIMIT_ENABLED: optionalBooleanFlag,

  // Storage (Default: local | External: s3, r2, minio)
  STORAGE_DRIVER: z.enum(['local', 's3', 'r2', 'minio']).default('local'),
  STORAGE_LOCAL_ROOT: optionalTrimmedString,
  STORAGE_PRIVATE_DIR: optionalTrimmedString,
  STORAGE_PUBLIC_DIR: optionalTrimmedString,
  STORAGE_BACKUP_DIR: optionalTrimmedString,
  STORAGE_S3_ENDPOINT: optionalTrimmedString,
  STORAGE_S3_REGION: optionalTrimmedString,
  STORAGE_S3_BUCKET: optionalTrimmedString,
  STORAGE_S3_ACCESS_KEY_ID: optionalTrimmedString,
  STORAGE_S3_SECRET_ACCESS_KEY: optionalTrimmedString,
  STORAGE_S3_FORCE_PATH_STYLE: optionalBooleanFlag,

  // Alias S3 lama (backward-compatible)
  S3_ENDPOINT: optionalTrimmedString,
  S3_REGION: optionalTrimmedString,
  S3_BUCKET: optionalTrimmedString,
  S3_ACCESS_KEY_ID: optionalTrimmedString,
  S3_SECRET_ACCESS_KEY: optionalTrimmedString,
  S3_FORCE_PATH_STYLE: optionalBooleanFlag,

  LIBREOFFICE_BIN: z.string().default('soffice'),
});

export const apiEnvSchema = rawApiEnvSchema
  .transform((raw) => {
    const monorepoRoot = findMonorepoRoot();
    const corsOriginsStr =
      firstNonEmpty(raw.CORS_ALLOWED_ORIGINS, raw.CORS_ORIGIN) ?? 'http://localhost:3000';
    const corsOriginsList = corsOriginsStr
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    const webPublicUrl =
      firstNonEmpty(raw.VITE_APP_URL, raw.WEB_PUBLIC_URL, corsOriginsList[0]) ??
      'http://localhost:3000';

    const authSecret =
      firstNonEmpty(raw.AUTH_SECRET, raw.BETTER_AUTH_SECRET) ??
      'dev-better-auth-secret-change-me-in-production-32chars';
    const redisUrl = firstNonEmpty(raw.REDIS_URL, raw.VALKEY_URL);

    // Storage root terpadu (pola absensi-tanstack: STORAGE_LOCAL_ROOT -> private/public/backups)
    const storageLocalRoot = raw.STORAGE_LOCAL_ROOT
      ? resolvePathFromRoot(monorepoRoot, raw.STORAGE_LOCAL_ROOT)
      : path.resolve(monorepoRoot, 'apps/api/storage');

    const resolveLegacyStorageSubdir = (
      explicitDir: string | undefined,
      subName: string,
    ): string => {
      if (raw.STORAGE_LOCAL_ROOT && !explicitDir) {
        return path.join(storageLocalRoot, subName);
      }
      if (explicitDir) {
        if (path.isAbsolute(explicitDir)) return explicitDir;
        // Untuk kompatibilitas nilai .env lokal lama (`./storage/private` di-resolve terhadap apps/api)
        return path.resolve(monorepoRoot, 'apps/api', explicitDir);
      }
      return path.join(storageLocalRoot, subName);
    };

    const s3Endpoint = firstNonEmpty(raw.STORAGE_S3_ENDPOINT, raw.S3_ENDPOINT);
    const s3Region = firstNonEmpty(raw.STORAGE_S3_REGION, raw.S3_REGION) ?? 'auto';
    const s3Bucket = firstNonEmpty(raw.STORAGE_S3_BUCKET, raw.S3_BUCKET);
    const s3AccessKeyId = firstNonEmpty(raw.STORAGE_S3_ACCESS_KEY_ID, raw.S3_ACCESS_KEY_ID);
    const s3SecretAccessKey = firstNonEmpty(
      raw.STORAGE_S3_SECRET_ACCESS_KEY,
      raw.S3_SECRET_ACCESS_KEY,
    );
    const s3ForcePathStyle = raw.STORAGE_S3_FORCE_PATH_STYLE ?? raw.S3_FORCE_PATH_STYLE ?? true;

    const cookieSecure = raw.COOKIE_SECURE ?? raw.NODE_ENV === 'production';
    const trustProxy = raw.TRUST_PROXY ?? raw.NODE_ENV === 'production';
    const rateLimitEnabled = raw.RATE_LIMIT_ENABLED ?? true;

    return {
      NODE_ENV: raw.NODE_ENV,
      APP_NAME: raw.APP_NAME,
      LOG_LEVEL: raw.LOG_LEVEL,

      API_HOST: raw.API_HOST,
      API_PORT: raw.API_PORT,
      WEB_PORT: raw.WEB_PORT,
      CORS_ALLOWED_ORIGINS: corsOriginsList,
      CORS_ORIGIN: corsOriginsList.join(','),
      VITE_APP_URL: webPublicUrl,
      WEB_PUBLIC_URL: webPublicUrl,

      DATABASE_URL: raw.DATABASE_URL,
      DB_POOL_MAX_API: raw.DB_POOL_MAX_API,
      DB_STATEMENT_TIMEOUT_MS: raw.DB_STATEMENT_TIMEOUT_MS,
      DB_LOCK_TIMEOUT_MS: raw.DB_LOCK_TIMEOUT_MS,

      REDIS_URL: redisUrl,
      VALKEY_URL: redisUrl,

      AUTH_SECRET: authSecret,
      BETTER_AUTH_SECRET: authSecret,
      STORAGE_SIGNING_SECRET: raw.STORAGE_SIGNING_SECRET,
      INTERNAL_WORKER_SECRET: raw.INTERNAL_WORKER_SECRET,
      ASSESSOR_SESSION_SECRET: raw.ASSESSOR_SESSION_SECRET,
      COOKIE_SECURE: cookieSecure,
      COOKIE_DOMAIN: raw.COOKIE_DOMAIN,
      TRUST_PROXY: trustProxy,
      RATE_LIMIT_ENABLED: rateLimitEnabled,

      STORAGE_DRIVER: raw.STORAGE_DRIVER,
      STORAGE_LOCAL_ROOT: storageLocalRoot,
      STORAGE_PRIVATE_DIR: resolveLegacyStorageSubdir(raw.STORAGE_PRIVATE_DIR, 'private'),
      STORAGE_PUBLIC_DIR: resolveLegacyStorageSubdir(raw.STORAGE_PUBLIC_DIR, 'public'),
      STORAGE_BACKUP_DIR: resolveLegacyStorageSubdir(raw.STORAGE_BACKUP_DIR, 'backups'),

      STORAGE_S3_ENDPOINT: s3Endpoint,
      STORAGE_S3_REGION: s3Region,
      STORAGE_S3_BUCKET: s3Bucket,
      STORAGE_S3_ACCESS_KEY_ID: s3AccessKeyId,
      STORAGE_S3_SECRET_ACCESS_KEY: s3SecretAccessKey,
      STORAGE_S3_FORCE_PATH_STYLE: s3ForcePathStyle,

      // Alias untuk kode lama yang membaca S3_*
      S3_ENDPOINT: s3Endpoint,
      S3_REGION: s3Region,
      S3_BUCKET: s3Bucket,
      S3_ACCESS_KEY_ID: s3AccessKeyId,
      S3_SECRET_ACCESS_KEY: s3SecretAccessKey,
      S3_FORCE_PATH_STYLE: s3ForcePathStyle,

      LIBREOFFICE_BIN: raw.LIBREOFFICE_BIN,
    };
  })
  .superRefine((data, ctx) => {
    if (data.AUTH_SECRET.length < 16) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['AUTH_SECRET'],
        message: 'AUTH_SECRET minimal 16 karakter (minimal 32 karakter acak di production).',
      });
    }

    if (data.STORAGE_DRIVER !== 'local') {
      if (!data.STORAGE_S3_BUCKET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['STORAGE_S3_BUCKET'],
          message: `STORAGE_S3_BUCKET wajib diisi saat STORAGE_DRIVER=${data.STORAGE_DRIVER}.`,
        });
      }
      if (!data.STORAGE_S3_ACCESS_KEY_ID) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['STORAGE_S3_ACCESS_KEY_ID'],
          message: `STORAGE_S3_ACCESS_KEY_ID wajib diisi saat STORAGE_DRIVER=${data.STORAGE_DRIVER}.`,
        });
      }
      if (!data.STORAGE_S3_SECRET_ACCESS_KEY) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['STORAGE_S3_SECRET_ACCESS_KEY'],
          message: `STORAGE_S3_SECRET_ACCESS_KEY wajib diisi saat STORAGE_DRIVER=${data.STORAGE_DRIVER}.`,
        });
      }
      if (
        (data.STORAGE_DRIVER === 'r2' || data.STORAGE_DRIVER === 'minio') &&
        !data.STORAGE_S3_ENDPOINT
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['STORAGE_S3_ENDPOINT'],
          message: `STORAGE_S3_ENDPOINT wajib diisi saat STORAGE_DRIVER=${data.STORAGE_DRIVER}.`,
        });
      }
    }

    if (data.NODE_ENV !== 'production') return;

    if (isWeakProductionSecret(data.AUTH_SECRET)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['AUTH_SECRET'],
        message:
          'AUTH_SECRET (atau BETTER_AUTH_SECRET) wajib minimal 32 karakter acak dan bukan placeholder saat NODE_ENV=production.',
      });
    }
    if (data.INTERNAL_WORKER_SECRET && isWeakProductionSecret(data.INTERNAL_WORKER_SECRET)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['INTERNAL_WORKER_SECRET'],
        message:
          'INTERNAL_WORKER_SECRET wajib minimal 32 karakter acak dan bukan placeholder saat NODE_ENV=production.',
      });
    }
    if (data.ASSESSOR_SESSION_SECRET && isWeakProductionSecret(data.ASSESSOR_SESSION_SECRET)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['ASSESSOR_SESSION_SECRET'],
        message:
          'ASSESSOR_SESSION_SECRET wajib minimal 32 karakter acak dan bukan placeholder saat NODE_ENV=production.',
      });
    }
    if (!data.COOKIE_SECURE) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['COOKIE_SECURE'],
        message: 'COOKIE_SECURE wajib bernilai true saat NODE_ENV=production.',
      });
    }
    if (data.CORS_ALLOWED_ORIGINS.includes('*')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['CORS_ALLOWED_ORIGINS'],
        message: 'CORS_ALLOWED_ORIGINS tidak boleh berisi wildcard "*" saat NODE_ENV=production.',
      });
    }
    if (data.DATABASE_URL.includes('dms_secret_dev')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['DATABASE_URL'],
        message:
          'DATABASE_URL tidak boleh menggunakan password dev default saat NODE_ENV=production.',
      });
    }
  });

export type ApiEnv = z.infer<typeof apiEnvSchema>;

export function loadApiEnv(rawEnv?: NodeJS.ProcessEnv): ApiEnv {
  if (!rawEnv) {
    loadRootEnv();
  }
  return apiEnvSchema.parse(rawEnv ?? process.env);
}
