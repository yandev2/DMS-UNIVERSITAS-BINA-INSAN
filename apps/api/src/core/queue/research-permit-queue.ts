import { logger } from '../logger.js';
import {
  processResearchPermitRequest,
  type ProcessResearchPermitResult,
} from '../../modules/research-permits/research-permit.processor.js';
import {
  buildIdempotentJobId,
  getSharedQueue,
  RESEARCH_PERMITS_QUEUE_NAME,
} from './queue-manager.js';

export { RESEARCH_PERMITS_QUEUE_NAME };

export interface ResearchPermitJobPayload {
  requestId: number;
  actorId: number;
  requiresWetSignature: boolean;
  letterDate?: string;
  correlationId?: string;
}

/**
 * Mengirim pekerjaan penerbitan izin penelitian ke BullMQ ketika `VALKEY_URL` aktif (produksi),
 * atau mengeksekusi langsung secara sinkron + atomik (PostgreSQL advisory lock) saat dev lokal tanpa Redis.
 */
export async function dispatchResearchPermitJob(
  payload: ResearchPermitJobPayload,
): Promise<
  { mode: 'queued'; jobId: string } | { mode: 'sync'; result: ProcessResearchPermitResult }
> {
  const queue = getSharedQueue(RESEARCH_PERMITS_QUEUE_NAME);
  if (queue) {
    const jobId = buildIdempotentJobId('research-permit', payload.requestId);
    const job = await queue.add('issue-research-permit', payload, {
      jobId,
      attempts: 3,
      backoff: { type: 'exponential', delay: 3_000 },
      removeOnComplete: 200,
      removeOnFail: 500,
    });
    logger.info(
      { jobId: job.id, requestId: payload.requestId, correlationId: payload.correlationId },
      'Job izin penelitian dikirim ke antrean BullMQ',
    );
    return { mode: 'queued', jobId: String(job.id ?? jobId) };
  }

  logger.info(
    { requestId: payload.requestId },
    'VALKEY_URL kosong — memproses izin penelitian langsung secara sinkron (mode lokal)',
  );
  const result = await processResearchPermitRequest(payload);
  return { mode: 'sync', result };
}
