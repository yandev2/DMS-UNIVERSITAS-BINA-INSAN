import path from 'node:path';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  isNotNull,
  isNull,
  lte,
  max,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import {
  accreditationCriteria,
  criterionOutgoingLetter,
  outgoingLetters,
  units,
  users,
} from '@dms/db/schema';
import {
  PERMISSIONS,
  type CorrespondenceLetterType,
  type CreateOutgoingLetterInput,
  type LetterRelationType,
  type OutgoingLetterListQuery,
  type OutgoingLetterStatus,
  type QuickTakeNumberInput,
  type ReviewOutgoingLetterInput,
  type UpdateOutgoingLetterInput,
} from '@dms/shared';
import { recordAuditLog } from '../../core/audit/audit-logger.js';
import type { ClientMeta } from '../../core/auth/middleware.js';
import { db } from '../../core/db.js';
import { env } from '../../core/env.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../core/errors/app-error.js';
import { buildStandardLetterPath } from '../../core/files/document-naming.js';
import { validateOfficeOrPdfBuffer, validatePdfBuffer } from '../../core/files/file-validator.js';
import { deleteStorageFile, readStorageFile, writeStorageFile } from '../../core/files/storage.js';
import {
  DEFAULT_NUMBER_FORMAT,
  formatDocumentNumber,
  generateAtomicOutgoingLetterNumber,
} from '../../core/numbering/document-numbering.js';
import {
  checkLibreOfficeAvailable,
  convertDocxToPdfWithLibreOffice,
  renderDocxTemplate,
} from '../../core/pdf-docx/docx-processor.js';
import { stampPdfWithQr } from '../../core/pdf-docx/pdf-stamper.js';
import {
  hasPermission,
  isSubtreeLeader,
  isSuperAdmin,
  isUnitInCommandScope,
  type AuthUserContext,
} from '../../core/policy/access-policy.js';
import {
  assertNoActiveReplies,
  cleanupSingletonThread,
  getThreadTimeline,
  syncThreadOnSaved,
  validateCorrespondenceLink,
  type CorrespondenceTimelineItem,
} from './correspondence.service.js';
import {
  canAccessOutgoingLetter,
  canForceDeleteOutgoingLetter,
  canManageCentralLetters,
  canRestoreOutgoingLetter,
  canUploadOutgoingFinalScan,
} from './letter.policy.js';
import {
  findActiveOutgoingLetterById,
  findOutgoingLetterByIdIncludingTrashed,
} from './letter.repository.js';
import type { UploadedLetterFile } from './incoming-letter.service.js';
import { syncOutgoingLetterToBorang } from '../borang/borang-sync.service.js';

export interface OutgoingLetterListItem {
  id: number;
  uuid: string;
  letterNumber: string | null;
  destinationOrganization: string;
  subject: string;
  letterDate: string;
  status: OutgoingLetterStatus;
  requiresWetSignature: boolean;
  hasFile: boolean;
  hasWordFile: boolean;
  isBorang: boolean;
  permitRequestCode: string | null;
  threadUuid: string | null;
  unitId: number;
  unitCode: string;
  unitName: string;
  createdByName: string;
  createdAt: Date;
  deletedAt: Date | null;
}

export interface OutgoingLetterDetail {
  id: number;
  uuid: string;
  unitId: number;
  unitCode: string;
  unitName: string;
  academicYearId: number | null;
  createdBy: number;
  createdByName: string;
  reviewedBy: number | null;
  reviewedByName: string | null;
  finalScanUploadedBy: number | null;
  finalScanUploadedByName: string | null;
  destinationOrganization: string;
  subject: string;
  description: string | null;
  letterDate: string;
  letterNumber: string | null;
  status: OutgoingLetterStatus;
  requiresWetSignature: boolean;
  reviewNote: string | null;
  reviewedAt: Date | null;
  finalScanUploadedAt: Date | null;
  isBorang: boolean;
  hasFile: boolean;
  hasWordFile: boolean;
  fileName: string | null;
  permitRequestCode: string | null;
  permitStudentNim: string | null;
  threadUuid: string | null;
  replyToLetterType: CorrespondenceLetterType | null;
  replyToLetterId: number | null;
  relationType: LetterRelationType | null;
  createdAt: Date;
  updatedAt: Date;
  criteria: Array<{ id: number; code: string; name: string; instrument: string }>;
  threadTimeline: CorrespondenceTimelineItem[];
  permissions: {
    canReview: boolean;
    canResubmit: boolean;
    canUploadFinalScan: boolean;
    canEdit: boolean;
    canDelete: boolean;
    canStream: boolean;
    canDownloadWord: boolean;
  };
}

function buildOutgoingLetterUrl(id: number): string {
  const base = env.WEB_PUBLIC_URL.replace(/\/+$/, '');
  return `${base}/admin/letters/outgoing/${id}`;
}

function isWordPath(filePath: string | null | undefined): boolean {
  if (!filePath) return false;
  const ext = path.extname(filePath).toLowerCase();
  return ext === '.docx' || ext === '.doc';
}

function buildOutgoingScopeSql(actor: AuthUserContext): SQL | undefined {
  if (canManageCentralLetters(actor) || hasPermission(actor, PERMISSIONS.DOCUMENT_SCOPE_GLOBAL)) {
    return undefined;
  }

  const branches: SQL[] = [eq(outgoingLetters.createdBy, actor.id)];

  if (isSubtreeLeader(actor) && actor.unitMaterializedPath) {
    const prefix = actor.unitMaterializedPath;
    branches.push(
      sql`(${units.materializedPath} = ${prefix} OR ${units.materializedPath} LIKE ${`${prefix}.%`})`,
    );
  } else if (actor.unitId !== null) {
    branches.push(eq(outgoingLetters.unitId, actor.unitId));
  }

  return or(...branches);
}

/**
 * Mencoba menghasilkan berkas PDF berstempel QR dari PDF asli atau konversi DOCX via LibreOffice.
 * Jika format Word tetapi LibreOffice tidak tersedia, mengembalikan `null` agar masuk status `waiting_signature`.
 */
async function tryStampOutgoingFile(params: {
  sourceBuffer: Buffer;
  extension: 'pdf' | 'docx' | 'doc';
  letterId: number;
  letterNumber: string;
  unitCode: string;
  subject: string;
  letterDate: Date;
}): Promise<{ stampedRelativePath: string } | null> {
  let pdfBuffer: Buffer | null = null;

  if (params.extension === 'pdf') {
    pdfBuffer = params.sourceBuffer;
  } else if (params.extension === 'docx') {
    const dateLabel = params.letterDate.toISOString().slice(0, 10);
    const verifyUrl = buildOutgoingLetterUrl(params.letterId);
    const renderedDocx = renderDocxTemplate(params.sourceBuffer, {
      NOMOR_SURAT: params.letterNumber,
      TANGGAL_SAH: dateLabel,
      VERIFY_URL: verifyUrl,
    });
    const loStatus = await checkLibreOfficeAvailable();
    if (loStatus.available) {
      try {
        pdfBuffer = await convertDocxToPdfWithLibreOffice(renderedDocx);
      } catch {
        pdfBuffer = null;
      }
    }
  }

  if (!pdfBuffer) return null;

  const stamped = await stampPdfWithQr({
    pdfBuffer,
    documentNumber: params.letterNumber,
    verifyUrl: buildOutgoingLetterUrl(params.letterId),
    subtitle: 'Surat Keluar Resmi UNIVBI',
    position: 'footer',
  });

  const target = buildStandardLetterPath({
    kind: 'outgoing',
    unitCode: params.unitCode,
    subject: params.subject,
    extension: 'pdf',
    date: params.letterDate,
    suffix: `id-${params.letterId}-stamped`,
  });
  await writeStorageFile('private', target.relativePath, stamped.buffer);
  return { stampedRelativePath: target.relativePath };
}

export async function listOutgoingLetters(
  actor: AuthUserContext,
  query: OutgoingLetterListQuery,
): Promise<{
  items: OutgoingLetterListItem[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}> {
  const conditions: SQL[] = [
    query.trashed ? isNotNull(outgoingLetters.deletedAt) : isNull(outgoingLetters.deletedAt),
  ];

  const scopeSql = buildOutgoingScopeSql(actor);
  if (scopeSql) conditions.push(scopeSql);

  if (query.status) conditions.push(eq(outgoingLetters.status, query.status));
  if (query.unitId) conditions.push(eq(outgoingLetters.unitId, query.unitId));
  if (query.academicYearId)
    conditions.push(eq(outgoingLetters.academicYearId, query.academicYearId));
  if (query.isBorang !== undefined) conditions.push(eq(outgoingLetters.isBorang, query.isBorang));
  if (query.requiresWetSignature !== undefined) {
    conditions.push(eq(outgoingLetters.requiresWetSignature, query.requiresWetSignature));
  }

  if (query.hasThread === true) {
    conditions.push(isNotNull(outgoingLetters.threadUuid));
  } else if (query.hasThread === false) {
    conditions.push(isNull(outgoingLetters.threadUuid));
  }

  if (query.hasFile === true) {
    conditions.push(
      or(
        isNotNull(outgoingLetters.originalFilePath),
        isNotNull(outgoingLetters.stampedFilePath),
      ) as SQL,
    );
  } else if (query.hasFile === false || query.missingFile) {
    conditions.push(
      and(isNull(outgoingLetters.originalFilePath), isNull(outgoingLetters.stampedFilePath)) as SQL,
    );
  }

  if (query.dateFrom) conditions.push(gte(outgoingLetters.letterDate, query.dateFrom));
  if (query.dateTo) conditions.push(lte(outgoingLetters.letterDate, query.dateTo));

  if (query.q) {
    const pattern = `%${query.q}%`;
    const prefix = `${query.q}%`;
    conditions.push(
      or(
        ilike(outgoingLetters.letterNumber, pattern),
        ilike(outgoingLetters.subject, pattern),
        ilike(outgoingLetters.destinationOrganization, pattern),
        sql`${outgoingLetters.permitStudentNim} ILIKE ${prefix}`,
        sql`${outgoingLetters.permitRequestCode} ILIKE ${prefix}`,
      ) as SQL,
    );
  }

  const whereClause = and(...conditions);
  const offset = (query.page - 1) * query.limit;

  const [countRow] = await db
    .select({ total: count() })
    .from(outgoingLetters)
    .innerJoin(units, eq(outgoingLetters.unitId, units.id))
    .where(whereClause);

  const total = Number(countRow?.total ?? 0);

  const rows = await db
    .select({
      id: outgoingLetters.id,
      uuid: outgoingLetters.uuid,
      letterNumber: outgoingLetters.letterNumber,
      destinationOrganization: outgoingLetters.destinationOrganization,
      subject: outgoingLetters.subject,
      letterDate: outgoingLetters.letterDate,
      status: outgoingLetters.status,
      requiresWetSignature: outgoingLetters.requiresWetSignature,
      originalFilePath: outgoingLetters.originalFilePath,
      stampedFilePath: outgoingLetters.stampedFilePath,
      isBorang: outgoingLetters.isBorang,
      permitRequestCode: outgoingLetters.permitRequestCode,
      threadUuid: outgoingLetters.threadUuid,
      unitId: outgoingLetters.unitId,
      unitCode: units.code,
      unitName: units.name,
      createdByName: users.name,
      createdAt: outgoingLetters.createdAt,
      deletedAt: outgoingLetters.deletedAt,
    })
    .from(outgoingLetters)
    .innerJoin(units, eq(outgoingLetters.unitId, units.id))
    .innerJoin(users, eq(outgoingLetters.createdBy, users.id))
    .where(whereClause)
    .orderBy(query.trashed ? desc(outgoingLetters.deletedAt) : desc(outgoingLetters.createdAt))
    .limit(query.limit)
    .offset(offset);

  return {
    items: rows.map((r) => ({
      id: r.id,
      uuid: r.uuid,
      letterNumber: r.letterNumber,
      destinationOrganization: r.destinationOrganization,
      subject: r.subject,
      letterDate: r.letterDate,
      status: r.status as OutgoingLetterStatus,
      requiresWetSignature: r.requiresWetSignature,
      hasFile: Boolean(r.stampedFilePath || r.originalFilePath),
      hasWordFile: isWordPath(r.originalFilePath),
      isBorang: r.isBorang,
      permitRequestCode: r.permitRequestCode,
      threadUuid: r.threadUuid,
      unitId: r.unitId,
      unitCode: r.unitCode,
      unitName: r.unitName,
      createdByName: r.createdByName,
      createdAt: r.createdAt,
      deletedAt: r.deletedAt,
    })),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

/**
 * Preview nomor surat keluar berikutnya tanpa mengonsumsi sequence.
 */
export async function previewNextOutgoingNumber(
  unitId: number,
  letterDateStr?: string,
): Promise<{
  previewNumber: string;
  sequenceYear: number;
  nextSequence: number;
  unitCode: string;
}> {
  const [unitRow] = await db
    .select({ id: units.id, code: units.code })
    .from(units)
    .where(eq(units.id, unitId))
    .limit(1);

  if (!unitRow) {
    throw new NotFoundError('Unit tidak ditemukan.');
  }

  const dateObj = letterDateStr ? new Date(`${letterDateStr}T00:00:00Z`) : new Date();
  const sequenceYear = dateObj.getFullYear();

  const [maxRow] = await db
    .select({ maxSeq: max(outgoingLetters.sequenceNumber) })
    .from(outgoingLetters)
    .where(
      and(eq(outgoingLetters.unitId, unitRow.id), eq(outgoingLetters.sequenceYear, sequenceYear)),
    );

  const nextSequence = (maxRow?.maxSeq ?? 0) + 1;
  const previewNumber = formatDocumentNumber(DEFAULT_NUMBER_FORMAT, {
    sequenceNumber: nextSequence,
    unitCode: unitRow.code,
    categoryCode: 'SKL',
    date: dateObj,
  });

  return {
    previewNumber,
    sequenceYear,
    nextSequence,
    unitCode: unitRow.code,
  };
}

export async function createOutgoingLetter(
  input: CreateOutgoingLetterInput,
  uploadedFile: UploadedLetterFile | null,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<OutgoingLetterDetail> {
  if (!uploadedFile && !input.requiresWetSignature) {
    throw new BadRequestError(
      'Berkas surat (.pdf/.docx/.doc) wajib diunggah kecuali opsi Tanda Tangan Basah diaktifkan.',
    );
  }

  const validatedFile = uploadedFile
    ? validateOfficeOrPdfBuffer(uploadedFile.buffer, uploadedFile.fileName)
    : null;

  const [unitRow] = await db
    .select({
      id: units.id,
      code: units.code,
      name: units.name,
      materializedPath: units.materializedPath,
    })
    .from(units)
    .where(and(eq(units.id, input.unitId), eq(units.isActive, true)))
    .limit(1);

  if (!unitRow) {
    throw new NotFoundError('Unit pengusul surat keluar tidak ditemukan atau tidak aktif.');
  }

  const isCentral = canManageCentralLetters(actor);
  if (
    !isCentral &&
    !hasPermission(actor, PERMISSIONS.DOCUMENT_SCOPE_GLOBAL) &&
    !isUnitInCommandScope(actor, unitRow.id, unitRow.materializedPath)
  ) {
    throw new ForbiddenError('Anda hanya dapat mengajukan surat keluar atas nama unit Anda.');
  }

  const letterDateObj = new Date(`${input.letterDate}T00:00:00Z`);
  let createdId = 0;
  let issuedNumber: string | null = null;
  let finalStatus: OutgoingLetterStatus = 'pending_humas';

  await db.transaction(async (tx) => {
    await validateCorrespondenceLink(
      tx,
      'outgoing_letter',
      null,
      input.replyToLetterType,
      input.replyToLetterId,
    );

    let seqYear: number | null = null;
    let seqNum: number | null = null;
    const now = new Date();

    if (isCentral) {
      const numbering = await generateAtomicOutgoingLetterNumber(tx, {
        unitId: unitRow.id,
        unitSegmentCode: unitRow.code,
        date: letterDateObj,
      });
      issuedNumber = numbering.letterNumber;
      seqYear = numbering.sequenceYear;
      seqNum = numbering.sequenceNumber;
      finalStatus = input.requiresWetSignature || !uploadedFile ? 'waiting_signature' : 'published';
    }

    const [inserted] = await tx
      .insert(outgoingLetters)
      .values({
        unitId: unitRow.id,
        academicYearId: input.academicYearId ?? null,
        replyToLetterType: input.replyToLetterType ?? null,
        replyToLetterId: input.replyToLetterId ?? null,
        relationType: input.replyToLetterId ? (input.relationType ?? 'reply') : null,
        isBorang: input.isBorang,
        createdBy: actor.id,
        reviewedBy: isCentral ? actor.id : null,
        reviewedAt: isCentral ? now : null,
        destinationOrganization: input.destinationOrganization,
        subject: input.subject,
        description: input.description ?? null,
        letterDate: input.letterDate,
        letterNumber: issuedNumber,
        sequenceYear: seqYear,
        sequenceNumber: seqNum,
        status: finalStatus,
        requiresWetSignature: input.requiresWetSignature,
      })
      .returning({ id: outgoingLetters.id });

    if (!inserted) {
      throw new Error('Gagal menyimpan surat keluar.');
    }
    createdId = inserted.id;

    if (uploadedFile && validatedFile) {
      const origTarget = buildStandardLetterPath({
        kind: 'outgoing',
        unitCode: unitRow.code,
        subject: input.subject,
        extension: validatedFile.extension,
        date: letterDateObj,
        suffix: `id-${createdId}`,
      });
      await writeStorageFile('private', origTarget.relativePath, uploadedFile.buffer);

      let stampedRelPath: string | null = null;

      if (isCentral && issuedNumber && !input.requiresWetSignature) {
        const stampedRes = await tryStampOutgoingFile({
          sourceBuffer: uploadedFile.buffer,
          extension: validatedFile.extension,
          letterId: createdId,
          letterNumber: issuedNumber,
          unitCode: unitRow.code,
          subject: input.subject,
          letterDate: letterDateObj,
        });
        if (stampedRes) {
          stampedRelPath = stampedRes.stampedRelativePath;
          finalStatus = 'published';
        } else {
          // Berkas Word tanpa LibreOffice: simpan di waiting_signature agar bisa diunggah scan PDF
          finalStatus = 'waiting_signature';
        }
      }

      await tx
        .update(outgoingLetters)
        .set({
          originalFilePath: origTarget.relativePath,
          stampedFilePath: stampedRelPath,
          fileName: origTarget.fileName,
          status: finalStatus,
          updatedAt: new Date(),
        })
        .where(eq(outgoingLetters.id, createdId));
    }

    if (input.isBorang && input.criterionIds.length > 0) {
      const uniqueCritIds = Array.from(new Set(input.criterionIds));
      await tx.insert(criterionOutgoingLetter).values(
        uniqueCritIds.map((critId, idx) => ({
          outgoingLetterId: createdId,
          accreditationCriterionId: critId,
          orderIndex: idx + 1,
        })),
      );
    }

    if (input.replyToLetterId) {
      await syncThreadOnSaved(tx, 'outgoing_letter', createdId);
    }
  });

  await recordAuditLog({
    logName: 'outgoing_letter',
    event: 'created',
    description: `Mengajukan surat keluar ${issuedNumber ?? `#${createdId}`} — ${input.subject}`,
    subjectType: 'outgoing_letter',
    subjectId: createdId,
    newValues: {
      letterNumber: issuedNumber,
      destinationOrganization: input.destinationOrganization,
      subject: input.subject,
      status: finalStatus,
      requiresWetSignature: input.requiresWetSignature,
    },
    context: {
      causerId: actor.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });

  await syncOutgoingLetterToBorang(createdId);
  return getOutgoingLetterDetail(createdId, actor);
}

/**
 * Fitur "Ambil Nomor (Kertas Fisik)" khusus pengelola persuratan pusat (`letter.manage_central`).
 * Langsung menerbitkan nomor surat keluar atomik tanpa file dengan status `waiting_signature`.
 */
export async function quickTakePhysicalNumber(
  input: QuickTakeNumberInput,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<OutgoingLetterDetail> {
  if (!canManageCentralLetters(actor)) {
    throw new ForbiddenError(
      'Hanya pengelola persuratan pusat (izin letter.manage_central) yang dapat mengambil nomor fisik langsung.',
    );
  }

  const [unitRow] = await db
    .select({ id: units.id, code: units.code })
    .from(units)
    .where(and(eq(units.id, input.unitId), eq(units.isActive, true)))
    .limit(1);

  if (!unitRow) {
    throw new NotFoundError('Unit tidak ditemukan atau tidak aktif.');
  }

  const letterDateObj = new Date(`${input.letterDate}T00:00:00Z`);
  let createdId = 0;
  let generatedNumber = '';

  await db.transaction(async (tx) => {
    const numbering = await generateAtomicOutgoingLetterNumber(tx, {
      unitId: unitRow.id,
      unitSegmentCode: unitRow.code,
      date: letterDateObj,
    });
    generatedNumber = numbering.letterNumber;
    const now = new Date();

    const [inserted] = await tx
      .insert(outgoingLetters)
      .values({
        unitId: unitRow.id,
        academicYearId: input.academicYearId ?? null,
        createdBy: actor.id,
        reviewedBy: actor.id,
        reviewedAt: now,
        destinationOrganization: input.destinationOrganization,
        subject: input.subject,
        description: input.description ?? null,
        letterDate: input.letterDate,
        letterNumber: numbering.letterNumber,
        sequenceYear: numbering.sequenceYear,
        sequenceNumber: numbering.sequenceNumber,
        status: 'waiting_signature',
        requiresWetSignature: true,
        isBorang: input.isBorang,
      })
      .returning({ id: outgoingLetters.id });

    if (!inserted) {
      throw new Error('Gagal menerbitkan nomor fisik surat keluar.');
    }
    createdId = inserted.id;

    if (input.isBorang && input.criterionIds.length > 0) {
      const uniqueCritIds = Array.from(new Set(input.criterionIds));
      await tx.insert(criterionOutgoingLetter).values(
        uniqueCritIds.map((critId, idx) => ({
          outgoingLetterId: createdId,
          accreditationCriterionId: critId,
          orderIndex: idx + 1,
        })),
      );
    }
  });

  await recordAuditLog({
    logName: 'outgoing_letter',
    event: 'quick_number_taken',
    description: `Ambil nomor fisik surat keluar ${generatedNumber} — ${input.subject}`,
    subjectType: 'outgoing_letter',
    subjectId: createdId,
    newValues: {
      letterNumber: generatedNumber,
      unitId: input.unitId,
      destinationOrganization: input.destinationOrganization,
      subject: input.subject,
      status: 'waiting_signature',
      isBorang: input.isBorang,
    },
    context: {
      causerId: actor.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });

  await syncOutgoingLetterToBorang(createdId);
  return getOutgoingLetterDetail(createdId, actor);
}

export async function getOutgoingLetterDetail(
  id: number,
  actor: AuthUserContext,
): Promise<OutgoingLetterDetail> {
  const [row] = await db
    .select({
      id: outgoingLetters.id,
      uuid: outgoingLetters.uuid,
      unitId: outgoingLetters.unitId,
      unitCode: units.code,
      unitName: units.name,
      unitMaterializedPath: units.materializedPath,
      academicYearId: outgoingLetters.academicYearId,
      createdBy: outgoingLetters.createdBy,
      createdByName: users.name,
      reviewedBy: outgoingLetters.reviewedBy,
      finalScanUploadedBy: outgoingLetters.finalScanUploadedBy,
      destinationOrganization: outgoingLetters.destinationOrganization,
      subject: outgoingLetters.subject,
      description: outgoingLetters.description,
      letterDate: outgoingLetters.letterDate,
      letterNumber: outgoingLetters.letterNumber,
      status: outgoingLetters.status,
      requiresWetSignature: outgoingLetters.requiresWetSignature,
      reviewNote: outgoingLetters.reviewNote,
      reviewedAt: outgoingLetters.reviewedAt,
      finalScanUploadedAt: outgoingLetters.finalScanUploadedAt,
      isBorang: outgoingLetters.isBorang,
      originalFilePath: outgoingLetters.originalFilePath,
      stampedFilePath: outgoingLetters.stampedFilePath,
      fileName: outgoingLetters.fileName,
      permitRequestCode: outgoingLetters.permitRequestCode,
      permitStudentNim: outgoingLetters.permitStudentNim,
      threadUuid: outgoingLetters.threadUuid,
      replyToLetterType: outgoingLetters.replyToLetterType,
      replyToLetterId: outgoingLetters.replyToLetterId,
      relationType: outgoingLetters.relationType,
      createdAt: outgoingLetters.createdAt,
      updatedAt: outgoingLetters.updatedAt,
      deletedAt: outgoingLetters.deletedAt,
    })
    .from(outgoingLetters)
    .innerJoin(units, eq(outgoingLetters.unitId, units.id))
    .innerJoin(users, eq(outgoingLetters.createdBy, users.id))
    .where(and(eq(outgoingLetters.id, id), isNull(outgoingLetters.deletedAt)))
    .limit(1);

  if (!row) {
    throw new NotFoundError('Surat keluar tidak ditemukan.');
  }

  const policyTarget = {
    unitId: row.unitId,
    unitMaterializedPath: row.unitMaterializedPath,
    createdBy: row.createdBy,
    status: row.status as OutgoingLetterStatus,
    deletedAt: row.deletedAt,
  };

  if (!canAccessOutgoingLetter(actor, policyTarget)) {
    throw new ForbiddenError('Anda tidak memiliki izin untuk mengakses surat keluar ini.');
  }

  const [reviewerRow, finalUploaderRow, criteriaRows, threadTimeline] = await Promise.all([
    row.reviewedBy
      ? db
          .select({ name: users.name })
          .from(users)
          .where(eq(users.id, row.reviewedBy))
          .limit(1)
          .then((r) => r[0] ?? null)
      : Promise.resolve(null),
    row.finalScanUploadedBy
      ? db
          .select({ name: users.name })
          .from(users)
          .where(eq(users.id, row.finalScanUploadedBy))
          .limit(1)
          .then((r) => r[0] ?? null)
      : Promise.resolve(null),
    db
      .select({
        id: accreditationCriteria.id,
        code: accreditationCriteria.code,
        name: accreditationCriteria.name,
        instrument: accreditationCriteria.instrumentSource,
      })
      .from(criterionOutgoingLetter)
      .innerJoin(
        accreditationCriteria,
        eq(criterionOutgoingLetter.accreditationCriterionId, accreditationCriteria.id),
      )
      .where(eq(criterionOutgoingLetter.outgoingLetterId, row.id))
      .orderBy(asc(criterionOutgoingLetter.orderIndex)),
    getThreadTimeline(row.threadUuid, actor),
  ]);

  const hasFile = Boolean(row.stampedFilePath || row.originalFilePath);
  const hasWordFile = isWordPath(row.originalFilePath);
  const isOwnerOrUnit =
    canManageCentralLetters(actor) ||
    row.createdBy === actor.id ||
    isUnitInCommandScope(actor, row.unitId, row.unitMaterializedPath);

  return {
    id: row.id,
    uuid: row.uuid,
    unitId: row.unitId,
    unitCode: row.unitCode,
    unitName: row.unitName,
    academicYearId: row.academicYearId,
    createdBy: row.createdBy,
    createdByName: row.createdByName,
    reviewedBy: row.reviewedBy,
    reviewedByName: reviewerRow?.name ?? null,
    finalScanUploadedBy: row.finalScanUploadedBy,
    finalScanUploadedByName: finalUploaderRow?.name ?? null,
    destinationOrganization: row.destinationOrganization,
    subject: row.subject,
    description: row.description,
    letterDate: row.letterDate,
    letterNumber: row.letterNumber,
    status: row.status as OutgoingLetterStatus,
    requiresWetSignature: row.requiresWetSignature,
    reviewNote: row.reviewNote,
    reviewedAt: row.reviewedAt,
    finalScanUploadedAt: row.finalScanUploadedAt,
    isBorang: row.isBorang,
    hasFile,
    hasWordFile,
    fileName: row.fileName,
    permitRequestCode: row.permitRequestCode,
    permitStudentNim: row.permitStudentNim,
    threadUuid: row.threadUuid,
    replyToLetterType: row.replyToLetterType as CorrespondenceLetterType | null,
    replyToLetterId: row.replyToLetterId,
    relationType: row.relationType as LetterRelationType | null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    criteria: criteriaRows,
    threadTimeline,
    permissions: {
      canReview: canManageCentralLetters(actor) && row.status === 'pending_humas',
      canResubmit: isOwnerOrUnit && row.status === 'revision',
      canUploadFinalScan: canUploadOutgoingFinalScan(actor, policyTarget),
      canEdit:
        isSuperAdmin(actor) ||
        canManageCentralLetters(actor) ||
        (isOwnerOrUnit && hasPermission(actor, 'update:outgoing_letter')),
      canDelete:
        isOwnerOrUnit && (isSuperAdmin(actor) || hasPermission(actor, 'delete:outgoing_letter')),
      canStream: hasFile,
      canDownloadWord: hasWordFile,
    },
  };
}

export async function updateOutgoingLetter(
  id: number,
  input: UpdateOutgoingLetterInput,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<OutgoingLetterDetail> {
  const [existing] = await db
    .select({
      id: outgoingLetters.id,
      unitId: outgoingLetters.unitId,
      createdBy: outgoingLetters.createdBy,
      subject: outgoingLetters.subject,
      destinationOrganization: outgoingLetters.destinationOrganization,
      letterDate: outgoingLetters.letterDate,
      isBorang: outgoingLetters.isBorang,
      unitMaterializedPath: units.materializedPath,
    })
    .from(outgoingLetters)
    .innerJoin(units, eq(outgoingLetters.unitId, units.id))
    .where(and(eq(outgoingLetters.id, id), isNull(outgoingLetters.deletedAt)))
    .limit(1);

  if (!existing) {
    throw new NotFoundError('Surat keluar tidak ditemukan.');
  }

  const canEditOwnOrUnit =
    hasPermission(actor, 'update:outgoing_letter') &&
    (existing.createdBy === actor.id ||
      isUnitInCommandScope(actor, existing.unitId, existing.unitMaterializedPath));

  if (!isSuperAdmin(actor) && !canManageCentralLetters(actor) && !canEditOwnOrUnit) {
    throw new ForbiddenError('Anda tidak memiliki izin untuk mengubah surat keluar ini.');
  }

  if (input.unitId !== undefined) {
    const [unitRow] = await db
      .select({ id: units.id })
      .from(units)
      .where(and(eq(units.id, input.unitId), eq(units.isActive, true)))
      .limit(1);
    if (!unitRow) {
      throw new NotFoundError('Unit pengusul tidak ditemukan atau tidak aktif.');
    }
  }

  const nextIsBorang = input.isBorang ?? existing.isBorang;

  await db.transaction(async (tx) => {
    await tx
      .update(outgoingLetters)
      .set({
        ...(input.unitId !== undefined ? { unitId: input.unitId } : {}),
        ...(input.academicYearId !== undefined ? { academicYearId: input.academicYearId } : {}),
        ...(input.destinationOrganization !== undefined
          ? { destinationOrganization: input.destinationOrganization }
          : {}),
        ...(input.subject !== undefined ? { subject: input.subject } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.letterDate !== undefined ? { letterDate: input.letterDate } : {}),
        ...(input.requiresWetSignature !== undefined
          ? { requiresWetSignature: input.requiresWetSignature }
          : {}),
        ...(input.isBorang !== undefined ? { isBorang: input.isBorang } : {}),
        updatedAt: new Date(),
      })
      .where(eq(outgoingLetters.id, id));

    if (input.isBorang !== undefined || input.criterionIds !== undefined) {
      await tx
        .delete(criterionOutgoingLetter)
        .where(eq(criterionOutgoingLetter.outgoingLetterId, id));

      if (nextIsBorang && input.criterionIds && input.criterionIds.length > 0) {
        const uniqueCritIds = Array.from(new Set(input.criterionIds));
        await tx.insert(criterionOutgoingLetter).values(
          uniqueCritIds.map((critId, idx) => ({
            outgoingLetterId: id,
            accreditationCriterionId: critId,
            orderIndex: idx + 1,
          })),
        );
      }
    }
  });

  await recordAuditLog({
    logName: 'outgoing_letter',
    event: 'updated',
    description: `Memperbarui surat keluar #${id} — ${input.subject ?? existing.subject}`,
    subjectType: 'outgoing_letter',
    subjectId: id,
    newValues: {
      unitId: input.unitId,
      destinationOrganization: input.destinationOrganization,
      subject: input.subject,
      letterDate: input.letterDate,
      isBorang: input.isBorang,
    },
    context: {
      causerId: actor.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });

  await syncOutgoingLetterToBorang(id);
  return getOutgoingLetterDetail(id, actor);
}

export async function reviewOutgoingLetter(
  id: number,
  input: ReviewOutgoingLetterInput,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<OutgoingLetterDetail> {
  if (!canManageCentralLetters(actor)) {
    throw new ForbiddenError('Hanya pengelola persuratan pusat yang dapat mereview surat keluar.');
  }

  let newStatus: OutgoingLetterStatus = 'pending_humas';
  let issuedNumber: string | null = null;

  await db.transaction(async (tx) => {
    const [letter] = await tx
      .select({
        id: outgoingLetters.id,
        unitId: outgoingLetters.unitId,
        unitCode: units.code,
        status: outgoingLetters.status,
        subject: outgoingLetters.subject,
        letterDate: outgoingLetters.letterDate,
        letterNumber: outgoingLetters.letterNumber,
        requiresWetSignature: outgoingLetters.requiresWetSignature,
        originalFilePath: outgoingLetters.originalFilePath,
      })
      .from(outgoingLetters)
      .innerJoin(units, eq(outgoingLetters.unitId, units.id))
      .where(and(eq(outgoingLetters.id, id), isNull(outgoingLetters.deletedAt)))
      .limit(1);

    if (!letter) {
      throw new NotFoundError('Surat keluar tidak ditemukan.');
    }
    if (letter.status !== 'pending_humas') {
      throw new BadRequestError('Hanya surat keluar berstatus pending_humas yang dapat direview.');
    }

    const now = new Date();

    if (input.action === 'revision' || input.action === 'reject') {
      newStatus = input.action === 'revision' ? 'revision' : 'rejected';
      await tx
        .update(outgoingLetters)
        .set({
          status: newStatus,
          reviewNote: input.reviewNote ?? null,
          reviewedBy: actor.id,
          reviewedAt: now,
          updatedAt: now,
        })
        .where(eq(outgoingLetters.id, id));
      return;
    }

    // Action: approve -> terbitkan nomor resmi atomik bila belum ada
    let letterNumber = letter.letterNumber;
    let seqYear: number | undefined;
    let seqNum: number | undefined;
    const letterDateObj = new Date(`${letter.letterDate}T00:00:00Z`);

    if (!letterNumber) {
      const numbering = await generateAtomicOutgoingLetterNumber(tx, {
        unitId: letter.unitId,
        unitSegmentCode: letter.unitCode,
        date: letterDateObj,
      });
      letterNumber = numbering.letterNumber;
      seqYear = numbering.sequenceYear;
      seqNum = numbering.sequenceNumber;
    }
    issuedNumber = letterNumber;

    const effectiveWet = input.requiresWetSignature ?? letter.requiresWetSignature;
    let stampedRelPath: string | null = null;

    if (effectiveWet || !letter.originalFilePath) {
      newStatus = 'waiting_signature';
    } else {
      const ext = path.extname(letter.originalFilePath).toLowerCase().replace(/^\./, '');
      const sourceBuffer = await readStorageFile('private', letter.originalFilePath);
      const stampedRes = await tryStampOutgoingFile({
        sourceBuffer,
        extension: ext === 'pdf' ? 'pdf' : ext === 'docx' ? 'docx' : 'doc',
        letterId: letter.id,
        letterNumber,
        unitCode: letter.unitCode,
        subject: letter.subject,
        letterDate: letterDateObj,
      });

      if (stampedRes) {
        stampedRelPath = stampedRes.stampedRelativePath;
        newStatus = 'published';
      } else {
        newStatus = 'waiting_signature';
      }
    }

    await tx
      .update(outgoingLetters)
      .set({
        letterNumber,
        ...(seqYear !== undefined ? { sequenceYear: seqYear } : {}),
        ...(seqNum !== undefined ? { sequenceNumber: seqNum } : {}),
        requiresWetSignature: effectiveWet,
        stampedFilePath: stampedRelPath,
        status: newStatus,
        reviewNote: input.reviewNote ?? null,
        reviewedBy: actor.id,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(outgoingLetters.id, id));
  });

  await recordAuditLog({
    logName: 'outgoing_letter',
    event: `review_${input.action}`,
    description: `Review surat keluar #${id} (${input.action}) -> ${newStatus}`,
    subjectType: 'outgoing_letter',
    subjectId: id,
    newValues: {
      action: input.action,
      status: newStatus,
      letterNumber: issuedNumber,
      reviewNote: input.reviewNote ?? null,
    },
    context: {
      causerId: actor.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });

  await syncOutgoingLetterToBorang(id);
  return getOutgoingLetterDetail(id, actor);
}

export async function resubmitOutgoingLetter(
  id: number,
  uploadedFile: UploadedLetterFile | null,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<OutgoingLetterDetail> {
  const [letter] = await db
    .select({
      id: outgoingLetters.id,
      unitId: outgoingLetters.unitId,
      unitCode: units.code,
      unitMaterializedPath: units.materializedPath,
      createdBy: outgoingLetters.createdBy,
      status: outgoingLetters.status,
      subject: outgoingLetters.subject,
      letterDate: outgoingLetters.letterDate,
      originalFilePath: outgoingLetters.originalFilePath,
    })
    .from(outgoingLetters)
    .innerJoin(units, eq(outgoingLetters.unitId, units.id))
    .where(and(eq(outgoingLetters.id, id), isNull(outgoingLetters.deletedAt)))
    .limit(1);

  if (!letter) {
    throw new NotFoundError('Surat keluar tidak ditemukan.');
  }
  if (letter.status !== 'revision') {
    throw new BadRequestError('Hanya surat keluar berstatus revisi yang dapat diajukan ulang.');
  }

  const allowed =
    canManageCentralLetters(actor) ||
    letter.createdBy === actor.id ||
    isUnitInCommandScope(actor, letter.unitId, letter.unitMaterializedPath);

  if (!allowed) {
    throw new ForbiddenError('Anda tidak memiliki izin untuk mengajukan ulang surat keluar ini.');
  }

  let newFilePath = letter.originalFilePath;
  let newFileName: string | undefined;

  if (uploadedFile) {
    const validated = validateOfficeOrPdfBuffer(uploadedFile.buffer, uploadedFile.fileName);
    const target = buildStandardLetterPath({
      kind: 'outgoing',
      unitCode: letter.unitCode,
      subject: letter.subject,
      extension: validated.extension,
      date: new Date(`${letter.letterDate}T00:00:00Z`),
      suffix: `id-${letter.id}-rev-${Date.now()}`,
    });
    await writeStorageFile('private', target.relativePath, uploadedFile.buffer);
    newFilePath = target.relativePath;
    newFileName = target.fileName;
  }

  await db
    .update(outgoingLetters)
    .set({
      status: 'pending_humas',
      reviewNote: null,
      originalFilePath: newFilePath,
      ...(newFileName ? { fileName: newFileName } : {}),
      updatedAt: new Date(),
    })
    .where(eq(outgoingLetters.id, id));

  if (uploadedFile && letter.originalFilePath && letter.originalFilePath !== newFilePath) {
    await deleteStorageFile('private', letter.originalFilePath);
  }

  await recordAuditLog({
    logName: 'outgoing_letter',
    event: 'resubmitted',
    description: `Mengajukan ulang revisi surat keluar #${id}`,
    subjectType: 'outgoing_letter',
    subjectId: id,
    newValues: { status: 'pending_humas', replacedFile: Boolean(uploadedFile) },
    context: {
      causerId: actor.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });

  return getOutgoingLetterDetail(id, actor);
}

export async function uploadOutgoingFinalScan(
  id: number,
  pdfFile: UploadedLetterFile,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<OutgoingLetterDetail> {
  validatePdfBuffer(pdfFile.buffer, pdfFile.fileName);

  const [letter] = await db
    .select({
      id: outgoingLetters.id,
      unitId: outgoingLetters.unitId,
      unitCode: units.code,
      unitMaterializedPath: units.materializedPath,
      createdBy: outgoingLetters.createdBy,
      status: outgoingLetters.status,
      subject: outgoingLetters.subject,
      letterDate: outgoingLetters.letterDate,
      letterNumber: outgoingLetters.letterNumber,
      stampedFilePath: outgoingLetters.stampedFilePath,
      deletedAt: outgoingLetters.deletedAt,
    })
    .from(outgoingLetters)
    .innerJoin(units, eq(outgoingLetters.unitId, units.id))
    .where(and(eq(outgoingLetters.id, id), isNull(outgoingLetters.deletedAt)))
    .limit(1);

  if (!letter) {
    throw new NotFoundError('Surat keluar tidak ditemukan.');
  }

  const canUpload = canUploadOutgoingFinalScan(actor, {
    unitId: letter.unitId,
    unitMaterializedPath: letter.unitMaterializedPath,
    createdBy: letter.createdBy,
    status: letter.status as OutgoingLetterStatus,
    deletedAt: letter.deletedAt,
  });

  if (!canUpload) {
    throw new ForbiddenError(
      'Upload scan final hanya diizinkan saat status Menunggu TTD Basah oleh unit terkait atau pengelola persuratan pusat.',
    );
  }

  const target = buildStandardLetterPath({
    kind: 'outgoing',
    unitCode: letter.unitCode,
    subject: letter.subject,
    extension: 'pdf',
    date: new Date(`${letter.letterDate}T00:00:00Z`),
    suffix: `id-${letter.id}-final-${Date.now()}`,
  });
  await writeStorageFile('private', target.relativePath, pdfFile.buffer);

  const now = new Date();
  await db
    .update(outgoingLetters)
    .set({
      stampedFilePath: target.relativePath,
      fileName: target.fileName,
      status: 'published',
      finalScanUploadedBy: actor.id,
      finalScanUploadedAt: now,
      updatedAt: now,
    })
    .where(eq(outgoingLetters.id, id));

  if (letter.stampedFilePath && letter.stampedFilePath !== target.relativePath) {
    await deleteStorageFile('private', letter.stampedFilePath);
  }

  await recordAuditLog({
    logName: 'outgoing_letter',
    event: 'final_scan_uploaded',
    description: `Mengunggah scan final TTD basah surat keluar ${letter.letterNumber ?? `#${letter.id}`}`,
    subjectType: 'outgoing_letter',
    subjectId: id,
    newValues: { status: 'published', fileName: target.fileName },
    context: {
      causerId: actor.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });

  await syncOutgoingLetterToBorang(id);
  return getOutgoingLetterDetail(id, actor);
}

export async function streamOrDownloadOutgoing(
  id: number,
  mode: 'stream' | 'download' | 'download-word',
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<{ buffer: Buffer; mimeType: string; fileName: string }> {
  const detail = await getOutgoingLetterDetail(id, actor);

  const paths = await findActiveOutgoingLetterById(id);

  if (mode === 'download-word' && !isWordPath(paths?.originalFilePath)) {
    throw new BadRequestError('Surat keluar ini tidak memiliki berkas asli format Word.');
  }

  const relPath =
    mode === 'download-word'
      ? (paths?.originalFilePath ?? null)
      : (paths?.stampedFilePath ?? paths?.originalFilePath ?? null);

  if (!relPath) {
    throw new NotFoundError('Berkas surat keluar belum diunggah.');
  }

  let buffer = await readStorageFile('private', relPath);
  const ext = path.extname(relPath).toLowerCase();

  if (mode === 'download-word' && ext === '.docx' && detail.letterNumber) {
    buffer = renderDocxTemplate(buffer, {
      NOMOR_SURAT: detail.letterNumber,
      TANGGAL_SAH: detail.letterDate,
      VERIFY_URL: buildOutgoingLetterUrl(detail.id),
    });
  }

  const mimeType =
    ext === '.pdf'
      ? 'application/pdf'
      : ext === '.docx'
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : 'application/msword';

  if (mode !== 'stream') {
    await recordAuditLog({
      logName: 'outgoing_letter',
      event: mode === 'download-word' ? 'downloaded_word' : 'downloaded',
      description: `Mengunduh berkas surat keluar ${detail.letterNumber ?? `#${detail.id}`}`,
      subjectType: 'outgoing_letter',
      subjectId: detail.id,
      context: {
        causerId: actor.id,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });
  }

  const fallbackName = `surat-keluar-${detail.id}${ext || '.pdf'}`;
  const downloadFileName =
    mode === 'download-word' ? path.basename(relPath) : (paths?.fileName ?? fallbackName);

  return {
    buffer,
    mimeType,
    fileName: downloadFileName,
  };
}

export async function deleteOutgoingLetter(
  id: number,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<void> {
  const [letter] = await db
    .select({
      id: outgoingLetters.id,
      unitId: outgoingLetters.unitId,
      unitMaterializedPath: units.materializedPath,
      createdBy: outgoingLetters.createdBy,
      letterNumber: outgoingLetters.letterNumber,
      subject: outgoingLetters.subject,
      threadUuid: outgoingLetters.threadUuid,
    })
    .from(outgoingLetters)
    .innerJoin(units, eq(outgoingLetters.unitId, units.id))
    .where(and(eq(outgoingLetters.id, id), isNull(outgoingLetters.deletedAt)))
    .limit(1);

  if (!letter) {
    throw new NotFoundError('Surat keluar tidak ditemukan.');
  }

  const allowed =
    canManageCentralLetters(actor) ||
    letter.createdBy === actor.id ||
    isUnitInCommandScope(actor, letter.unitId, letter.unitMaterializedPath);

  if (!allowed) {
    throw new ForbiddenError('Anda tidak memiliki izin untuk menghapus surat keluar ini.');
  }

  await db.transaction(async (tx) => {
    await assertNoActiveReplies(tx, 'outgoing_letter', id);

    await tx
      .update(outgoingLetters)
      .set({
        deletedAt: new Date(),
        threadUuid: null,
        updatedAt: new Date(),
      })
      .where(eq(outgoingLetters.id, id));

    await cleanupSingletonThread(tx, letter.threadUuid);
  });

  await recordAuditLog({
    logName: 'outgoing_letter',
    event: 'soft_deleted',
    description: `${actor.name} memindahkan surat keluar ${letter.letterNumber ?? `#${letter.id}`} — ${letter.subject} ke Tempat Sampah`,
    subjectType: 'outgoing_letter',
    subjectId: letter.id,
    context: {
      causerId: actor.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });

  await syncOutgoingLetterToBorang(id);
}

export async function restoreOutgoingLetter(
  id: number,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<OutgoingLetterDetail> {
  if (!canRestoreOutgoingLetter(actor)) {
    throw new ForbiddenError(
      'Anda tidak memiliki izin memulihkan surat keluar dari Tempat Sampah.',
    );
  }

  const letter = await findOutgoingLetterByIdIncludingTrashed(id);
  if (!letter) {
    throw new NotFoundError('Surat keluar tidak ditemukan.');
  }
  if (letter.deletedAt === null) {
    throw new BadRequestError('Surat keluar ini sudah aktif dan tidak berada di Tempat Sampah.');
  }

  // Cek potensi konflik partial unique index pada letterNumber & permitRequestCode aktif
  if (letter.letterNumber) {
    const [conflict] = await db
      .select({ id: outgoingLetters.id })
      .from(outgoingLetters)
      .where(
        and(
          eq(outgoingLetters.letterNumber, letter.letterNumber),
          isNull(outgoingLetters.deletedAt),
        ),
      )
      .limit(1);
    if (conflict) {
      throw new ConflictError(
        `Nomor surat keluar '${letter.letterNumber}' sudah digunakan oleh surat aktif lain sehingga tidak dapat dipulihkan.`,
      );
    }
  }

  if (letter.permitRequestCode) {
    const [conflictPermit] = await db
      .select({ id: outgoingLetters.id })
      .from(outgoingLetters)
      .where(
        and(
          eq(outgoingLetters.permitRequestCode, letter.permitRequestCode),
          isNull(outgoingLetters.deletedAt),
        ),
      )
      .limit(1);
    if (conflictPermit) {
      throw new ConflictError(
        `Kode izin penelitian '${letter.permitRequestCode}' sudah digunakan oleh surat keluar aktif lain.`,
      );
    }
  }

  await db.transaction(async (tx) => {
    await tx
      .update(outgoingLetters)
      .set({
        deletedAt: null,
        updatedAt: new Date(),
      })
      .where(eq(outgoingLetters.id, id));

    if (
      letter.replyToLetterType &&
      letter.replyToLetterId &&
      (letter.replyToLetterType === 'incoming_letter' ||
        letter.replyToLetterType === 'outgoing_letter')
    ) {
      try {
        await validateCorrespondenceLink(
          tx,
          'outgoing_letter',
          id,
          letter.replyToLetterType,
          letter.replyToLetterId,
        );
        await syncThreadOnSaved(tx, 'outgoing_letter', id);
      } catch {
        await tx
          .update(outgoingLetters)
          .set({
            replyToLetterType: null,
            replyToLetterId: null,
            relationType: null,
            threadUuid: null,
          })
          .where(eq(outgoingLetters.id, id));
      }
    }
  });

  await recordAuditLog({
    logName: 'outgoing_letter',
    event: 'restored',
    description: `${actor.name} memulihkan surat keluar ${letter.letterNumber ?? `#${letter.id}`} — ${letter.subject} dari Tempat Sampah`,
    subjectType: 'outgoing_letter',
    subjectId: letter.id,
    context: {
      causerId: actor.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });

  await syncOutgoingLetterToBorang(id);
  return getOutgoingLetterDetail(id, actor);
}

export async function forceDeleteOutgoingLetter(
  id: number,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<void> {
  if (!canForceDeleteOutgoingLetter(actor)) {
    throw new ForbiddenError('Anda tidak memiliki izin menghapus permanen surat keluar.');
  }

  const letter = await findOutgoingLetterByIdIncludingTrashed(id);
  if (!letter) {
    throw new NotFoundError('Surat keluar tidak ditemukan.');
  }
  if (letter.deletedAt === null) {
    throw new BadRequestError(
      'Pindahkan surat keluar ke Tempat Sampah terlebih dahulu sebelum menghapus permanen.',
    );
  }

  const pathsToCheck = Array.from(
    new Set(
      [letter.originalFilePath, letter.stampedFilePath].filter((p): p is string => Boolean(p)),
    ),
  );

  await db.delete(outgoingLetters).where(eq(outgoingLetters.id, id));

  for (const relPath of pathsToCheck) {
    const [ref] = await db
      .select({ total: count() })
      .from(outgoingLetters)
      .where(
        or(
          eq(outgoingLetters.originalFilePath, relPath),
          eq(outgoingLetters.stampedFilePath, relPath),
        ),
      );
    if ((ref?.total ?? 0) === 0) {
      await deleteStorageFile('private', relPath);
    }
  }

  await recordAuditLog({
    logName: 'outgoing_letter',
    event: 'force_deleted',
    description: `${actor.name} menghapus permanen surat keluar ${letter.letterNumber ?? `#${letter.id}`} — ${letter.subject}`,
    subjectType: 'outgoing_letter',
    subjectId: letter.id,
    context: {
      causerId: actor.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });

  await syncOutgoingLetterToBorang(id);
}
