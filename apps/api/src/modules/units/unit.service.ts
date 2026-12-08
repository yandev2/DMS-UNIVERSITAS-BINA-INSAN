import { and, asc, count, eq, ilike, isNull, like, ne, or } from 'drizzle-orm';
import { documents, incomingLetters, outgoingLetters, posts, units, users } from '@dms/db/schema';
import type {
  CreateUnitInput,
  PaginationQuery,
  TransferUnitHeadInput,
  UpdateUnitInput,
} from '@dms/shared';
import { recordAuditLog } from '../../core/audit/audit-logger.js';
import type { ClientMeta } from '../../core/auth/middleware.js';
import { db } from '../../core/db.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../core/errors/app-error.js';
import type { AuthUserContext } from '../../core/policy/access-policy.js';

export async function listUnits(params: PaginationQuery & { all?: boolean; type?: string }) {
  const conditions = [isNull(units.deletedAt)];

  if (params.q) {
    const pattern = `%${params.q}%`;
    const searchCond = or(ilike(units.name, pattern), ilike(units.code, pattern));
    if (searchCond) conditions.push(searchCond);
  }
  if (params.type) {
    conditions.push(eq(units.type, params.type));
  }

  const whereClause = and(...conditions);

  if (params.all) {
    const items = await db
      .select()
      .from(units)
      .where(whereClause)
      .orderBy(asc(units.materializedPath), asc(units.name));
    return {
      items,
      meta: {
        page: 1,
        limit: items.length || 1,
        total: items.length,
        totalPages: 1,
      },
    };
  }

  const offset = (params.page - 1) * params.limit;
  const [totalRow] = await db.select({ total: count() }).from(units).where(whereClause);
  const total = totalRow?.total ?? 0;

  const items = await db
    .select()
    .from(units)
    .where(whereClause)
    .orderBy(asc(units.materializedPath), asc(units.name))
    .limit(params.limit)
    .offset(offset);

  return {
    items,
    meta: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / params.limit)),
    },
  };
}

export async function getUnitById(id: number) {
  const [row] = await db
    .select()
    .from(units)
    .where(and(eq(units.id, id), isNull(units.deletedAt)))
    .limit(1);

  if (!row) {
    throw new NotFoundError('Unit tidak ditemukan.');
  }
  return row;
}

export async function createUnit(input: CreateUnitInput, actor: AuthUserContext, meta: ClientMeta) {
  const [existingCode] = await db
    .select({ id: units.id })
    .from(units)
    .where(eq(units.code, input.code))
    .limit(1);

  if (existingCode) {
    throw new ConflictError(`Kode unit '${input.code}' sudah digunakan.`);
  }

  let materializedPath = input.code;
  if (input.parentId) {
    const parent = await getUnitById(input.parentId);
    materializedPath = `${parent.materializedPath}.${input.code}`;
  }

  const [created] = await db
    .insert(units)
    .values({
      name: input.name,
      code: input.code,
      type: input.type,
      degreeLevel: input.degreeLevel ?? null,
      parentId: input.parentId ?? null,
      materializedPath,
      primaryDomain: input.primaryDomain ?? null,
      headUserId: input.headUserId ?? null,
      accreditationGrade: input.accreditationGrade ?? null,
      accreditationBody: input.accreditationBody ?? null,
      accreditationInstrument: input.accreditationInstrument ?? null,
      accreditationSkNumber: input.accreditationSkNumber ?? null,
      accreditationExpiredDate: input.accreditationExpiredDate ?? null,
      isAssessorAccessActive: input.isAssessorAccessActive ?? false,
      description: input.description ?? null,
      isActive: input.isActive,
    })
    .returning();

  await recordAuditLog({
    logName: 'master_audit',
    event: 'unit_created',
    description: `${actor.name} membuat unit baru '${input.name}' (${input.code})`,
    subjectType: 'Unit',
    subjectId: created?.id ?? null,
    newValues: created as unknown as Record<string, unknown>,
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  return created;
}

export async function updateUnit(
  id: number,
  input: UpdateUnitInput,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  const existing = await getUnitById(id);

  if (input.code && input.code !== existing.code) {
    const [duplicate] = await db
      .select({ id: units.id })
      .from(units)
      .where(and(eq(units.code, input.code), ne(units.id, id)))
      .limit(1);
    if (duplicate) {
      throw new ConflictError(`Kode unit '${input.code}' sudah digunakan.`);
    }
  }

  const nextCode = input.code ?? existing.code;
  const nextParentId = input.parentId !== undefined ? input.parentId : existing.parentId;
  let nextPath = nextCode;

  if (nextParentId !== null) {
    if (nextParentId === id) {
      throw new BadRequestError('Unit tidak boleh menjadi induk dari dirinya sendiri.');
    }
    const parent = await getUnitById(nextParentId);
    if (
      parent.materializedPath === existing.materializedPath ||
      parent.materializedPath.startsWith(`${existing.materializedPath}.`)
    ) {
      throw new BadRequestError('Induk unit tidak boleh berasal dari sub-unit turunannya sendiri.');
    }
    nextPath = `${parent.materializedPath}.${nextCode}`;
  }

  const updated = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(units)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.code !== undefined ? { code: input.code } : {}),
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.degreeLevel !== undefined ? { degreeLevel: input.degreeLevel } : {}),
        ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
        ...(input.primaryDomain !== undefined ? { primaryDomain: input.primaryDomain } : {}),
        ...(input.headUserId !== undefined ? { headUserId: input.headUserId } : {}),
        ...(input.accreditationGrade !== undefined
          ? { accreditationGrade: input.accreditationGrade }
          : {}),
        ...(input.accreditationBody !== undefined
          ? { accreditationBody: input.accreditationBody }
          : {}),
        ...(input.accreditationInstrument !== undefined
          ? { accreditationInstrument: input.accreditationInstrument }
          : {}),
        ...(input.accreditationSkNumber !== undefined
          ? { accreditationSkNumber: input.accreditationSkNumber }
          : {}),
        ...(input.accreditationExpiredDate !== undefined
          ? { accreditationExpiredDate: input.accreditationExpiredDate }
          : {}),
        ...(input.isAssessorAccessActive !== undefined
          ? { isAssessorAccessActive: input.isAssessorAccessActive }
          : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        materializedPath: nextPath,
        updatedAt: new Date(),
      })
      .where(eq(units.id, id))
      .returning();

    // Cascade materialized_path ke seluruh subtree turunan jika kode atau parent berubah
    if (nextPath !== existing.materializedPath) {
      const descendants = await tx
        .select({ id: units.id, materializedPath: units.materializedPath })
        .from(units)
        .where(like(units.materializedPath, `${existing.materializedPath}.%`));

      for (const desc of descendants) {
        const suffix = desc.materializedPath.slice(existing.materializedPath.length);
        await tx
          .update(units)
          .set({ materializedPath: `${nextPath}${suffix}`, updatedAt: new Date() })
          .where(eq(units.id, desc.id));
      }
    }

    await recordAuditLog({
      logName: 'master_audit',
      event: 'unit_updated',
      description: `${actor.name} memperbarui unit '${row?.name ?? existing.name}'`,
      subjectType: 'Unit',
      subjectId: id,
      oldValues: existing as unknown as Record<string, unknown>,
      newValues: row as unknown as Record<string, unknown>,
      context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
      executor: tx,
    });

    return row;
  });

  return updated;
}

/**
 * DeletionGuard untuk Unit: menolak hapus jika masih memiliki sub-unit, pegawai,
 * dokumen, surat masuk/keluar, atau berita aktif.
 */
export async function deleteUnit(
  id: number,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<void> {
  const existing = await getUnitById(id);

  const [childCount] = await db
    .select({ total: count() })
    .from(units)
    .where(and(eq(units.parentId, id), isNull(units.deletedAt)));
  if ((childCount?.total ?? 0) > 0) {
    throw new ConflictError('Unit tidak dapat dihapus karena masih memiliki sub-unit aktif.');
  }

  const [userCount] = await db
    .select({ total: count() })
    .from(users)
    .where(and(eq(users.unitId, id), isNull(users.deletedAt)));
  if ((userCount?.total ?? 0) > 0) {
    throw new ConflictError('Unit tidak dapat dihapus karena masih memiliki pegawai terdaftar.');
  }

  const [docCount] = await db
    .select({ total: count() })
    .from(documents)
    .where(eq(documents.unitId, id));
  if ((docCount?.total ?? 0) > 0) {
    throw new ConflictError(
      'Unit tidak dapat dihapus karena masih terhubung dengan arsip dokumen.',
    );
  }

  const [inCount] = await db
    .select({ total: count() })
    .from(incomingLetters)
    .where(eq(incomingLetters.unitId, id));
  const [outCount] = await db
    .select({ total: count() })
    .from(outgoingLetters)
    .where(eq(outgoingLetters.unitId, id));
  if ((inCount?.total ?? 0) + (outCount?.total ?? 0) > 0) {
    throw new ConflictError('Unit tidak dapat dihapus karena masih memiliki arsip persuratan.');
  }

  const [postCount] = await db.select({ total: count() }).from(posts).where(eq(posts.unitId, id));
  if ((postCount?.total ?? 0) > 0) {
    throw new ConflictError('Unit tidak dapat dihapus karena masih memiliki artikel berita.');
  }

  await db
    .update(units)
    .set({ deletedAt: new Date(), isActive: false, updatedAt: new Date() })
    .where(eq(units.id, id));

  await recordAuditLog({
    logName: 'master_audit',
    event: 'unit_deleted',
    description: `${actor.name} menghapus unit '${existing.name}' (${existing.code})`,
    subjectType: 'Unit',
    subjectId: id,
    oldValues: existing as unknown as Record<string, unknown>,
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });
}

/**
 * Serah Terima / Mutasi Pejabat Unit secara bersih:
 * Mengalihkan `units.head_user_id` & penugasan `unit_id` pejabat baru secara atomik.
 */
export async function transferUnitHead(
  unitId: number,
  input: TransferUnitHeadInput,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  const unit = await getUnitById(unitId);
  const [newHead] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, input.newHeadUserId), isNull(users.deletedAt)))
    .limit(1);

  if (!newHead) {
    throw new NotFoundError('Pejabat baru tidak ditemukan.');
  }

  const previousHeadId = unit.headUserId;

  const updated = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(units)
      .set({ headUserId: input.newHeadUserId, updatedAt: new Date() })
      .where(eq(units.id, unitId))
      .returning();

    await tx
      .update(users)
      .set({
        unitId,
        ...(input.newPositionTitle !== undefined ? { positionTitle: input.newPositionTitle } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, input.newHeadUserId));

    await recordAuditLog({
      logName: 'master_audit',
      event: 'unit_head_transferred',
      description: `${actor.name} melakukan serah terima jabatan unit '${unit.name}' kepada '${newHead.name}'`,
      subjectType: 'Unit',
      subjectId: unitId,
      oldValues: { headUserId: previousHeadId },
      newValues: { headUserId: input.newHeadUserId },
      context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
      executor: tx,
    });

    return row;
  });

  return updated;
}
