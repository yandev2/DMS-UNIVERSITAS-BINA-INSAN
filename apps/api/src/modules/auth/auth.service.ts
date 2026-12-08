import { and, asc, eq, ne } from 'drizzle-orm';
import { userShortcuts, users } from '@dms/db/schema';
import {
  MAX_USER_SHORTCUTS,
  type ChangePasswordInput,
  type CreateShortcutInput,
  type LoginInput,
  type ReorderShortcutsInput,
  type UpdateProfileInput,
  type UpdateShortcutInput,
} from '@dms/shared';
import { recordAuditLog } from '../../core/audit/audit-logger.js';
import type { ClientMeta } from '../../core/auth/middleware.js';
import {
  createUserSession,
  findActiveUserByIdentifier,
  findCredentialAccount,
  hydrateAuthContext,
  revokeAllUserSessions,
  revokeUserSession,
  upsertCredentialPassword,
  verifyPasswordConstantTime,
} from '../../core/auth/session.js';
import { db } from '../../core/db.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  TooManyRequestsError,
  UnauthorizedError,
} from '../../core/errors/app-error.js';
import type { AuthUserContext } from '../../core/policy/access-policy.js';
import {
  assertLoginNotLocked,
  clearFailedLoginAttempts,
  formatIndonesianDuration,
  recordFailedLoginAttempt,
} from '../../core/security/rate-limiter.js';

export function serializeAuthUser(user: AuthUserContext) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    nidnNip: user.nidnNip,
    positionTitle: user.positionTitle,
    unit: user.unitId
      ? {
          id: user.unitId,
          code: user.unitCode,
          name: user.unitName,
          materializedPath: user.unitMaterializedPath,
        }
      : null,
    roles: user.roles,
    permissions: Array.from(user.permissions),
  };
}

export async function loginWithDualIdentifier(input: LoginInput, meta: ClientMeta) {
  const normalizedIdentifier = input.identifier.trim();

  // Layer 3: Blokir lebih awal jika identifier / pasangan IP+identifier sedang di-lockout
  await assertLoginNotLocked(normalizedIdentifier, meta);

  const userRow = await findActiveUserByIdentifier(normalizedIdentifier);
  if (!userRow) {
    // Tetap jalankan verifikasi scrypt dummy untuk mencegah timing side-channel
    await verifyPasswordConstantTime(null, input.password);

    const attempt = await recordFailedLoginAttempt(normalizedIdentifier, meta);
    await recordAuditLog({
      logName: 'auth_audit',
      event: 'login_failed',
      description: `Gagal masuk: akun '${normalizedIdentifier}' tidak ditemukan`,
      properties: {
        identifier: normalizedIdentifier,
        reason: 'user_not_found',
        locked: attempt.locked,
      },
      context: { ipAddress: meta.ipAddress, userAgent: meta.userAgent },
    });

    if (attempt.locked) {
      throw new TooManyRequestsError(
        `Terlalu banyak percobaan masuk yang gagal. Akses dikunci sementara selama ${formatIndonesianDuration(attempt.retryAfterSeconds)}.`,
        attempt.retryAfterSeconds,
        { retryAfterSeconds: attempt.retryAfterSeconds, scope: 'auth:login:lockout' },
      );
    }

    throw new UnauthorizedError('Email / NIDN-NIP atau kata sandi salah.');
  }

  // Cegah bypass lockout dengan berganti antara email <-> NIDN/NIP pada akun yang sama
  if (normalizedIdentifier.toLowerCase() !== userRow.email.toLowerCase()) {
    await assertLoginNotLocked(userRow.email, meta);
  }

  const account = await findCredentialAccount(userRow.id);
  const valid = await verifyPasswordConstantTime(account?.password, input.password);

  if (!valid) {
    // Catat kegagalan untuk identifier input maupun email/NIDN kanonik agar tidak bisa dibypass dengan berganti email <-> NIDN
    const attempt = await recordFailedLoginAttempt(userRow.email, meta);
    if (normalizedIdentifier.toLowerCase() !== userRow.email.toLowerCase()) {
      await recordFailedLoginAttempt(normalizedIdentifier, meta);
    }

    await recordAuditLog({
      logName: 'auth_audit',
      event: 'login_failed',
      description: `Gagal masuk: kata sandi salah untuk '${userRow.email}'`,
      subjectType: 'User',
      subjectId: userRow.id,
      properties: {
        reason: 'invalid_password',
        locked: attempt.locked,
      },
      context: { causerId: userRow.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
    });

    if (attempt.locked) {
      throw new TooManyRequestsError(
        `Terlalu banyak percobaan masuk yang gagal. Akun dikunci sementara selama ${formatIndonesianDuration(attempt.retryAfterSeconds)}.`,
        attempt.retryAfterSeconds,
        { retryAfterSeconds: attempt.retryAfterSeconds, scope: 'auth:login:lockout' },
      );
    }

    throw new UnauthorizedError('Email / NIDN-NIP atau kata sandi salah.');
  }

  // Periksa status aktif SETELAH kata sandi valid agar tidak terjadi account enumeration
  if (!userRow.isActive) {
    await recordAuditLog({
      logName: 'auth_audit',
      event: 'login_failed',
      description: `Gagal masuk: akun '${userRow.email}' berstatus nonaktif`,
      subjectType: 'User',
      subjectId: userRow.id,
      properties: { reason: 'account_inactive' },
      context: { causerId: userRow.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
    });
    throw new ForbiddenError('Akun Anda sedang dinonaktifkan. Hubungi Administrator.');
  }

  // Bersihkan seluruh counter kegagalan saat login berhasil
  await Promise.all([
    clearFailedLoginAttempts(userRow.email, meta.ipAddress),
    clearFailedLoginAttempts(normalizedIdentifier, meta.ipAddress),
    ...(userRow.nidnNip ? [clearFailedLoginAttempts(userRow.nidnNip, meta.ipAddress)] : []),
  ]);

  const session = await createUserSession(userRow.id, meta.ipAddress, meta.userAgent);

  await db
    .update(users)
    .set({
      lastLoginAt: new Date(),
      lastLoginIp: meta.ipAddress,
    })
    .where(eq(users.id, userRow.id));

  const authUser = await hydrateAuthContext({
    id: userRow.id,
    name: userRow.name,
    email: userRow.email,
    nidnNip: userRow.nidnNip,
    positionTitle: userRow.positionTitle,
    unitId: userRow.unitId,
    unitCode: userRow.unitCode,
    unitName: userRow.unitName,
    unitMaterializedPath: userRow.unitMaterializedPath,
  });

  await recordAuditLog({
    logName: 'auth_audit',
    event: 'login_success',
    description: `${userRow.name} (${userRow.email}) berhasil masuk ke sistem`,
    subjectType: 'User',
    subjectId: userRow.id,
    context: { causerId: userRow.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  return {
    token: session.token,
    expiresAt: session.expiresAt,
    user: serializeAuthUser(authUser),
  };
}

export async function logoutSession(
  token: string,
  authUser: AuthUserContext,
  meta: ClientMeta,
): Promise<void> {
  await revokeUserSession(token);
  await recordAuditLog({
    logName: 'auth_audit',
    event: 'logout',
    description: `${authUser.name} keluar dari sistem`,
    subjectType: 'User',
    subjectId: authUser.id,
    context: { causerId: authUser.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });
}

export async function getUserProfileWithShortcuts(authUser: AuthUserContext) {
  const [userRow] = await db
    .select({
      phone: users.phone,
      avatarUrl: users.avatarUrl,
      lastLoginAt: users.lastLoginAt,
      lastLoginIp: users.lastLoginIp,
    })
    .from(users)
    .where(eq(users.id, authUser.id))
    .limit(1);

  const shortcuts = await db
    .select()
    .from(userShortcuts)
    .where(eq(userShortcuts.userId, authUser.id))
    .orderBy(asc(userShortcuts.sortOrder), asc(userShortcuts.id));

  return {
    ...serializeAuthUser(authUser),
    phone: userRow?.phone ?? null,
    avatarUrl: userRow?.avatarUrl ?? null,
    lastLoginAt: userRow?.lastLoginAt ?? null,
    lastLoginIp: userRow?.lastLoginIp ?? null,
    shortcuts,
  };
}

export async function updateOwnProfile(
  authUser: AuthUserContext,
  input: UpdateProfileInput,
  meta: ClientMeta,
) {
  const normalizedEmail = input.email.toLowerCase();
  const [duplicate] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.email, normalizedEmail), ne(users.id, authUser.id)))
    .limit(1);

  if (duplicate) {
    throw new ConflictError('Alamat email sudah digunakan oleh pegawai lain.');
  }

  const [before] = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);

  const [updated] = await db
    .update(users)
    .set({
      name: input.name,
      email: normalizedEmail,
      phone: input.phone ?? null,
      positionTitle: input.positionTitle ?? before?.positionTitle ?? null,
      updatedAt: new Date(),
    })
    .where(eq(users.id, authUser.id))
    .returning();

  await recordAuditLog({
    logName: 'user_audit',
    event: 'profile_updated',
    description: `${authUser.name} memperbarui profil pribadi`,
    subjectType: 'User',
    subjectId: authUser.id,
    oldValues: before ? { name: before.name, email: before.email, phone: before.phone } : null,
    newValues: updated ? { name: updated.name, email: updated.email, phone: updated.phone } : null,
    context: { causerId: authUser.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  return updated;
}

export async function changeOwnPassword(
  authUser: AuthUserContext,
  input: ChangePasswordInput,
  meta: ClientMeta,
): Promise<{ token: string; expiresAt: Date }> {
  const account = await findCredentialAccount(authUser.id);
  const valid = await verifyPasswordConstantTime(account?.password, input.currentPassword);

  if (!valid) {
    throw new BadRequestError('Kata sandi saat ini tidak sesuai.');
  }

  await upsertCredentialPassword(authUser.id, input.newPassword);

  // Cabut seluruh sesi lama (mencegah session hijacking) lalu terbitkan sesi baru (rotasi sesi)
  await revokeAllUserSessions(authUser.id);
  const freshSession = await createUserSession(authUser.id, meta.ipAddress, meta.userAgent);

  await recordAuditLog({
    logName: 'auth_audit',
    event: 'password_changed',
    description: `${authUser.name} mengubah kata sandi akun (seluruh sesi perangkat lain dicabut)`,
    subjectType: 'User',
    subjectId: authUser.id,
    context: { causerId: authUser.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  return freshSession;
}

export async function listUserShortcuts(userId: number) {
  return db
    .select()
    .from(userShortcuts)
    .where(eq(userShortcuts.userId, userId))
    .orderBy(asc(userShortcuts.sortOrder), asc(userShortcuts.id));
}

export async function createUserShortcut(userId: number, input: CreateShortcutInput) {
  const existing = await listUserShortcuts(userId);
  if (existing.length >= MAX_USER_SHORTCUTS) {
    throw new BadRequestError(`Maksimal ${MAX_USER_SHORTCUTS} pintasan pribadi per pengguna.`);
  }

  const [created] = await db
    .insert(userShortcuts)
    .values({
      userId,
      title: input.title,
      url: input.url,
      sortOrder: input.sortOrder ?? existing.length,
    })
    .returning();

  return created;
}

export async function updateUserShortcut(
  userId: number,
  shortcutId: number,
  input: UpdateShortcutInput,
) {
  const [updated] = await db
    .update(userShortcuts)
    .set({
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.url !== undefined ? { url: input.url } : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      updatedAt: new Date(),
    })
    .where(and(eq(userShortcuts.id, shortcutId), eq(userShortcuts.userId, userId)))
    .returning();

  if (!updated) {
    throw new NotFoundError('Pintasan tidak ditemukan.');
  }
  return updated;
}

export async function deleteUserShortcut(userId: number, shortcutId: number): Promise<void> {
  const deleted = await db
    .delete(userShortcuts)
    .where(and(eq(userShortcuts.id, shortcutId), eq(userShortcuts.userId, userId)))
    .returning({ id: userShortcuts.id });

  if (deleted.length === 0) {
    throw new NotFoundError('Pintasan tidak ditemukan.');
  }
}

export async function reorderUserShortcuts(userId: number, input: ReorderShortcutsInput) {
  await db.transaction(async (tx) => {
    for (let index = 0; index < input.orderedIds.length; index++) {
      const id = input.orderedIds[index]!;
      await tx
        .update(userShortcuts)
        .set({ sortOrder: index, updatedAt: new Date() })
        .where(and(eq(userShortcuts.id, id), eq(userShortcuts.userId, userId)));
    }
  });
  return listUserShortcuts(userId);
}
