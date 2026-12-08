import {
  PERMISSIONS,
  SUBTREE_LEADER_ROLES,
  type ApproverRole,
  type CategoryDomain,
  type RoleName,
  type VisibilityLevel,
} from '@dms/shared';

export interface AuthUserContext {
  id: number;
  name: string;
  email: string;
  nidnNip: string | null;
  positionTitle: string | null;
  unitId: number | null;
  unitCode: string | null;
  unitName: string | null;
  unitMaterializedPath: string | null;
  isUnitHead?: boolean;
  roles: RoleName[];
  permissions: Set<string>;
  delegatedContexts?: readonly AuthUserContext[];
}

export interface DocumentShareTarget {
  targetUserId: number | null;
  targetUnitId: number | null;
  permissionType?: string;
  expiresAt?: Date | null;
}

export interface DocumentAccessTarget {
  unitId: number;
  unitMaterializedPath: string;
  categoryDomain: CategoryDomain;
  visibility: VisibilityLevel;
  uploadedBy: number;
  status?: string;
  isBorang?: boolean;
  approvals: ReadonlyArray<{
    approverRole: string;
    targetUnitId: number | null;
    approvedBy: number | null;
  }>;
  shares?: ReadonlyArray<DocumentShareTarget>;
}

export interface ApprovalStepTarget {
  approverRole: ApproverRole;
  targetUnitId: number | null;
  targetUnitMaterializedPath?: string | null;
}

export function isSuperAdmin(user: AuthUserContext): boolean {
  return user.roles.includes('super_admin');
}

export function hasPermission(user: AuthUserContext, permission: string): boolean {
  if (isSuperAdmin(user)) return true;
  return user.permissions.has(permission);
}

export function hasAnyPermission(user: AuthUserContext, perms: readonly string[]): boolean {
  if (isSuperAdmin(user)) return true;
  return perms.some((p) => user.permissions.has(p));
}

export function isSubtreeLeader(user: AuthUserContext): boolean {
  if (isSuperAdmin(user)) return true;
  if (user.isUnitHead === true) return true;
  if (user.permissions.has(PERMISSIONS.DOCUMENT_SCOPE_SUBTREE)) return true;
  return user.roles.some((r) => SUBTREE_LEADER_ROLES.includes(r));
}

export function getEffectiveUserContexts(user: AuthUserContext): AuthUserContext[] {
  if (!user.delegatedContexts || user.delegatedContexts.length === 0) {
    return [user];
  }
  return [user, ...user.delegatedContexts];
}

/**
 * Mengecek apakah target unit berada di dalam garis komando user
 * (unit sendiri, atau anak/cucu pada `units.materialized_path` untuk pimpinan subtree).
 */
export function isUnitInCommandScope(
  user: AuthUserContext,
  targetUnitId: number,
  targetUnitMaterializedPath: string | null,
): boolean {
  if (!user.unitId) return false;
  if (user.unitId === targetUnitId) return true;

  if (isSubtreeLeader(user) && user.unitMaterializedPath && targetUnitMaterializedPath) {
    return (
      targetUnitMaterializedPath === user.unitMaterializedPath ||
      targetUnitMaterializedPath.startsWith(`${user.unitMaterializedPath}.`)
    );
  }

  return false;
}

/**
 * Mengembalikan filter cakupan garis komando untuk query repository PostgreSQL.
 */
export function getCommandScopeStrategy(
  user: AuthUserContext,
):
  | { mode: 'global' }
  | { mode: 'subtree'; pathPrefix: string }
  | { mode: 'unit'; unitId: number }
  | { mode: 'none' } {
  if (isSuperAdmin(user) || hasPermission(user, PERMISSIONS.DOCUMENT_SCOPE_GLOBAL)) {
    return { mode: 'global' };
  }
  if (!user.unitId) {
    return { mode: 'none' };
  }
  if (isSubtreeLeader(user) && user.unitMaterializedPath) {
    return { mode: 'subtree', pathPrefix: user.unitMaterializedPath };
  }
  return { mode: 'unit', unitId: user.unitId };
}

export function isUserSharedOnDocument(
  user: AuthUserContext,
  doc: DocumentAccessTarget,
  now: Date = new Date(),
): boolean {
  if (!doc.shares || doc.shares.length === 0) return false;
  return doc.shares.some((share) => {
    if (share.expiresAt && share.expiresAt <= now) return false;
    if (share.targetUserId !== null && share.targetUserId === user.id) return true;
    if (share.targetUnitId !== null && user.unitId !== null && share.targetUnitId === user.unitId) {
      return true;
    }
    return false;
  });
}

/**
 * Cek apakah user "terlibat langsung" pada dokumen:
 * 1) Pengunggah asli (`uploaded_by`)
 * 2) Tercatat di salah satu step `document_approvals` (baik sudah mengeksekusi maupun menjadi role target)
 * 3) Menerima berbagi eksplisit (`document_shares` / Share & CC)
 */
export function isUserInvolvedInDocument(
  user: AuthUserContext,
  doc: DocumentAccessTarget,
): boolean {
  if (doc.uploadedBy === user.id) return true;
  if (isUserSharedOnDocument(user, doc)) return true;

  return doc.approvals.some((step) => {
    if (step.approvedBy === user.id) return true;
    const roleMatches =
      user.roles.includes(step.approverRole as RoleName) ||
      (step.approverRole === 'humas' &&
        hasPermission(user, PERMISSIONS.DOCUMENT_APPROVE_CENTRAL_ADMIN));

    if (!roleMatches) return false;
    if (step.targetUnitId === null) return true;

    return isUnitInCommandScope(user, step.targetUnitId, doc.unitMaterializedPath);
  });
}

function canSingleContextViewDocument(user: AuthUserContext, doc: DocumentAccessTarget): boolean {
  if (isSuperAdmin(user)) return true;

  // Proteksi Draf: dokumen berstatus 'draft' hanya untuk pengunggah atau yang di-share eksplisit.
  if (doc.status === 'draft') {
    return doc.uploadedBy === user.id || isUserSharedOnDocument(user, doc);
  }

  const inCommandScope = isUnitInCommandScope(user, doc.unitId, doc.unitMaterializedPath);
  const isInvolved = isUserInvolvedInDocument(user, doc);

  // 1. Confidential Guard (lapisan terketat)
  if (doc.visibility === 'confidential') {
    if (hasPermission(user, PERMISSIONS.DOCUMENT_VIEW_CONFIDENTIAL_ALL)) {
      return true;
    }
    if (doc.uploadedBy === user.id) {
      return true;
    }
    if (hasPermission(user, PERMISSIONS.DOCUMENT_VIEW_CONFIDENTIAL_DOMAIN)) {
      return inCommandScope || isInvolved;
    }
    // Pimpinan/pejabat lain hanya boleh melihat bila terlibat langsung di step approval / share
    return isInvolved;
  }

  // 2. Dokumen Non-Confidential (`internal` & `public`)
  if (hasPermission(user, PERMISSIONS.DOCUMENT_SCOPE_GLOBAL)) {
    return true; // rektor
  }
  if (inCommandScope) {
    return true; // Lapisan 1: unit sendiri atau subtree komando (dinamis via materializedPath)
  }
  if (isInvolved) {
    return true; // Lapisan 2A/2B: pengunggah, approval lintas cabang, atau Share/CC eksplisit
  }
  if (hasPermission(user, PERMISSIONS.DOCUMENT_QUALITY_AUDIT) && doc.isBorang === true) {
    return true; // Lapisan 2E: Privilege Khusus SPMI untuk dokumen Mutu/Borang
  }
  if (
    hasPermission(user, PERMISSIONS.DOCUMENT_APPROVE_CENTRAL_ADMIN) ||
    hasPermission(user, PERMISSIONS.LETTER_MANAGE_CENTRAL)
  ) {
    // Lapisan 2D: Privilege Khusus Humas (antrean penomoran/pengesahan & arsip final non-draft)
    if (
      doc.status === 'waiting_signature' ||
      doc.status === 'approved' ||
      doc.status === 'archived'
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Aturan Master Evaluasi Akses Dokumen (Hybrid RBAC + ReBAC Lapisan 1 & Lapisan 2 + Delegasi Plt./Plh.).
 */
export function canViewDocument(user: AuthUserContext, doc: DocumentAccessTarget): boolean {
  return getEffectiveUserContexts(user).some((ctx) => canSingleContextViewDocument(ctx, doc));
}

function canSingleContextApproveStep(user: AuthUserContext, step: ApprovalStepTarget): boolean {
  if (isSuperAdmin(user)) return true;

  // Step administratif pusat (Humas) dicek berbasis kapabilitas `document.approve_central_admin` / `letter.manage_central`
  if (step.approverRole === 'humas') {
    return (
      hasPermission(user, PERMISSIONS.DOCUMENT_APPROVE_CENTRAL_ADMIN) ||
      hasPermission(user, PERMISSIONS.LETTER_MANAGE_CENTRAL)
    );
  }

  if (!hasPermission(user, PERMISSIONS.DOCUMENT_APPROVE)) {
    return false;
  }

  if (!user.roles.includes(step.approverRole as RoleName)) {
    return false;
  }

  if (step.targetUnitId === null) {
    return true;
  }

  return isUnitInCommandScope(user, step.targetUnitId, step.targetUnitMaterializedPath ?? null);
}

/**
 * Evaluasi apakah user (atau delegasi Plt./Plh. aktifnya) berhak mengeksekusi step persetujuan dokumen tertentu.
 */
export function canApproveDocumentStep(user: AuthUserContext, step: ApprovalStepTarget): boolean {
  return getEffectiveUserContexts(user).some((ctx) => canSingleContextApproveStep(ctx, step));
}

/**
 * Validasi konsistensi konfigurasi kategori:
 * Mengembalikan daftar peringatan jika domain kategori bertabrakan dengan approver_role Warek I / Warek II.
 */
export function getCategoryDomainFlowWarnings(
  domain: CategoryDomain,
  approverRoles: readonly ApproverRole[],
): string[] {
  const warnings: string[] = [];
  const warek1Domains: readonly CategoryDomain[] = [
    'academic',
    'student_affairs',
    'research_community',
  ];
  const warek2Domains: readonly CategoryDomain[] = ['hr_finance', 'governance_cooperation'];

  if (warek1Domains.includes(domain) && approverRoles.includes('warek_2')) {
    warnings.push(
      `Domain '${domain}' merupakan bidang Wakil Rektor I, namun alur approval menyertakan 'warek_2'. Pastikan ini memang kolaborasi lintas bidang.`,
    );
  }
  if (warek2Domains.includes(domain) && approverRoles.includes('warek_1')) {
    warnings.push(
      `Domain '${domain}' merupakan bidang Wakil Rektor II, namun alur approval menyertakan 'warek_1'. Pastikan ini memang kolaborasi lintas bidang.`,
    );
  }

  return warnings;
}
