import path from 'node:path';
import { and, desc, eq, isNull } from 'drizzle-orm';
import {
  borangEvidenceCriterion,
  borangEvidences,
  criterionDocument,
  criterionIncomingLetter,
  criterionOutgoingLetter,
  documentCategories,
  documentFiles,
  documents,
  incomingLetters,
  outgoingLetters,
} from '@dms/db/schema';
import type { BorangSourceType } from '@dms/shared';
import { db } from '../../core/db.js';
import { logger } from '../../core/logger.js';

export function extractFileExtension(filePath: string | null | undefined): string | null {
  if (!filePath) return null;
  const ext = path.extname(filePath).toLowerCase().replace(/^\./, '');
  return ext || null;
}

/**
 * Pure eligibility rules untuk menentukan apakah bukti layak tampil di Portal Asesor Publik.
 * Dokumen rahasia (`confidential`) dan surat masuk `rahasia` TIDAK PERNAH eligible untuk asesor publik.
 */
export function isDocumentEligibleForBorang(params: {
  isBorang: boolean;
  deletedAt: Date | null;
  status: string;
  visibility: string;
  filePath: string | null;
}): boolean {
  if (!params.isBorang || params.deletedAt !== null) return false;
  if (params.visibility === 'confidential') return false;
  if (params.status !== 'approved' && params.status !== 'archived') return false;
  return Boolean(params.filePath);
}

export function isIncomingLetterEligibleForBorang(params: {
  isBorang: boolean;
  deletedAt: Date | null;
  priority: string;
  filePath: string | null;
}): boolean {
  if (!params.isBorang || params.deletedAt !== null) return false;
  if (params.priority === 'rahasia') return false;
  return Boolean(params.filePath);
}

export function isOutgoingLetterEligibleForBorang(params: {
  isBorang: boolean;
  deletedAt: Date | null;
  status: string;
  filePath: string | null;
}): boolean {
  if (!params.isBorang || params.deletedAt !== null) return false;
  if (params.status !== 'published') return false;
  return Boolean(params.filePath);
}

async function deleteBorangEvidenceBySource(
  sourceType: BorangSourceType,
  sourceId: number,
): Promise<void> {
  await db
    .delete(borangEvidences)
    .where(and(eq(borangEvidences.sourceType, sourceType), eq(borangEvidences.sourceId, sourceId)));
}

interface UpsertEvidencePayload {
  sourceType: BorangSourceType;
  sourceId: number;
  unitId: number;
  academicYearId: number | null;
  uploadedBy: number | null;
  referenceNumber: string | null;
  title: string;
  description: string | null;
  categoryLabel: string;
  originOrDestination: string | null;
  visibility: string;
  issuedDate: string | null;
  hasExpiry: boolean;
  expiredDate: string | null;
  signerName: string | null;
  signerPosition: string | null;
  fileDisk: string;
  filePath: string | null;
  fileExtension: string | null;
  fileSize: number | null;
  isStamped: boolean;
  isEligible: boolean;
  criteria: Array<{
    accreditationCriterionId: number;
    indicatorCode: string | null;
    orderIndex: number;
    note: string | null;
  }>;
}

async function upsertBorangEvidenceWithCriteria(payload: UpsertEvidencePayload): Promise<void> {
  const now = new Date();
  await db.transaction(async (tx) => {
    const [upserted] = await tx
      .insert(borangEvidences)
      .values({
        sourceType: payload.sourceType,
        sourceId: payload.sourceId,
        unitId: payload.unitId,
        academicYearId: payload.academicYearId,
        uploadedBy: payload.uploadedBy,
        referenceNumber: payload.referenceNumber,
        title: payload.title,
        description: payload.description,
        categoryLabel: payload.categoryLabel,
        originOrDestination: payload.originOrDestination,
        visibility: payload.visibility,
        issuedDate: payload.issuedDate,
        hasExpiry: payload.hasExpiry,
        expiredDate: payload.expiredDate,
        signerName: payload.signerName,
        signerPosition: payload.signerPosition,
        fileDisk: payload.fileDisk,
        filePath: payload.filePath,
        fileExtension: payload.fileExtension,
        fileSize: payload.fileSize,
        isStamped: payload.isStamped,
        isEligible: payload.isEligible,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [borangEvidences.sourceType, borangEvidences.sourceId],
        set: {
          unitId: payload.unitId,
          academicYearId: payload.academicYearId,
          uploadedBy: payload.uploadedBy,
          referenceNumber: payload.referenceNumber,
          title: payload.title,
          description: payload.description,
          categoryLabel: payload.categoryLabel,
          originOrDestination: payload.originOrDestination,
          visibility: payload.visibility,
          issuedDate: payload.issuedDate,
          hasExpiry: payload.hasExpiry,
          expiredDate: payload.expiredDate,
          signerName: payload.signerName,
          signerPosition: payload.signerPosition,
          fileDisk: payload.fileDisk,
          filePath: payload.filePath,
          fileExtension: payload.fileExtension,
          fileSize: payload.fileSize,
          isStamped: payload.isStamped,
          isEligible: payload.isEligible,
          updatedAt: now,
        },
      })
      .returning({ id: borangEvidences.id });

    if (!upserted) return;

    await tx
      .delete(borangEvidenceCriterion)
      .where(eq(borangEvidenceCriterion.borangEvidenceId, upserted.id));

    if (payload.criteria.length > 0) {
      await tx.insert(borangEvidenceCriterion).values(
        payload.criteria.map((c) => ({
          borangEvidenceId: upserted.id,
          accreditationCriterionId: c.accreditationCriterionId,
          indicatorCode: c.indicatorCode,
          orderIndex: c.orderIndex,
          note: c.note,
        })),
      );
    }
  });
}

export async function syncDocumentToBorang(documentId: number): Promise<void> {
  try {
    const [doc] = await db
      .select({
        id: documents.id,
        unitId: documents.unitId,
        academicYearId: documents.academicYearId,
        uploadedBy: documents.uploadedBy,
        documentNumber: documents.documentNumber,
        title: documents.title,
        description: documents.description,
        visibility: documents.visibility,
        status: documents.status,
        isBorang: documents.isBorang,
        issuedDate: documents.issuedDate,
        expiredDate: documents.expiredDate,
        deletedAt: documents.deletedAt,
        categoryName: documentCategories.name,
        categoryHasExpiry: documentCategories.hasExpiry,
      })
      .from(documents)
      .innerJoin(documentCategories, eq(documents.documentCategoryId, documentCategories.id))
      .where(eq(documents.id, documentId))
      .limit(1);

    if (!doc || !doc.isBorang || doc.deletedAt !== null) {
      await deleteBorangEvidenceBySource('document', documentId);
      return;
    }

    const [activeFile] = await db
      .select({
        disk: documentFiles.disk,
        originalFilePath: documentFiles.originalFilePath,
        stampedFilePath: documentFiles.stampedFilePath,
        fileSize: documentFiles.fileSize,
      })
      .from(documentFiles)
      .where(and(eq(documentFiles.documentId, doc.id), eq(documentFiles.isActive, true)))
      .orderBy(desc(documentFiles.version))
      .limit(1);

    const effectivePath = activeFile?.stampedFilePath ?? activeFile?.originalFilePath ?? null;
    const isStamped = Boolean(activeFile?.stampedFilePath);

    const critRows = await db
      .select({
        accreditationCriterionId: criterionDocument.accreditationCriterionId,
        indicatorCode: criterionDocument.indicatorCode,
        orderIndex: criterionDocument.orderIndex,
        note: criterionDocument.note,
      })
      .from(criterionDocument)
      .where(eq(criterionDocument.documentId, doc.id));

    await upsertBorangEvidenceWithCriteria({
      sourceType: 'document',
      sourceId: doc.id,
      unitId: doc.unitId,
      academicYearId: doc.academicYearId,
      uploadedBy: doc.uploadedBy,
      referenceNumber: doc.documentNumber,
      title: doc.title,
      description: doc.description,
      categoryLabel: doc.categoryName,
      originOrDestination: null,
      visibility: doc.visibility,
      issuedDate: doc.issuedDate,
      hasExpiry: doc.categoryHasExpiry || Boolean(doc.expiredDate),
      expiredDate: doc.expiredDate,
      signerName: null,
      signerPosition: null,
      fileDisk: activeFile?.disk ?? 'private',
      filePath: effectivePath,
      fileExtension: extractFileExtension(effectivePath),
      fileSize: activeFile?.fileSize ?? null,
      isStamped,
      isEligible: isDocumentEligibleForBorang({
        isBorang: doc.isBorang,
        deletedAt: doc.deletedAt,
        status: doc.status,
        visibility: doc.visibility,
        filePath: effectivePath,
      }),
      criteria: critRows,
    });
  } catch (err) {
    logger.error({ err, documentId }, 'BorangEvidenceSyncService gagal menyinkronkan dokumen');
  }
}

export async function syncIncomingLetterToBorang(incomingLetterId: number): Promise<void> {
  try {
    const [letter] = await db
      .select()
      .from(incomingLetters)
      .where(eq(incomingLetters.id, incomingLetterId))
      .limit(1);

    if (!letter || !letter.isBorang || letter.deletedAt !== null) {
      await deleteBorangEvidenceBySource('incoming_letter', incomingLetterId);
      return;
    }

    const effectivePath = letter.stampedFilePath ?? letter.originalFilePath ?? null;
    const critRows = await db
      .select({
        accreditationCriterionId: criterionIncomingLetter.accreditationCriterionId,
        indicatorCode: criterionIncomingLetter.indicatorCode,
        orderIndex: criterionIncomingLetter.orderIndex,
        note: criterionIncomingLetter.note,
      })
      .from(criterionIncomingLetter)
      .where(eq(criterionIncomingLetter.incomingLetterId, letter.id));

    await upsertBorangEvidenceWithCriteria({
      sourceType: 'incoming_letter',
      sourceId: letter.id,
      unitId: letter.unitId,
      academicYearId: letter.academicYearId,
      uploadedBy: letter.registeredBy,
      referenceNumber: letter.agendaNumber ?? letter.externalLetterNumber,
      title: letter.subject,
      description: letter.summary,
      categoryLabel: 'Surat Masuk',
      originOrDestination: letter.senderName,
      visibility: letter.priority === 'rahasia' ? 'confidential' : 'internal',
      issuedDate: letter.receivedDate,
      hasExpiry: false,
      expiredDate: null,
      signerName: null,
      signerPosition: null,
      fileDisk: 'private',
      filePath: effectivePath,
      fileExtension: extractFileExtension(effectivePath),
      fileSize: null,
      isStamped: Boolean(letter.stampedFilePath),
      isEligible: isIncomingLetterEligibleForBorang({
        isBorang: letter.isBorang,
        deletedAt: letter.deletedAt,
        priority: letter.priority,
        filePath: effectivePath,
      }),
      criteria: critRows,
    });
  } catch (err) {
    logger.error(
      { err, incomingLetterId },
      'BorangEvidenceSyncService gagal menyinkronkan surat masuk',
    );
  }
}

export async function syncOutgoingLetterToBorang(outgoingLetterId: number): Promise<void> {
  try {
    const [letter] = await db
      .select()
      .from(outgoingLetters)
      .where(eq(outgoingLetters.id, outgoingLetterId))
      .limit(1);

    if (!letter || !letter.isBorang || letter.deletedAt !== null) {
      await deleteBorangEvidenceBySource('outgoing_letter', outgoingLetterId);
      return;
    }

    const effectivePath = letter.stampedFilePath ?? letter.originalFilePath ?? null;
    const critRows = await db
      .select({
        accreditationCriterionId: criterionOutgoingLetter.accreditationCriterionId,
        indicatorCode: criterionOutgoingLetter.indicatorCode,
        orderIndex: criterionOutgoingLetter.orderIndex,
        note: criterionOutgoingLetter.note,
      })
      .from(criterionOutgoingLetter)
      .where(eq(criterionOutgoingLetter.outgoingLetterId, letter.id));

    await upsertBorangEvidenceWithCriteria({
      sourceType: 'outgoing_letter',
      sourceId: letter.id,
      unitId: letter.unitId,
      academicYearId: letter.academicYearId,
      uploadedBy: letter.createdBy,
      referenceNumber: letter.letterNumber,
      title: letter.subject,
      description: letter.description,
      categoryLabel: 'Surat Keluar',
      originOrDestination: letter.destinationOrganization,
      visibility: 'internal',
      issuedDate: letter.letterDate,
      hasExpiry: false,
      expiredDate: null,
      signerName: null,
      signerPosition: null,
      fileDisk: 'private',
      filePath: effectivePath,
      fileExtension: extractFileExtension(effectivePath),
      fileSize: null,
      isStamped: Boolean(letter.stampedFilePath),
      isEligible: isOutgoingLetterEligibleForBorang({
        isBorang: letter.isBorang,
        deletedAt: letter.deletedAt,
        status: letter.status,
        filePath: effectivePath,
      }),
      criteria: critRows,
    });
  } catch (err) {
    logger.error(
      { err, outgoingLetterId },
      'BorangEvidenceSyncService gagal menyinkronkan surat keluar',
    );
  }
}

/**
 * Rekonsiliasi menyeluruh seluruh data sumber (`documents`, `incoming_letters`, `outgoing_letters`)
 * ke tabel denormalisasi `borang_evidences`.
 */
export async function rebuildAllBorangEvidences(): Promise<{
  documentsSynced: number;
  incomingSynced: number;
  outgoingSynced: number;
}> {
  const [docRows, incRows, outRows] = await Promise.all([
    db
      .select({ id: documents.id })
      .from(documents)
      .where(and(eq(documents.isBorang, true), isNull(documents.deletedAt))),
    db
      .select({ id: incomingLetters.id })
      .from(incomingLetters)
      .where(and(eq(incomingLetters.isBorang, true), isNull(incomingLetters.deletedAt))),
    db
      .select({ id: outgoingLetters.id })
      .from(outgoingLetters)
      .where(and(eq(outgoingLetters.isBorang, true), isNull(outgoingLetters.deletedAt))),
  ]);

  for (const d of docRows) await syncDocumentToBorang(d.id);
  for (const i of incRows) await syncIncomingLetterToBorang(i.id);
  for (const o of outRows) await syncOutgoingLetterToBorang(o.id);

  return {
    documentsSynced: docRows.length,
    incomingSynced: incRows.length,
    outgoingSynced: outRows.length,
  };
}
