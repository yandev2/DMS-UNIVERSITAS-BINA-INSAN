import { describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import { REDACT_PATHS } from '../logger.js';
import {
  buildInternalWorkerToken,
  getAssessorFingerprintKey,
  getAssessorSessionKey,
  getInternalWorkerKey,
  verifyInternalWorkerToken,
} from './crypto-keys.js';

describe('Phase 1 Security Hardening (Key Separation, Redaction & Global CSRF)', () => {
  it('derives distinct cryptographic keys per domain purpose', () => {
    const workerKey = getInternalWorkerKey();
    const assessorSessionKey = getAssessorSessionKey();
    const assessorFpKey = getAssessorFingerprintKey();

    expect(workerKey.equals(assessorSessionKey)).toBe(false);
    expect(workerKey.equals(assessorFpKey)).toBe(false);
    expect(assessorSessionKey.equals(assessorFpKey)).toBe(false);
  });

  it('verifies valid internal worker HMAC token and rejects missing/invalid tokens', () => {
    const token = buildInternalWorkerToken();
    expect(() => verifyInternalWorkerToken(token)).not.toThrow();
    expect(() => verifyInternalWorkerToken(undefined)).toThrow();
    expect(() => verifyInternalWorkerToken('invalid-token')).toThrow();
  });

  it('configures Pino redaction paths for credentials and secrets', () => {
    expect(REDACT_PATHS).toContain('req.headers.authorization');
    expect(REDACT_PATHS).toContain('req.headers.cookie');
    expect(REDACT_PATHS).toContain('*.password');
    expect(REDACT_PATHS).toContain('*.token');
    expect(REDACT_PATHS).toContain('*.secret');
  });

  it('blocks state-changing API requests from untrusted Origin globally', async () => {
    const app = createApp();
    const res = await app.request('/api/v1/posts', {
      method: 'POST',
      headers: {
        Origin: 'https://evil-attacker.example',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ title: 'CSRF attempt' }),
    });
    expect(res.status).toBe(403);
    const body = (await res.json()) as {
      success: boolean;
      error: { code: string; requestId?: string };
    };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('FORBIDDEN');
    expect(body.error.requestId).toBeTruthy();
  });

  it('blocks cookie-carrying cross-site mutations via Sec-Fetch-Site', async () => {
    const app = createApp();
    const res = await app.request('/api/v1/documents', {
      method: 'POST',
      headers: {
        Cookie: 'dms_session=fake-token',
        'Sec-Fetch-Site': 'cross-site',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(403);
  });
});
