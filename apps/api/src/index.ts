import { serve } from '@hono/node-server';
import { app } from './app.js';
import { cacheClient } from './core/cache/cache-client.js';
import { closeDbPool } from './core/db.js';
import { env } from './core/env.js';
import { logger } from './core/logger.js';
import { closeAllQueues } from './core/queue/queue-manager.js';

export type { AppType } from './app.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

const server = serve(
  {
    fetch: app.fetch,
    hostname: env.API_HOST,
    port: env.API_PORT,
  },
  (info) => {
    logger.info(
      { host: info.address, port: info.port, env: env.NODE_ENV, cache: cacheClient.driver },
      'DMS UNIVBI API server listening',
    );
  },
);

let isShuttingDown = false;

function shutdown(signal: string): void {
  if (isShuttingDown) return;
  isShuttingDown = true;

  logger.info({ signal }, 'Shutting down DMS UNIVBI API server...');

  const forceTimer = setTimeout(() => {
    logger.error({ signal }, 'API graceful shutdown timed out — forcing process exit');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceTimer.unref();

  server.close(() => {
    void Promise.allSettled([closeAllQueues(), closeDbPool(), cacheClient.close()]).finally(() => {
      clearTimeout(forceTimer);
      logger.info('HTTP server, BullMQ queues, PostgreSQL pool & cache client closed cleanly');
      process.exit(0);
    });
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
