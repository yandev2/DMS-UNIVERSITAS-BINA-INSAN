import { and, eq, sql } from 'drizzle-orm';
import { researchPermitRequests } from '@dms/db/schema';
import { db } from '../../core/db.js';

export async function findResearchPermitById(id: number) {
  const [row] = await db
    .select()
    .from(researchPermitRequests)
    .where(eq(researchPermitRequests.id, id))
    .limit(1);
  return row ?? null;
}

export async function findResearchPermitByCodeAndNim(requestCode: string, nim: string) {
  const [row] = await db
    .select()
    .from(researchPermitRequests)
    .where(
      and(
        sql`UPPER(${researchPermitRequests.requestCode}) = UPPER(${requestCode.trim()})`,
        sql`UPPER(${researchPermitRequests.nim}) = UPPER(${nim.trim()})`,
      ),
    )
    .limit(1);
  return row ?? null;
}
