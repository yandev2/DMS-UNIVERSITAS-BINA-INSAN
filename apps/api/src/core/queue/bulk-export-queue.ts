import type { CreateBulkExportInput } from '@dms/shared';
import { logger } from '../logger.js';
import {
  buildIdempotentJobId,
  DEFAULT_QUEUE_NAME,
  getSharedQueue,
  isQueueEnabled,
} from './queue-manager.js';

export { DEFAULT_QUEUE_NAME };
export const BULK_EXPORT_JOB = 'process-bulk-export';

export interface BulkExportJobPayload {
  exportId: number;
  actorId: number;
  input: CreateBulkExportInput;
  requestId?: string;
}

export function isBulkExportQueueAvailable(): boolean {
  return isQueueEnabled();
}

export async function enqueueBulkExportJob(payload: BulkExportJobPayload): Promise<string | null> {
  const queue = getSharedQueue(DEFAULT_QUEUE_NAME);
  if (!queue) return null;

  const jobId = buildIdempotentJobId('bulk-export', payload.exportId);
  const job = await queue.add(BULK_EXPORT_JOB, payload, {
    jobId,
    attempts: 2,
    backoff: { type: 'exponential', delay: 3_000 },
    removeOnComplete: 200,
    removeOnFail: 500,
  });

  logger.info(
    { jobId: job.id, exportId: payload.exportId, requestId: payload.requestId },
    'BulkExportJob dikirim ke BullMQ',
  );
  return String(job.id ?? jobId);
}
