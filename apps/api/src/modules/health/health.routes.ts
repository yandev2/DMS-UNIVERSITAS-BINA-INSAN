import { sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { cacheClient } from '../../core/cache/cache-client.js';
import { db } from '../../core/db.js';
import { env } from '../../core/env.js';
import { checkStorageDiskWritable, storageDriver } from '../../core/files/storage.js';
import { fail, ok } from '../../core/http/response.js';

export const healthRoutes = new Hono()
  .get('/', (c) => {
    return c.json(
      ok({
        service: 'dms-univbi-api',
        status: 'healthy' as const,
        environment: env.NODE_ENV,
        cacheDriver: cacheClient.driver,
        storageDriver: storageDriver.driverName,
        timestamp: new Date().toISOString(),
        uptimeSeconds: Math.floor(process.uptime()),
      }),
    );
  })
  .get('/live', (c) => {
    return c.json(
      ok({
        service: 'dms-univbi-api',
        status: 'alive' as const,
        timestamp: new Date().toISOString(),
        uptimeSeconds: Math.floor(process.uptime()),
      }),
    );
  })
  .get('/ready', async (c) => {
    const [dbOk, cacheOk, privateStorageOk, publicStorageOk] = await Promise.all([
      db
        .execute(sql`SELECT 1`)
        .then(() => true)
        .catch(() => false),
      cacheClient.ping(),
      checkStorageDiskWritable('private'),
      checkStorageDiskWritable('public'),
    ]);

    const storageOk = privateStorageOk && publicStorageOk;
    const isReady = dbOk && cacheOk && storageOk;

    const checks = {
      database: dbOk ? ('up' as const) : ('down' as const),
      cache: cacheOk ? ('up' as const) : ('down' as const),
      storage: storageOk ? ('up' as const) : ('down' as const),
    };

    if (!isReady) {
      return c.json(
        fail('SERVICE_UNAVAILABLE', 'Layanan belum siap menerima trafik.', {
          service: 'dms-univbi-api',
          status: 'not_ready',
          checks,
          timestamp: new Date().toISOString(),
        }),
        503,
      );
    }

    return c.json(
      ok({
        service: 'dms-univbi-api',
        status: 'ready' as const,
        environment: env.NODE_ENV,
        cacheDriver: cacheClient.driver,
        storageDriver: storageDriver.driverName,
        checks,
        timestamp: new Date().toISOString(),
      }),
    );
  });
