import { and, asc, eq, isNull } from 'drizzle-orm';
import { incomingLetterRecipients, incomingLetters, outgoingLetters } from '@dms/db/schema';
import { db } from '../../core/db.js';

export async function findActiveIncomingLetterById(id: number) {
  const [row] = await db
    .select()
    .from(incomingLetters)
    .where(and(eq(incomingLetters.id, id), isNull(incomingLetters.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function findIncomingLetterByIdIncludingTrashed(id: number) {
  const [row] = await db.select().from(incomingLetters).where(eq(incomingLetters.id, id)).limit(1);
  return row ?? null;
}

export async function findActiveOutgoingLetterById(id: number) {
  const [row] = await db
    .select()
    .from(outgoingLetters)
    .where(and(eq(outgoingLetters.id, id), isNull(outgoingLetters.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function findOutgoingLetterByIdIncludingTrashed(id: number) {
  const [row] = await db.select().from(outgoingLetters).where(eq(outgoingLetters.id, id)).limit(1);
  return row ?? null;
}

export async function findIncomingLetterRecipients(incomingLetterId: number) {
  return db
    .select()
    .from(incomingLetterRecipients)
    .where(eq(incomingLetterRecipients.incomingLetterId, incomingLetterId))
    .orderBy(asc(incomingLetterRecipients.stepOrder), asc(incomingLetterRecipients.id));
}
