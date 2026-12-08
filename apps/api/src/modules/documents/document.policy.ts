import { PERMISSIONS, type DocumentStatus, type VisibilityLevel } from '@dms/shared';
import {
  canViewDocument,
  hasPermission,
  isSuperAdmin,
  isUnitInCommandScope,
  type AuthUserContext,
  type DocumentAccessTarget,
} from '../../core/policy/access-policy.js';

export interface DocumentPolicyTarget extends DocumentAccessTarget {
  status: DocumentStatus;
  deletedAt: Date | null;
}

export function canEditDocument(user: AuthUserContext, doc: DocumentPolicyTarget): boolean {
  if (doc.deletedAt !== null) return false;
  if (isSuperAdmin(user)) return true;
  if (doc.status !== 'draft' && doc.status !== 'revision') return false;
  if (!hasPermission(user, 'update:document')) return false;
  if (doc.uploadedBy === user.id) return true;
  return isUnitInCommandScope(user, doc.unitId, doc.unitMaterializedPath);
}

export function canUploadFinalSignedScan(
  user: AuthUserContext,
  doc: DocumentPolicyTarget,
): boolean {
  if (doc.deletedAt !== null || doc.status !== 'waiting_signature') return false;
  if (isSuperAdmin(user)) return true;
  if (doc.uploadedBy === user.id) return true;
  if (hasPermission(user, PERMISSIONS.LETTER_MANAGE_CENTRAL)) return true;
  if (hasPermission(user, PERMISSIONS.DOCUMENT_APPROVE_CENTRAL_ADMIN)) return true;
  return isUnitInCommandScope(user, doc.unitId, doc.unitMaterializedPath);
}

export function canDeleteDocument(user: AuthUserContext, doc: DocumentPolicyTarget): boolean {
  if (isSuperAdmin(user)) return true;
  if (!hasPermission(user, 'delete:document')) return false;
  if (!canViewDocument(user, doc)) return false;
  return isUnitInCommandScope(user, doc.unitId, doc.unitMaterializedPath);
}

export function canDownloadPrivateDocument(
  user: AuthUserContext,
  doc: DocumentPolicyTarget,
): boolean {
  if (!canViewDocument(user, doc)) return false;
  if (isSuperAdmin(user)) return true;
  if (doc.visibility === 'public') return true;
  return hasPermission(user, PERMISSIONS.DOCUMENT_DOWNLOAD_PRIVATE);
}

/**
 * Aturan portal verifikasi QR publik (`/verify/:uuid/stream` & `/download`):
 * Berkas hanya boleh dialirkan ke publik jika berstatus `approved` atau `archived`,
 * bervisibilitas `public`, dan tidak berada di tempat sampah.
 */
export function canPubliclyStreamDocument(doc: {
  visibility: VisibilityLevel;
  status: DocumentStatus;
  deletedAt: Date | null;
}): boolean {
  if (doc.deletedAt !== null) return false;
  if (doc.visibility !== 'public') return false;
  return doc.status === 'approved' || doc.status === 'archived';
}
