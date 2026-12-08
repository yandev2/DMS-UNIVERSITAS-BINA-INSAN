import crypto from 'node:crypto';
import { and, desc, eq, gt, gte, inArray, isNull, lt, lte, notInArray, sql } from 'drizzle-orm';
import { generateRandomString, hashPassword, verifyPassword } from 'better-auth/crypto';
import {
  accounts,
  permissions,
  roleHasPermissions,
  roles,
  sessions,
  units,
  userDelegations,
  userHasPermissions,
  userHasRoles,
  users,
} from '@dms/db/schema';
import type { RoleName } from '@dms/shared';
import { db } from '../db.js';
import type { AuthUserContext } from '../policy/access-policy.js';

export const SESSION_COOKIE_NAME = 'dms_session';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 hari (absolute TTL)
export const SESSION_IDLE_TIMEOUT_MS = 24 * 60 * 60 * 1000; // 24 jam (sliding idle timeout)
export const SESSION_ACTIVITY_TOUCH_INTERVAL_MS = 5 * 60 * 1000; // Throttle update DB setiap 5 menit
export const MAX_CONCURRENT_SESSIONS_PER_USER = 10;

/**
 * Meng-hash token sesi dengan SHA-256 sebelum disimpan/dicari di database (Pasal 28.4).
 * Cookie HttpOnly menyimpan raw token, sedangkan tabel `sessions` hanya menyimpan hash-nya
 * sehingga kebocoran read-only database tidak dapat langsung membajak sesi aktif.
 */
export function hashSessionToken(rawToken: string): string {
  const digest = crypto.createHash('sha256').update(rawToken).digest('hex');
  return `sha256:${digest}`;
}

export function isSessionIdleExpired(
  lastActiveAt: Date,
  now = new Date(),
  idleTimeoutMs = SESSION_IDLE_TIMEOUT_MS,
): boolean {
  return now.getTime() - lastActiveAt.getTime() > idleTimeoutMs;
}

export { hashPassword, verifyPassword };

let dummyPasswordHashPromise: Promise<string> | null = null;

function getDummyPasswordHash(): Promise<string> {
  if (!dummyPasswordHashPromise) {
    dummyPasswordHashPromise = hashPassword('dms-univbi-constant-time-dummy-password-guard');
  }
  return dummyPasswordHashPromise;
}

/**
 * Verifikasi kata sandi dengan waktu konstan (constant-time mitigation).
 * Jika storedHash kosong/null (mis. akun tidak ditemukan), tetap menjalankan scrypt
 * terhadap dummy hash agar penyerang tidak bisa membedakan akun valid vs tidak valid dari latency.
 */
export async function verifyPasswordConstantTime(
  storedHash: string | null | undefined,
  candidatePassword: string,
): Promise<boolean> {
  if (!storedHash) {
    const dummy = await getDummyPasswordHash();
    await verifyPassword({ hash: dummy, password: candidatePassword }).catch(() => false);
    return false;
  }
  return verifyPassword({ hash: storedHash, password: candidatePassword }).catch(() => false);
}

export async function createUserSession(
  userId: number,
  ipAddress: string | null,
  userAgent: string | null,
): Promise<{ token: string; expiresAt: Date }> {
  const id = generateRandomString(32);
  const token = generateRandomString(48);
  const hashedToken = hashSessionToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

  await db.insert(sessions).values({
    id,
    userId,
    token: hashedToken,
    expiresAt,
    ipAddress,
    userAgent,
  });

  // Bersihkan sesi kedaluwarsa & batasi jumlah sesi aktif per pengguna
  await db.delete(sessions).where(and(eq(sessions.userId, userId), lt(sessions.expiresAt, now)));

  const activeSessions = await db
    .select({ id: sessions.id })
    .from(sessions)
    .where(eq(sessions.userId, userId))
    .orderBy(desc(sessions.createdAt));

  if (activeSessions.length > MAX_CONCURRENT_SESSIONS_PER_USER) {
    const excessIds = activeSessions.slice(MAX_CONCURRENT_SESSIONS_PER_USER).map((s) => s.id);
    if (excessIds.length > 0) {
      await db.delete(sessions).where(inArray(sessions.id, excessIds));
    }
  }

  return { token, expiresAt };
}

export async function revokeUserSession(token: string): Promise<void> {
  await db.delete(sessions).where(inArray(sessions.token, [hashSessionToken(token), token]));
}

export async function revokeAllUserSessions(userId: number, exceptToken?: string): Promise<void> {
  if (exceptToken) {
    await db
      .delete(sessions)
      .where(
        and(
          eq(sessions.userId, userId),
          notInArray(sessions.token, [hashSessionToken(exceptToken), exceptToken]),
        ),
      );
    return;
  }
  await db.delete(sessions).where(eq(sessions.userId, userId));
}

export async function loadAuthUserBySessionToken(token: string): Promise<AuthUserContext | null> {
  const now = new Date();
  const hashedToken = hashSessionToken(token);
  const [row] = await db
    .select({
      sessionId: sessions.id,
      sessionUpdatedAt: sessions.updatedAt,
      userId: users.id,
      name: users.name,
      email: users.email,
      nidnNip: users.nidnNip,
      positionTitle: users.positionTitle,
      isActive: users.isActive,
      deletedAt: users.deletedAt,
      unitId: users.unitId,
      unitCode: units.code,
      unitName: units.name,
      unitMaterializedPath: units.materializedPath,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .leftJoin(units, eq(users.unitId, units.id))
    .where(and(eq(sessions.token, hashedToken), gt(sessions.expiresAt, now)))
    .limit(1);

  if (!row || !row.isActive || row.deletedAt !== null) {
    return null;
  }

  // Cek sliding idle timeout (24 jam tanpa aktivitas)
  if (isSessionIdleExpired(row.sessionUpdatedAt, now)) {
    void db
      .delete(sessions)
      .where(eq(sessions.id, row.sessionId))
      .catch(() => undefined);
    return null;
  }

  // Perbarui timestamp aktivitas sesi secara throttled (maksimal 1x per 5 menit)
  if (now.getTime() - row.sessionUpdatedAt.getTime() >= SESSION_ACTIVITY_TOUCH_INTERVAL_MS) {
    void db
      .update(sessions)
      .set({ updatedAt: now })
      .where(eq(sessions.id, row.sessionId))
      .catch(() => undefined);
  }

  return hydrateAuthContext({
    id: row.userId,
    name: row.name,
    email: row.email,
    nidnNip: row.nidnNip,
    positionTitle: row.positionTitle,
    unitId: row.unitId,
    unitCode: row.unitCode,
    unitName: row.unitName,
    unitMaterializedPath: row.unitMaterializedPath,
  });
}

export async function hydrateAuthContext(
  base: {
    id: number;
    name: string;
    email: string;
    nidnNip: string | null;
    positionTitle: string | null;
    unitId: number | null;
    unitCode: string | null;
    unitName: string | null;
    unitMaterializedPath: string | null;
  },
  options: { includeDelegations?: boolean } = { includeDelegations: true },
): Promise<AuthUserContext> {
  const [userRoleRows, directPermRows, headedUnitRows] = await Promise.all([
    db
      .select({
        roleId: roles.id,
        roleName: roles.name,
      })
      .from(userHasRoles)
      .innerJoin(roles, eq(userHasRoles.roleId, roles.id))
      .where(eq(userHasRoles.userId, base.id)),
    db
      .select({ name: permissions.name })
      .from(userHasPermissions)
      .innerJoin(permissions, eq(userHasPermissions.permissionId, permissions.id))
      .where(eq(userHasPermissions.userId, base.id)),
    db
      .select({ id: units.id })
      .from(units)
      .where(and(eq(units.headUserId, base.id), eq(units.isActive, true), isNull(units.deletedAt)))
      .limit(1),
  ]);

  const roleIds = userRoleRows.map((r) => r.roleId);
  const roleNames = userRoleRows.map((r) => r.roleName as RoleName);

  const permSet = new Set<string>();

  if (roleIds.length > 0) {
    const rolePermRows = await db
      .select({ name: permissions.name })
      .from(roleHasPermissions)
      .innerJoin(permissions, eq(roleHasPermissions.permissionId, permissions.id))
      .where(inArray(roleHasPermissions.roleId, roleIds));

    for (const p of rolePermRows) {
      permSet.add(p.name);
    }
  }

  for (const p of directPermRows) {
    permSet.add(p.name);
  }

  let delegatedContexts: AuthUserContext[] | undefined;
  if (options.includeDelegations !== false) {
    const now = new Date();
    const activeDelegations = await db
      .select({
        delegatorUserId: userDelegations.delegatorUserId,
        delegationUnitId: userDelegations.unitId,
        delegatorName: users.name,
        delegatorEmail: users.email,
        delegatorNidnNip: users.nidnNip,
        delegatorPositionTitle: users.positionTitle,
        delegatorUnitId: users.unitId,
        delegatorUnitCode: units.code,
        delegatorUnitName: units.name,
        delegatorUnitPath: units.materializedPath,
      })
      .from(userDelegations)
      .innerJoin(users, eq(userDelegations.delegatorUserId, users.id))
      .leftJoin(units, eq(users.unitId, units.id))
      .where(
        and(
          eq(userDelegations.delegateUserId, base.id),
          eq(userDelegations.isActive, true),
          lte(userDelegations.validFrom, now),
          gte(userDelegations.validUntil, now),
          eq(users.isActive, true),
          isNull(users.deletedAt),
        ),
      );

    if (activeDelegations.length > 0) {
      delegatedContexts = await Promise.all(
        activeDelegations.map((del) =>
          hydrateAuthContext(
            {
              id: del.delegatorUserId,
              name: del.delegatorName,
              email: del.delegatorEmail,
              nidnNip: del.delegatorNidnNip,
              positionTitle: del.delegatorPositionTitle,
              unitId: del.delegationUnitId ?? del.delegatorUnitId,
              unitCode: del.delegatorUnitCode,
              unitName: del.delegatorUnitName,
              unitMaterializedPath: del.delegatorUnitPath,
            },
            { includeDelegations: false },
          ),
        ),
      );
    }
  }

  return {
    ...base,
    isUnitHead: headedUnitRows.length > 0,
    roles: roleNames,
    permissions: permSet,
    ...(delegatedContexts ? { delegatedContexts } : {}),
  };
}

export async function findCredentialAccount(userId: number) {
  const [acc] = await db
    .select()
    .from(accounts)
    .where(and(eq(accounts.userId, userId), eq(accounts.providerId, 'credential')))
    .limit(1);
  return acc ?? null;
}

export async function upsertCredentialPassword(
  userId: number,
  plainPassword: string,
): Promise<void> {
  const passwordHash = await hashPassword(plainPassword);
  const existing = await findCredentialAccount(userId);
  if (existing) {
    await db
      .update(accounts)
      .set({ password: passwordHash, updatedAt: new Date() })
      .where(eq(accounts.id, existing.id));
    return;
  }

  await db.insert(accounts).values({
    id: generateRandomString(32),
    userId,
    accountId: String(userId),
    providerId: 'credential',
    password: passwordHash,
  });
}

export async function findActiveUserByIdentifier(identifier: string) {
  const trimmed = identifier.trim();
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
  const condition = isEmail
    ? eq(users.email, trimmed.toLowerCase())
    : sql`LOWER(${users.nidnNip}) = LOWER(${trimmed})`;

  const [user] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      nidnNip: users.nidnNip,
      positionTitle: users.positionTitle,
      phone: users.phone,
      avatarUrl: users.avatarUrl,
      isActive: users.isActive,
      deletedAt: users.deletedAt,
      unitId: users.unitId,
      unitCode: units.code,
      unitName: units.name,
      unitMaterializedPath: units.materializedPath,
    })
    .from(users)
    .leftJoin(units, eq(users.unitId, units.id))
    .where(and(condition, isNull(users.deletedAt)))
    .limit(1);

  return user ?? null;
}
