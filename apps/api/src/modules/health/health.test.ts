import { describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';

describe('Health API', () => {
  it('returns healthy status with standardized envelope', async () => {
    const app = createApp();
    const res = await app.request('/api/v1/health');
    expect(res.status).toBe(200);

    const body = (await res.json()) as {
      success: boolean;
      data: { service: string; status: string };
    };
    expect(body.success).toBe(true);
    expect(body.data.service).toBe('dms-univbi-api');
    expect(body.data.status).toBe('healthy');
    expect(res.headers.get('x-request-id')).toBeTruthy();
  });

  it('returns alive status on /api/v1/health/live without external I/O', async () => {
    const app = createApp();
    const res = await app.request('/api/v1/health/live');
    expect(res.status).toBe(200);

    const body = (await res.json()) as {
      success: boolean;
      data: { service: string; status: string };
    };
    expect(body.success).toBe(true);
    expect(body.data.service).toBe('dms-univbi-api');
    expect(body.data.status).toBe('alive');
  });

  it('exposes root /health/live and /health/ready probes for Nginx & atomic deploy scripts', async () => {
    const app = createApp();
    const liveRes = await app.request('/health/live');
    expect(liveRes.status).toBe(200);
    const readyRes = await app.request('/health/ready');
    expect([200, 503]).toContain(readyRes.status);
  });

  it('returns structured readiness payload on /api/v1/health/ready', async () => {
    const app = createApp();
    const res = await app.request('/api/v1/health/ready');
    expect([200, 503]).toContain(res.status);

    const body = (await res.json()) as {
      success: boolean;
      data?: { status: string; checks: { database: string; cache: string; storage: string } };
      error?: { code: string };
    };
    if (res.status === 200) {
      expect(body.success).toBe(true);
      expect(body.data?.status).toBe('ready');
      expect(body.data?.checks.database).toBe('up');
    } else {
      expect(body.success).toBe(false);
      expect(body.error?.code).toBe('SERVICE_UNAVAILABLE');
    }
  });

  it('returns 404 JSON envelope for unknown routes with requestId', async () => {
    const app = createApp();
    const res = await app.request('/api/v1/does-not-exist');
    expect(res.status).toBe(404);

    const body = (await res.json()) as {
      success: boolean;
      error: { code: string; requestId?: string };
    };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('NOT_FOUND');
    expect(body.error.requestId).toBeTruthy();
  });
});
