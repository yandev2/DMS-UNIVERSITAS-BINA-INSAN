import path from 'node:path';
import { and, asc, count, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import {
  academicYears,
  accreditationCriteria,
  borangEvidenceCriterion,
  borangEvidences,
  units,
} from '@dms/db/schema';
import {
  PERMISSIONS,
  type BorangListQuery,
  type BorangSourceType,
  type BorangStatsQuery,
  type ConfigureAssessorAccessInput,
} from '@dms/shared';
import { recordAuditLog } from '../../core/audit/audit-logger.js';
import type { ClientMeta } from '../../core/auth/middleware.js';
import { db } from '../../core/db.js';
import { ForbiddenError, NotFoundError } from '../../core/errors/app-error.js';
import { readStorageFile, type ManagedStorageDisk } from '../../core/files/storage.js';
import {
  hasPermission,
  isSubtreeLeader,
  isSuperAdmin,
  isUnitInCommandScope,
  type AuthUserContext,
} from '../../core/policy/access-policy.js';
import { evaluateAssessorWindow, type AssessorWindowStatus } from './assessor-portal.service.js';
import { hashAssessorPasscode } from './assessor-portal.service.js';
import { rebuildAllBorangEvidences } from './borang-sync.service.js';

function hasGlobalBorangScope(actor: AuthUserContext): boolean {
  return (
    isSuperAdmin(actor) ||
    hasPermission(actor, PERMISSIONS.DOCUMENT_SCOPE_GLOBAL) ||
    hasPermission(actor, PERMISSIONS.DOCUMENT_QUALITY_AUDIT) ||
    hasPermission(actor, PERMISSIONS.LETTER_MANAGE_CENTRAL)
  );
}

function buildBorangUnitScopeSql(actor: AuthUserContext): SQL | undefined {
  if (hasGlobalBorangScope(actor)) return undefined;

  if (isSubtreeLeader(actor) && actor.unitMaterializedPath) {
    const prefix = actor.unitMaterializedPath;
    return sql`(${units.materializedPath} = ${prefix} OR ${units.materializedPath} LIKE ${`${prefix}.%`})`;
  }
  if (actor.unitId !== null) {
    return eq(units.id, actor.unitId);
  }
  return sql`FALSE`;
}

export async function listAdminBorangEvidences(actor: AuthUserContext, query: BorangListQuery) {
  const conditions: SQL[] = [];
  const scopeSql = buildBorangUnitScopeSql(actor);
  if (scopeSql) conditions.push(scopeSql);

  if (query.unitId) conditions.push(eq(borangEvidences.unitId, query.unitId));
  if (query.sourceType) conditions.push(eq(borangEvidences.sourceType, query.sourceType));
  if (query.academicYearId)
    conditions.push(eq(borangEvidences.academicYearId, query.academicYearId));
  if (query.onlyEligible !== undefined) {
    conditions.push(eq(borangEvidences.isEligible, query.onlyEligible));
  }
  if (query.criterionId) {
    conditions.push(
      sql`EXISTS (
        SELECT 1 FROM borang_evidence_criterion bec
        WHERE bec.borang_evidence_id = ${borangEvidences.id}
          AND bec.accreditation_criterion_id = ${query.criterionId}
      )`,
    );
  }
  if (query.instrument) {
    conditions.push(
      sql`EXISTS (
        SELECT 1 FROM borang_evidence_criterion bec
        JOIN accreditation_criteria ac ON ac.id = bec.accreditation_criterion_id
        WHERE bec.borang_evidence_id = ${borangEvidences.id}
          AND ac.instrument_source = ${query.instrument}
      )`,
    );
  }
  if (query.q) {
    const pattern = `%${query.q}%`;
    conditions.push(
      or(
        ilike(borangEvidences.title, pattern),
        ilike(borangEvidences.referenceNumber, pattern),
        ilike(borangEvidences.categoryLabel, pattern),
        ilike(borangEvidences.originOrDestination, pattern),
      ) as SQL,
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const offset = (query.page - 1) * query.limit;

  const [countRow] = await db
    .select({ total: count() })
    .from(borangEvidences)
    .innerJoin(units, eq(borangEvidences.unitId, units.id))
    .where(whereClause);

  const total = Number(countRow?.total ?? 0);

  const rows = await db
    .select({
      id: borangEvidences.id,
      uuid: borangEvidences.uuid,
      sourceType: borangEvidences.sourceType,
      sourceId: borangEvidences.sourceId,
      referenceNumber: borangEvidences.referenceNumber,
      title: borangEvidences.title,
      categoryLabel: borangEvidences.categoryLabel,
      originOrDestination: borangEvidences.originOrDestination,
      visibility: borangEvidences.visibility,
      issuedDate: borangEvidences.issuedDate,
      expiredDate: borangEvidences.expiredDate,
      fileExtension: borangEvidences.fileExtension,
      isStamped: borangEvidences.isStamped,
      isEligible: borangEvidences.isEligible,
      viewsCount: borangEvidences.viewsCount,
      downloadsCount: borangEvidences.downloadsCount,
      unitId: units.id,
      unitCode: units.code,
      unitName: units.name,
      academicYearName: academicYears.name,
      updatedAt: borangEvidences.updatedAt,
    })
    .from(borangEvidences)
    .innerJoin(units, eq(borangEvidences.unitId, units.id))
    .leftJoin(academicYears, eq(borangEvidences.academicYearId, academicYears.id))
    .where(whereClause)
    .orderBy(desc(borangEvidences.updatedAt))
    .limit(query.limit)
    .offset(offset);

  const evidenceIds = rows.map((r) => r.id);
  const critMap = new Map<
    number,
    Array<{ id: number; code: string; name: string; instrumentSource: string }>
  >();

  if (evidenceIds.length > 0) {
    const pivRows = await db
      .select({
        borangEvidenceId: borangEvidenceCriterion.borangEvidenceId,
        id: accreditationCriteria.id,
        code: accreditationCriteria.code,
        name: accreditationCriteria.name,
        instrumentSource: accreditationCriteria.instrumentSource,
      })
      .from(borangEvidenceCriterion)
      .innerJoin(
        accreditationCriteria,
        eq(borangEvidenceCriterion.accreditationCriterionId, accreditationCriteria.id),
      )
      .where(inArray(borangEvidenceCriterion.borangEvidenceId, evidenceIds));

    for (const p of pivRows) {
      const list = critMap.get(p.borangEvidenceId) ?? [];
      list.push({
        id: p.id,
        code: p.code,
        name: p.name,
        instrumentSource: p.instrumentSource,
      });
      critMap.set(p.borangEvidenceId, list);
    }
  }

  return {
    items: rows.map((r) => ({
      ...r,
      sourceType: r.sourceType as BorangSourceType,
      viewsCount: Number(r.viewsCount),
      downloadsCount: Number(r.downloadsCount),
      criteria: critMap.get(r.id) ?? [],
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
 * Statistik Kesiapan Bank Data Borang Akreditasi untuk 9 Instrumen (BAN-PT, LAM-INFOKOM, LAMEMBA, dll.).
 */
export async function getBorangDashboardStats(actor: AuthUserContext, query: BorangStatsQuery) {
  const scopeSql = buildBorangUnitScopeSql(actor);

  // Jika unitId dipilih dan instrument belum dipilih manual, otomatis gunakan instrumen akreditasi unit tersebut
  let effectiveInstrument: string | undefined = query.instrument;
  let unitHasNoInstrument = false;
  if (!effectiveInstrument && query.unitId) {
    const [unitRow] = await db
      .select({ accreditationInstrument: units.accreditationInstrument })
      .from(units)
      .where(eq(units.id, query.unitId))
      .limit(1);
    if (unitRow?.accreditationInstrument) {
      effectiveInstrument = unitRow.accreditationInstrument;
    } else {
      unitHasNoInstrument = true;
    }
  }

  const evConditions: SQL[] = [eq(borangEvidences.isEligible, true)];
  if (scopeSql) evConditions.push(scopeSql);
  if (query.unitId) evConditions.push(eq(borangEvidences.unitId, query.unitId));
  if (effectiveInstrument) {
    evConditions.push(eq(units.accreditationInstrument, effectiveInstrument));
  }
  if (query.academicYearId) {
    evConditions.push(eq(borangEvidences.academicYearId, query.academicYearId));
  }

  const evWhere = and(...evConditions);

  const [totalsRow, bySourceRows, criteriaRows] = await Promise.all([
    db
      .select({
        totalEligible: count(),
        totalViews: sql<number>`COALESCE(SUM(${borangEvidences.viewsCount}), 0)`,
        totalDownloads: sql<number>`COALESCE(SUM(${borangEvidences.downloadsCount}), 0)`,
      })
      .from(borangEvidences)
      .innerJoin(units, eq(borangEvidences.unitId, units.id))
      .where(evWhere),
    db
      .select({
        sourceType: borangEvidences.sourceType,
        total: count(),
      })
      .from(borangEvidences)
      .innerJoin(units, eq(borangEvidences.unitId, units.id))
      .where(evWhere)
      .groupBy(borangEvidences.sourceType),
    unitHasNoInstrument
      ? Promise.resolve([])
      : db
          .select({
            id: accreditationCriteria.id,
            code: accreditationCriteria.code,
            name: accreditationCriteria.name,
            instrumentSource: accreditationCriteria.instrumentSource,
            orderIndex: accreditationCriteria.orderIndex,
          })
          .from(accreditationCriteria)
          .where(
            effectiveInstrument
              ? and(
                  eq(accreditationCriteria.isActive, true),
                  eq(accreditationCriteria.instrumentSource, effectiveInstrument),
                )
              : eq(accreditationCriteria.isActive, true),
          )
          .orderBy(
            asc(accreditationCriteria.instrumentSource),
            asc(accreditationCriteria.orderIndex),
            asc(accreditationCriteria.code),
          ),
  ]);

  const criterionCounts = new Map<number, number>();
  if (criteriaRows.length > 0) {
    const countRows = await db
      .select({
        criterionId: borangEvidenceCriterion.accreditationCriterionId,
        total: count(borangEvidences.id),
      })
      .from(borangEvidenceCriterion)
      .innerJoin(borangEvidences, eq(borangEvidences.id, borangEvidenceCriterion.borangEvidenceId))
      .innerJoin(units, eq(borangEvidences.unitId, units.id))
      .where(
        and(
          evWhere,
          inArray(
            borangEvidenceCriterion.accreditationCriterionId,
            criteriaRows.map((c) => c.id),
          ),
        ),
      )
      .groupBy(borangEvidenceCriterion.accreditationCriterionId);

    for (const r of countRows) {
      criterionCounts.set(r.criterionId, Number(r.total));
    }
  }

  const byCriteria = criteriaRows.map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name,
    instrumentSource: c.instrumentSource,
    evidenceCount: criterionCounts.get(c.id) ?? 0,
  }));

  const coveredCriteria = byCriteria.filter((c) => c.evidenceCount > 0).length;
  const totalCriteria = byCriteria.length;
  const readinessPercent =
    totalCriteria > 0 ? Math.round((coveredCriteria / totalCriteria) * 100) : 0;

  const sourceBreakdown = {
    document: 0,
    incoming_letter: 0,
    outgoing_letter: 0,
  };
  for (const r of bySourceRows) {
    if (r.sourceType === 'document') sourceBreakdown.document = Number(r.total);
    else if (r.sourceType === 'incoming_letter') sourceBreakdown.incoming_letter = Number(r.total);
    else if (r.sourceType === 'outgoing_letter') sourceBreakdown.outgoing_letter = Number(r.total);
  }

  return {
    totalEligible: Number(totalsRow[0]?.totalEligible ?? 0),
    totalViews: Number(totalsRow[0]?.totalViews ?? 0),
    totalDownloads: Number(totalsRow[0]?.totalDownloads ?? 0),
    totalCriteria,
    coveredCriteria,
    readinessPercent,
    sourceBreakdown,
    byCriteria,
  };
}

export async function listAssessorUnitConfigs(actor: AuthUserContext) {
  const conditions: SQL[] = [eq(units.isActive, true), isNull(units.deletedAt)];
  const scopeSql = buildBorangUnitScopeSql(actor);
  if (scopeSql) conditions.push(scopeSql);

  const [unitRows, eligibleCounts] = await Promise.all([
    db
      .select({
        id: units.id,
        code: units.code,
        name: units.name,
        type: units.type,
        degreeLevel: units.degreeLevel,
        materializedPath: units.materializedPath,
        accreditationInstrument: units.accreditationInstrument,
        accreditationGrade: units.accreditationGrade,
        isAssessorAccessActive: units.isAssessorAccessActive,
        assessorAccessStart: units.assessorAccessStart,
        assessorAccessEnd: units.assessorAccessEnd,
        assessorPasscode: units.assessorPasscode,
        assessorNotes: units.assessorNotes,
      })
      .from(units)
      .where(and(...conditions))
      .orderBy(asc(units.materializedPath), asc(units.name)),
    db
      .select({
        unitId: borangEvidences.unitId,
        total: count(),
      })
      .from(borangEvidences)
      .where(eq(borangEvidences.isEligible, true))
      .groupBy(borangEvidences.unitId),
  ]);

  const countByUnit = new Map(eligibleCounts.map((r) => [r.unitId, Number(r.total)]));
  const canConfigureBase =
    isSuperAdmin(actor) || hasPermission(actor, PERMISSIONS.BORANG_CONFIGURE_ASSESSOR);

  return unitRows.map((u) => {
    const win = evaluateAssessorWindow({
      isActive: u.isAssessorAccessActive,
      startDate: u.assessorAccessStart,
      endDate: u.assessorAccessEnd,
    });
    const canConfigure =
      canConfigureBase &&
      (hasGlobalBorangScope(actor) || isUnitInCommandScope(actor, u.id, u.materializedPath));

    return {
      id: u.id,
      code: u.code,
      name: u.name,
      type: u.type,
      degreeLevel: u.degreeLevel,
      accreditationInstrument: u.accreditationInstrument,
      accreditationGrade: u.accreditationGrade,
      isAssessorAccessActive: u.isAssessorAccessActive,
      assessorAccessStart: u.assessorAccessStart,
      assessorAccessEnd: u.assessorAccessEnd,
      hasPasscode: Boolean(u.assessorPasscode),
      assessorNotes: u.assessorNotes,
      eligibleCount: countByUnit.get(u.id) ?? 0,
      portalStatus: win.status as AssessorWindowStatus,
      canConfigure,
    };
  });
}

export async function configureUnitAssessorAccess(
  unitId: number,
  input: ConfigureAssessorAccessInput,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  if (!isSuperAdmin(actor) && !hasPermission(actor, PERMISSIONS.BORANG_CONFIGURE_ASSESSOR)) {
    throw new ForbiddenError('Anda tidak memiliki izin konfigurasi akses Portal Asesor.');
  }

  const [unitRow] = await db
    .select({
      id: units.id,
      code: units.code,
      name: units.name,
      materializedPath: units.materializedPath,
      isAssessorAccessActive: units.isAssessorAccessActive,
      assessorAccessStart: units.assessorAccessStart,
      assessorAccessEnd: units.assessorAccessEnd,
      assessorPasscode: units.assessorPasscode,
    })
    .from(units)
    .where(and(eq(units.id, unitId), isNull(units.deletedAt)))
    .limit(1);

  if (!unitRow) {
    throw new NotFoundError('Unit tidak ditemukan.');
  }

  if (
    !hasGlobalBorangScope(actor) &&
    !isUnitInCommandScope(actor, unitRow.id, unitRow.materializedPath)
  ) {
    throw new ForbiddenError(
      'Anda hanya dapat mengatur akses Portal Asesor dalam lingkup unit Anda.',
    );
  }

  let nextPasscode = unitRow.assessorPasscode;
  if (input.clearPasscode) {
    nextPasscode = null;
  } else if (input.assessorPasscode !== undefined && input.assessorPasscode !== null) {
    nextPasscode = await hashAssessorPasscode(input.assessorPasscode);
  }

  await db
    .update(units)
    .set({
      isAssessorAccessActive: input.isAssessorAccessActive,
      assessorAccessStart: input.assessorAccessStart ?? null,
      assessorAccessEnd: input.assessorAccessEnd ?? null,
      assessorPasscode: nextPasscode,
      assessorNotes: input.assessorNotes ?? null,
      updatedAt: new Date(),
    })
    .where(eq(units.id, unitId));

  await recordAuditLog({
    logName: 'borang_audit',
    event: 'assessor_access_configured',
    description: `${actor.name} memperbarui akses Portal Asesor unit ${unitRow.code}`,
    subjectType: 'unit',
    subjectId: unitId,
    oldValues: {
      isAssessorAccessActive: unitRow.isAssessorAccessActive,
      assessorAccessStart: unitRow.assessorAccessStart,
      assessorAccessEnd: unitRow.assessorAccessEnd,
    },
    newValues: {
      isAssessorAccessActive: input.isAssessorAccessActive,
      assessorAccessStart: input.assessorAccessStart ?? null,
      assessorAccessEnd: input.assessorAccessEnd ?? null,
      hasPasscode: Boolean(nextPasscode),
      assessorPasscode: nextPasscode ? '[UPDATED]' : null,
    },
    context: {
      causerId: actor.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });

  return listAssessorUnitConfigs(actor);
}

export async function triggerBorangRebuild(actor: AuthUserContext, meta: ClientMeta) {
  if (
    !isSuperAdmin(actor) &&
    !hasPermission(actor, PERMISSIONS.BORANG_CONFIGURE_ASSESSOR) &&
    !hasPermission(actor, PERMISSIONS.DOCUMENT_SCOPE_GLOBAL)
  ) {
    throw new ForbiddenError('Anda tidak berwenang melakukan sinkronisasi ulang Bank Data Borang.');
  }

  const summary = await rebuildAllBorangEvidences();

  await recordAuditLog({
    logName: 'borang_audit',
    event: 'borang_rebuilt',
    description: `${actor.name} menyinkronkan ulang Bank Data Borang (${summary.documentsSynced} dokumen, ${summary.incomingSynced} surat masuk, ${summary.outgoingSynced} surat keluar)`,
    newValues: summary,
    context: {
      causerId: actor.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });

  return summary;
}

export async function streamAdminBorangEvidence(
  uuid: string,
  actor: AuthUserContext,
): Promise<{ buffer: Buffer; mimeType: string; fileName: string }> {
  const [row] = await db
    .select({
      evidence: borangEvidences,
      unitMaterializedPath: units.materializedPath,
    })
    .from(borangEvidences)
    .innerJoin(units, eq(borangEvidences.unitId, units.id))
    .where(eq(borangEvidences.uuid, uuid))
    .limit(1);

  if (!row) throw new NotFoundError('Bukti borang tidak ditemukan.');

  if (
    !hasGlobalBorangScope(actor) &&
    !isUnitInCommandScope(actor, row.evidence.unitId, row.unitMaterializedPath)
  ) {
    throw new ForbiddenError('Anda tidak memiliki izin mengakses bukti borang unit ini.');
  }

  if (!row.evidence.filePath) {
    throw new NotFoundError('Berkas bukti borang belum tersedia.');
  }

  const disk = (row.evidence.fileDisk === 'public' ? 'public' : 'private') as ManagedStorageDisk;
  const buffer = await readStorageFile(disk, row.evidence.filePath);
  const ext = (
    row.evidence.fileExtension ?? path.extname(row.evidence.filePath).replace(/^\./, '')
  ).toLowerCase();
  const mimeType =
    ext === 'pdf'
      ? 'application/pdf'
      : ext === 'docx'
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : 'application/octet-stream';

  return {
    buffer,
    mimeType,
    fileName: path.basename(row.evidence.filePath),
  };
}
