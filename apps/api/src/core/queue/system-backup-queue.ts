import type { ClientMeta } from '../auth/middleware.js';
import { logger } from '../logger.js';
import { buildIdempotentJobId, DEFAULT_QUEUE_NAME, getSharedQueue } from './queue-manager.js';

export { DEFAULT_QUEUE_NAME };
export const SYSTEM_BACKUP_JOB = 'process-system-backup';
export const SYSTEM_RESTORE_JOB = 'process-system-restore';

export interface SystemBackupJobPayload {
  mode: 'db_only' | 'full';
  actorId: number;
  meta: ClientMeta;
  requestId?: string;
}

export interface SystemRestoreJobPayload {
  fileName: string;
  actorId: number;
  meta: ClientMeta;
  requestId?: string;
}

export async function enqueueSystemBackupJob(
  payload: SystemBackupJobPayload,
): Promise<string | null> {
  const queue = getSharedQueue(DEFAULT_QUEUE_NAME);
  if (!queue) return null;

  // Unik per percobaan agar retry setelah gagal tidak terblokir job failed lama di BullMQ
  const jobId = buildIdempotentJobId('system-backup', payload.mode, String(Date.now()));
  const job = await queue.add(SYSTEM_BACKUP_JOB, payload, {
    jobId,
    attempts: 1,
    removeOnComplete: true,
    removeOnFail: 200,
  });
  logger.info(
    { jobId: job.id, mode: payload.mode, requestId: payload.requestId },
    'SystemBackupJob dikirim ke BullMQ',
  );
  return String(job.id ?? jobId);
}

export async function enqueueSystemRestoreJob(
  payload: SystemRestoreJobPayload,
): Promise<string | null> {
  const queue = getSharedQueue(DEFAULT_QUEUE_NAME);
  if (!queue) return null;

  const jobId = buildIdempotentJobId('system-restore', payload.fileName, String(Date.now()));
  const job = await queue.add(SYSTEM_RESTORE_JOB, payload, {
    jobId,
    attempts: 1,
    removeOnComplete: true,
    removeOnFail: 200,
  });
  logger.info(
    { jobId: job.id, fileName: payload.fileName, requestId: payload.requestId },
    'SystemRestoreJob dikirim ke BullMQ',
  );
  return String(job.id ?? jobId);
}
