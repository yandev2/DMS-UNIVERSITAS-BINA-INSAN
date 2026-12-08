import { and, eq, isNull, sql } from 'drizzle-orm';
import { units } from '@dms/db/schema';
import { db } from '../../core/db.js';

export async function findPublicUnitByCode(unitCode: string) {
  const [unitRow] = await db
    .select({
      id: units.id,
      code: units.code,
      name: units.name,
      type: units.type,
      degreeLevel: units.degreeLevel,
      accreditationGrade: units.accreditationGrade,
      accreditationBody: units.accreditationBody,
      accreditationInstrument: units.accreditationInstrument,
      accreditationSkNumber: units.accreditationSkNumber,
      accreditationExpiredDate: units.accreditationExpiredDate,
      isAssessorAccessActive: units.isAssessorAccessActive,
      assessorAccessStart: units.assessorAccessStart,
      assessorAccessEnd: units.assessorAccessEnd,
      assessorPasscode: units.assessorPasscode,
      assessorNotes: units.assessorNotes,
    })
    .from(units)
    .where(
      and(
        sql`LOWER(${units.code}) = LOWER(${unitCode.trim()})`,
        eq(units.isActive, true),
        isNull(units.deletedAt),
      ),
    )
    .limit(1);

  return unitRow ?? null;
}

export async function updateUnitAssessorPasscodeHash(
  unitId: number,
  hashedPasscode: string,
): Promise<void> {
  await db
    .update(units)
    .set({ assessorPasscode: hashedPasscode, updatedAt: new Date() })
    .where(eq(units.id, unitId));
}
