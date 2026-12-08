import { and, asc, count, desc, eq, ilike, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { roles, sessions, units, userDelegations, userHasRoles, users } from '@dms/db/schema';
import type {
  CreateUserDelegationInput,
  CreateUserInput,
  PaginationQuery,
  UpdateUserInput,
} from '@dms/shared';
import { recordAuditLog } from '../../core/audit/audit-logger.js';
import type { ClientMeta } from '../../core/auth/middleware.js';
import { revokeAllUserSessions, upsertCredentialPassword } from '../../core/auth/session.js';
import { db } from '../../core/db.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../core/errors/app-error.js';
import type { AuthUserContext } from '../../core/policy/access-policy.js';

export async function listUsers(
  params: PaginationQuery & { unitId?: number; roleId?: number; isActive?: boolean },
) {
  const conditions = [isNull(users.deletedAt)];

  if (params.q) {
    const pattern = `%${params.q}%`;
    const searchCond = or(
      ilike(users.name, pattern),
      ilike(users.email, pattern),
      ilike(users.nidnNip, pattern),
      ilike(users.positionTitle, pattern),
    );
    if (searchCond) conditions.push(searchCond);
  }
  if (params.unitId !== undefined) {
    conditions.push(eq(users.unitId, params.unitId));
  }
  if (params.roleId !== undefined) {
    conditions.push(
      sql`EXISTS (SELECT 1 FROM user_has_roles uhr WHERE uhr.user_id = ${users.id} AND uhr.role_id = ${params.roleId})`,
    );
  }
  if (params.isActive !== undefined) {
    conditions.push(eq(users.isActive, params.isActive));
  }

  const whereClause = and(...conditions);
  const offset = (params.page - 1) * params.limit;

  const [totalRow] = await db.select({ total: count() }).from(users).where(whereClause);
  const total = totalRow?.total ?? 0;

  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      nidnNip: users.nidnNip,
      positionTitle: users.positionTitle,
      phone: users.phone,
      unitId: users.unitId,
      unitCode: units.code,
      unitName: units.name,
      isActive: users.isActive,
      lastLoginAt: users.lastLoginAt,
      createdAt: users.createdAt,
    })
    .from(users)
    .leftJoin(units, eq(users.unitId, units.id))
    .where(whereClause)
    .orderBy(asc(users.name))
    .limit(params.limit)
    .offset(offset);

  const userIds = rows.map((r) => r.id);
  const roleMap = new Map<number, Array<{ id: number; name: string; displayName: string }>>();

  if (userIds.length > 0) {
    const roleRows = await db
      .select({
        userId: userHasRoles.userId,
        roleId: roles.id,
        roleName: roles.name,
        displayName: roles.displayName,
      })
      .from(userHasRoles)
      .innerJoin(roles, eq(userHasRoles.roleId, roles.id))
      .where(inArray(userHasRoles.userId, userIds));

    for (const r of roleRows) {
      const list = roleMap.get(r.userId) ?? [];
      list.push({ id: r.roleId, name: r.roleName, displayName: r.displayName });
      roleMap.set(r.userId, list);
    }
  }

  return {
    items: rows.map((row) => ({
      ...row,
      roles: roleMap.get(row.id) ?? [],
    })),
    meta: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / params.limit)),
    },
  };
}

export async function createUser(input: CreateUserInput, actor: AuthUserContext, meta: ClientMeta) {
  const normalizedEmail = input.email.toLowerCase();

  const [dupEmail] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);
  if (dupEmail) {
    throw new ConflictError(`Email '${normalizedEmail}' sudah terdaftar.`);
  }

  if (input.nidnNip) {
    const [dupNip] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.nidnNip, input.nidnNip))
      .limit(1);
    if (dupNip) {
      throw new ConflictError(`NIDN/NIP '${input.nidnNip}' sudah terdaftar.`);
    }
  }

  const created = await db.transaction(async (tx) => {
    const [userRow] = await tx
      .insert(users)
      .values({
        name: input.name,
        email: normalizedEmail,
        nidnNip: input.nidnNip ?? null,
        positionTitle: input.positionTitle ?? null,
        phone: input.phone ?? null,
        unitId: input.unitId ?? null,
        emailVerified: true,
        emailVerifiedAt: new Date(),
        isActive: input.isActive,
      })
      .returning();

    if (!userRow) {
      throw new BadRequestError('Gagal membuat akun pegawai.');
    }

    const uniqueRoleIds = Array.from(new Set(input.roleIds));
    await tx.insert(userHasRoles).values(
      uniqueRoleIds.map((roleId) => ({
        userId: userRow.id,
        roleId,
      })),
    );

    await recordAuditLog({
      logName: 'user_audit',
      event: 'user_created',
      description: `${actor.name} membuat akun pegawai '${userRow.name}' (${userRow.email})`,
      subjectType: 'User',
      subjectId: userRow.id,
      newValues: {
        name: userRow.name,
        email: userRow.email,
        unitId: userRow.unitId,
        roleIds: uniqueRoleIds,
      },
      context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
      executor: tx,
    });

    return userRow;
  });

  await upsertCredentialPassword(created.id, input.password);
  return created;
}

export async function updateUser(
  id: number,
  input: UpdateUserInput,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  const [existing] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, id), isNull(users.deletedAt)))
    .limit(1);

  if (!existing) {
    throw new NotFoundError('Pegawai tidak ditemukan.');
  }

  if (input.email) {
    const normalizedEmail = input.email.toLowerCase();
    const [dupEmail] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.email, normalizedEmail), ne(users.id, id)))
      .limit(1);
    if (dupEmail) {
      throw new ConflictError(`Email '${normalizedEmail}' sudah digunakan pegawai lain.`);
    }
  }

  if (input.nidnNip) {
    const [dupNip] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.nidnNip, input.nidnNip), ne(users.id, id)))
      .limit(1);
    if (dupNip) {
      throw new ConflictError(`NIDN/NIP '${input.nidnNip}' sudah digunakan pegawai lain.`);
    }
  }

  const updated = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(users)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.email !== undefined ? { email: input.email.toLowerCase() } : {}),
        ...(input.nidnNip !== undefined ? { nidnNip: input.nidnNip } : {}),
        ...(input.positionTitle !== undefined ? { positionTitle: input.positionTitle } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.unitId !== undefined ? { unitId: input.unitId } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, id))
      .returning();

    if (input.roleIds !== undefined) {
      await tx.delete(userHasRoles).where(eq(userHasRoles.userId, id));
      const uniqueRoleIds = Array.from(new Set(input.roleIds));
      if (uniqueRoleIds.length > 0) {
        await tx.insert(userHasRoles).values(
          uniqueRoleIds.map((roleId) => ({
            userId: id,
            roleId,
          })),
        );
      }
    }

    if (input.isActive === false) {
      await tx.delete(sessions).where(eq(sessions.userId, id));
    }

    await recordAuditLog({
      logName: 'user_audit',
      event: 'user_updated',
      description: `${actor.name} memperbarui akun pegawai '${row?.name ?? existing.name}'`,
      subjectType: 'User',
      subjectId: id,
      oldValues: {
        name: existing.name,
        email: existing.email,
        unitId: existing.unitId,
        isActive: existing.isActive,
      },
      newValues: {
        name: row?.name,
        email: row?.email,
        unitId: row?.unitId,
        isActive: row?.isActive,
      },
      context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
      executor: tx,
    });

    return row;
  });

  if (input.password) {
    await upsertCredentialPassword(id, input.password);
    // Cabut seluruh sesi aktif pengguna ketika administrator mereset kata sandinya
    await revokeAllUserSessions(id);
  }

  return updated;
}

export async function deleteUser(
  id: number,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<void> {
  if (id === actor.id) {
    throw new BadRequestError('Anda tidak dapat menghapus akun Anda sendiri.');
  }

  const [existing] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, id), isNull(users.deletedAt)))
    .limit(1);

  if (!existing) {
    throw new NotFoundError('Pegawai tidak ditemukan.');
  }

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ deletedAt: new Date(), isActive: false, updatedAt: new Date() })
      .where(eq(users.id, id));
    await tx.delete(sessions).where(eq(sessions.userId, id));

    await recordAuditLog({
      logName: 'user_audit',
      event: 'user_deleted',
      description: `${actor.name} menonaktifkan & menghapus akun '${existing.name}'`,
      subjectType: 'User',
      subjectId: id,
      context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
      executor: tx,
    });
  });
}

// ======================== DELEGASI PLT / PLH ========================
export async function listUserDelegations() {
  const rows = await db
    .select({
      id: userDelegations.id,
      delegatorUserId: userDelegations.delegatorUserId,
      delegateUserId: userDelegations.delegateUserId,
      unitId: userDelegations.unitId,
      unitName: units.name,
      delegationType: userDelegations.delegationType,
      reason: userDelegations.reason,
      validFrom: userDelegations.validFrom,
      validUntil: userDelegations.validUntil,
      isActive: userDelegations.isActive,
      createdAt: userDelegations.createdAt,
    })
    .from(userDelegations)
    .leftJoin(units, eq(userDelegations.unitId, units.id))
    .orderBy(desc(userDelegations.createdAt))
    .limit(100);

  const userIds = Array.from(new Set(rows.flatMap((r) => [r.delegatorUserId, r.delegateUserId])));
  const userList =
    userIds.length > 0
      ? await db
          .select({ id: users.id, name: users.name, positionTitle: users.positionTitle })
          .from(users)
          .where(inArray(users.id, userIds))
      : [];
  const userMap = new Map(userList.map((u) => [u.id, u]));

  return rows.map((r) => ({
    ...r,
    delegatorName: userMap.get(r.delegatorUserId)?.name ?? '-',
    delegateName: userMap.get(r.delegateUserId)?.name ?? '-',
  }));
}

export async function createUserDelegation(
  input: CreateUserDelegationInput,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  const [created] = await db
    .insert(userDelegations)
    .values({
      delegatorUserId: input.delegatorUserId,
      delegateUserId: input.delegateUserId,
      unitId: input.unitId ?? null,
      delegationType: input.delegationType,
      reason: input.reason ?? null,
      validFrom: new Date(input.validFrom),
      validUntil: new Date(input.validUntil),
      isActive: true,
      createdBy: actor.id,
    })
    .returning();

  await recordAuditLog({
    logName: 'user_audit',
    event: 'user_delegation_created',
    description: `${actor.name} membuat delegasi ${input.delegationType.toUpperCase()}`,
    subjectType: 'UserDelegation',
    subjectId: created?.id ?? null,
    newValues: input as unknown as Record<string, unknown>,
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  return created;
}

export async function revokeUserDelegation(
  delegationId: number,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  await db
    .update(userDelegations)
    .set({ isActive: false, updatedAt: new Date() })
    .where(eq(userDelegations.id, delegationId));

  await recordAuditLog({
    logName: 'user_audit',
    event: 'user_delegation_revoked',
    description: `${actor.name} menonaktifkan delegasi Plt./Plh. #${delegationId}`,
    subjectType: 'UserDelegation',
    subjectId: delegationId,
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });
}
