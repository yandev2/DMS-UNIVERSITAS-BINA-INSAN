import { PERMISSIONS, type IncomingLetterStatus, type OutgoingLetterStatus } from '@dms/shared';
import {
  getEffectiveUserContexts,
  hasPermission,
  isSuperAdmin,
  isUnitInCommandScope,
  type AuthUserContext,
} from '../../core/policy/access-policy.js';

export interface IncomingLetterPolicyTarget {
  unitId: number;
  unitMaterializedPath: string;
  registeredBy: number;
  status: IncomingLetterStatus;
  currentStep: number;
  deletedAt: Date | null;
  recipients: ReadonlyArray<{
    recipientUserId: number;
    targetUnitId?: number | null;
    stepOrder: number;
    status: string;
  }>;
}

export interface OutgoingLetterPolicyTarget {
  unitId: number;
  unitMaterializedPath: string;
  createdBy: number;
  status: OutgoingLetterStatus;
  deletedAt: Date | null;
}

/**
 * Pengelola persuratan pusat berbasis kapabilitas (tidak hardcode nama role `humas`).
 */
export function canManageCentralLetters(user: AuthUserContext): boolean {
  return isSuperAdmin(user) || hasPermission(user, PERMISSIONS.LETTER_MANAGE_CENTRAL);
}

/**
 * Akses Surat Masuk:
 * - Super Admin, pengelola persuratan pusat (`letter.manage_central`), atau scope global (Rektor/SPMI)
 * - Petugas pendaftar (`registeredBy`)
 * - Penerima disposisi aktif (`stepOrder <= currentStep`) -> mengisolasi Warek I vs Warek II secara ketat!
 * - Unit tujuan ketika surat sudah `completed` (arsip unit)
 */
function canSingleContextAccessIncomingLetter(
  user: AuthUserContext,
  letter: IncomingLetterPolicyTarget,
): boolean {
  if (isSuperAdmin(user) || canManageCentralLetters(user)) return true;
  if (hasPermission(user, PERMISSIONS.DOCUMENT_SCOPE_GLOBAL)) return true;
  if (letter.registeredBy === user.id) return true;

  const isReachedRecipient = letter.recipients.some(
    (r) =>
      r.stepOrder <= letter.currentStep &&
      (r.recipientUserId === user.id ||
        (r.targetUnitId !== undefined &&
          r.targetUnitId !== null &&
          user.isUnitHead === true &&
          user.unitId === r.targetUnitId)),
  );
  if (isReachedRecipient) return true;

  if (
    letter.status === 'completed' &&
    isUnitInCommandScope(user, letter.unitId, letter.unitMaterializedPath)
  ) {
    return true;
  }

  return false;
}

export function canAccessIncomingLetter(
  user: AuthUserContext,
  letter: IncomingLetterPolicyTarget,
): boolean {
  return getEffectiveUserContexts(user).some((ctx) =>
    canSingleContextAccessIncomingLetter(ctx, letter),
  );
}

export function canMarkIncomingStepRead(
  user: AuthUserContext,
  letter: IncomingLetterPolicyTarget,
): boolean {
  if (letter.deletedAt !== null || letter.status !== 'in_progress') return false;
  return getEffectiveUserContexts(user).some((ctx) =>
    letter.recipients.some(
      (r) =>
        r.stepOrder === letter.currentStep &&
        r.status === 'unread' &&
        (r.recipientUserId === ctx.id ||
          (r.targetUnitId !== undefined &&
            r.targetUnitId !== null &&
            ctx.isUnitHead === true &&
            ctx.unitId === r.targetUnitId)),
    ),
  );
}

export function canAccessOutgoingLetter(
  user: AuthUserContext,
  letter: OutgoingLetterPolicyTarget,
): boolean {
  return getEffectiveUserContexts(user).some((ctx) => {
    if (isSuperAdmin(ctx) || canManageCentralLetters(ctx)) return true;
    if (hasPermission(ctx, PERMISSIONS.DOCUMENT_SCOPE_GLOBAL)) return true;
    if (letter.createdBy === ctx.id) return true;
    return isUnitInCommandScope(ctx, letter.unitId, letter.unitMaterializedPath);
  });
}

export function canUploadOutgoingFinalScan(
  user: AuthUserContext,
  letter: OutgoingLetterPolicyTarget,
): boolean {
  if (letter.deletedAt !== null || letter.status !== 'waiting_signature') return false;
  if (canManageCentralLetters(user)) return true;
  if (letter.createdBy === user.id) return true;
  return isUnitInCommandScope(user, letter.unitId, letter.unitMaterializedPath);
}

export function canRestoreIncomingLetter(user: AuthUserContext): boolean {
  return isSuperAdmin(user) || hasPermission(user, 'restore:incoming_letter');
}

export function canForceDeleteIncomingLetter(user: AuthUserContext): boolean {
  return isSuperAdmin(user) || hasPermission(user, 'force_delete:incoming_letter');
}

export function canRestoreOutgoingLetter(user: AuthUserContext): boolean {
  return isSuperAdmin(user) || hasPermission(user, 'restore:outgoing_letter');
}

export function canForceDeleteOutgoingLetter(user: AuthUserContext): boolean {
  return isSuperAdmin(user) || hasPermission(user, 'force_delete:outgoing_letter');
}
