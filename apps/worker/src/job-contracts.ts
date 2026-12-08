import { UnrecoverableError } from 'bullmq';
import { z, type ZodType } from 'zod';

export const compressPostPhotoJobSchema = z.object({
  photoId: z.coerce.number().int().positive(),
  requestId: z.string().max(64).optional(),
});

export const bulkExportJobSchema = z.object({
  exportId: z.coerce.number().int().positive(),
  actorId: z.coerce.number().int().positive(),
  input: z.record(z.string(), z.unknown()),
  requestId: z.string().max(64).optional(),
});

export const systemBackupJobSchema = z.object({
  mode: z.enum(['db_only', 'full']),
  actorId: z.coerce.number().int().positive(),
  meta: z.object({
    ipAddress: z.string().nullable(),
    userAgent: z.string().nullable(),
  }),
  requestId: z.string().max(64).optional(),
});

export const systemRestoreJobSchema = z.object({
  fileName: z
    .string()
    .trim()
    .min(5)
    .max(200)
    .regex(/^[A-Za-z0-9._-]+\.zip$/),
  actorId: z.coerce.number().int().positive(),
  meta: z.object({
    ipAddress: z.string().nullable(),
    userAgent: z.string().nullable(),
  }),
  requestId: z.string().max(64).optional(),
});

export const runSchedulerJobSchema = z.object({
  jobName: z.enum(['expiry-reminders', 'cleanup-exports', 'scheduled-backup']),
  requestId: z.string().max(64).optional(),
});

export const researchPermitJobSchema = z.object({
  requestId: z.coerce.number().int().positive(),
  actorId: z.coerce.number().int().positive(),
  requiresWetSignature: z.boolean().optional(),
  letterDate: z.string().date().optional(),
  correlationId: z.string().max(64).optional(),
});

export const JOB_TIMEOUT_MS = {
  COMPRESS_PHOTO: 60_000,
  BULK_EXPORT: 5 * 60_000,
  SYSTEM_BACKUP: 10 * 60_000,
  SYSTEM_RESTORE: 10 * 60_000,
  SCHEDULER: 2 * 60_000,
  RESEARCH_PERMIT: 60_000,
} as const;

/**
 * Validasi payload job menggunakan Zod.
 * Jika payload rusak/tidak valid, melempar `UnrecoverableError` agar BullMQ tidak membuang retry.
 */
export function validateJobPayload<T>(schema: ZodType<T>, rawData: unknown, jobName: string): T {
  const parsed = schema.safeParse(rawData);
  if (!parsed.success) {
    throw new UnrecoverableError(
      `Invalid payload for job '${jobName}': ${JSON.stringify(parsed.error.flatten().fieldErrors)}`,
    );
  }
  return parsed.data;
}

/**
 * Klasifikasi kegagalan HTTP (Pasal 25.3):
 * - 4xx (kecuali 408 Request Timeout & 429 Too Many Requests): permanen -> UnrecoverableError (tanpa retry)
 * - 408, 429, 5xx: transien -> Error biasa (akan di-retry dengan exponential backoff)
 */
export function classifyHttpFailure(status: number, bodyText: string, contextLabel: string): Error {
  const snippet = bodyText.slice(0, 500);
  const message = `${contextLabel} error (${status}): ${snippet}`;
  if (status >= 400 && status < 500 && status !== 408 && status !== 429) {
    return new UnrecoverableError(message);
  }
  return new Error(message);
}

export interface InternalApiCallOptions {
  token: string;
  timeoutMs: number;
  requestId?: string;
  contextLabel: string;
}

export async function postInternalApi(
  url: string,
  body: unknown | undefined,
  options: InternalApiCallOptions,
): Promise<unknown> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-internal-worker-token': options.token,
  };
  if (options.requestId) {
    headers['x-request-id'] = options.requestId;
  }

  const res = await fetch(url, {
    method: 'POST',
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(options.timeoutMs),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw classifyHttpFailure(res.status, text, options.contextLabel);
  }

  return res.json();
}
