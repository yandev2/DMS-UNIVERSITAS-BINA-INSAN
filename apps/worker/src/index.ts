import crypto from 'node:crypto';
import { Queue, UnrecoverableError, Worker, type ConnectionOptions, type Job } from 'bullmq';
import { env } from './env.js';
import {
  bulkExportJobSchema,
  compressPostPhotoJobSchema,
  JOB_TIMEOUT_MS,
  postInternalApi,
  researchPermitJobSchema,
  runSchedulerJobSchema,
  systemBackupJobSchema,
  systemRestoreJobSchema,
  validateJobPayload,
} from './job-contracts.js';
import { logger } from './logger.js';
import { QUEUE_NAMES } from './queues.js';

const HKDF_SALT = 'dms-univbi-hkdf-v1';
const SHUTDOWN_TIMEOUT_MS = 15_000;

function buildInternalWorkerToken(): string {
  const key = env.INTERNAL_WORKER_SECRET
    ? Buffer.from(env.INTERNAL_WORKER_SECRET, 'utf8')
    : Buffer.from(
        crypto.hkdfSync(
          'sha256',
          Buffer.from(env.BETTER_AUTH_SECRET, 'utf8'),
          HKDF_SALT,
          'internal-worker-hmac',
          32,
        ),
      );
  return crypto.createHmac('sha256', key).update('dms-univbi-internal-worker').digest('hex');
}

function parseValkeyConnection(valkeyUrl: string): ConnectionOptions {
  const url = new URL(valkeyUrl);
  return {
    host: url.hostname,
    port: Number(url.port || '6379'),
    ...(url.password ? { password: decodeURIComponent(url.password) } : {}),
    ...(url.username ? { username: decodeURIComponent(url.username) } : {}),
    maxRetriesPerRequest: null,
  };
}

if (!env.VALKEY_URL) {
  logger.info(
    'VALKEY_URL kosong — BullMQ worker dalam mode STANDBY (aman untuk dev lokal tanpa Redis). Isi VALKEY_URL di produksi untuk mengaktifkan worker.',
  );

  const keepAlive = setInterval(() => {
    // noop
  }, 60_000);

  const exitCleanly = (signal: string) => {
    clearInterval(keepAlive);
    logger.info({ signal }, 'Worker standby dihentikan.');
    process.exit(0);
  };
  process.on('SIGINT', () => exitCleanly('SIGINT'));
  process.on('SIGTERM', () => exitCleanly('SIGTERM'));
} else {
  const connection = parseValkeyConnection(env.VALKEY_URL);
  const apiBase = env.API_INTERNAL_URL.replace(/\/+$/, '');
  const schedulerQueue = new Queue(QUEUE_NAMES.DEFAULT, { connection });
  const deadLetterQueue = new Queue(QUEUE_NAMES.DEAD_LETTER, {
    connection,
    defaultJobOptions: {
      removeOnComplete: 1_000,
      removeOnFail: 1_000,
    },
  });

  async function registerJobSchedulers(): Promise<void> {
    try {
      await Promise.all([
        schedulerQueue.upsertJobScheduler(
          'daily-expiry-reminders',
          { pattern: '0 7 * * *', tz: 'Asia/Jakarta' },
          { name: 'run-scheduler', data: { jobName: 'expiry-reminders' } },
        ),
        schedulerQueue.upsertJobScheduler(
          'daily-cleanup-exports',
          { pattern: '0 2 * * *', tz: 'Asia/Jakarta' },
          { name: 'run-scheduler', data: { jobName: 'cleanup-exports' } },
        ),
        // Hapus key scheduler lama (hourly-backup-eval) jika masih tersimpan di Redis/Valkey produksi
        schedulerQueue.removeJobScheduler('hourly-backup-eval').catch(() => {}),
        schedulerQueue.upsertJobScheduler(
          'backup-schedule-eval',
          { pattern: '*/5 * * * *', tz: 'Asia/Jakarta' },
          { name: 'run-scheduler', data: { jobName: 'scheduled-backup' } },
        ),
      ]);
      logger.info('BullMQ Job Schedulers (Asia/Jakarta) berhasil didaftarkan');
    } catch (err) {
      logger.error({ err }, 'Gagal mendaftarkan BullMQ Job Schedulers');
    }
  }

  void registerJobSchedulers();

  const defaultWorker = new Worker(
    QUEUE_NAMES.DEFAULT,
    async (job) => {
      const token = buildInternalWorkerToken();
      logger.info(
        {
          queue: QUEUE_NAMES.DEFAULT,
          jobId: job.id,
          name: job.name,
          attempt: job.attemptsMade + 1,
        },
        'Processing job',
      );

      if (job.name === 'compress-post-photo') {
        const payload = validateJobPayload(compressPostPhotoJobSchema, job.data, job.name);
        return postInternalApi(`${apiBase}/api/v1/internal/posts/compress-photo`, payload, {
          token,
          timeoutMs: JOB_TIMEOUT_MS.COMPRESS_PHOTO,
          requestId: payload.requestId,
          contextLabel: 'Internal photo compress API',
        });
      }

      if (job.name === 'process-bulk-export') {
        const payload = validateJobPayload(bulkExportJobSchema, job.data, job.name);
        return postInternalApi(`${apiBase}/api/v1/internal/exports/process`, payload, {
          token,
          timeoutMs: JOB_TIMEOUT_MS.BULK_EXPORT,
          requestId: payload.requestId,
          contextLabel: 'Internal bulk export API',
        });
      }

      if (job.name === 'process-system-backup') {
        const payload = validateJobPayload(systemBackupJobSchema, job.data, job.name);
        return postInternalApi(`${apiBase}/api/v1/internal/scheduler/backup-process`, payload, {
          token,
          timeoutMs: JOB_TIMEOUT_MS.SYSTEM_BACKUP,
          requestId: payload.requestId,
          contextLabel: 'Internal backup-process API',
        });
      }

      if (job.name === 'process-system-restore') {
        const payload = validateJobPayload(systemRestoreJobSchema, job.data, job.name);
        return postInternalApi(`${apiBase}/api/v1/internal/scheduler/backup-restore`, payload, {
          token,
          timeoutMs: JOB_TIMEOUT_MS.SYSTEM_RESTORE,
          requestId: payload.requestId,
          contextLabel: 'Internal backup-restore API',
        });
      }

      if (job.name === 'run-scheduler') {
        const payload = validateJobPayload(runSchedulerJobSchema, job.data, job.name);
        return postInternalApi(
          `${apiBase}/api/v1/internal/scheduler/${encodeURIComponent(payload.jobName)}`,
          undefined,
          {
            token,
            timeoutMs:
              payload.jobName === 'scheduled-backup'
                ? JOB_TIMEOUT_MS.SYSTEM_BACKUP
                : JOB_TIMEOUT_MS.SCHEDULER,
            requestId: payload.requestId,
            contextLabel: `Internal scheduler (${payload.jobName}) API`,
          },
        );
      }

      throw new UnrecoverableError(`Unknown job name on default queue: '${job.name}'`);
    },
    { connection, concurrency: 4 },
  );

  const researchPermitsWorker = new Worker(
    QUEUE_NAMES.RESEARCH_PERMITS,
    async (job) => {
      const payload = validateJobPayload(researchPermitJobSchema, job.data, job.name);
      logger.info(
        {
          queue: QUEUE_NAMES.RESEARCH_PERMITS,
          jobId: job.id,
          requestId: payload.requestId,
          correlationId: payload.correlationId,
          attempt: job.attemptsMade + 1,
        },
        'Processing research permit job',
      );
      return postInternalApi(`${apiBase}/api/v1/internal/research-permits/process`, payload, {
        token: buildInternalWorkerToken(),
        timeoutMs: JOB_TIMEOUT_MS.RESEARCH_PERMIT,
        requestId: payload.correlationId,
        contextLabel: 'Internal research permit API',
      });
    },
    { connection, concurrency: 2 },
  );

  async function pushToDeadLetterIfExhausted(
    queueName: string,
    job: Job | undefined,
    err: Error,
  ): Promise<void> {
    if (!job) return;
    const maxAttempts = job.opts.attempts ?? 1;
    const isPermanent = err instanceof UnrecoverableError || job.attemptsMade >= maxAttempts;
    if (!isPermanent) return;

    try {
      await deadLetterQueue.add(
        `dlq:${queueName}:${job.name}`,
        {
          originalQueue: queueName,
          jobName: job.name,
          originalJobId: job.id,
          attemptsMade: job.attemptsMade,
          maxAttempts,
          errorName: err.name,
          errorMessage: err.message,
          failedAt: new Date().toISOString(),
          payload: job.data,
        },
        {
          jobId: `dlq-${queueName}-${String(job.id ?? 'unknown')}-${Date.now()}`,
        },
      );
      logger.warn(
        { queue: queueName, jobId: job.id, jobName: job.name },
        'Permanently failed job archived to Dead-Letter Queue',
      );
    } catch (dlqErr) {
      logger.error({ dlqErr, queue: queueName, jobId: job.id }, 'Failed to enqueue job into DLQ');
    }
  }

  for (const worker of [defaultWorker, researchPermitsWorker]) {
    worker.on('ready', () => {
      logger.info({ queue: worker.name }, 'BullMQ worker ready');
    });
    worker.on('failed', (job, err) => {
      logger.error(
        {
          queue: worker.name,
          jobId: job?.id,
          jobName: job?.name,
          attemptsMade: job?.attemptsMade,
          err,
        },
        'BullMQ job failed',
      );
      void pushToDeadLetterIfExhausted(worker.name, job, err);
    });
    worker.on('error', (err) => {
      logger.error({ queue: worker.name, err }, 'BullMQ worker connection error');
    });
  }

  let isShuttingDown = false;

  async function shutdown(signal: string): Promise<void> {
    if (isShuttingDown) return;
    isShuttingDown = true;

    logger.info({ signal }, 'Shutting down BullMQ workers gracefully...');
    const forceTimer = setTimeout(() => {
      logger.error({ signal }, 'Worker graceful shutdown timed out — forcing process exit');
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceTimer.unref();

    await Promise.allSettled([
      defaultWorker.close(),
      researchPermitsWorker.close(),
      schedulerQueue.close(),
      deadLetterQueue.close(),
    ]);
    clearTimeout(forceTimer);
    logger.info('All BullMQ workers & queues closed cleanly');
    process.exit(0);
  }

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}
