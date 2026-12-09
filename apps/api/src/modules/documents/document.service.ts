import { and, count, eq, isNull, or, sql } from 'drizzle-orm';
import {
  criterionDocument,
  documentApprovals,
  documentFiles,
  documentShares,
  documents,
  units,
} from '@dms/db/schema';
import type {
  ApproverRole,
  CreateDocumentInput,
  CreateDocumentShareInput,
  DocumentApprovalActionInput,
  DocumentListQuery,
  DocumentStatus,
  StampingPosition,
  UpdateDocumentInput,
  VisibilityLevel,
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
import { buildStandardDocumentPath, slugifySafe } from '../../core/files/document-naming.js';
import { validateOfficeOrPdfBuffer, validatePdfBuffer } from '../../core/files/file-validator.js';
import {
  deleteStorageFile,
  readStorageFile,
  writeStorageFile,
  type ManagedStorageDisk,
} from '../../core/files/storage.js';
import { generateAtomicDocumentNumber } from '../../core/numbering/document-numbering.js';
import {
  checkLibreOfficeAvailable,
  convertDocxToPdfWithLibreOffice,
  renderDocxTemplate,
} from '../../core/pdf-docx/docx-processor.js';
import { stampPdfWithQr } from '../../core/pdf-docx/pdf-stamper.js';
import {
  canApproveDocumentStep,
  canViewDocument,
  hasPermission,
  isSuperAdmin,
  isUnitInCommandScope,
  type AuthUserContext,
} from '../../core/policy/access-policy.js';
import { PERMISSIONS } from '@dms/shared';
import {
  canDeleteDocument,
  canDownloadPrivateDocument,
  canEditDocument,
  canPubliclyStreamDocument,
  canUploadFinalSignedScan,
} from './document.policy.js';
import * as docRepo from './document.repository.js';
import { syncDocumentToBorang } from '../borang/borang-sync.service.js';

export interface UploadedFilePayload {
  buffer: Buffer;
  fileName: string;
}

function buildVerifyUrl(uuid: string): string {
  const base = env.WEB_PUBLIC_URL.replace(/\/+$/, '');
  return `${base}/verify/${uuid}`;
}

async function archiveReplacedDocumentIfAny(
  replacesDocumentId: number | null,
  newDocumentId: number,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<void> {
  if (!replacesDocumentId) return;

  const [oldDoc] = await db
    .select({ id: documents.id, status: documents.status, title: documents.title })
    .from(documents)
    .where(and(eq(documents.id, replacesDocumentId), isNull(documents.deletedAt)))
    .limit(1);

  if (oldDoc && (oldDoc.status === 'approved' || oldDoc.status === 'expired')) {
    await db
      .update(documents)
      .set({ status: 'archived', updatedAt: new Date() })
      .where(eq(documents.id, oldDoc.id));

    await recordAuditLog({
      logName: 'document_audit',
      event: 'document_archived_by_replacement',
      description: `Dokumen '${oldDoc.title}' diarsipkan pasif karena digantikan dokumen #${newDocumentId}`,
      subjectType: 'Document',
      subjectId: oldDoc.id,
      oldValues: { status: oldDoc.status },
      newValues: { status: 'archived', replacedByDocumentId: newDocumentId },
      context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
    });
  }
}

async function stampPrimaryFileIfAvailable(params: {
  documentId: number;
  uuid: string;
  documentNumber: string;
  unitCode: string;
  categoryCode: string;
  title: string;
  signerName: string;
  stampPosition: StampingPosition;
  stampXOffset: number;
  stampYOffset: number;
  preSignatureMode: boolean;
}): Promise<void> {
  const [primaryFile] = await db
    .select()
    .from(documentFiles)
    .where(
      and(
        eq(documentFiles.documentId, params.documentId),
        eq(documentFiles.isActive, true),
        eq(documentFiles.isPrimary, true),
      ),
    )
    .limit(1);

  if (!primaryFile) return;

  const disk = primaryFile.disk as ManagedStorageDisk;
  const rawBuffer = await readStorageFile(disk, primaryFile.originalFilePath);
  const verifyUrl = buildVerifyUrl(params.uuid);
  const dateLabel = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  let pdfSource: Buffer | null = null;

  if (primaryFile.fileExtension === 'pdf') {
    pdfSource = rawBuffer;
  } else if (primaryFile.fileExtension === 'docx') {
    const renderedDocx = renderDocxTemplate(rawBuffer, {
      NOMOR_SURAT: params.documentNumber,
      TANGGAL_SAH: dateLabel,
      PEJABAT: params.signerName,
      UUID: params.uuid,
      VERIFY_URL: verifyUrl,
    });
    const lo = await checkLibreOfficeAvailable();
    if (lo.available) {
      pdfSource = await convertDocxToPdfWithLibreOffice(renderedDocx);
    } else {
      // Simpan versi .docx yang sudah disubstitusi variabel sebagai stamped fallback
      const stampedMeta = buildStandardDocumentPath({
        unitCode: params.unitCode,
        categoryCode: params.categoryCode,
        title: params.title,
        extension: 'docx',
        suffix: params.preSignatureMode ? 'pre-ttd' : 'stamped',
      });
      const saved = await writeStorageFile(disk, stampedMeta.relativePath, renderedDocx);
      await db
        .update(documentFiles)
        .set({
          stampedFilePath: saved.relativePath,
          stampedFileHashSha256: saved.sha256,
          updatedAt: new Date(),
        })
        .where(eq(documentFiles.id, primaryFile.id));
      return;
    }
  }

  if (!pdfSource) return;

  const stamped = await stampPdfWithQr({
    pdfBuffer: pdfSource,
    documentNumber: params.documentNumber,
    verifyUrl,
    subtitle: params.preSignatureMode
      ? `Pra-TTD Basah: ${dateLabel} | e-Arsip UNIVBI`
      : `Disahkan: ${dateLabel} | e-Arsip UNIVBI`,
    position: params.stampPosition,
    xOffset: params.stampXOffset,
    yOffset: params.stampYOffset,
    includeQr: !params.preSignatureMode,
  });

  const stampedPathMeta = buildStandardDocumentPath({
    unitCode: params.unitCode,
    categoryCode: params.categoryCode,
    title: params.title,
    extension: 'pdf',
    suffix: params.preSignatureMode ? 'pre-ttd' : 'stamped',
  });

  const saved = await writeStorageFile(disk, stampedPathMeta.relativePath, stamped.buffer);

  await db
    .update(documentFiles)
    .set({
      stampedFilePath: saved.relativePath,
      stampedFileHashSha256: saved.sha256,
      pageCount: stamped.pageCount,
      updatedAt: new Date(),
    })
    .where(eq(documentFiles.id, primaryFile.id));
}

export async function listDocuments(actor: AuthUserContext, query: DocumentListQuery) {
  return docRepo.findDocumentsPaginated(actor, query);
}

export async function getDocumentDetail(id: number, actor: AuthUserContext) {
  const detail = await docRepo.findDocumentDetailById(id);
  if (!detail) {
    throw new NotFoundError('Dokumen tidak ditemukan.');
  }

  const target = docRepo.toDocumentPolicyTarget(detail);
  if (!canViewDocument(actor, target)) {
    throw new ForbiddenError('Anda tidak memiliki izin melihat dokumen ini.');
  }

  // Hitung aksi yang diizinkan bagi user aktif agar UI langsung sinkron dengan backend policy
  const activeStep =
    detail.document.status === 'pending'
      ? (detail.approvals.find((a) => a.status === 'pending') ?? null)
      : null;

  const canApproveCurrentStep =
    activeStep !== null &&
    canApproveDocumentStep(actor, {
      approverRole: activeStep.approverRole as ApproverRole,
      targetUnitId: activeStep.targetUnitId,
      targetUnitMaterializedPath: detail.unit.materializedPath,
    });

  return {
    ...detail,
    permissions: {
      canEdit: canEditDocument(actor, target),
      canDelete: canDeleteDocument(actor, target),
      canDownload: canDownloadPrivateDocument(actor, target),
      canUploadFinalScan: canUploadFinalSignedScan(actor, target),
      canApproveCurrentStep,
      activeStepId: activeStep?.id ?? null,
    },
  };
}

export async function updateDocument(
  documentId: number,
  input: UpdateDocumentInput,
  uploadedFile: UploadedFilePayload | null,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  const detail = await docRepo.findDocumentDetailById(documentId);
  if (!detail) throw new NotFoundError('Dokumen tidak ditemukan.');

  const target = docRepo.toDocumentPolicyTarget(detail);
  if (!canEditDocument(actor, target)) {
    throw new ForbiddenError('Anda tidak memiliki izin mengubah dokumen ini.');
  }

  let nextUnitId = detail.document.unitId;
  let nextUnitCode = detail.unit.code;
  if (input.unitId !== undefined && input.unitId !== detail.document.unitId) {
    const [newUnit] = await db
      .select({ id: units.id, code: units.code })
      .from(units)
      .where(and(eq(units.id, input.unitId), isNull(units.deletedAt)))
      .limit(1);
    if (!newUnit) throw new NotFoundError('Unit kerja tidak ditemukan.');
    nextUnitId = newUnit.id;
    nextUnitCode = newUnit.code;
  }

  let nextCategoryId = detail.document.documentCategoryId;
  let nextCategoryCode = detail.category.code;
  let nextHasExpiry = detail.category.hasExpiry;
  if (
    input.documentCategoryId !== undefined &&
    input.documentCategoryId !== detail.document.documentCategoryId
  ) {
    const catBundle = await docRepo.getCategoryWithFlowsAndUnits(input.documentCategoryId);
    if (!catBundle) throw new NotFoundError('Kategori dokumen tidak ditemukan.');
    nextCategoryId = catBundle.category.id;
    nextCategoryCode = catBundle.category.code;
    nextHasExpiry = catBundle.category.hasExpiry;
  }

  if (input.replacesDocumentId !== undefined && input.replacesDocumentId !== null) {
    if (input.replacesDocumentId === documentId) {
      throw new BadRequestError('Dokumen tidak dapat menggantikan dirinya sendiri.');
    }
    const [oldDoc] = await db
      .select({ id: documents.id })
      .from(documents)
      .where(and(eq(documents.id, input.replacesDocumentId), isNull(documents.deletedAt)))
      .limit(1);
    if (!oldDoc) {
      throw new NotFoundError('Dokumen lama yang akan digantikan tidak ditemukan.');
    }
  }

  const nextIsManualNumber =
    input.isManualNumber !== undefined ? input.isManualNumber : detail.document.isManualNumber;
  let nextDocumentNumber = detail.document.documentNumber;
  if (nextIsManualNumber && input.manualDocumentNumber !== undefined) {
    const trimmed = input.manualDocumentNumber?.trim() || null;
    if (trimmed && trimmed !== detail.document.documentNumber) {
      const [dup] = await db
        .select({ id: documents.id })
        .from(documents)
        .where(eq(documents.documentNumber, trimmed))
        .limit(1);
      if (dup && dup.id !== documentId) {
        throw new ConflictError(`Nomor dokumen '${trimmed}' sudah digunakan.`);
      }
    }
    nextDocumentNumber = trimmed;
  }

  const nextRequiresWetSignature = nextIsManualNumber
    ? false
    : input.requiresWetSignature !== undefined
      ? input.requiresWetSignature
      : detail.document.requiresWetSignature;

  const nextTitle = input.title ?? detail.document.title;
  const nextSlug =
    input.title && input.title !== detail.document.title
      ? `${slugifySafe(input.title, 80)}-${documentId}`
      : detail.document.slug;
  const nextExpiredDate = nextHasExpiry
    ? input.expiredDate !== undefined
      ? input.expiredDate
      : detail.document.expiredDate
    : null;

  let storedNewFile: {
    standardizedFileName: string;
    originalFilePath: string;
    mimeType: string;
    extension: string;
    fileSize: number;
    sha256: string;
    originalFileName: string;
  } | null = null;

  if (uploadedFile) {
    const validated = validateOfficeOrPdfBuffer(uploadedFile.buffer, uploadedFile.fileName);
    const pathInfo = buildStandardDocumentPath({
      unitCode: nextUnitCode,
      categoryCode: nextCategoryCode,
      title: nextTitle,
      extension: validated.extension,
      date: new Date(),
    });
    const stored = await writeStorageFile('private', pathInfo.relativePath, uploadedFile.buffer);
    storedNewFile = {
      standardizedFileName: pathInfo.fileName,
      originalFilePath: stored.relativePath,
      mimeType: validated.mimeType,
      extension: validated.extension,
      fileSize: stored.size,
      sha256: stored.sha256,
      originalFileName: uploadedFile.fileName,
    };
  }

  await db.transaction(async (tx) => {
    await tx
      .update(documents)
      .set({
        title: nextTitle,
        slug: nextSlug,
        unitId: nextUnitId,
        documentCategoryId: nextCategoryId,
        description:
          input.description !== undefined ? input.description : detail.document.description,
        visibility: input.visibility ?? detail.document.visibility,
        academicYearId:
          input.academicYearId !== undefined
            ? input.academicYearId
            : detail.document.academicYearId,
        issuedDate: input.issuedDate ?? detail.document.issuedDate,
        hasExpiry: nextHasExpiry,
        expiredDate: nextExpiredDate,
        reminderIntervals:
          input.reminderIntervals !== undefined
            ? input.reminderIntervals
            : detail.document.reminderIntervals,
        isManualNumber: nextIsManualNumber,
        documentNumber: nextDocumentNumber,
        requiresWetSignature: nextRequiresWetSignature,
        isBorang: input.isBorang !== undefined ? input.isBorang : detail.document.isBorang,
        replacesDocumentId:
          input.replacesDocumentId !== undefined
            ? input.replacesDocumentId
            : detail.document.replacesDocumentId,
        updatedAt: new Date(),
      })
      .where(eq(documents.id, documentId));

    if (storedNewFile) {
      const maxVersion = detail.files.reduce((max, f) => Math.max(max, f.version), 0);
      await tx
        .update(documentFiles)
        .set({ isPrimary: false, isActive: false, updatedAt: new Date() })
        .where(eq(documentFiles.documentId, documentId));

      await tx.insert(documentFiles).values({
        documentId,
        uploadedBy: actor.id,
        isPrimary: true,
        isActive: true,
        version: maxVersion + 1,
        label: 'Pembaruan Berkas',
        orderIndex: 1,
        originalFileName: storedNewFile.originalFileName,
        standardizedFileName: storedNewFile.standardizedFileName,
        originalFilePath: storedNewFile.originalFilePath,
        disk: 'private',
        mimeType: storedNewFile.mimeType,
        fileExtension: storedNewFile.extension,
        fileSize: storedNewFile.fileSize,
        fileHashSha256: storedNewFile.sha256,
      });
    }

    if (input.criterionIds !== undefined) {
      await tx.delete(criterionDocument).where(eq(criterionDocument.documentId, documentId));
      const uniqueIds = Array.from(new Set(input.criterionIds));
      if (uniqueIds.length > 0) {
        await tx.insert(criterionDocument).values(
          uniqueIds.map((criterionId, idx) => ({
            documentId,
            accreditationCriterionId: criterionId,
            orderIndex: idx + 1,
          })),
        );
      }
    }
  });

  await recordAuditLog({
    logName: 'document_audit',
    event: 'updated',
    description: storedNewFile
      ? `Memperbarui metadata & berkas dokumen '${nextTitle}'`
      : `Memperbarui metadata dokumen '${nextTitle}'`,
    subjectType: 'Document',
    subjectId: documentId,
    oldValues: {
      title: detail.document.title,
      unitId: detail.document.unitId,
      documentCategoryId: detail.document.documentCategoryId,
      visibility: detail.document.visibility,
      isBorang: detail.document.isBorang,
      issuedDate: detail.document.issuedDate,
      expiredDate: detail.document.expiredDate,
      documentNumber: detail.document.documentNumber,
      replacesDocumentId: detail.document.replacesDocumentId,
    },
    newValues: {
      title: nextTitle,
      unitId: nextUnitId,
      documentCategoryId: nextCategoryId,
      visibility: input.visibility ?? detail.document.visibility,
      isBorang: input.isBorang !== undefined ? input.isBorang : detail.document.isBorang,
      issuedDate: input.issuedDate ?? detail.document.issuedDate,
      expiredDate: nextExpiredDate,
      documentNumber: nextDocumentNumber,
      replacesDocumentId:
        input.replacesDocumentId !== undefined
          ? input.replacesDocumentId
          : detail.document.replacesDocumentId,
      ...(storedNewFile ? { newFileName: storedNewFile.standardizedFileName } : {}),
    },
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  await syncDocumentToBorang(documentId);

  return getDocumentDetail(documentId, actor);
}

export async function createDocument(
  input: CreateDocumentInput,
  uploadedFile: UploadedFilePayload | null,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  const [unit] = await db
    .select()
    .from(units)
    .where(and(eq(units.id, input.unitId), isNull(units.deletedAt)))
    .limit(1);
  if (!unit) throw new NotFoundError('Unit kerja tidak ditemukan.');

  // Pastikan user non-global hanya mengajukan untuk unit di dalam cakupan komandonya
  if (
    !isSuperAdmin(actor) &&
    !hasPermission(actor, PERMISSIONS.DOCUMENT_SCOPE_GLOBAL) &&
    !isUnitInCommandScope(actor, unit.id, unit.materializedPath)
  ) {
    throw new ForbiddenError('Anda hanya dapat mengajukan dokumen untuk unit kerja Anda.');
  }

  const catBundle = await docRepo.getCategoryWithFlowsAndUnits(input.documentCategoryId);
  if (!catBundle) throw new NotFoundError('Kategori dokumen tidak ditemukan.');

  if (catBundle.allowedUnitIds.length > 0 && !catBundle.allowedUnitIds.includes(unit.id)) {
    throw new BadRequestError(
      `Kategori '${catBundle.category.name}' tidak diizinkan untuk unit '${unit.code}'.`,
    );
  }

  // Server-side category policy enforcement
  if (
    input.reminderRecipients &&
    input.reminderRecipients.length > 0 &&
    !hasPermission(actor, PERMISSIONS.REMINDER_MANAGE_RECIPIENTS)
  ) {
    throw new ForbiddenError(
      'Anda tidak memiliki izin mengatur daftar penerima pengingat masa berlaku dokumen.',
    );
  }

  if (input.isManualNumber) {
    if (!catBundle.category.allowManualNumber) {
      throw new BadRequestError('Kategori ini tidak mengizinkan penomoran manual.');
    }
    if (!hasPermission(actor, PERMISSIONS.DOCUMENT_MANUAL_NUMBERING)) {
      throw new ForbiddenError('Anda tidak memiliki izin penomoran manual.');
    }
    if (!input.manualDocumentNumber || input.manualDocumentNumber.trim().length < 2) {
      throw new BadRequestError('Nomor dokumen manual wajib diisi.');
    }
    const [dupNum] = await db
      .select({ id: documents.id })
      .from(documents)
      .where(eq(documents.documentNumber, input.manualDocumentNumber.trim()))
      .limit(1);
    if (dupNum) {
      throw new ConflictError(`Nomor dokumen '${input.manualDocumentNumber}' sudah digunakan.`);
    }
  }

  // Validasi dokumen lama pada Rantai Pembaruan Dokumen (replacesDocumentId)
  if (input.replacesDocumentId) {
    const [replacedDoc] = await db
      .select({ id: documents.id, status: documents.status })
      .from(documents)
      .where(and(eq(documents.id, input.replacesDocumentId), isNull(documents.deletedAt)))
      .limit(1);
    if (!replacedDoc) {
      throw new NotFoundError(
        'Dokumen lama yang akan digantikan tidak ditemukan atau sudah dihapus.',
      );
    }
  }

  const hasExpiry = catBundle.category.hasExpiry;
  const expiredDate = hasExpiry ? (input.expiredDate ?? null) : null;
  const requiresWetSignature =
    input.requiresWetSignature ?? catBundle.category.requiresWetSignature;

  let validatedFile: ReturnType<typeof validateOfficeOrPdfBuffer> | null = null;
  if (uploadedFile) {
    validatedFile = validateOfficeOrPdfBuffer(uploadedFile.buffer, uploadedFile.fileName);
  }

  const created = await db.transaction(async (tx) => {
    const [docRow] = await tx
      .insert(documents)
      .values({
        title: input.title,
        slug: slugifySafe(input.title, 120),
        unitId: unit.id,
        documentCategoryId: catBundle.category.id,
        academicYearId: input.academicYearId ?? null,
        uploadedBy: actor.id,
        isManualNumber: input.isManualNumber,
        documentNumber: input.isManualNumber ? input.manualDocumentNumber!.trim() : null,
        visibility: input.visibility,
        status: input.isManualNumber ? 'approved' : 'draft',
        approvedAt: input.isManualNumber ? new Date() : null,
        finalApprovedBy: input.isManualNumber ? actor.id : null,
        signerNameSnapshot: input.isManualNumber ? actor.name : null,
        signerPositionSnapshot: input.isManualNumber ? actor.positionTitle : null,
        isBorang: input.isBorang,
        requiresWetSignature,
        hasExpiry,
        issuedDate: input.issuedDate,
        expiredDate,
        reminderIntervals: input.reminderIntervals ?? null,
        reminderRecipients: input.reminderRecipients ?? null,
        replacesDocumentId: input.replacesDocumentId ?? null,
        description: input.description ?? null,
      })
      .returning();

    if (!docRow) throw new BadRequestError('Gagal membuat dokumen.');

    if (uploadedFile && validatedFile) {
      const pathInfo = buildStandardDocumentPath({
        unitCode: unit.code,
        categoryCode: catBundle.category.code,
        title: input.title,
        extension: validatedFile.extension,
      });
      const stored = await writeStorageFile('private', pathInfo.relativePath, uploadedFile.buffer);

      await tx.insert(documentFiles).values({
        documentId: docRow.id,
        uploadedBy: actor.id,
        isPrimary: true,
        label: 'Berkas Utama',
        orderIndex: 1,
        version: 1,
        originalFileName: uploadedFile.fileName,
        standardizedFileName: pathInfo.fileName,
        originalFilePath: stored.relativePath,
        disk: 'private',
        mimeType: validatedFile.mimeType,
        fileExtension: validatedFile.extension,
        fileSize: stored.size,
        fileHashSha256: stored.sha256,
        isActive: true,
      });
    }

    if (input.criterionIds.length > 0) {
      const uniqueIds = Array.from(new Set(input.criterionIds));
      await tx.insert(criterionDocument).values(
        uniqueIds.map((criterionId, idx) => ({
          documentId: docRow.id,
          accreditationCriterionId: criterionId,
          orderIndex: idx + 1,
        })),
      );
    }

    await recordAuditLog({
      logName: 'document_audit',
      event: 'document_created',
      description: `${actor.name} membuat dokumen '${docRow.title}'`,
      subjectType: 'Document',
      subjectId: docRow.id,
      newValues: {
        title: docRow.title,
        unitCode: unit.code,
        category: catBundle.category.name,
        visibility: docRow.visibility,
        status: docRow.status,
      },
      context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
      executor: tx,
    });

    return docRow;
  });

  if (input.isManualNumber) {
    await archiveReplacedDocumentIfAny(created.replacesDocumentId, created.id, actor, meta);
    await syncDocumentToBorang(created.id);
    return getDocumentDetail(created.id, actor);
  }

  if (input.submitNow) {
    const res = await initializeApprovalFlow(created.id, actor, meta);
    await syncDocumentToBorang(created.id);
    return res;
  }

  await syncDocumentToBorang(created.id);
  return getDocumentDetail(created.id, actor);
}

/**
 * Menginisialisasi alur persetujuan berjenjang (`draft` -> `pending` / `waiting_signature` / `approved`).
 */
export async function initializeApprovalFlow(
  documentId: number,
  actor: AuthUserContext,
  meta: ClientMeta,
  revisionRound = 1,
) {
  const detail = await docRepo.findDocumentDetailById(documentId);
  if (!detail) throw new NotFoundError('Dokumen tidak ditemukan.');

  const catBundle = await docRepo.getCategoryWithFlowsAndUnits(detail.category.id);
  if (!catBundle) throw new NotFoundError('Kategori dokumen tidak ditemukan.');

  const activeSteps: Array<{
    stepOrder: number;
    approverRole: ApproverRole;
    targetUnitId: number | null;
  }> = [];

  if (catBundle.category.requiresApproval && catBundle.flows.length > 0) {
    let resolvedOrder = 1;
    for (const flow of catBundle.flows) {
      const role = flow.approverRole as ApproverRole;
      const targetUnitId = await docRepo.resolveApprovalTargetUnitId(detail.unit, role);

      if (!flow.isMandatory) {
        const hasOfficer = await docRepo.hasActiveApproverForStep(
          role,
          targetUnitId,
          detail.unit.type,
        );
        if (!hasOfficer) {
          continue; // Otomatis lewati step opsional jika unit tidak punya pejabat aktif
        }
      }

      activeSteps.push({
        stepOrder: resolvedOrder++,
        approverRole: role,
        targetUnitId,
      });
    }
  }

  // Jika tidak butuh approval (atau semua step opsional terlewati) -> langsung terbit nomor!
  if (activeSteps.length === 0) {
    return finalizeDocumentNumberAndStatus(detail.document.id, actor, meta);
  }

  await db.transaction(async (tx) => {
    await tx.insert(documentApprovals).values(
      activeSteps.map((s) => ({
        documentId: detail.document.id,
        revisionRound,
        stepOrder: s.stepOrder,
        approverRole: s.approverRole,
        targetUnitId: s.targetUnitId,
        status: s.stepOrder === 1 ? 'pending' : 'waiting',
      })),
    );

    await tx
      .update(documents)
      .set({
        status: 'pending',
        currentStep: 1,
        totalSteps: activeSteps.length,
        updatedAt: new Date(),
      })
      .where(eq(documents.id, detail.document.id));

    await recordAuditLog({
      logName: 'document_audit',
      event: revisionRound > 1 ? 'document_resubmitted' : 'document_submitted',
      description: `${actor.name} mengajukan '${detail.document.title}' ke alur persetujuan (Putaran ${revisionRound}, ${activeSteps.length} tahap)`,
      subjectType: 'Document',
      subjectId: detail.document.id,
      newValues: { status: 'pending', revisionRound, totalSteps: activeSteps.length },
      context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
      executor: tx,
    });
  });

  return getDocumentDetail(detail.document.id, actor);
}

async function finalizeDocumentNumberAndStatus(
  documentId: number,
  signer: AuthUserContext,
  meta: ClientMeta,
) {
  const detail = await docRepo.findDocumentDetailById(documentId);
  if (!detail) throw new NotFoundError('Dokumen tidak ditemukan.');

  const needsWetSig = detail.document.requiresWetSignature;
  const targetStatus: DocumentStatus = needsWetSig ? 'waiting_signature' : 'approved';

  const finalized = await db.transaction(async (tx) => {
    let documentNumber = detail.document.documentNumber;
    let sequenceYear = detail.document.sequenceYear;
    let sequenceNumber = detail.document.sequenceNumber;

    if (!documentNumber) {
      const generated = await generateAtomicDocumentNumber(tx, {
        unitId: detail.unit.id,
        unitCode: detail.unit.code,
        documentCategoryId: detail.category.id,
        categoryCode: detail.category.code,
        numberFormat: detail.category.numberFormat,
      });
      documentNumber = generated.documentNumber;
      sequenceYear = generated.sequenceYear;
      sequenceNumber = generated.sequenceNumber;
    }

    const [updated] = await tx
      .update(documents)
      .set({
        documentNumber,
        sequenceYear,
        sequenceNumber,
        status: targetStatus,
        finalApprovedBy: signer.id,
        approvedAt: new Date(),
        signerNameSnapshot: signer.name,
        signerPositionSnapshot: signer.positionTitle,
        updatedAt: new Date(),
      })
      .where(eq(documents.id, documentId))
      .returning();

    await recordAuditLog({
      logName: 'document_audit',
      event: needsWetSig ? 'document_waiting_wet_signature' : 'document_approved',
      description: `${signer.name} menerbitkan nomor '${documentNumber}' (status: ${targetStatus})`,
      subjectType: 'Document',
      subjectId: documentId,
      newValues: { documentNumber, status: targetStatus, signer: signer.name },
      context: { causerId: signer.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
      executor: tx,
    });

    return updated!;
  });

  // Pembubuhan stempel PDF/QR (pra-TTD atau final sah)
  if (finalized.documentNumber) {
    await stampPrimaryFileIfAvailable({
      documentId: finalized.id,
      uuid: finalized.uuid,
      documentNumber: finalized.documentNumber,
      unitCode: detail.unit.code,
      categoryCode: detail.category.code,
      title: detail.document.title,
      signerName: signer.name,
      stampPosition: detail.category.stampPosition as StampingPosition,
      stampXOffset: detail.category.stampXOffset,
      stampYOffset: detail.category.stampYOffset,
      preSignatureMode: needsWetSig,
    });
  }

  if (targetStatus === 'approved') {
    await archiveReplacedDocumentIfAny(
      detail.document.replacesDocumentId,
      detail.document.id,
      signer,
      meta,
    );
  }

  await syncDocumentToBorang(documentId);
  return getDocumentDetail(documentId, signer);
}

/**
 * Mengeksekusi aksi persetujuan pejabat aktif: `approve`, `revision`, atau `reject`.
 */
export async function processApprovalAction(
  documentId: number,
  input: DocumentApprovalActionInput,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  const detail = await docRepo.findDocumentDetailById(documentId);
  if (!detail) throw new NotFoundError('Dokumen tidak ditemukan.');
  if (detail.document.status !== 'pending') {
    throw new BadRequestError('Dokumen tidak sedang dalam status menunggu persetujuan.');
  }

  const activeStep = detail.approvals.find((a) => a.status === 'pending');
  if (!activeStep) {
    throw new BadRequestError('Tidak ada tahap persetujuan aktif pada dokumen ini.');
  }

  const allowed = canApproveDocumentStep(actor, {
    approverRole: activeStep.approverRole as ApproverRole,
    targetUnitId: activeStep.targetUnitId,
    targetUnitMaterializedPath: detail.unit.materializedPath,
  });

  if (!allowed) {
    throw new ForbiddenError(
      `Anda tidak berwenang mengeksekusi tahap persetujuan untuk peran '${activeStep.approverRole}'.`,
    );
  }

  if (input.action === 'revision' || input.action === 'reject') {
    const nextDocStatus: DocumentStatus = input.action === 'revision' ? 'revision' : 'rejected';
    await db.transaction(async (tx) => {
      await tx
        .update(documentApprovals)
        .set({
          status: input.action === 'revision' ? 'revision' : 'rejected',
          approvedBy: actor.id,
          approverPositionSnapshot: actor.positionTitle,
          approvedAt: new Date(),
          note: input.note ?? null,
          updatedAt: new Date(),
        })
        .where(eq(documentApprovals.id, activeStep.id));

      await tx
        .update(documents)
        .set({ status: nextDocStatus, updatedAt: new Date() })
        .where(eq(documents.id, documentId));

      await recordAuditLog({
        logName: 'document_audit',
        event: input.action === 'revision' ? 'document_revision_requested' : 'document_rejected',
        description: `${actor.name} menandai '${detail.document.title}' sebagai ${nextDocStatus}`,
        subjectType: 'Document',
        subjectId: documentId,
        newValues: { status: nextDocStatus, note: input.note, stepOrder: activeStep.stepOrder },
        context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
        executor: tx,
      });
    });

    return getDocumentDetail(documentId, actor);
  }

  // Action === 'approve'
  const nextStep = detail.approvals.find(
    (a) =>
      a.revisionRound === activeStep.revisionRound &&
      a.stepOrder === activeStep.stepOrder + 1 &&
      a.status === 'waiting',
  );

  await db.transaction(async (tx) => {
    await tx
      .update(documentApprovals)
      .set({
        status: 'approved',
        approvedBy: actor.id,
        approverPositionSnapshot: actor.positionTitle,
        approvedAt: new Date(),
        note: input.note ?? null,
        updatedAt: new Date(),
      })
      .where(eq(documentApprovals.id, activeStep.id));

    if (nextStep) {
      await tx
        .update(documentApprovals)
        .set({ status: 'pending', updatedAt: new Date() })
        .where(eq(documentApprovals.id, nextStep.id));

      await tx
        .update(documents)
        .set({ currentStep: nextStep.stepOrder, updatedAt: new Date() })
        .where(eq(documents.id, documentId));
    }

    await recordAuditLog({
      logName: 'document_audit',
      event: 'document_step_approved',
      description: `${actor.name} menyetujui tahap ${activeStep.stepOrder} (${activeStep.approverRole}) untuk '${detail.document.title}'`,
      subjectType: 'Document',
      subjectId: documentId,
      newValues: { stepOrder: activeStep.stepOrder, approverRole: activeStep.approverRole },
      context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
      executor: tx,
    });
  });

  if (!nextStep) {
    // Tahap akhir disetujui -> terbitkan nomor atomik & stempel!
    return finalizeDocumentNumberAndStatus(documentId, actor, meta);
  }

  return getDocumentDetail(documentId, actor);
}

/**
 * Mengajukan ulang dokumen berstatus `revision` dengan menambah `revision_round + 1`.
 */
export async function resubmitDocument(
  documentId: number,
  uploadedFile: UploadedFilePayload | null,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  const detail = await docRepo.findDocumentDetailById(documentId);
  if (!detail) throw new NotFoundError('Dokumen tidak ditemukan.');

  const target = docRepo.toDocumentPolicyTarget(detail);
  if (!canEditDocument(actor, target) || detail.document.status !== 'revision') {
    throw new ForbiddenError('Dokumen hanya dapat diajukan ulang saat berstatus revisi.');
  }

  if (uploadedFile) {
    const validated = validateOfficeOrPdfBuffer(uploadedFile.buffer, uploadedFile.fileName);
    const maxVersion = Math.max(0, ...detail.files.map((f) => f.version));
    const nextVersion = maxVersion + 1;

    const pathInfo = buildStandardDocumentPath({
      unitCode: detail.unit.code,
      categoryCode: detail.category.code,
      title: detail.document.title,
      extension: validated.extension,
      suffix: `v${nextVersion}`,
    });
    const stored = await writeStorageFile('private', pathInfo.relativePath, uploadedFile.buffer);

    await db.transaction(async (tx) => {
      await tx
        .update(documentFiles)
        .set({ isActive: false, isPrimary: false, updatedAt: new Date() })
        .where(and(eq(documentFiles.documentId, documentId), eq(documentFiles.isPrimary, true)));

      await tx.insert(documentFiles).values({
        documentId,
        uploadedBy: actor.id,
        isPrimary: true,
        label: `Revisi v${nextVersion}`,
        orderIndex: 1,
        version: nextVersion,
        originalFileName: uploadedFile.fileName,
        standardizedFileName: pathInfo.fileName,
        originalFilePath: stored.relativePath,
        disk: 'private',
        mimeType: validated.mimeType,
        fileExtension: validated.extension,
        fileSize: stored.size,
        fileHashSha256: stored.sha256,
        isActive: true,
      });
    });
  }

  const maxRound = Math.max(0, ...detail.approvals.map((a) => a.revisionRound));
  return initializeApprovalFlow(documentId, actor, meta, maxRound + 1);
}

/**
 * Alur TTD Basah: mengunggah scan PDF final bertanda tangan & cap basah,
 * menonaktifkan file pra-TTD, membersihkan file stempel pra-TTD usang, dan mengesahkan ke `approved`.
 */
export async function uploadFinalSignedScan(
  documentId: number,
  uploadedFile: UploadedFilePayload,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  const detail = await docRepo.findDocumentDetailById(documentId);
  if (!detail) throw new NotFoundError('Dokumen tidak ditemukan.');

  const target = docRepo.toDocumentPolicyTarget(detail);
  if (!canUploadFinalSignedScan(actor, target)) {
    throw new ForbiddenError(
      'Anda tidak berwenang mengunggah scan TTD basah final atau status dokumen bukan waiting_signature.',
    );
  }

  const validated = validatePdfBuffer(uploadedFile.buffer, uploadedFile.fileName);
  const maxVersion = Math.max(0, ...detail.files.map((f) => f.version));
  const nextVersion = maxVersion + 1;

  const pathInfo = buildStandardDocumentPath({
    unitCode: detail.unit.code,
    categoryCode: detail.category.code,
    title: detail.document.title,
    extension: 'pdf',
    suffix: `signed-v${nextVersion}`,
  });

  const stored = await writeStorageFile('private', pathInfo.relativePath, uploadedFile.buffer);

  // Kumpulkan path file pra-TTD usang untuk dibersihkan pasca commit
  const obsoletePreStampPaths = detail.files
    .filter((f) => f.isPrimary && f.stampedFilePath)
    .map((f) => ({ disk: f.disk as ManagedStorageDisk, path: f.stampedFilePath! }));

  await db.transaction(async (tx) => {
    await tx
      .update(documentFiles)
      .set({ isActive: false, isPrimary: false, stampedFilePath: null, updatedAt: new Date() })
      .where(and(eq(documentFiles.documentId, documentId), eq(documentFiles.isPrimary, true)));

    await tx.insert(documentFiles).values({
      documentId,
      uploadedBy: actor.id,
      isPrimary: true,
      label: `Scan Final TTD Basah (v${nextVersion})`,
      orderIndex: 1,
      version: nextVersion,
      originalFileName: uploadedFile.fileName,
      standardizedFileName: pathInfo.fileName,
      originalFilePath: stored.relativePath,
      stampedFilePath: stored.relativePath,
      disk: 'private',
      mimeType: validated.mimeType,
      fileExtension: 'pdf',
      fileSize: stored.size,
      fileHashSha256: stored.sha256,
      stampedFileHashSha256: stored.sha256,
      isActive: true,
    });

    await tx
      .update(documents)
      .set({
        status: 'approved',
        finalScanUploadedBy: actor.id,
        finalScanUploadedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(documents.id, documentId));

    await recordAuditLog({
      logName: 'document_audit',
      event: 'document_final_scan_uploaded',
      description: `${actor.name} mengunggah scan final TTD basah untuk '${detail.document.title}'`,
      subjectType: 'Document',
      subjectId: documentId,
      newValues: { status: 'approved', fileVersion: nextVersion, sha256: stored.sha256 },
      context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
      executor: tx,
    });
  });

  for (const item of obsoletePreStampPaths) {
    await deleteStorageFile(item.disk, item.path);
  }

  await archiveReplacedDocumentIfAny(
    detail.document.replacesDocumentId,
    detail.document.id,
    actor,
    meta,
  );

  await syncDocumentToBorang(documentId);
  return getDocumentDetail(documentId, actor);
}

export async function returnWaitingSignatureToRevision(
  documentId: number,
  note: string,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  const detail = await docRepo.findDocumentDetailById(documentId);
  if (!detail) throw new NotFoundError('Dokumen tidak ditemukan.');
  if (detail.document.status !== 'waiting_signature') {
    throw new BadRequestError('Hanya dokumen berstatus waiting_signature yang dapat dikembalikan.');
  }

  const target = docRepo.toDocumentPolicyTarget(detail);
  if (!canUploadFinalSignedScan(actor, target)) {
    throw new ForbiddenError('Anda tidak berwenang mengembalikan dokumen ini ke revisi.');
  }

  await db
    .update(documents)
    .set({ status: 'revision', updatedAt: new Date() })
    .where(eq(documents.id, documentId));

  await recordAuditLog({
    logName: 'document_audit',
    event: 'document_returned_to_revision',
    description: `${actor.name} mengembalikan '${detail.document.title}' dari TTD Basah ke Revisi`,
    subjectType: 'Document',
    subjectId: documentId,
    newValues: { status: 'revision', note },
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  return getDocumentDetail(documentId, actor);
}

export async function softDeleteDocument(
  documentId: number,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<void> {
  const detail = await docRepo.findDocumentDetailById(documentId);
  if (!detail) throw new NotFoundError('Dokumen tidak ditemukan.');

  const target = docRepo.toDocumentPolicyTarget(detail);
  if (!canDeleteDocument(actor, target)) {
    throw new ForbiddenError('Anda tidak memiliki izin menghapus dokumen ini.');
  }

  // DeletionGuard: cegah hapus jika menjadi referensi pembaruan dokumen lain
  const [refCount] = await db
    .select({ total: count() })
    .from(documents)
    .where(and(eq(documents.replacesDocumentId, documentId), isNull(documents.deletedAt)));
  if ((refCount?.total ?? 0) > 0) {
    throw new ConflictError(
      'Dokumen tidak dapat dihapus karena menjadi sumber rantai pembaruan dokumen lain.',
    );
  }

  await db
    .update(documents)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(eq(documents.id, documentId));

  await recordAuditLog({
    logName: 'document_audit',
    event: 'document_soft_deleted',
    description: `${actor.name} memindahkan '${detail.document.title}' ke tempat sampah`,
    subjectType: 'Document',
    subjectId: documentId,
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  await syncDocumentToBorang(documentId);
}

export async function restoreDocument(
  documentId: number,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  const detail = await docRepo.findDocumentDetailById(documentId);
  if (!detail) throw new NotFoundError('Dokumen tidak ditemukan.');
  if (!isSuperAdmin(actor) && !hasPermission(actor, 'restore:document')) {
    throw new ForbiddenError('Anda tidak memiliki izin memulihkan dokumen.');
  }

  await db
    .update(documents)
    .set({ deletedAt: null, updatedAt: new Date() })
    .where(eq(documents.id, documentId));

  await recordAuditLog({
    logName: 'document_audit',
    event: 'document_restored',
    description: `${actor.name} memulihkan dokumen '${detail.document.title}' dari tempat sampah`,
    subjectType: 'Document',
    subjectId: documentId,
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  await syncDocumentToBorang(documentId);
  return getDocumentDetail(documentId, actor);
}

export async function forceDeleteDocument(
  documentId: number,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<void> {
  if (!isSuperAdmin(actor) && !hasPermission(actor, 'force_delete:document')) {
    throw new ForbiddenError('Anda tidak memiliki izin menghapus permanen dokumen.');
  }

  const detail = await docRepo.findDocumentDetailById(documentId);
  if (!detail) throw new NotFoundError('Dokumen tidak ditemukan.');

  const filesToInspect = detail.files.flatMap((f) => {
    const list: Array<{ disk: ManagedStorageDisk; path: string }> = [
      { disk: f.disk as ManagedStorageDisk, path: f.originalFilePath },
    ];
    if (f.stampedFilePath) {
      list.push({ disk: f.disk as ManagedStorageDisk, path: f.stampedFilePath });
    }
    return list;
  });

  await db.delete(documents).where(eq(documents.id, documentId));

  // Hanya hapus berkas fisik jika tidak lagi direferensikan baris `document_files` lain
  for (const item of filesToInspect) {
    const [ref] = await db
      .select({ total: count() })
      .from(documentFiles)
      .where(
        or(
          eq(documentFiles.originalFilePath, item.path),
          eq(documentFiles.stampedFilePath, item.path),
        ),
      );
    if ((ref?.total ?? 0) === 0) {
      await deleteStorageFile(item.disk, item.path);
    }
  }

  await recordAuditLog({
    logName: 'document_audit',
    event: 'document_force_deleted',
    description: `${actor.name} menghapus permanen dokumen '${detail.document.title}'`,
    subjectType: 'Document',
    subjectId: documentId,
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  await syncDocumentToBorang(documentId);
}

export async function getAuthenticatedDocumentStream(
  documentId: number,
  mode: 'stream' | 'download',
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  const detail = await docRepo.findDocumentDetailById(documentId);
  if (!detail) throw new NotFoundError('Dokumen tidak ditemukan.');

  const target = docRepo.toDocumentPolicyTarget(detail);
  const allowed =
    mode === 'download'
      ? canDownloadPrivateDocument(actor, target)
      : canViewDocument(actor, target);

  if (!allowed) {
    throw new ForbiddenError('Akses berkas ditolak oleh kebijakan keamanan dokumen.');
  }

  const primaryFile = detail.files.find((f) => f.isActive && f.isPrimary) ?? detail.files[0];
  if (!primaryFile) {
    throw new NotFoundError('Berkas dokumen belum tersedia.');
  }

  const chosenPath = primaryFile.stampedFilePath ?? primaryFile.originalFilePath;
  const buffer = await readStorageFile(primaryFile.disk as ManagedStorageDisk, chosenPath);
  const isPdf = chosenPath.toLowerCase().endsWith('.pdf');

  if (mode === 'download') {
    await db
      .update(documents)
      .set({ downloadsCount: sql`${documents.downloadsCount} + 1` })
      .where(eq(documents.id, documentId));

    await recordAuditLog({
      logName: 'document_audit',
      event: 'downloaded',
      description: `${actor.name} mengunduh berkas dokumen '${detail.document.title}'`,
      subjectType: 'Document',
      subjectId: documentId,
      context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
    });
  }

  return {
    buffer,
    mimeType: isPdf ? 'application/pdf' : primaryFile.mimeType,
    fileName: isPdf
      ? primaryFile.standardizedFileName.replace(/\.[^.]+$/, '.pdf')
      : primaryFile.standardizedFileName,
  };
}

// ======================== PORTAL VERIFIKASI QR PUBLIK ========================
export async function getPublicVerificationPayload(uuid: string, meta: ClientMeta) {
  const id = await docRepo.findDocumentIdByUuid(uuid);
  if (!id) throw new NotFoundError('Dokumen dengan kode verifikasi tersebut tidak ditemukan.');

  const detail = await docRepo.findDocumentDetailById(id);
  if (!detail || detail.document.deletedAt !== null) {
    throw new NotFoundError('Dokumen tidak ditemukan atau telah dihapus.');
  }

  const docStatus = detail.document.status as DocumentStatus;
  const docVis = detail.document.visibility as VisibilityLevel;

  await db
    .update(documents)
    .set({ viewsCount: sql`${documents.viewsCount} + 1` })
    .where(eq(documents.id, id));

  await recordAuditLog({
    logName: 'document_audit',
    event: 'public_verified',
    description: `Verifikasi QR publik untuk dokumen '${detail.document.documentNumber ?? detail.document.title}'`,
    subjectType: 'Document',
    subjectId: id,
    context: { ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  const primaryFile = detail.files.find((f) => f.isActive && f.isPrimary) ?? detail.files[0];
  const isPublicFileAccessible = canPubliclyStreamDocument({
    visibility: docVis,
    status: docStatus,
    deletedAt: detail.document.deletedAt,
  });

  const isOfficial = docStatus === 'approved' || docStatus === 'archived';

  return {
    uuid: detail.document.uuid,
    isAuthentic: isOfficial,
    status: docStatus,
    visibility: docVis,
    documentNumber: detail.document.documentNumber,
    title: docVis === 'confidential' ? 'Dokumen Rahasia (Judul Disamarkan)' : detail.document.title,
    unitName: detail.unit.name,
    unitCode: detail.unit.code,
    categoryName: detail.category.name,
    issuedDate: detail.document.issuedDate,
    expiredDate: detail.document.expiredDate,
    approvedAt: detail.document.approvedAt,
    signerName: detail.document.signerNameSnapshot,
    signerPosition: detail.document.signerPositionSnapshot,
    sha256: primaryFile?.stampedFileHashSha256 ?? primaryFile?.fileHashSha256 ?? null,
    canPreviewOrDownload: isPublicFileAccessible && Boolean(primaryFile),
  };
}

export async function getPublicDocumentStream(uuid: string, mode: 'stream' | 'download') {
  const id = await docRepo.findDocumentIdByUuid(uuid);
  if (!id) throw new NotFoundError('Dokumen tidak ditemukan.');

  const detail = await docRepo.findDocumentDetailById(id);
  if (
    !detail ||
    !canPubliclyStreamDocument({
      visibility: detail.document.visibility as VisibilityLevel,
      status: detail.document.status as DocumentStatus,
      deletedAt: detail.document.deletedAt,
    })
  ) {
    throw new ForbiddenError(
      'Berkas ini bersifat terbatas/internal dan tidak tersedia untuk publik.',
    );
  }

  const primaryFile = detail.files.find((f) => f.isActive && f.isPrimary) ?? detail.files[0];
  if (!primaryFile) throw new NotFoundError('Berkas tidak ditemukan.');

  const chosenPath = primaryFile.stampedFilePath ?? primaryFile.originalFilePath;
  const buffer = await readStorageFile(primaryFile.disk as ManagedStorageDisk, chosenPath);
  const isPdf = chosenPath.toLowerCase().endsWith('.pdf');

  if (mode === 'download') {
    await db
      .update(documents)
      .set({ downloadsCount: sql`${documents.downloadsCount} + 1` })
      .where(eq(documents.id, id));
  }

  return {
    buffer,
    mimeType: isPdf ? 'application/pdf' : primaryFile.mimeType,
    fileName: isPdf
      ? primaryFile.standardizedFileName.replace(/\.[^.]+$/, '.pdf')
      : primaryFile.standardizedFileName,
  };
}

export async function shareDocument(
  documentId: number,
  input: CreateDocumentShareInput,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  const detail = await docRepo.findDocumentDetailById(documentId);
  if (!detail) throw new NotFoundError('Dokumen tidak ditemukan.');

  const target = docRepo.toDocumentPolicyTarget(detail);
  const canShare =
    isSuperAdmin(actor) ||
    target.uploadedBy === actor.id ||
    isUnitInCommandScope(actor, target.unitId, target.unitMaterializedPath);

  if (!canShare) {
    throw new ForbiddenError('Anda tidak berwenang membagikan dokumen ini.');
  }

  const [created] = await db
    .insert(documentShares)
    .values({
      documentId,
      targetUserId: input.targetUserId ?? null,
      targetUnitId: input.targetUnitId ?? null,
      permissionType: input.permissionType,
      sharedBy: actor.id,
      note: input.note ?? null,
      expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
    })
    .returning();

  await recordAuditLog({
    logName: 'document_audit',
    event: 'document_shared',
    description: `${actor.name} membagikan akses dokumen '${detail.document.title}'`,
    subjectType: 'Document',
    subjectId: documentId,
    newValues: {
      targetUserId: input.targetUserId ?? null,
      targetUnitId: input.targetUnitId ?? null,
      permissionType: input.permissionType,
    },
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  return created;
}

export async function revokeDocumentShare(
  documentId: number,
  shareId: number,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  const detail = await docRepo.findDocumentDetailById(documentId);
  if (!detail) throw new NotFoundError('Dokumen tidak ditemukan.');

  const target = docRepo.toDocumentPolicyTarget(detail);
  const canShare =
    isSuperAdmin(actor) ||
    target.uploadedBy === actor.id ||
    isUnitInCommandScope(actor, target.unitId, target.unitMaterializedPath);

  if (!canShare) {
    throw new ForbiddenError('Anda tidak berwenang mencabut akses berbagi dokumen ini.');
  }

  await db
    .delete(documentShares)
    .where(and(eq(documentShares.id, shareId), eq(documentShares.documentId, documentId)));

  await recordAuditLog({
    logName: 'document_audit',
    event: 'document_share_revoked',
    description: `${actor.name} mencabut akses berbagi dokumen '${detail.document.title}'`,
    subjectType: 'Document',
    subjectId: documentId,
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });
}
