import { eq, gte } from 'drizzle-orm';
import { sessions, settings } from '@dms/db/schema';
import { db } from '../../core/db.js';

export async function findSettingRowByKey(key: string) {
  const [row] = await db.select().from(settings).where(eq(settings.key, key)).limit(1);
  return row ?? null;
}

export async function upsertSettingValue(params: {
  key: string;
  value: string;
  displayName: string;
  group?: string;
  type?: string;
}): Promise<void> {
  await db
    .insert(settings)
    .values({
      key: params.key,
      value: params.value,
      displayName: params.displayName,
      group: params.group ?? 'general',
      type: params.type ?? 'string',
    })
    .onConflictDoUpdate({
      target: settings.key,
      set: {
        value: params.value,
        updatedAt: new Date(),
      },
    });
}

export async function findActiveSessionsSnapshot(now = new Date()) {
  return db.select().from(sessions).where(gte(sessions.expiresAt, now));
}
