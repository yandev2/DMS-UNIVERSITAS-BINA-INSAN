import { activityLog } from '@dms/db/schema';
import type { Database } from '@dms/db';
import { db } from '../db.js';
import { logger } from '../logger.js';

export interface AuditContext {
  causerId?: number | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  batchUuid?: string | null;
}

export interface RecordAuditParams {
  logName: string;
  event: string;
  description: string;
  subjectType?: string | null;
  subjectId?: number | null;
  oldValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  properties?: Record<string, unknown> | null;
  context?: AuditContext;
  executor?: Pick<Database, 'insert'>;
}

const SENSITIVE_KEYS = new Set([
  'password',
  'token',
  'accessToken',
  'refreshToken',
  'idToken',
  'assessorPasscode',
]);

function redactSensitive(obj: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    clean[key] = SENSITIVE_KEYS.has(key) ? '[REDACTED]' : value;
  }
  return clean;
}

export function parseUserAgentSummary(userAgent: string | null | undefined): {
  browser: string;
  os: string;
} {
  if (!userAgent) {
    return { browser: 'Unknown', os: 'Unknown' };
  }

  let browser = 'Other';
  if (/Edg\//i.test(userAgent)) browser = 'Edge';
  else if (/OPR\//i.test(userAgent)) browser = 'Opera';
  else if (/Chrome\//i.test(userAgent)) browser = 'Chrome';
  else if (/Firefox\//i.test(userAgent)) browser = 'Firefox';
  else if (/Safari\//i.test(userAgent)) browser = 'Safari';

  let os = 'Other';
  if (/Windows NT/i.test(userAgent)) os = 'Windows';
  else if (/Mac OS X/i.test(userAgent)) os = 'macOS';
  else if (/Android/i.test(userAgent)) os = 'Android';
  else if (/iPhone|iPad/i.test(userAgent)) os = 'iOS';
  else if (/Linux/i.test(userAgent)) os = 'Linux';

  return { browser, os };
}

export function computeAttributeDiff(
  oldValues?: Record<string, unknown> | null,
  newValues?: Record<string, unknown> | null,
): { old?: Record<string, unknown>; attributes?: Record<string, unknown> } | null {
  if (!oldValues && !newValues) return null;

  const redactedOld = oldValues ? redactSensitive(oldValues) : undefined;
  const redactedNew = newValues ? redactSensitive(newValues) : undefined;

  if (!redactedOld && redactedNew) {
    return { attributes: redactedNew };
  }
  if (redactedOld && !redactedNew) {
    return { old: redactedOld };
  }

  const changedOld: Record<string, unknown> = {};
  const changedNew: Record<string, unknown> = {};
  const allKeys = new Set([...Object.keys(redactedOld ?? {}), ...Object.keys(redactedNew ?? {})]);

  for (const key of allKeys) {
    const prev = redactedOld?.[key];
    const next = redactedNew?.[key];
    if (JSON.stringify(prev) !== JSON.stringify(next)) {
      changedOld[key] = prev;
      changedNew[key] = next;
    }
  }

  if (Object.keys(changedNew).length === 0) {
    return null;
  }

  return { old: changedOld, attributes: changedNew };
}

/**
 * Mencatat audit log secara append-only ke tabel `activity_log`.
 * Kegagalan penulisan audit dicatat ke Pino logger tanpa mematahkan response non-kritis,
 * kecuali bila dijalankan dalam transaksi eksplisit (`executor = tx`).
 */
export async function recordAuditLog(params: RecordAuditParams): Promise<void> {
  const {
    logName,
    event,
    description,
    subjectType = null,
    subjectId = null,
    oldValues = null,
    newValues = null,
    properties = null,
    context,
    executor,
  } = params;

  const diff = computeAttributeDiff(oldValues, newValues);
  const uaSummary = parseUserAgentSummary(context?.userAgent);
  const mergedProperties: Record<string, unknown> = {
    ...(properties ?? {}),
    client: uaSummary,
  };

  try {
    const target = executor ?? db;
    await target.insert(activityLog).values({
      logName,
      event,
      description,
      subjectType,
      subjectId,
      causerType: context?.causerId ? 'User' : null,
      causerId: context?.causerId ?? null,
      attributeChanges: diff,
      properties: mergedProperties,
      ipAddress: context?.ipAddress ?? null,
      userAgent: context?.userAgent ?? null,
      batchUuid: context?.batchUuid ?? null,
    });
  } catch (err) {
    if (executor) {
      throw err;
    }
    logger.error({ err, logName, event }, 'Gagal menulis forensic audit log');
  }
}
