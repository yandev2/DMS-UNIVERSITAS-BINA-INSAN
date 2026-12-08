import type { CategoryDomain, RoleName } from '../enums/index.js';

/**
 * Capability-based custom permissions (decoupled dari nama unit/role)
 * Mengacu pada matriks-Role-Unit-Tree-Domain-Approva.md Bagian 3.1
 */
export const PERMISSIONS = {
  // Dokumen & Arsip
  DOCUMENT_SCOPE_GLOBAL: 'document.scope_global',
  DOCUMENT_SCOPE_SUBTREE: 'document.scope_subtree',
  DOCUMENT_QUALITY_AUDIT: 'document.quality_audit',
  DOCUMENT_VIEW_CONFIDENTIAL_ALL: 'document.view_confidential_all',
  DOCUMENT_VIEW_CONFIDENTIAL_DOMAIN: 'document.view_confidential_domain',
  DOCUMENT_DOWNLOAD_PRIVATE: 'document.download_private',
  DOCUMENT_APPROVE: 'document.approve',
  DOCUMENT_APPROVE_CENTRAL_ADMIN: 'document.approve_central_admin',
  DOCUMENT_MANUAL_NUMBERING: 'document.manual_numbering',
  DOCUMENT_EXPORT_EXCEL: 'document.export_excel',
  ARCHIVE_BULK_EXPORT_ZIP: 'archive.bulk_export_zip',
  REMINDER_MANAGE_RECIPIENTS: 'reminder.manage_recipients',

  // Tata Persuratan & Izin Penelitian
  LETTER_MANAGE_CENTRAL: 'letter.manage_central',
  INCOMING_LETTER_EXPORT_EXCEL: 'incoming_letter.export_excel',
  OUTGOING_LETTER_EXPORT_EXCEL: 'outgoing_letter.export_excel',

  // Bank Data Borang Akreditasi
  BORANG_EXPORT_EXCEL: 'borang.export_excel',
  BORANG_DOWNLOAD_BULK_ZIP: 'borang.download_bulk_zip',
  BORANG_CONFIGURE_ASSESSOR: 'borang.configure_assessor',

  // Berita, Dokumentasi & CMS
  POST_MODERATE: 'post.moderate',
  POST_DOWNLOAD_ZIP: 'post.download_zip',
  CMS_MANAGE_LANDING_PAGE: 'cms.manage_landing_page',

  // Dashboard Widget Khusus
  WIDGET_ARCHIVE_COMPLETENESS: 'view:archive_completeness_alert_widget',

  // Sistem & Pemeliharaan
  SYSTEM_BACKUP_MANAGE: 'system.backup_manage',
  SYSTEM_BACKUP_RESTORE: 'system.backup_restore',
  SYSTEM_HEALTH_VIEW: 'system.health_view',
  AUDIT_LOG_VIEW: 'audit_log.view',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

/**
 * Pemetaan ketat domain kewenangan pimpinan bidang & Senat.
 * Warek I, Warek II, dan Ketua Senat dibatasi ketat sesuai domain ini
 * (kecuali subtree komando atau terlibat langsung di alur approval/disposisi).
 */
export const ROLE_ALLOWED_DOMAINS: Partial<Record<RoleName, readonly CategoryDomain[]>> = {
  warek_1: ['academic', 'student_affairs', 'research_community'],
  warek_2: ['hr_finance', 'governance_cooperation'],
  ketua_senat: ['senate_policy'],
} as const;

/**
 * Role struktural yang membawahi subtree unit berdasarkan `units.materialized_path`
 */
export const SUBTREE_LEADER_ROLES: readonly RoleName[] = [
  'rektor',
  'warek_1',
  'warek_2',
  'dekan',
  'kepala_unit',
  'kaprodi',
  'ketua_senat',
  'ketua_spmi',
] as const;

export function getAllowedDomainsForRoles(roles: readonly RoleName[]): CategoryDomain[] {
  const domains = new Set<CategoryDomain>();
  for (const role of roles) {
    const allowed = ROLE_ALLOWED_DOMAINS[role];
    if (allowed) {
      for (const domain of allowed) {
        domains.add(domain);
      }
    }
  }
  return Array.from(domains);
}
