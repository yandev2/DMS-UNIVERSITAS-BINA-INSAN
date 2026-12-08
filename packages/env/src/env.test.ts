import { describe, expect, it } from 'vitest';
import { apiEnvSchema } from './api.js';
import { parseClientEnv } from './web.js';
import { workerEnvSchema } from './worker.js';

describe('@dms/env Fail-Fast Validation & Deploy Naming Compatibility', () => {
  it('rejects weak/placeholder AUTH_SECRET, COOKIE_SECURE=false, and wildcard CORS in production', () => {
    const weakRes = apiEnvSchema.safeParse({
      NODE_ENV: 'production',
      AUTH_SECRET: 'dev-better-auth-secret-change-me-in-production-32chars',
      DATABASE_URL: 'postgresql://dms_user:dms_secret_dev@postgres:5432/dms_univbi',
      COOKIE_SECURE: 'false',
      CORS_ALLOWED_ORIGINS: '*',
    });
    expect(weakRes.success).toBe(false);
  });

  it('accepts absensi-tanstack standard production ENV names and resolves STORAGE_LOCAL_ROOT', () => {
    const res = apiEnvSchema.safeParse({
      NODE_ENV: 'production',
      APP_NAME: 'DMS UNIVBI',
      API_PORT: '4000',
      API_HOST: '127.0.0.1',
      WEB_PORT: '3000',
      CORS_ALLOWED_ORIGINS: 'https://dms.univbinainsan.ac.id',
      VITE_APP_URL: 'https://dms.univbinainsan.ac.id',
      DATABASE_URL: 'postgresql://dms_user:SuperStrongProdPass99!@127.0.0.1:5432/dms_univbi_prod',
      REDIS_URL: 'redis://127.0.0.1:6379',
      AUTH_SECRET: 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2',
      COOKIE_SECURE: 'true',
      STORAGE_DRIVER: 'local',
      STORAGE_LOCAL_ROOT: '/var/www/dms-univbi/shared/storage',
    });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.CORS_ORIGIN).toBe('https://dms.univbinainsan.ac.id');
      expect(res.data.VALKEY_URL).toBe('redis://127.0.0.1:6379');
      expect(res.data.BETTER_AUTH_SECRET).toBe(res.data.AUTH_SECRET);
      expect(res.data.STORAGE_PRIVATE_DIR).toMatch(/storage[/\\]private$/);
      expect(res.data.STORAGE_PUBLIC_DIR).toMatch(/storage[/\\]public$/);
      expect(res.data.STORAGE_BACKUP_DIR).toMatch(/storage[/\\]backups$/);
    }
  });

  it('requires S3 credentials when STORAGE_DRIVER is s3, r2, or minio', () => {
    expect(apiEnvSchema.safeParse({ NODE_ENV: 'development', STORAGE_DRIVER: 's3' }).success).toBe(
      false,
    );
    expect(apiEnvSchema.safeParse({ NODE_ENV: 'development', STORAGE_DRIVER: 'r2' }).success).toBe(
      false,
    );
  });

  it('validates worker & client schemas including same-origin empty VITE_API_BASE_URL', () => {
    expect(
      workerEnvSchema.safeParse({
        NODE_ENV: 'development',
        REDIS_URL: 'redis://127.0.0.1:6379',
      }).success,
    ).toBe(true);

    // Same-origin Nginx mode (explicit empty string '')
    const sameOrigin = parseClientEnv({
      VITE_API_BASE_URL: '',
      VITE_APP_NAME: 'DMS UNIVBI',
      VITE_APP_URL: 'https://dms.univbinainsan.ac.id/',
    });
    expect(sameOrigin.VITE_API_BASE_URL).toBe('');
    expect(sameOrigin.VITE_API_URL).toBe('');
    expect(sameOrigin.VITE_APP_URL).toBe('https://dms.univbinainsan.ac.id');

    // Backward-compatible legacy VITE_API_URL
    expect(parseClientEnv({ VITE_API_URL: 'https://dms.univbinainsan.ac.id/' }).VITE_API_URL).toBe(
      'https://dms.univbinainsan.ac.id',
    );
  });
});
