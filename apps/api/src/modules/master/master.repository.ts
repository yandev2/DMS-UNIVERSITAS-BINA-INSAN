import { and, asc, desc, eq, ne } from 'drizzle-orm';
import { academicYears, accreditationCriteria, documentCategories } from '@dms/db/schema';
import { db } from '../../core/db.js';

export async function findAllAcademicYears() {
  return db
    .select()
    .from(academicYears)
    .orderBy(desc(academicYears.isActive), desc(academicYears.name));
}

export async function findAcademicYearById(id: number) {
  const [row] = await db.select().from(academicYears).where(eq(academicYears.id, id)).limit(1);
  return row ?? null;
}

export async function findAcademicYearByName(name: string, excludeId?: number) {
  const condition = excludeId
    ? and(eq(academicYears.name, name), ne(academicYears.id, excludeId))
    : eq(academicYears.name, name);
  const [row] = await db
    .select({ id: academicYears.id })
    .from(academicYears)
    .where(condition)
    .limit(1);
  return row ?? null;
}

export async function findDocumentCategoryById(id: number) {
  const [row] = await db
    .select()
    .from(documentCategories)
    .where(eq(documentCategories.id, id))
    .limit(1);
  return row ?? null;
}

export async function findAllAccreditationCriteria() {
  return db
    .select()
    .from(accreditationCriteria)
    .orderBy(asc(accreditationCriteria.instrumentSource), asc(accreditationCriteria.code));
}
