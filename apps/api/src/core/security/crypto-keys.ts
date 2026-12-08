import crypto from 'node:crypto';
import { env } from '../env.js';
import { UnauthorizedError } from '../errors/app-error.js';

const HKDF_SALT = 'dms-univbi-hkdf-v1';

function deriveKey(info: string, explicitSecret?: string): Buffer {
  if (explicitSecret) {
    return Buffer.from(explicitSecret, 'utf8');
  }
  return Buffer.from(
    crypto.hkdfSync('sha256', Buffer.from(env.BETTER_AUTH_SECRET, 'utf8'), HKDF_SALT, info, 32),
  );
}

let cachedWorkerKey: Buffer | null = null;
let cachedAssessorSessionKey: Buffer | null = null;
let cachedAssessorFingerprintKey: Buffer | null = null;

export function getInternalWorkerKey(): Buffer {
  if (!cachedWorkerKey) {
    cachedWorkerKey = deriveKey('internal-worker-hmac', env.INTERNAL_WORKER_SECRET);
  }
  return cachedWorkerKey;
}

export function getAssessorSessionKey(): Buffer {
  if (!cachedAssessorSessionKey) {
    cachedAssessorSessionKey = deriveKey('assessor-session-hmac', env.ASSESSOR_SESSION_SECRET);
  }
  return cachedAssessorSessionKey;
}

export function getAssessorFingerprintKey(): Buffer {
  if (!cachedAssessorFingerprintKey) {
    cachedAssessorFingerprintKey = deriveKey(
      'assessor-passcode-fingerprint',
      env.ASSESSOR_SESSION_SECRET,
    );
  }
  return cachedAssessorFingerprintKey;
}

export function buildInternalWorkerToken(): string {
  return crypto
    .createHmac('sha256', getInternalWorkerKey())
    .update('dms-univbi-internal-worker')
    .digest('hex');
}

export function verifyInternalWorkerToken(headerToken: string | undefined): void {
  if (!headerToken) {
    throw new UnauthorizedError('Token internal worker tidak ditemukan.');
  }
  const expected = buildInternalWorkerToken();
  const a = Buffer.from(headerToken);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new UnauthorizedError('Token internal worker tidak valid.');
  }
}
