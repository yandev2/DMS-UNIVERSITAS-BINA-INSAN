import { and, asc, count, eq, ne } from 'drizzle-orm';
import {
  academicYears,
  accreditationCriteria,
  borangEvidenceCriterion,
  categoryApprovalFlows,
  criterionDocument,
  criterionIncomingLetter,
  criterionOutgoingLetter,
  documentCategories,
  documentCategoryUnit,
  documents,
  incomingLetters,
  outgoingLetters,
  posts,
} from '@dms/db/schema';
import type {
  ApproverRole,
  CategoryDomain,
  CreateAcademicYearInput,
  CreateAccreditationCriterionInput,
  CreateDocumentCategoryInput,
  UpdateAcademicYearInput,
  UpdateAccreditationCriterionInput,
  UpdateDocumentCategoryInput,
} from '@dms/shared';
import { recordAuditLog } from '../../core/audit/audit-logger.js';
import type { ClientMeta } from '../../core/auth/middleware.js';
import { db } from '../../core/db.js';
import { ConflictError, NotFoundError } from '../../core/errors/app-error.js';
import {
  getCategoryDomainFlowWarnings,
  type AuthUserContext,
} from '../../core/policy/access-policy.js';

import {
  findAcademicYearById,
  findAcademicYearByName,
  findAllAcademicYears,
} from './master.repository.js';

// ======================== ACADEMIC YEARS ========================
export async function listAcademicYears() {
  return findAllAcademicYears();
}

export async function createAcademicYear(
  input: CreateAcademicYearInput,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  const dup = await findAcademicYearByName(input.name);
  if (dup) throw new ConflictError(`Tahun akademik '${input.name}' sudah ada.`);

  return db.transaction(async (tx) => {
    if (input.isActive) {
      await tx.update(academicYears).set({ isActive: false, updatedAt: new Date() });
    }
    const [created] = await tx
      .insert(academicYears)
      .values({
        name: input.name,
        semester: input.semester,
        startDate: input.startDate ?? null,
        endDate: input.endDate ?? null,
        isActive: input.isActive,
      })
      .returning();

    await recordAuditLog({
      logName: 'master_audit',
      event: 'academic_year_created',
      description: `${actor.name} membuat tahun akademik '${input.name}'`,
      subjectType: 'AcademicYear',
      subjectId: created?.id ?? null,
      newValues: created as unknown as Record<string, unknown>,
      context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
      executor: tx,
    });
    return created;
  });
}

export async function updateAcademicYear(
  id: number,
  input: UpdateAcademicYearInput,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  const existing = await findAcademicYearById(id);
  if (!existing) throw new NotFoundError('Tahun akademik tidak ditemukan.');

  if (input.name && input.name !== existing.name) {
    const dup = await findAcademicYearByName(input.name, id);
    if (dup) throw new ConflictError(`Tahun akademik '${input.name}' sudah ada.`);
  }

  return db.transaction(async (tx) => {
    if (input.isActive === true) {
      await tx
        .update(academicYears)
        .set({ isActive: false, updatedAt: new Date() })
        .where(ne(academicYears.id, id));
    }
    const [updated] = await tx
      .update(academicYears)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.semester !== undefined ? { semester: input.semester } : {}),
        ...(input.startDate !== undefined ? { startDate: input.startDate } : {}),
        ...(input.endDate !== undefined ? { endDate: input.endDate } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedAt: new Date(),
      })
      .where(eq(academicYears.id, id))
      .returning();

    await recordAuditLog({
      logName: 'master_audit',
      event: 'academic_year_updated',
      description: `${actor.name} memperbarui tahun akademik '${updated?.name ?? existing.name}'`,
      subjectType: 'AcademicYear',
      subjectId: id,
      oldValues: existing as unknown as Record<string, unknown>,
      newValues: updated as unknown as Record<string, unknown>,
      context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
      executor: tx,
    });
    return updated;
  });
}

export async function deleteAcademicYear(
  id: number,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<void> {
  const [existing] = await db.select().from(academicYears).where(eq(academicYears.id, id)).limit(1);
  if (!existing) throw new NotFoundError('Tahun akademik tidak ditemukan.');
  if (existing.isActive) {
    throw new ConflictError('Tahun akademik yang sedang aktif tidak dapat dihapus.');
  }

  const [[docC], [postC], [inC], [outC]] = await Promise.all([
    db.select({ total: count() }).from(documents).where(eq(documents.academicYearId, id)),
    db.select({ total: count() }).from(posts).where(eq(posts.academicYearId, id)),
    db
      .select({ total: count() })
      .from(incomingLetters)
      .where(eq(incomingLetters.academicYearId, id)),
    db
      .select({ total: count() })
      .from(outgoingLetters)
      .where(eq(outgoingLetters.academicYearId, id)),
  ]);

  if ((docC?.total ?? 0) + (postC?.total ?? 0) + (inC?.total ?? 0) + (outC?.total ?? 0) > 0) {
    throw new ConflictError(
      'Tahun akademik tidak dapat dihapus karena masih digunakan oleh data arsip.',
    );
  }

  await db.delete(academicYears).where(eq(academicYears.id, id));
  await recordAuditLog({
    logName: 'master_audit',
    event: 'academic_year_deleted',
    description: `${actor.name} menghapus tahun akademik '${existing.name}'`,
    subjectType: 'AcademicYear',
    subjectId: id,
    oldValues: existing as unknown as Record<string, unknown>,
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });
}

// ======================== DOCUMENT CATEGORIES ========================
export async function listDocumentCategories() {
  const [categories, flows, unitPivots] = await Promise.all([
    db.select().from(documentCategories).orderBy(asc(documentCategories.name)),
    db
      .select()
      .from(categoryApprovalFlows)
      .orderBy(asc(categoryApprovalFlows.documentCategoryId), asc(categoryApprovalFlows.stepOrder)),
    db.select().from(documentCategoryUnit),
  ]);

  const flowsByCat = new Map<number, typeof flows>();
  for (const flow of flows) {
    const list = flowsByCat.get(flow.documentCategoryId) ?? [];
    list.push(flow);
    flowsByCat.set(flow.documentCategoryId, list);
  }

  const unitsByCat = new Map<number, number[]>();
  for (const p of unitPivots) {
    const list = unitsByCat.get(p.documentCategoryId) ?? [];
    list.push(p.unitId);
    unitsByCat.set(p.documentCategoryId, list);
  }

  return categories.map((cat) => ({
    ...cat,
    approvalFlows: flowsByCat.get(cat.id) ?? [],
    allowedUnitIds: unitsByCat.get(cat.id) ?? [],
  }));
}

export async function createDocumentCategory(
  input: CreateDocumentCategoryInput,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  const [dup] = await db
    .select({ id: documentCategories.id })
    .from(documentCategories)
    .where(eq(documentCategories.slug, input.slug))
    .limit(1);
  if (dup) throw new ConflictError(`Slug kategori '${input.slug}' sudah digunakan.`);

  const domainWarnings = getCategoryDomainFlowWarnings(
    input.domain,
    input.approvalFlows.map((f) => f.approverRole),
  );

  const created = await db.transaction(async (tx) => {
    const [cat] = await tx
      .insert(documentCategories)
      .values({
        name: input.name,
        slug: input.slug,
        code: input.code,
        domain: input.domain,
        numberFormat: input.numberFormat,
        requiresApproval: input.requiresApproval,
        allowManualNumber: input.allowManualNumber,
        requiresWetSignature: input.requiresWetSignature,
        hasExpiry: input.hasExpiry,
        defaultVisibility: input.defaultVisibility,
        stampPosition: input.stampPosition,
        stampXOffset: input.stampXOffset,
        stampYOffset: input.stampYOffset,
        description: input.description ?? null,
        isActive: input.isActive,
      })
      .returning();

    if (cat && input.approvalFlows.length > 0) {
      await tx.insert(categoryApprovalFlows).values(
        input.approvalFlows.map((f) => ({
          documentCategoryId: cat.id,
          stepOrder: f.stepOrder,
          approverRole: f.approverRole,
          stepLabel: f.stepLabel ?? null,
          isMandatory: f.isMandatory,
        })),
      );
    }

    if (cat && input.allowedUnitIds.length > 0) {
      const uniqueUnitIds = Array.from(new Set(input.allowedUnitIds));
      await tx.insert(documentCategoryUnit).values(
        uniqueUnitIds.map((unitId) => ({
          documentCategoryId: cat.id,
          unitId,
        })),
      );
    }

    await recordAuditLog({
      logName: 'master_audit',
      event: 'document_category_created',
      description: `${actor.name} membuat kategori dokumen '${input.name}' (domain: ${input.domain})`,
      subjectType: 'DocumentCategory',
      subjectId: cat?.id ?? null,
      newValues: input as unknown as Record<string, unknown>,
      context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
      executor: tx,
    });

    return cat;
  });

  return { category: created, warnings: domainWarnings };
}

export async function updateDocumentCategory(
  id: number,
  input: UpdateDocumentCategoryInput,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  const [existing] = await db
    .select()
    .from(documentCategories)
    .where(eq(documentCategories.id, id))
    .limit(1);
  if (!existing) throw new NotFoundError('Kategori dokumen tidak ditemukan.');

  if (input.slug && input.slug !== existing.slug) {
    const [dup] = await db
      .select({ id: documentCategories.id })
      .from(documentCategories)
      .where(and(eq(documentCategories.slug, input.slug), ne(documentCategories.id, id)))
      .limit(1);
    if (dup) throw new ConflictError(`Slug kategori '${input.slug}' sudah digunakan.`);
  }

  const nextDomain = (input.domain ?? existing.domain) as CategoryDomain;
  const domainWarnings = input.approvalFlows
    ? getCategoryDomainFlowWarnings(
        nextDomain,
        input.approvalFlows.map((f) => f.approverRole as ApproverRole),
      )
    : [];

  const updated = await db.transaction(async (tx) => {
    const [cat] = await tx
      .update(documentCategories)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.slug !== undefined ? { slug: input.slug } : {}),
        ...(input.code !== undefined ? { code: input.code } : {}),
        ...(input.domain !== undefined ? { domain: input.domain } : {}),
        ...(input.numberFormat !== undefined ? { numberFormat: input.numberFormat } : {}),
        ...(input.requiresApproval !== undefined
          ? { requiresApproval: input.requiresApproval }
          : {}),
        ...(input.allowManualNumber !== undefined
          ? { allowManualNumber: input.allowManualNumber }
          : {}),
        ...(input.requiresWetSignature !== undefined
          ? { requiresWetSignature: input.requiresWetSignature }
          : {}),
        ...(input.hasExpiry !== undefined ? { hasExpiry: input.hasExpiry } : {}),
        ...(input.defaultVisibility !== undefined
          ? { defaultVisibility: input.defaultVisibility }
          : {}),
        ...(input.stampPosition !== undefined ? { stampPosition: input.stampPosition } : {}),
        ...(input.stampXOffset !== undefined ? { stampXOffset: input.stampXOffset } : {}),
        ...(input.stampYOffset !== undefined ? { stampYOffset: input.stampYOffset } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedAt: new Date(),
      })
      .where(eq(documentCategories.id, id))
      .returning();

    if (input.approvalFlows !== undefined) {
      await tx
        .delete(categoryApprovalFlows)
        .where(eq(categoryApprovalFlows.documentCategoryId, id));
      if (input.approvalFlows.length > 0) {
        await tx.insert(categoryApprovalFlows).values(
          input.approvalFlows.map((f) => ({
            documentCategoryId: id,
            stepOrder: f.stepOrder,
            approverRole: f.approverRole,
            stepLabel: f.stepLabel ?? null,
            isMandatory: f.isMandatory,
          })),
        );
      }
    }

    if (input.allowedUnitIds !== undefined) {
      await tx.delete(documentCategoryUnit).where(eq(documentCategoryUnit.documentCategoryId, id));
      const uniqueUnitIds = Array.from(new Set(input.allowedUnitIds));
      if (uniqueUnitIds.length > 0) {
        await tx.insert(documentCategoryUnit).values(
          uniqueUnitIds.map((unitId) => ({
            documentCategoryId: id,
            unitId,
          })),
        );
      }
    }

    await recordAuditLog({
      logName: 'master_audit',
      event: 'document_category_updated',
      description: `${actor.name} memperbarui kategori dokumen '${cat?.name ?? existing.name}'`,
      subjectType: 'DocumentCategory',
      subjectId: id,
      oldValues: existing as unknown as Record<string, unknown>,
      newValues: cat as unknown as Record<string, unknown>,
      context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
      executor: tx,
    });

    return cat;
  });

  return { category: updated, warnings: domainWarnings };
}

export async function deleteDocumentCategory(
  id: number,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<void> {
  const [existing] = await db
    .select()
    .from(documentCategories)
    .where(eq(documentCategories.id, id))
    .limit(1);
  if (!existing) throw new NotFoundError('Kategori dokumen tidak ditemukan.');

  const [docCount] = await db
    .select({ total: count() })
    .from(documents)
    .where(eq(documents.documentCategoryId, id));
  if ((docCount?.total ?? 0) > 0) {
    throw new ConflictError(
      'Kategori dokumen tidak dapat dihapus karena masih dipakai oleh arsip dokumen.',
    );
  }

  await db.delete(documentCategories).where(eq(documentCategories.id, id));
  await recordAuditLog({
    logName: 'master_audit',
    event: 'document_category_deleted',
    description: `${actor.name} menghapus kategori dokumen '${existing.name}'`,
    subjectType: 'DocumentCategory',
    subjectId: id,
    oldValues: existing as unknown as Record<string, unknown>,
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });
}

// ======================== ACCREDITATION CRITERIA ========================
export async function listAccreditationCriteria(instrumentSource?: string) {
  if (instrumentSource) {
    return db
      .select()
      .from(accreditationCriteria)
      .where(eq(accreditationCriteria.instrumentSource, instrumentSource))
      .orderBy(asc(accreditationCriteria.orderIndex), asc(accreditationCriteria.code));
  }
  return db
    .select()
    .from(accreditationCriteria)
    .orderBy(
      asc(accreditationCriteria.instrumentSource),
      asc(accreditationCriteria.orderIndex),
      asc(accreditationCriteria.code),
    );
}

export async function createAccreditationCriterion(
  input: CreateAccreditationCriterionInput,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  const [dup] = await db
    .select({ id: accreditationCriteria.id })
    .from(accreditationCriteria)
    .where(
      and(
        eq(accreditationCriteria.code, input.code),
        eq(accreditationCriteria.instrumentSource, input.instrumentSource),
      ),
    )
    .limit(1);
  if (dup) {
    throw new ConflictError(
      `Kriteria '${input.code}' pada instrumen '${input.instrumentSource}' sudah ada.`,
    );
  }

  const [created] = await db
    .insert(accreditationCriteria)
    .values({
      code: input.code,
      name: input.name,
      instrumentSource: input.instrumentSource,
      description: input.description ?? null,
      orderIndex: input.orderIndex,
      isActive: input.isActive,
    })
    .returning();

  await recordAuditLog({
    logName: 'master_audit',
    event: 'accreditation_criterion_created',
    description: `${actor.name} membuat kriteria akreditasi '${input.code}' (${input.instrumentSource})`,
    subjectType: 'AccreditationCriterion',
    subjectId: created?.id ?? null,
    newValues: created as unknown as Record<string, unknown>,
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  return created;
}

export async function updateAccreditationCriterion(
  id: number,
  input: UpdateAccreditationCriterionInput,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  const [existing] = await db
    .select()
    .from(accreditationCriteria)
    .where(eq(accreditationCriteria.id, id))
    .limit(1);
  if (!existing) throw new NotFoundError('Kriteria akreditasi tidak ditemukan.');

  const [updated] = await db
    .update(accreditationCriteria)
    .set({
      ...(input.code !== undefined ? { code: input.code } : {}),
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.instrumentSource !== undefined ? { instrumentSource: input.instrumentSource } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.orderIndex !== undefined ? { orderIndex: input.orderIndex } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      updatedAt: new Date(),
    })
    .where(eq(accreditationCriteria.id, id))
    .returning();

  await recordAuditLog({
    logName: 'master_audit',
    event: 'accreditation_criterion_updated',
    description: `${actor.name} memperbarui kriteria akreditasi '${updated?.code ?? existing.code}'`,
    subjectType: 'AccreditationCriterion',
    subjectId: id,
    oldValues: existing as unknown as Record<string, unknown>,
    newValues: updated as unknown as Record<string, unknown>,
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  return updated;
}

export async function deleteAccreditationCriterion(
  id: number,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<void> {
  const [existing] = await db
    .select()
    .from(accreditationCriteria)
    .where(eq(accreditationCriteria.id, id))
    .limit(1);
  if (!existing) throw new NotFoundError('Kriteria akreditasi tidak ditemukan.');

  const [[cDoc], [cIn], [cOut], [cBorang]] = await Promise.all([
    db
      .select({ total: count() })
      .from(criterionDocument)
      .where(eq(criterionDocument.accreditationCriterionId, id)),
    db
      .select({ total: count() })
      .from(criterionIncomingLetter)
      .where(eq(criterionIncomingLetter.accreditationCriterionId, id)),
    db
      .select({ total: count() })
      .from(criterionOutgoingLetter)
      .where(eq(criterionOutgoingLetter.accreditationCriterionId, id)),
    db
      .select({ total: count() })
      .from(borangEvidenceCriterion)
      .where(eq(borangEvidenceCriterion.accreditationCriterionId, id)),
  ]);

  if ((cDoc?.total ?? 0) + (cIn?.total ?? 0) + (cOut?.total ?? 0) + (cBorang?.total ?? 0) > 0) {
    throw new ConflictError(
      'Kriteria akreditasi tidak dapat dihapus karena masih tertaut ke dokumen atau bukti borang.',
    );
  }

  await db.delete(accreditationCriteria).where(eq(accreditationCriteria.id, id));
  await recordAuditLog({
    logName: 'master_audit',
    event: 'accreditation_criterion_deleted',
    description: `${actor.name} menghapus kriteria akreditasi '${existing.code}'`,
    subjectType: 'AccreditationCriterion',
    subjectId: id,
    oldValues: existing as unknown as Record<string, unknown>,
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });
}
