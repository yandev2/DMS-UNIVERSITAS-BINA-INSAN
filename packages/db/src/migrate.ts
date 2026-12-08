import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDbEnv } from '@dms/env/db';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb, createDbPool } from './client.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function runMigrations(): Promise<void> {
  const { DATABASE_URL } = loadDbEnv();
  const pool = createDbPool(DATABASE_URL);
  const db = createDb(pool);

  try {
    console.info('[DMS Migrate] Menjalankan migrasi PostgreSQL...');
    await migrate(db, {
      migrationsFolder: path.resolve(__dirname, '../migrations'),
    });
    console.info('[DMS Migrate] Seluruh migrasi berhasil diterapkan.');
  } finally {
    await pool.end();
  }
}

runMigrations().catch((err: unknown) => {
  console.error('[DMS Migrate] Gagal menerapkan migrasi:', err);
  process.exit(1);
});
