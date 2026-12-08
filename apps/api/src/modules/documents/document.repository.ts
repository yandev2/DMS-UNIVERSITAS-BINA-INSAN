import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  like,
  lte,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import {
  academicYears,
  accreditationCriteria,
  activityLog,
  categoryApprovalFlows,
  criterionDocument,
  documentApprovals,
  documentCategories,
  documentCategoryUnit,
  documentFiles,
  documentShares,
  documents,
  roles,
  units,
  userHasRoles,
  users,
} from '@dms/db/schema';
import {
  PERMISSIONS,
  type ApproverRole,
  type CategoryDomain,
  type DocumentListQuery,
  type DocumentStatus,
  type VisibilityLevel,
} from '@dms/shared';
import { db } from '../../core/db.js';
import {
  getCommandScopeStrategy,
  getEffectiveUserContexts,
  hasPermission,
  isSuperAdmin,
  type AuthUserContext,
} from '../../core/policy/access-policy.js';
import type { DocumentPolicyTarget } from './document.policy.js';

function buildApprovalRoleMatchSql(user: AuthUserContext, alias = 'da'): SQL {
  const effectiveRoles = new Set<string>(user.roles);
  if (
    hasPermission(user, PERMISSIONS.DOCUMENT_APPROVE_CENTRAL_ADMIN) ||
    hasPermission(user, PERMISSIONS.LETTER_MANAGE_CENTRAL)
  ) {
    effectiveRoles.add('humas');
  }

  const roleList = Array.from(effectiveRoles);
  if (roleList.length === 0) {
    return sql`false`;
  }

  const roleSqlArray = sql.join(
    roleList.map((r) => sql`${r}`),
    sql`, `,
  );

  const scopeStrategy = getCommandScopeStrategy(user);
  let targetUnitMatch: SQL = sql`${sql.raw(alias)}.target_unit_id IS NULL`;

  if (scopeStrategy.mode === 'global') {
    targetUnitMatch = sql`true`;
  } else if (scopeStrategy.mode === 'subtree') {
    targetUnitMatch = sql`(
      ${sql.raw(alias)}.target_unit_id IS NULL
      OR EXISTS (
        SELECT 1 FROM units u_t
        WHERE u_t.id = ${sql.raw(alias)}.target_unit_id
          AND (u_t.materialized_path = ${scopeStrategy.pathPrefix} OR u_t.materialized_path LIKE ${`${scopeStrategy.pathPrefix}.%`})
      )
    )`;
  } else if (scopeStrategy.mode === 'unit') {
    targetUnitMatch = sql`(
      ${sql.raw(alias)}.target_unit_id IS NULL
      OR ${sql.raw(alias)}.target_unit_id = ${scopeStrategy.unitId}
    )`;
  }

  return sql`(${sql.raw(alias)}.approver_role IN (${roleSqlArray}) AND ${targetUnitMatch})`;
}

function buildShareMatchSql(user: AuthUserContext): SQL {
  const unitCond = user.unitId !== null ? sql`ds.target_unit_id = ${user.unitId}` : sql`false`;
  return sql`EXISTS (
    SELECT 1 FROM document_shares ds
    WHERE ds.document_id = ${documents.id}
      AND (ds.expires_at IS NULL OR ds.expires_at > NOW())
      AND (ds.target_user_id = ${user.id} OR ${unitCond})
  )`;
}

function buildSingleContextAccessSqlFilter(user: AuthUserContext): SQL | undefined {
  if (isSuperAdmin(user)) return undefined;

  const scope = getCommandScopeStrategy(user);
  let inCommandScope: SQL = sql`false`;
  if (scope.mode === 'subtree') {
    inCommandScope = or(
      eq(units.materializedPath, scope.pathPrefix),
      like(units.materializedPath, `${scope.pathPrefix}.%`),
    )!;
  } else if (scope.mode === 'unit') {
    inCommandScope = eq(documents.unitId, scope.unitId);
  }

  const shareMatch = buildShareMatchSql(user);
  const approvalMatch = buildApprovalRoleMatchSql(user, 'da');
  const isInvolved: SQL = or(
    eq(documents.uploadedBy, user.id),
    shareMatch,
    sql`EXISTS (
      SELECT 1 FROM document_approvals da
      WHERE da.document_id = ${documents.id}
        AND (da.approved_by = ${user.id} OR ${approvalMatch})
    )`,
  )!;

  // 0. Proteksi Draf: dokumen berstatus 'draft' hanya untuk pengunggah atau yang di-share eksplisit.
  const draftAllowed: SQL = and(
    eq(documents.status, 'draft'),
    or(eq(documents.uploadedBy, user.id), shareMatch),
  )!;

  // 1. Cabang non-Confidential (`public` & `internal`) untuk non-draft
  const qualityAuditAllowed: SQL = hasPermission(user, PERMISSIONS.DOCUMENT_QUALITY_AUDIT)
    ? eq(documents.isBorang, true)
    : sql`false`;

  const humasQueueAllowed: SQL =
    hasPermission(user, PERMISSIONS.DOCUMENT_APPROVE_CENTRAL_ADMIN) ||
    hasPermission(user, PERMISSIONS.LETTER_MANAGE_CENTRAL)
      ? inArray(documents.status, ['waiting_signature', 'approved', 'archived'])
      : sql`false`;

  const nonConfidentialBody: SQL = hasPermission(user, PERMISSIONS.DOCUMENT_SCOPE_GLOBAL)
    ? ne(documents.visibility, 'confidential')
    : and(
        ne(documents.visibility, 'confidential'),
        or(inCommandScope, isInvolved, qualityAuditAllowed, humasQueueAllowed),
      )!;

  const nonConfidentialAllowed: SQL = and(ne(documents.status, 'draft'), nonConfidentialBody)!;

  // 2. Cabang Confidential Guard (non-draft)
  let confidentialBody: SQL;
  if (hasPermission(user, PERMISSIONS.DOCUMENT_VIEW_CONFIDENTIAL_ALL)) {
    confidentialBody = eq(documents.visibility, 'confidential');
  } else if (hasPermission(user, PERMISSIONS.DOCUMENT_VIEW_CONFIDENTIAL_DOMAIN)) {
    confidentialBody = and(
      eq(documents.visibility, 'confidential'),
      or(inCommandScope, isInvolved),
    )!;
  } else {
    confidentialBody = and(eq(documents.visibility, 'confidential'), isInvolved)!;
  }
  const confidentialAllowed: SQL = and(ne(documents.status, 'draft'), confidentialBody)!;

  return or(draftAllowed, nonConfidentialAllowed, confidentialAllowed);
}

/**
 * Membangun filter SQL PostgreSQL 1:1 dengan `canViewDocument` (Hybrid RBAC + ReBAC Lapisan 1 & 2 + Delegasi Plt./Plh.).
 * Memanfaatkan `units.materialized_path` (varchar_pattern_ops), `document_approvals`, dan `document_shares`.
 */
export function buildDocumentAccessSqlFilter(user: AuthUserContext): SQL | undefined {
  const contexts = getEffectiveUserContexts(user);
  const filters: SQL[] = [];
  for (const ctx of contexts) {
    const f = buildSingleContextAccessSqlFilter(ctx);
    if (!f) return undefined; // Salah satu context adalah super_admin
    filters.push(f);
  }
  return filters.length === 1 ? filters[0] : or(...filters);
}

export async function findDocumentsPaginated(user: AuthUserContext, query: DocumentListQuery) {
  const conditions: SQL[] = [];

  if (query.trashed) {
    conditions.push(isNotNull(documents.deletedAt));
  } else {
    conditions.push(isNull(documents.deletedAt));
  }

  const accessFilter = buildDocumentAccessSqlFilter(user);
  if (accessFilter) {
    conditions.push(accessFilter);
  }

  if (query.visibility) {
    conditions.push(eq(documents.visibility, query.visibility));
  }
  if (query.status) {
    conditions.push(eq(documents.status, query.status));
  }
  if (query.unitId) {
    conditions.push(eq(documents.unitId, query.unitId));
  }
  if (query.documentCategoryId) {
    conditions.push(eq(documents.documentCategoryId, query.documentCategoryId));
  }
  if (query.academicYearId) {
    conditions.push(eq(documents.academicYearId, query.academicYearId));
  }
  if (query.isBorang !== undefined) {
    conditions.push(eq(documents.isBorang, query.isBorang));
  }
  if (query.hasExpiry !== undefined) {
    conditions.push(eq(documents.hasExpiry, query.hasExpiry));
  }
  if (query.hasFile === true) {
    conditions.push(
      sql`EXISTS (SELECT 1 FROM document_files df_f WHERE df_f.document_id = ${documents.id} AND df_f.is_active = true)`,
    );
  } else if (query.hasFile === false) {
    conditions.push(
      sql`NOT EXISTS (SELECT 1 FROM document_files df_f WHERE df_f.document_id = ${documents.id} AND df_f.is_active = true)`,
    );
  }
  if (query.issuedFrom) {
    conditions.push(gte(documents.issuedDate, query.issuedFrom));
  }
  if (query.issuedTo) {
    conditions.push(lte(documents.issuedDate, query.issuedTo));
  }
  if (query.q) {
    const pattern = `%${query.q}%`;
    const searchCond = or(
      ilike(documents.title, pattern),
      ilike(documents.documentNumber, pattern),
    );
    if (searchCond) conditions.push(searchCond);
  }
  if (query.pendingMyApproval) {
    const matchPending = buildApprovalRoleMatchSql(user, 'da_p');
    conditions.push(eq(documents.status, 'pending'));
    conditions.push(sql`EXISTS (
      SELECT 1 FROM document_approvals da_p
      WHERE da_p.document_id = ${documents.id}
        AND da_p.status = 'pending'
        AND ${matchPending}
    )`);
  }

  const whereClause = and(...conditions);
  const offset = (query.page - 1) * query.limit;

  const [totalRow] = await db
    .select({ total: count() })
    .from(documents)
    .innerJoin(units, eq(documents.unitId, units.id))
    .innerJoin(documentCategories, eq(documents.documentCategoryId, documentCategories.id))
    .where(whereClause);

  const total = totalRow?.total ?? 0;

  const rows = await db
    .select({
      id: documents.id,
      uuid: documents.uuid,
      title: documents.title,
      documentNumber: documents.documentNumber,
      isManualNumber: documents.isManualNumber,
      visibility: documents.visibility,
      status: documents.status,
      currentStep: documents.currentStep,
      totalSteps: documents.totalSteps,
      isBorang: documents.isBorang,
      requiresWetSignature: documents.requiresWetSignature,
      hasExpiry: documents.hasExpiry,
      issuedDate: documents.issuedDate,
      expiredDate: documents.expiredDate,
      viewsCount: documents.viewsCount,
      downloadsCount: documents.downloadsCount,
      createdAt: documents.createdAt,
      deletedAt: documents.deletedAt,
      unitId: units.id,
      unitCode: units.code,
      unitName: units.name,
      categoryId: documentCategories.id,
      categoryName: documentCategories.name,
      categoryCode: documentCategories.code,
      categoryDomain: documentCategories.domain,
      uploaderId: users.id,
      uploaderName: users.name,
    })
    .from(documents)
    .innerJoin(units, eq(documents.unitId, units.id))
    .innerJoin(documentCategories, eq(documents.documentCategoryId, documentCategories.id))
    .innerJoin(users, eq(documents.uploadedBy, users.id))
    .where(whereClause)
    .orderBy(desc(documents.createdAt), desc(documents.id))
    .limit(query.limit)
    .offset(offset);

  return {
    items: rows,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function findDocumentDetailById(id: number) {
  const [row] = await db
    .select({
      document: documents,
      unit: {
        id: units.id,
        code: units.code,
        name: units.name,
        type: units.type,
        parentId: units.parentId,
        materializedPath: units.materializedPath,
      },
      category: {
        id: documentCategories.id,
        name: documentCategories.name,
        slug: documentCategories.slug,
        code: documentCategories.code,
        domain: documentCategories.domain,
        numberFormat: documentCategories.numberFormat,
        requiresApproval: documentCategories.requiresApproval,
        allowManualNumber: documentCategories.allowManualNumber,
        requiresWetSignature: documentCategories.requiresWetSignature,
        hasExpiry: documentCategories.hasExpiry,
        stampPosition: documentCategories.stampPosition,
        stampXOffset: documentCategories.stampXOffset,
        stampYOffset: documentCategories.stampYOffset,
      },
      uploader: {
        id: users.id,
        name: users.name,
        email: users.email,
      },
      academicYear: {
        id: academicYears.id,
        name: academicYears.name,
        semester: academicYears.semester,
      },
    })
    .from(documents)
    .innerJoin(units, eq(documents.unitId, units.id))
    .innerJoin(documentCategories, eq(documents.documentCategoryId, documentCategories.id))
    .innerJoin(users, eq(documents.uploadedBy, users.id))
    .leftJoin(academicYears, eq(documents.academicYearId, academicYears.id))
    .where(eq(documents.id, id))
    .limit(1);

  if (!row) return null;

  const [files, approvals, shares, criteria, replacedDocumentRows, replacedByDocuments, auditLogs] =
    await Promise.all([
      db
        .select()
        .from(documentFiles)
        .where(eq(documentFiles.documentId, id))
        .orderBy(
          desc(documentFiles.isActive),
          desc(documentFiles.version),
          asc(documentFiles.orderIndex),
        ),
      db
        .select({
          id: documentApprovals.id,
          revisionRound: documentApprovals.revisionRound,
          stepOrder: documentApprovals.stepOrder,
          approverRole: documentApprovals.approverRole,
          targetUnitId: documentApprovals.targetUnitId,
          status: documentApprovals.status,
          approvedBy: documentApprovals.approvedBy,
          approverName: users.name,
          approverPositionSnapshot: documentApprovals.approverPositionSnapshot,
          approvedAt: documentApprovals.approvedAt,
          note: documentApprovals.note,
        })
        .from(documentApprovals)
        .leftJoin(users, eq(documentApprovals.approvedBy, users.id))
        .where(eq(documentApprovals.documentId, id))
        .orderBy(desc(documentApprovals.revisionRound), asc(documentApprovals.stepOrder)),
      db
        .select({
          id: documentShares.id,
          targetUserId: documentShares.targetUserId,
          targetUserName: users.name,
          targetUnitId: documentShares.targetUnitId,
          targetUnitName: units.name,
          permissionType: documentShares.permissionType,
          note: documentShares.note,
          expiresAt: documentShares.expiresAt,
          createdAt: documentShares.createdAt,
        })
        .from(documentShares)
        .leftJoin(users, eq(documentShares.targetUserId, users.id))
        .leftJoin(units, eq(documentShares.targetUnitId, units.id))
        .where(eq(documentShares.documentId, id))
        .orderBy(desc(documentShares.createdAt)),
      db
        .select({
          criterionId: accreditationCriteria.id,
          code: accreditationCriteria.code,
          name: accreditationCriteria.name,
          instrumentSource: accreditationCriteria.instrumentSource,
          indicatorCode: criterionDocument.indicatorCode,
          note: criterionDocument.note,
        })
        .from(criterionDocument)
        .innerJoin(
          accreditationCriteria,
          eq(criterionDocument.accreditationCriterionId, accreditationCriteria.id),
        )
        .where(eq(criterionDocument.documentId, id))
        .orderBy(asc(criterionDocument.orderIndex)),
      row.document.replacesDocumentId
        ? db
            .select({
              id: documents.id,
              title: documents.title,
              documentNumber: documents.documentNumber,
              status: documents.status,
              issuedDate: documents.issuedDate,
            })
            .from(documents)
            .where(
              and(eq(documents.id, row.document.replacesDocumentId), isNull(documents.deletedAt)),
            )
            .limit(1)
        : Promise.resolve([]),
      db
        .select({
          id: documents.id,
          title: documents.title,
          documentNumber: documents.documentNumber,
          status: documents.status,
          issuedDate: documents.issuedDate,
        })
        .from(documents)
        .where(and(eq(documents.replacesDocumentId, id), isNull(documents.deletedAt)))
        .orderBy(desc(documents.createdAt)),
      db
        .select({
          id: activityLog.id,
          logName: activityLog.logName,
          event: activityLog.event,
          description: activityLog.description,
          causerName: users.name,
          ipAddress: activityLog.ipAddress,
          createdAt: activityLog.createdAt,
        })
        .from(activityLog)
        .leftJoin(users, eq(activityLog.causerId, users.id))
        .where(and(eq(activityLog.subjectType, 'Document'), eq(activityLog.subjectId, id)))
        .orderBy(desc(activityLog.createdAt))
        .limit(50),
    ]);

  return {
    ...row,
    files,
    approvals,
    shares,
    criteria,
    replacedDocument: replacedDocumentRows[0] ?? null,
    replacedByDocuments,
    auditLogs,
  };
}

export async function findDocumentIdByUuid(uuid: string): Promise<number | null> {
  const [row] = await db
    .select({ id: documents.id })
    .from(documents)
    .where(eq(documents.uuid, uuid))
    .limit(1);
  return row?.id ?? null;
}

export function toDocumentPolicyTarget(
  detail: NonNullable<Awaited<ReturnType<typeof findDocumentDetailById>>>,
): DocumentPolicyTarget {
  return {
    unitId: detail.unit.id,
    unitMaterializedPath: detail.unit.materializedPath,
    categoryDomain: detail.category.domain as CategoryDomain,
    visibility: detail.document.visibility as VisibilityLevel,
    uploadedBy: detail.document.uploadedBy,
    status: detail.document.status as DocumentStatus,
    isBorang: detail.document.isBorang,
    deletedAt: detail.document.deletedAt,
    approvals: detail.approvals.map((a) => ({
      approverRole: a.approverRole,
      targetUnitId: a.targetUnitId,
      approvedBy: a.approvedBy,
    })),
    shares: detail.shares.map((s) => ({
      targetUserId: s.targetUserId,
      targetUnitId: s.targetUnitId,
      permissionType: s.permissionType,
      expiresAt: s.expiresAt,
    })),
  };
}

export async function getCategoryWithFlowsAndUnits(categoryId: number) {
  const [category] = await db
    .select()
    .from(documentCategories)
    .where(eq(documentCategories.id, categoryId))
    .limit(1);
  if (!category) return null;

  const [flows, allowedUnits] = await Promise.all([
    db
      .select()
      .from(categoryApprovalFlows)
      .where(eq(categoryApprovalFlows.documentCategoryId, categoryId))
      .orderBy(asc(categoryApprovalFlows.stepOrder)),
    db
      .select({ unitId: documentCategoryUnit.unitId })
      .from(documentCategoryUnit)
      .where(eq(documentCategoryUnit.documentCategoryId, categoryId)),
  ]);

  return {
    category,
    flows,
    allowedUnitIds: allowedUnits.map((u) => u.unitId),
  };
}

/**
 * Resolusi `target_unit_id` per `approver_role` sesuai matriks final UNIVBI:
 * - `kaprodi` / `kepala_unit` -> unit pengaju
 * - `dekan` -> Fakultas induk (jika pengaju Prodi) atau unit pengaju (jika Fakultas)
 * - `warek_1` / `warek_2` / `ketua_senat` / `ketua_spmi` / `humas` / `rektor` -> null (lintas unit)
 */
export async function resolveApprovalTargetUnitId(
  unit: { id: number; type: string; parentId: number | null },
  approverRole: ApproverRole,
): Promise<number | null> {
  if (approverRole === 'kaprodi') {
    return unit.type === 'prodi' ? unit.id : null;
  }
  if (approverRole === 'kepala_unit') {
    return unit.id;
  }
  if (approverRole === 'dekan') {
    if (unit.type === 'fakultas') return unit.id;
    if (unit.parentId) {
      const [parent] = await db
        .select({ id: units.id, type: units.type })
        .from(units)
        .where(eq(units.id, unit.parentId))
        .limit(1);
      if (parent?.type === 'fakultas') return parent.id;
    }
    return null;
  }
  return null;
}

/**
 * Mengecek apakah terdapat pejabat aktif untuk step opsional (`is_mandatory = false`).
 */
export async function hasActiveApproverForStep(
  approverRole: ApproverRole,
  targetUnitId: number | null,
  unitType: string,
): Promise<boolean> {
  if (approverRole === 'kaprodi' && unitType !== 'prodi') {
    return false;
  }
  if (approverRole === 'dekan' && targetUnitId === null) {
    return false;
  }

  const conditions: SQL[] = [
    eq(roles.name, approverRole),
    eq(users.isActive, true),
    isNull(users.deletedAt),
  ];

  if (targetUnitId !== null) {
    conditions.push(eq(users.unitId, targetUnitId));
  }

  const [found] = await db
    .select({ id: users.id })
    .from(users)
    .innerJoin(userHasRoles, eq(users.id, userHasRoles.userId))
    .innerJoin(roles, eq(userHasRoles.roleId, roles.id))
    .where(and(...conditions))
    .limit(1);

  return Boolean(found);
}
