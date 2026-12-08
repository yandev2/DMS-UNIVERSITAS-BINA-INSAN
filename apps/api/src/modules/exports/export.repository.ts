import { desc, eq, lt } from 'drizzle-orm';
import { bulkExports } from '@dms/db/schema';
import { db } from '../../core/db.js';

export async function findBulkExportByUuid(uuid: string) {
  const [row] = await db.select().from(bulkExports).where(eq(bulkExports.uuid, uuid)).limit(1);
  return row ?? null;
}

export async function findRecentBulkExportsByUser(userId: number, limit = 30) {
  return db
    .select()
    .from(bulkExports)
    .where(eq(bulkExports.userId, userId))
    .orderBy(desc(bulkExports.createdAt))
    .limit(limit);
}

export async function findExpiredBulkExports(now = new Date()) {
  return db.select().from(bulkExports).where(lt(bulkExports.expiresAt, now));
}
