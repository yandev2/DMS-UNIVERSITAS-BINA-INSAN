import { Queue, type ConnectionOptions, type JobsOptions } from 'bullmq';
import { env } from '../env.js';
import { logger } from '../logger.js';

export const DEFAULT_QUEUE_NAME = 'default';
export const RESEARCH_PERMITS_QUEUE_NAME = 'research-permits';
export const DEAD_LETTER_QUEUE_NAME = 'dead-letter';

const queueRegistry = new Map<string, Queue>();
let cachedConnection: ConnectionOptions | null = null;

export function parseValkeyConnection(valkeyUrl: string): ConnectionOptions {
  const url = new URL(valkeyUrl);
  return {
    host: url.hostname,
    port: Number(url.port || '6379'),
    ...(url.password ? { password: decodeURIComponent(url.password) } : {}),
    ...(url.username ? { username: decodeURIComponent(url.username) } : {}),
    maxRetriesPerRequest: null,
  };
}

export function isQueueEnabled(): boolean {
  return Boolean(env.VALKEY_URL);
}

/**
 * Membangun jobId deterministik yang aman untuk BullMQ (tanpa karakter `:` dan tanpa Date.now()
 * agar deduplikasi/idempotensi BullMQ tetap aktif saat terjadi double-click atau retry).
 */
export function buildIdempotentJobId(...parts: Array<string | number>): string {
  return parts
    .map((p) =>
      String(p)
        .trim()
        .replace(/[^A-Za-z0-9._-]/g, '_'),
    )
    .filter(Boolean)
    .join('-');
}

export function getSharedQueue(queueName: string, defaultJobOptions?: JobsOptions): Queue | null {
  if (!env.VALKEY_URL) return null;

  const existing = queueRegistry.get(queueName);
  if (existing) return existing;

  if (!cachedConnection) {
    cachedConnection = parseValkeyConnection(env.VALKEY_URL);
  }

  const queue = new Queue(queueName, {
    connection: cachedConnection,
    defaultJobOptions: defaultJobOptions ?? {
      attempts: 3,
      backoff: { type: 'exponential', delay: 3_000 },
      removeOnComplete: 200,
      removeOnFail: 500,
    },
  });

  queueRegistry.set(queueName, queue);
  return queue;
}

export async function closeAllQueues(): Promise<void> {
  if (queueRegistry.size === 0) return;

  const closers = Array.from(queueRegistry.entries()).map(async ([name, queue]) => {
    try {
      await queue.close();
    } catch (err) {
      logger.error({ err, queue: name }, 'Gagal menutup BullMQ producer queue');
    }
  });

  await Promise.allSettled(closers);
  queueRegistry.clear();
  cachedConnection = null;
}
