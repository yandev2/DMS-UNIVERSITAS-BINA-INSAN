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
  WIDGET_UNIT_ACTIVITY: 'view:unit_activity_pie_widget',

  // Sistem & Pemeliharaan
  SYSTEM_BACKUP_MANAGE: 'system.backup_manage',
  SYSTEM_BACKUP_RESTORE: 'system.backup_restore',
  SYSTEM_HEALTH_VIEW: 'system.health_view',
  AUDIT_LOG_VIEW: 'audit_log.view',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

/**
 * Daftar izin widget dashboard operasional & analitik.
 */
export const DASHBOARD_WIDGET_PERMISSIONS = [
  'view:dashboard_welcome_banner_widget',
  'view:dashboard_quick_actions_widget',
  'view:document_overview_widget',
  'view:document_lifecycle_stats_widget',
  'view:annual_published_document_chart_widget',
  'view:pending_approvals_widget',
  'view:pending_letters_alert_widget',
  'view:post_period_overview_widget',
  PERMISSIONS.WIDGET_ARCHIVE_COMPLETENESS,
] as const;

/**
 * Kelompok izin fungsional bersama (dipakai konsisten di Backend API & Frontend Guard/Sidebar).
 */
export const EXPORT_CENTER_PERMISSIONS = [
  PERMISSIONS.DOCUMENT_EXPORT_EXCEL,
  PERMISSIONS.ARCHIVE_BULK_EXPORT_ZIP,
  PERMISSIONS.INCOMING_LETTER_EXPORT_EXCEL,
  PERMISSIONS.OUTGOING_LETTER_EXPORT_EXCEL,
  PERMISSIONS.BORANG_EXPORT_EXCEL,
  PERMISSIONS.BORANG_DOWNLOAD_BULK_ZIP,
] as const;

export const RESEARCH_PERMIT_VIEW_PERMISSIONS = [
  'view_any:research_permit_request',
  'view:research_permit_request',
  PERMISSIONS.LETTER_MANAGE_CENTRAL,
] as const;

export const RESEARCH_PERMIT_MANAGE_PERMISSIONS = [
  'update:research_permit_request',
  PERMISSIONS.LETTER_MANAGE_CENTRAL,
] as const;

export const RESEARCH_PERMIT_DELETE_PERMISSIONS = [
  'delete:research_permit_request',
  PERMISSIONS.LETTER_MANAGE_CENTRAL,
] as const;

export const BORANG_VIEW_PERMISSIONS = [
  'view_any:accreditation_criterion',
  'view:accreditation_criterion',
  PERMISSIONS.DOCUMENT_QUALITY_AUDIT,
  PERMISSIONS.BORANG_EXPORT_EXCEL,
  PERMISSIONS.BORANG_DOWNLOAD_BULK_ZIP,
  PERMISSIONS.BORANG_CONFIGURE_ASSESSOR,
] as const;

export const AUDIT_LOG_PERMISSIONS = [
  PERMISSIONS.AUDIT_LOG_VIEW,
  'view_any:activity_log',
  'view:activity_log',
] as const;

export const SYSTEM_MAINTENANCE_PERMISSIONS = [
  PERMISSIONS.SYSTEM_HEALTH_VIEW,
  PERMISSIONS.SYSTEM_BACKUP_MANAGE,
  PERMISSIONS.SYSTEM_BACKUP_RESTORE,
] as const;

/**
 * Metadata grup izin (label Bahasa Indonesia + kata kunci pencarian untuk UI Matriks Role).
 */
export interface PermissionGroupMeta {
  readonly label: string;
  readonly keywords: string;
  readonly order: number;
}

export const PERMISSION_GROUP_META: Record<string, PermissionGroupMeta> = {
  document: {
    label: 'E-Arsip Dokumen',
    keywords: 'dokumen arsip naskah dinas sk rahasia confidential approval ekspor tempat sampah',
    order: 1,
  },
  incoming_letter: {
    label: 'Surat Masuk',
    keywords: 'surat masuk disposisi agenda scan tempat sampah ekspor',
    order: 2,
  },
  outgoing_letter: {
    label: 'Surat Keluar',
    keywords: 'surat keluar penomoran ttd basah template tempat sampah ekspor',
    order: 3,
  },
  letter: {
    label: 'Tata Persuratan Pusat',
    keywords: 'persuratan pusat humas penomoran review surat',
    order: 4,
  },
  research_permit_request: {
    label: 'Izin Penelitian Mahasiswa',
    keywords: 'izin penelitian mahasiswa permohonan surat keterangan penelitian template docx',
    order: 5,
  },
  accreditation_criterion: {
    label: 'Kriteria Akreditasi & Borang',
    keywords: 'akreditasi kriteria borang mutu spmi standar',
    order: 6,
  },
  borang: {
    label: 'Bank Data Borang & Asesor',
    keywords: 'borang akreditasi asesor portal passcode zip ekspor',
    order: 7,
  },
  post: {
    label: 'Berita & Dokumentasi',
    keywords: 'berita warta informasi publikasi moderasi foto galeri',
    order: 8,
  },
  post_category: {
    label: 'Kategori Berita',
    keywords: 'kategori berita warta informasi',
    order: 9,
  },
  cms: {
    label: 'CMS Landing Page',
    keywords: 'cms landing page portal publik logo banner beranda',
    order: 10,
  },
  archive: {
    label: 'Ekspor Arsip Massal',
    keywords: 'ekspor massal zip unduh arsip',
    order: 11,
  },
  reminder: {
    label: 'Pengingat Masa Berlaku',
    keywords: 'pengingat reminder kadaluarsa penerima notifikasi',
    order: 12,
  },
  dashboard: {
    label: 'Widget Dashboard',
    keywords:
      'dashboard widget radar kelengkapan statistik grafik pie donut unit aktif persetujuan',
    order: 13,
  },
  unit: {
    label: 'Struktur Unit Kerja',
    keywords: 'unit kerja fakultas prodi biro upt struktur organisasi',
    order: 14,
  },
  user: {
    label: 'Pegawai & Akun',
    keywords: 'pegawai user akun delegasi plt plh',
    order: 15,
  },
  role: {
    label: 'Hak Akses & Role',
    keywords: 'role hak akses rbac permission matriks',
    order: 16,
  },
  document_category: {
    label: 'Kategori Dokumen & Alur Persetujuan',
    keywords: 'kategori dokumen alur persetujuan approval flow',
    order: 17,
  },
  academic_year: {
    label: 'Tahun Akademik',
    keywords: 'tahun akademik semester periode master',
    order: 18,
  },
  activity_log: {
    label: 'Riwayat Aktivitas (Audit Log)',
    keywords: 'audit log riwayat aktivitas forensik',
    order: 19,
  },
  audit_log: {
    label: 'Riwayat Aktivitas (Audit Log)',
    keywords: 'audit log riwayat aktivitas forensik',
    order: 19,
  },
  system: {
    label: 'Sistem, Kesehatan & Backup',
    keywords: 'sistem kesehatan health backup restore scheduler pemeliharaan',
    order: 20,
  },
};

/**
 * Daftar izin yang aktif & benar-benar memiliki implementasi fitur di DMS UNIVBI.
 * Izin "hantu" (seperti replicate:*, reorder:*, delete_any:*, restore_any:*, force_delete_any:*,
 * atau restore/force_delete pada modul tanpa soft-delete trash) tidak termasuk di sini.
 */
export const ACTIVE_PERMISSION_NAMES: readonly string[] = Array.from(
  new Set([
    // Dokumen & Arsip (memiliki soft-delete & Tempat Sampah)
    'view_any:document',
    'view:document',
    'create:document',
    'update:document',
    'delete:document',
    'restore:document',
    'force_delete:document',
    // Surat Masuk (memiliki soft-delete & Tempat Sampah)
    'view_any:incoming_letter',
    'view:incoming_letter',
    'create:incoming_letter',
    'update:incoming_letter',
    'delete:incoming_letter',
    'restore:incoming_letter',
    'force_delete:incoming_letter',
    // Surat Keluar (memiliki soft-delete & Tempat Sampah)
    'view_any:outgoing_letter',
    'view:outgoing_letter',
    'create:outgoing_letter',
    'update:outgoing_letter',
    'delete:outgoing_letter',
    'restore:outgoing_letter',
    'force_delete:outgoing_letter',
    // Izin Penelitian Mahasiswa
    'view_any:research_permit_request',
    'view:research_permit_request',
    'update:research_permit_request',
    'delete:research_permit_request',
    // Berita & Kategori Berita
    'view_any:post',
    'view:post',
    'create:post',
    'update:post',
    'delete:post',
    'view_any:post_category',
    'view:post_category',
    'create:post_category',
    'update:post_category',
    'delete:post_category',
    // Master Data
    'view_any:unit',
    'view:unit',
    'create:unit',
    'update:unit',
    'delete:unit',
    'view_any:user',
    'view:user',
    'create:user',
    'update:user',
    'delete:user',
    'view_any:role',
    'view:role',
    'create:role',
    'update:role',
    'delete:role',
    'view_any:academic_year',
    'view:academic_year',
    'create:academic_year',
    'update:academic_year',
    'delete:academic_year',
    'view_any:document_category',
    'view:document_category',
    'create:document_category',
    'update:document_category',
    'delete:document_category',
    'view_any:accreditation_criterion',
    'view:accreditation_criterion',
    'create:accreditation_criterion',
    'update:accreditation_criterion',
    'delete:accreditation_criterion',
    // Audit Log (append-only)
    'view_any:activity_log',
    'view:activity_log',
    // Dashboard Widgets
    ...DASHBOARD_WIDGET_PERMISSIONS,
    // Capability Permissions
    ...Object.values(PERMISSIONS),
  ]),
);

export const ACTIVE_PERMISSION_SET: ReadonlySet<string> = new Set(ACTIVE_PERMISSION_NAMES);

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
