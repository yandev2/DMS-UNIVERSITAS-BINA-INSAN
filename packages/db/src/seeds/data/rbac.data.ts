import { PERMISSIONS, type RoleName } from '@dms/shared';

const STANDARD_RESOURCE_AFFIXES = [
  'view_any',
  'view',
  'create',
  'update',
  'delete',
  'delete_any',
  'restore',
  'restore_any',
  'force_delete',
  'force_delete_any',
  'replicate',
  'reorder',
] as const;

const RESOURCE_SUBJECTS = [
  'role',
  'user',
  'unit',
  'academic_year',
  'document_category',
  'accreditation_criterion',
  'document',
  'incoming_letter',
  'outgoing_letter',
  'research_permit_request',
  'post_category',
  'post',
] as const;

export const DASHBOARD_WIDGET_PERMISSIONS = [
  'view:dashboard_welcome_banner_widget',
  'view:dashboard_quick_actions_widget',
  'view:document_overview_widget',
  'view:document_lifecycle_stats_widget',
  'view:annual_published_document_chart_widget',
  'view:pending_approvals_widget',
  'view:pending_letters_alert_widget',
  'view:post_period_overview_widget',
] as const;

export interface SeedPermissionDefinition {
  name: string;
  group: string;
  description: string;
}

export function buildAllPermissionDefinitions(): SeedPermissionDefinition[] {
  const result: SeedPermissionDefinition[] = [];

  for (const subject of RESOURCE_SUBJECTS) {
    for (const affix of STANDARD_RESOURCE_AFFIXES) {
      result.push({
        name: `${affix}:${subject}`,
        group: subject,
        description: `Izin ${affix} pada modul ${subject}`,
      });
    }
  }

  // Activity Log bersifat append-only
  result.push(
    {
      name: 'view_any:activity_log',
      group: 'activity_log',
      description: 'Melihat daftar audit trail',
    },
    {
      name: 'view:activity_log',
      group: 'activity_log',
      description: 'Melihat detail & visual diff audit trail',
    },
  );

  // Dashboard widgets
  for (const widgetPerm of DASHBOARD_WIDGET_PERMISSIONS) {
    result.push({
      name: widgetPerm,
      group: 'dashboard',
      description: `Akses widget dashboard ${widgetPerm}`,
    });
  }

  // Custom capability-based permissions
  for (const permName of Object.values(PERMISSIONS)) {
    const group = permName.includes('.') ? (permName.split('.')[0] ?? 'custom') : 'dashboard';
    result.push({
      name: permName,
      group,
      description: `Capability permission ${permName}`,
    });
  }

  // Deduplicate by name
  const uniqueMap = new Map<string, SeedPermissionDefinition>();
  for (const item of result) {
    uniqueMap.set(item.name, item);
  }
  return Array.from(uniqueMap.values());
}

const MASTER_READ = [
  'view_any:accreditation_criterion',
  'view:accreditation_criterion',
  'view_any:document_category',
  'view:document_category',
  'view_any:academic_year',
  'view:academic_year',
  'view_any:unit',
  'view:unit',
] as const;

const DOCUMENT_CRUD_BASE = [
  'view_any:document',
  'view:document',
  'create:document',
  'update:document',
] as const;

const LETTER_READ_ONLY = [
  'view_any:incoming_letter',
  'view:incoming_letter',
  'view_any:outgoing_letter',
  'view:outgoing_letter',
] as const;

const OUTGOING_CRUD = [
  'view_any:outgoing_letter',
  'view:outgoing_letter',
  'create:outgoing_letter',
  'update:outgoing_letter',
  'delete:outgoing_letter',
] as const;

const POST_AUTHOR = [
  'view_any:post',
  'view:post',
  'create:post',
  'update:post',
  'view_any:post_category',
  'view:post_category',
] as const;

const UNIT_LEADER_PERMISSIONS = [
  ...DASHBOARD_WIDGET_PERMISSIONS,
  ...MASTER_READ,
  ...DOCUMENT_CRUD_BASE,
  'delete:document',
  'view_any:incoming_letter',
  'view:incoming_letter',
  ...OUTGOING_CRUD,
  ...POST_AUTHOR,
  PERMISSIONS.DOCUMENT_SCOPE_SUBTREE,
  PERMISSIONS.DOCUMENT_DOWNLOAD_PRIVATE,
  PERMISSIONS.DOCUMENT_APPROVE,
  PERMISSIONS.DOCUMENT_MANUAL_NUMBERING,
  PERMISSIONS.BORANG_EXPORT_EXCEL,
  PERMISSIONS.BORANG_DOWNLOAD_BULK_ZIP,
  PERMISSIONS.BORANG_CONFIGURE_ASSESSOR,
  PERMISSIONS.REMINDER_MANAGE_RECIPIENTS,
  PERMISSIONS.POST_DOWNLOAD_ZIP,
] as const;

/**
 * Pimpinan Bidang (Warek I, Warek II, Ketua Senat):
 * Dibatasi ketat — TIDAK memiliki `document.scope_global` maupun `document.view_confidential_all`.
 * Akses dievaluasi melalui subtree komando + CategoryDomain + keterlibatan langsung.
 */
const DOMAIN_LEADER_PERMISSIONS = [
  ...DASHBOARD_WIDGET_PERMISSIONS,
  ...MASTER_READ,
  ...DOCUMENT_CRUD_BASE,
  ...LETTER_READ_ONLY,
  'create:outgoing_letter',
  'update:outgoing_letter',
  'view_any:post',
  'view:post',
  PERMISSIONS.DOCUMENT_SCOPE_SUBTREE,
  PERMISSIONS.DOCUMENT_VIEW_CONFIDENTIAL_DOMAIN,
  PERMISSIONS.DOCUMENT_DOWNLOAD_PRIVATE,
  PERMISSIONS.DOCUMENT_APPROVE,
  PERMISSIONS.DOCUMENT_MANUAL_NUMBERING,
  PERMISSIONS.BORANG_EXPORT_EXCEL,
  PERMISSIONS.BORANG_DOWNLOAD_BULK_ZIP,
  PERMISSIONS.REMINDER_MANAGE_RECIPIENTS,
  PERMISSIONS.POST_DOWNLOAD_ZIP,
] as const;

const SPMI_BASE_PERMISSIONS = [
  ...DASHBOARD_WIDGET_PERMISSIONS,
  ...MASTER_READ,
  ...DOCUMENT_CRUD_BASE,
  'view_any:incoming_letter',
  'view:incoming_letter',
  'view_any:outgoing_letter',
  'view:outgoing_letter',
  'create:outgoing_letter',
  'update:outgoing_letter',
  'create:accreditation_criterion',
  'update:accreditation_criterion',
  'view_any:post',
  'view:post',
  'create:post',
  'update:post',
  PERMISSIONS.DOCUMENT_QUALITY_AUDIT,
  PERMISSIONS.DOCUMENT_DOWNLOAD_PRIVATE,
  PERMISSIONS.DOCUMENT_MANUAL_NUMBERING,
  PERMISSIONS.BORANG_EXPORT_EXCEL,
  PERMISSIONS.BORANG_DOWNLOAD_BULK_ZIP,
  PERMISSIONS.BORANG_CONFIGURE_ASSESSOR,
  PERMISSIONS.POST_DOWNLOAD_ZIP,
] as const;

export interface SeedRoleDefinition {
  name: RoleName;
  displayName: string;
  description: string;
  isSystem: boolean;
  permissions: readonly string[];
}

export function buildSeedRoles(): SeedRoleDefinition[] {
  const allPermissionNames = buildAllPermissionDefinitions().map((p) => p.name);

  return [
    {
      name: 'super_admin',
      displayName: 'Super Administrator',
      description:
        'Akses penuh seluruh modul, konfigurasi sistem, audit trail, dan backup/restore.',
      isSystem: true,
      permissions: allPermissionNames,
    },
    {
      name: 'rektor',
      displayName: 'Rektor',
      description: 'Pimpinan tertinggi universitas dengan akses global dan pengesahan akhir.',
      isSystem: true,
      permissions: [
        ...DASHBOARD_WIDGET_PERMISSIONS,
        ...MASTER_READ,
        ...DOCUMENT_CRUD_BASE,
        ...LETTER_READ_ONLY,
        'view_any:post',
        'view:post',
        PERMISSIONS.DOCUMENT_SCOPE_GLOBAL,
        PERMISSIONS.DOCUMENT_SCOPE_SUBTREE,
        PERMISSIONS.DOCUMENT_VIEW_CONFIDENTIAL_ALL,
        PERMISSIONS.DOCUMENT_DOWNLOAD_PRIVATE,
        PERMISSIONS.DOCUMENT_APPROVE,
        PERMISSIONS.DOCUMENT_MANUAL_NUMBERING,
        PERMISSIONS.BORANG_EXPORT_EXCEL,
        PERMISSIONS.BORANG_DOWNLOAD_BULK_ZIP,
        PERMISSIONS.BORANG_CONFIGURE_ASSESSOR,
        PERMISSIONS.REMINDER_MANAGE_RECIPIENTS,
        PERMISSIONS.POST_DOWNLOAD_ZIP,
      ],
    },
    {
      name: 'warek_1',
      displayName: 'Wakil Rektor I',
      description:
        'Pimpinan Bidang Akademik, Kemahasiswaan & Penelitian (isolasi ketat subtree + domain bidang I + keterlibatan).',
      isSystem: true,
      permissions: [...DOMAIN_LEADER_PERMISSIONS],
    },
    {
      name: 'warek_2',
      displayName: 'Wakil Rektor II',
      description:
        'Pimpinan Bidang SDM, Keuangan, Tata Laksana & Kerjasama (isolasi ketat subtree + domain bidang II + keterlibatan).',
      isSystem: true,
      permissions: [...DOMAIN_LEADER_PERMISSIONS],
    },
    {
      name: 'ketua_senat',
      displayName: 'Ketua Senat Universitas',
      description:
        'Pimpinan Senat Universitas untuk pertimbangan/persetujuan peraturan akademik & kebijakan strategis.',
      isSystem: true,
      permissions: [...DOMAIN_LEADER_PERMISSIONS],
    },
    {
      name: 'ketua_spmi',
      displayName: 'Ketua SPMI',
      description:
        'Penanggung jawab penjaminan mutu & bank data borang akreditasi lintas unit (tanpa dokumen Confidential).',
      isSystem: true,
      permissions: [
        ...SPMI_BASE_PERMISSIONS,
        PERMISSIONS.DOCUMENT_SCOPE_SUBTREE,
        PERMISSIONS.DOCUMENT_APPROVE,
        PERMISSIONS.REMINDER_MANAGE_RECIPIENTS,
      ],
    },
    {
      name: 'staf_spmi',
      displayName: 'Staf SPMI',
      description: 'Pelaksana penjaminan mutu dan pengelolaan data borang akreditasi lintas unit.',
      isSystem: true,
      permissions: [...SPMI_BASE_PERMISSIONS],
    },
    {
      name: 'humas',
      displayName: 'Humas & Tata Persuratan Pusat',
      description:
        'Pengelola persuratan pusat, izin penelitian, moderasi berita/CMS, radar arsip, dan verifikasi redaksi.',
      isSystem: true,
      permissions: [
        ...DASHBOARD_WIDGET_PERMISSIONS,
        ...MASTER_READ,
        ...DOCUMENT_CRUD_BASE,
        'view_any:incoming_letter',
        'view:incoming_letter',
        'create:incoming_letter',
        'update:incoming_letter',
        'delete:incoming_letter',
        'delete_any:incoming_letter',
        'view_any:outgoing_letter',
        'view:outgoing_letter',
        'create:outgoing_letter',
        'update:outgoing_letter',
        'delete:outgoing_letter',
        'delete_any:outgoing_letter',
        'view_any:research_permit_request',
        'view:research_permit_request',
        'create:research_permit_request',
        'update:research_permit_request',
        'delete:research_permit_request',
        'delete_any:research_permit_request',
        'view_any:post',
        'view:post',
        'create:post',
        'update:post',
        'delete:post',
        'view_any:post_category',
        'view:post_category',
        'create:post_category',
        'update:post_category',
        PERMISSIONS.LETTER_MANAGE_CENTRAL,
        PERMISSIONS.DOCUMENT_APPROVE_CENTRAL_ADMIN,
        PERMISSIONS.WIDGET_ARCHIVE_COMPLETENESS,
        PERMISSIONS.POST_MODERATE,
        PERMISSIONS.POST_DOWNLOAD_ZIP,
        PERMISSIONS.DOCUMENT_DOWNLOAD_PRIVATE,
        PERMISSIONS.DOCUMENT_MANUAL_NUMBERING,
        PERMISSIONS.REMINDER_MANAGE_RECIPIENTS,
        PERMISSIONS.INCOMING_LETTER_EXPORT_EXCEL,
        PERMISSIONS.OUTGOING_LETTER_EXPORT_EXCEL,
      ],
    },
    {
      name: 'dekan',
      displayName: 'Dekan Fakultas',
      description: 'Pimpinan Fakultas dengan cakupan subtree Fakultas + seluruh Prodi anaknya.',
      isSystem: true,
      permissions: [...UNIT_LEADER_PERMISSIONS],
    },
    {
      name: 'kaprodi',
      displayName: 'Ketua Program Studi',
      description: 'Pimpinan Program Studi dengan cakupan unit Prodi sendiri.',
      isSystem: true,
      permissions: [...UNIT_LEADER_PERMISSIONS],
    },
    {
      name: 'kepala_unit',
      displayName: 'Kepala Biro / UPT / Unit',
      description: 'Pimpinan Biro, UPT, Lembaga, atau Unit Pendukung.',
      isSystem: true,
      permissions: [...UNIT_LEADER_PERMISSIONS],
    },
    {
      name: 'staf_unit',
      displayName: 'Staf Unit Kerja',
      description: 'Operator dokumen, surat keluar, dan penulis berita pada unit kerjanya sendiri.',
      isSystem: true,
      permissions: [
        ...DASHBOARD_WIDGET_PERMISSIONS,
        ...MASTER_READ,
        ...DOCUMENT_CRUD_BASE,
        'view_any:incoming_letter',
        'view:incoming_letter',
        ...OUTGOING_CRUD,
        ...POST_AUTHOR,
        PERMISSIONS.DOCUMENT_DOWNLOAD_PRIVATE,
        PERMISSIONS.DOCUMENT_MANUAL_NUMBERING,
        PERMISSIONS.BORANG_EXPORT_EXCEL,
        PERMISSIONS.BORANG_DOWNLOAD_BULK_ZIP,
        PERMISSIONS.REMINDER_MANAGE_RECIPIENTS,
        PERMISSIONS.POST_DOWNLOAD_ZIP,
      ],
    },
  ];
}
