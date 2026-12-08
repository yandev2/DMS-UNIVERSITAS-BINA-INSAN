import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema/index.js';

export type Database = NodePgDatabase<typeof schema>;

export interface CreateDbPoolOptions {
  /** Maksimum koneksi pool untuk proses ini (default: 20) */
  max?: number;
  /** Waktu idle sebelum koneksi dilepas (ms, default: 30_000) */
  idleTimeoutMillis?: number;
  /** Batas waktu menunggu koneksi baru (ms, default: 5_000) */
  connectionTimeoutMillis?: number;
  /** Batas waktu eksekusi per query PostgreSQL (ms, default: 30_000) */
  statementTimeoutMs?: number;
  /** Batas waktu menunggu lock PostgreSQL (ms, default: 5_000) */
  lockTimeoutMs?: number;
}

export function createDbPool(connectionString: string, options: CreateDbPoolOptions = {}): Pool {
  return new Pool({
    connectionString,
    max: options.max ?? 20,
    idleTimeoutMillis: options.idleTimeoutMillis ?? 30_000,
    connectionTimeoutMillis: options.connectionTimeoutMillis ?? 5_000,
    statement_timeout: options.statementTimeoutMs ?? 30_000,
    lock_timeout: options.lockTimeoutMs ?? 5_000,
  });
}

export function createDb(pool: Pool): Database {
  return drizzle(pool, { schema });
}
