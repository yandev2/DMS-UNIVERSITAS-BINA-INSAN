import { asc, count, eq } from 'drizzle-orm';
import { permissions, roleHasPermissions, roles, userHasRoles } from '@dms/db/schema';
import { ACTIVE_PERMISSION_SET, type CreateRoleInput, type UpdateRoleInput } from '@dms/shared';
import { recordAuditLog } from '../../core/audit/audit-logger.js';
import type { ClientMeta } from '../../core/auth/middleware.js';
import { db } from '../../core/db.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../core/errors/app-error.js';
import type { AuthUserContext } from '../../core/policy/access-policy.js';

export async function listRolesAndPermissions() {
  const [roleRows, permRows, pivotRows, userCounts] = await Promise.all([
    db.select().from(roles).orderBy(asc(roles.id)),
    db.select().from(permissions).orderBy(asc(permissions.group), asc(permissions.name)),
    db.select().from(roleHasPermissions),
    db
      .select({ roleId: userHasRoles.roleId, total: count() })
      .from(userHasRoles)
      .groupBy(userHasRoles.roleId),
  ]);

  const activePermRows = permRows.filter((p) => ACTIVE_PERMISSION_SET.has(p.name));
  const activePermIdSet = new Set(activePermRows.map((p) => p.id));

  const permsByRole = new Map<number, number[]>();
  for (const row of pivotRows) {
    if (!activePermIdSet.has(row.permissionId)) continue;
    const list = permsByRole.get(row.roleId) ?? [];
    list.push(row.permissionId);
    permsByRole.set(row.roleId, list);
  }

  const usersCountByRole = new Map<number, number>();
  for (const row of userCounts) {
    usersCountByRole.set(row.roleId, row.total);
  }

  return {
    roles: roleRows.map((r) => ({
      ...r,
      permissionIds: permsByRole.get(r.id) ?? [],
      usersCount: usersCountByRole.get(r.id) ?? 0,
    })),
    permissions: activePermRows,
  };
}

export async function createRole(input: CreateRoleInput, actor: AuthUserContext, meta: ClientMeta) {
  const [dup] = await db
    .select({ id: roles.id })
    .from(roles)
    .where(eq(roles.name, input.name))
    .limit(1);
  if (dup) {
    throw new ConflictError(`Role '${input.name}' sudah ada.`);
  }

  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(roles)
      .values({
        name: input.name,
        displayName: input.displayName,
        description: input.description ?? null,
        isSystem: false,
      })
      .returning();

    if (!created) throw new BadRequestError('Gagal membuat role.');

    const uniquePermIds = Array.from(new Set(input.permissionIds));
    if (uniquePermIds.length > 0) {
      await tx.insert(roleHasPermissions).values(
        uniquePermIds.map((permissionId) => ({
          roleId: created.id,
          permissionId,
        })),
      );
    }

    await recordAuditLog({
      logName: 'rbac_audit',
      event: 'role_created',
      description: `${actor.name} membuat role baru '${created.name}'`,
      subjectType: 'Role',
      subjectId: created.id,
      newValues: { ...created, permissionCount: uniquePermIds.length },
      context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
      executor: tx,
    });

    return created;
  });
}

export async function updateRole(
  id: number,
  input: UpdateRoleInput,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  const [existing] = await db.select().from(roles).where(eq(roles.id, id)).limit(1);
  if (!existing) {
    throw new NotFoundError('Role tidak ditemukan.');
  }
  if (existing.name === 'super_admin' && input.permissionIds !== undefined) {
    throw new BadRequestError('Izin role super_admin tidak dapat diubah atau dicabut.');
  }

  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(roles)
      .set({
        ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        updatedAt: new Date(),
      })
      .where(eq(roles.id, id))
      .returning();

    if (input.permissionIds !== undefined) {
      await tx.delete(roleHasPermissions).where(eq(roleHasPermissions.roleId, id));
      const uniquePermIds = Array.from(new Set(input.permissionIds));
      if (uniquePermIds.length > 0) {
        await tx.insert(roleHasPermissions).values(
          uniquePermIds.map((permissionId) => ({
            roleId: id,
            permissionId,
          })),
        );
      }
    }

    await recordAuditLog({
      logName: 'rbac_audit',
      event: 'role_updated',
      description: `${actor.name} memperbarui konfigurasi role '${existing.name}'`,
      subjectType: 'Role',
      subjectId: id,
      oldValues: { displayName: existing.displayName, description: existing.description },
      newValues: {
        displayName: updated?.displayName,
        description: updated?.description,
        permissionIds: input.permissionIds,
      },
      context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
      executor: tx,
    });

    return updated;
  });
}

export async function deleteRole(
  id: number,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<void> {
  const [existing] = await db.select().from(roles).where(eq(roles.id, id)).limit(1);
  if (!existing) {
    throw new NotFoundError('Role tidak ditemukan.');
  }
  if (existing.name === 'super_admin' || existing.isSystem) {
    throw new ConflictError(`Role sistem '${existing.name}' tidak dapat dihapus.`);
  }

  const [assignedCount] = await db
    .select({ total: count() })
    .from(userHasRoles)
    .where(eq(userHasRoles.roleId, id));
  if ((assignedCount?.total ?? 0) > 0) {
    throw new ConflictError('Role tidak dapat dihapus karena masih digunakan oleh pegawai aktif.');
  }

  await db.delete(roles).where(eq(roles.id, id));

  await recordAuditLog({
    logName: 'rbac_audit',
    event: 'role_deleted',
    description: `${actor.name} menghapus role '${existing.name}'`,
    subjectType: 'Role',
    subjectId: id,
    oldValues: existing as unknown as Record<string, unknown>,
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });
}
