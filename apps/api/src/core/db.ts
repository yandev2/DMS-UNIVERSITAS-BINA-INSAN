import { createDb, createDbPool, type Database } from '@dms/db';
import { env } from './env.js';

export const pool = createDbPool(env.DATABASE_URL, {
  max: env.DB_POOL_MAX_API,
  statementTimeoutMs: env.DB_STATEMENT_TIMEOUT_MS,
  lockTimeoutMs: env.DB_LOCK_TIMEOUT_MS,
});
export const db: Database = createDb(pool);

export async function closeDbPool(): Promise<void> {
  await pool.end();
}
