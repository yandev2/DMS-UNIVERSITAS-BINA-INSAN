import { logger } from '../logger.js';
import {
  buildIdempotentJobId,
  DEFAULT_QUEUE_NAME,
  getSharedQueue,
  isQueueEnabled,
} from './queue-manager.js';

export { DEFAULT_QUEUE_NAME };
export const COMPRESS_POST_PHOTO_JOB = 'compress-post-photo';

export interface CompressPostPhotoPayload {
  photoId: number;
  requestId?: string;
}

export function isPhotoWorkerQueueAvailable(): boolean {
  return isQueueEnabled();
}

export async function enqueueCompressPostPhotoJob(
  payload: CompressPostPhotoPayload,
): Promise<string | null> {
  const queue = getSharedQueue(DEFAULT_QUEUE_NAME);
  if (!queue) return null;

  const jobId = buildIdempotentJobId('compress-photo', payload.photoId);
  const job = await queue.add(COMPRESS_POST_PHOTO_JOB, payload, {
    jobId,
    attempts: 3,
    backoff: { type: 'exponential', delay: 3_000 },
    removeOnComplete: 200,
    removeOnFail: 500,
  });

  logger.info(
    { jobId: job.id, photoId: payload.photoId, requestId: payload.requestId },
    'CompressPostPhotoJob dikirim ke BullMQ',
  );
  return String(job.id ?? jobId);
}
