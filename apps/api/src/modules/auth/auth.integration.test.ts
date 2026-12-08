import { describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';

describe('Auth & Public HTTP Integration', () => {
  it('menolak GET /api/v1/auth/me tanpa sesi dengan 401 + Cache-Control no-store + X-Request-Id', async () => {
    const app = createApp();
    const res = await app.request('/api/v1/auth/me');

    expect(res.status).toBe(401);
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(res.headers.get('x-request-id')).toBeTruthy();

    const body = (await res.json()) as {
      success: boolean;
      error: { code: string; requestId?: string };
    };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('UNAUTHORIZED');
    expect(body.error.requestId).toBeTruthy();
  });

  it('menolak POST /api/v1/auth/login dari Origin tidak tepercaya dengan 403', async () => {
    const app = createApp();
    const res = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://evil-attacker.example.com',
      },
      body: JSON.stringify({
        identifier: 'nobody@univbi.ac.id',
        password: 'wrong-password-123',
      }),
    });

    expect(res.status).toBe(403);
    const body = (await res.json()) as {
      success: boolean;
      error: { code: string };
    };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('FORBIDDEN');
  });

  it('menolak payload login melebihi 16 KB dengan 413 PAYLOAD_TOO_LARGE', async () => {
    const app = createApp();
    const oversizedPassword = 'A'.repeat(20 * 1024);
    const res = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        identifier: 'admin@univbi.ac.id',
        password: oversizedPassword,
      }),
    });

    expect(res.status).toBe(413);
    const body = (await res.json()) as {
      success: boolean;
      error: { code: string };
    };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('menolak properti asing tak dikenal pada loginSchema (.strict()) dengan status 4xx', async () => {
    const app = createApp();
    const res = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        identifier: 'admin@univbi.ac.id',
        password: 'valid-length-password',
        isAdminBypass: true,
      }),
    });

    expect([400, 422]).toContain(res.status);
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(false);
  });

  it('menolak kredensial tidak valid dengan 401 dan pesan generik tanpa enumerasi akun', async () => {
    const app = createApp();
    const res = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        identifier: 'nonexistent-user-integration-test@univbi.ac.id',
        password: 'invalid-password-12345',
      }),
    });

    expect(res.status).toBe(401);
    const body = (await res.json()) as {
      success: boolean;
      error: { code: string; message: string };
    };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('UNAUTHORIZED');
    expect(body.error.message.toLowerCase()).not.toContain('tidak ditemukan');
  });

  it('menyediakan endpoint publik CMS & Warta Berita dengan amplop JSON standar + X-Request-Id', async () => {
    const app = createApp();
    const [cmsRes, postsRes] = await Promise.all([
      app.request('/api/v1/public/cms/landing'),
      app.request('/api/v1/public/posts?page=1&limit=5'),
    ]);

    expect(cmsRes.status).toBe(200);
    expect(cmsRes.headers.get('x-request-id')).toBeTruthy();
    const cmsBody = (await cmsRes.json()) as { success: boolean; data: unknown };
    expect(cmsBody.success).toBe(true);
    expect(cmsBody.data).toBeTruthy();

    expect(postsRes.status).toBe(200);
    expect(postsRes.headers.get('x-request-id')).toBeTruthy();
    const postsBody = (await postsRes.json()) as {
      success: boolean;
      data: { items: unknown[]; meta: { page: number } };
    };
    expect(postsBody.success).toBe(true);
    expect(Array.isArray(postsBody.data.items)).toBe(true);
  });
});
