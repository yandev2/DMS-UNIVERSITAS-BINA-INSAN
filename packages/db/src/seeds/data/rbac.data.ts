import {
  ACTIVE_PERMISSION_SET,
  DASHBOARD_WIDGET_PERMISSIONS,
  PERMISSIONS,
  type RoleName,
} from '@dms/shared';

const AFFIX_LABEL_ID: Record<string, string> = {
  view_any: 'Melihat daftar',
  view: 'Melihat detail',
  create: 'Membuat',
  update: 'Mengubah',
  delete: 'Menghapus',
  restore: 'Memulihkan dari tempat sampah',
  force_delete: 'Menghapus permanen',
};

const RESOURCE_CONFIG: ReadonlyArray<{
  readonly subject: string;
  readonly label: string;
  readonly affixes: readonly string[];
}> = [
  {
    subject: 'document',
    label: 'dokumen arsip',
    affixes: ['view_any', 'view', 'create', 'update', 'delete', 'restore', 'force_delete'],
  },
  {
    subject: 'incoming_letter',
    label: 'surat masuk',
    affixes: ['view_any', 'view', 'create', 'update', 'delete', 'restore', 'force_delete'],
  },
  {
    subject: 'outgoing_letter',
    label: 'surat keluar',
    affixes: ['view_any', 'view', 'create', 'update', 'delete', 'restore', 'force_delete'],
  },
  {
    subject: 'research_permit_request',
    label: 'permohonan izin penelitian mahasiswa',
    affixes: ['view_any', 'view', 'update', 'delete'],
  },
  {
    subject: 'post',
    label: 'berita & dokumentasi',
    affixes: ['view_any', 'view', 'create', 'update', 'delete'],
  },
  {
    subject: 'post_category',
    label: 'kategori berita',
    affixes: ['view_any', 'view', 'create', 'update', 'delete'],
  },
  {
    subject: 'unit',
    label: 'struktur unit kerja',
    affixes: ['view_any', 'view', 'create', 'update', 'delete'],
  },
  {
    subject: 'user',
    label: 'pegawai & akun',
    affixes: ['view_any', 'view', 'create', 'update', 'delete'],
  },
  {
    subject: 'role',
    label: 'role & hak akses',
    affixes: ['view_any', 'view', 'create', 'update', 'delete'],
  },
  {
    subject: 'academic_year',
    label: 'tahun akademik',
    affixes: ['view_any', 'view', 'create', 'update', 'delete'],
  },
  {
    subject: 'document_category',
    label: 'kategori dokumen & alur persetujuan',
    affixes: ['view_any', 'view', 'create', 'update', 'delete'],
  },
  {
    subject: 'accreditation_criterion',
    label: 'kriteria akreditasi & borang',
    affixes: ['view_any', 'view', 'create', 'update', 'delete'],
  },
];

const WIDGET_DESCRIPTION_ID: Record<string, string> = {
  'view:dashboard_welcome_banner_widget': 'Menampilkan banner sapaan & ringkasan akun di dashboard',
  'view:dashboard_quick_actions_widget': 'Menampilkan tombol aksi cepat & pintasan di dashboard',
  'view:document_overview_widget': 'Menampilkan kartu KPI ringkasan dokumen di dashboard',
  'view:document_lifecycle_stats_widget':
    'Menampilkan distribusi siklus hidup dokumen di dashboard',
  'view:annual_published_document_chart_widget':
    'Menampilkan grafik publikasi dokumen tahunan di dashboard',
  'view:pending_approvals_widget': 'Menampilkan antrean Top 5 persetujuan menunggu di dashboard',
  'view:pending_letters_alert_widget':
    'Menampilkan kartu antrean surat masuk/keluar & izin penelitian di dashboard',
  'view:post_period_overview_widget': 'Menampilkan statistik publikasi berita di dashboard',
  'view:archive_completeness_alert_widget':
    'Menampilkan Radar Kelengkapan Arsip (Real-Time) di dashboard',
};

const CAPABILITY_DESCRIPTION_ID: Record<string, string> = {
  [PERMISSIONS.DOCUMENT_SCOPE_GLOBAL]: 'Cakupan baca lintas seluruh unit universitas (global)',
  [PERMISSIONS.DOCUMENT_SCOPE_SUBTREE]: 'Cakupan baca seluruh unit bawahan (subtree komando)',
  [PERMISSIONS.DOCUMENT_QUALITY_AUDIT]: 'Akses audit mutu & bukti borang lintas unit (SPMI)',
  [PERMISSIONS.DOCUMENT_VIEW_CONFIDENTIAL_ALL]: 'Melihat seluruh dokumen rahasia (confidential)',
  [PERMISSIONS.DOCUMENT_VIEW_CONFIDENTIAL_DOMAIN]:
    'Melihat dokumen rahasia pada domain/subtree bidang',
  [PERMISSIONS.DOCUMENT_DOWNLOAD_PRIVATE]: 'Mengunduh berkas asli dokumen privat/internal',
  [PERMISSIONS.DOCUMENT_APPROVE]: 'Menyetujui / merevisi tahapan alur approval dokumen',
  [PERMISSIONS.DOCUMENT_APPROVE_CENTRAL_ADMIN]:
    'Verifikasi administratif pusat & penomoran dokumen (Humas)',
  [PERMISSIONS.DOCUMENT_MANUAL_NUMBERING]: 'Menginput nomor dokumen manual (arsip terbit)',
  [PERMISSIONS.DOCUMENT_EXPORT_EXCEL]: 'Mengekspor data dokumen arsip ke Excel (.xlsx)',
  [PERMISSIONS.ARCHIVE_BULK_EXPORT_ZIP]: 'Mengunduh paket arsip dokumen/surat massal (.zip)',
  [PERMISSIONS.REMINDER_MANAGE_RECIPIENTS]:
    'Mengatur penerima notifikasi pengingat masa berlaku dokumen',
  [PERMISSIONS.LETTER_MANAGE_CENTRAL]:
    'Pengelola persuratan pusat (agenda, review surat keluar, disposisi, izin penelitian)',
  [PERMISSIONS.INCOMING_LETTER_EXPORT_EXCEL]: 'Mengekspor data surat masuk ke Excel (.xlsx)',
  [PERMISSIONS.OUTGOING_LETTER_EXPORT_EXCEL]: 'Mengekspor data surat keluar ke Excel (.xlsx)',
  [PERMISSIONS.BORANG_EXPORT_EXCEL]: 'Mengekspor indeks bukti borang akreditasi ke Excel (.xlsx)',
  [PERMISSIONS.BORANG_DOWNLOAD_BULK_ZIP]: 'Mengunduh paket ZIP bukti borang akreditasi',
  [PERMISSIONS.BORANG_CONFIGURE_ASSESSOR]:
    'Mengatur portal asesor akreditasi (passcode, jadwal, & rebuild borang)',
  [PERMISSIONS.POST_MODERATE]: 'Memoderasi, menerbitkan, dan mengelola kategori berita',
  [PERMISSIONS.POST_DOWNLOAD_ZIP]: 'Mengunduh paket ZIP foto dokumentasi berita',
  [PERMISSIONS.CMS_MANAGE_LANDING_PAGE]: 'Mengelola konten & aset CMS Landing Page publik',
  [PERMISSIONS.WIDGET_ARCHIVE_COMPLETENESS]:
    'Menampilkan Radar Kelengkapan Arsip (Real-Time) di dashboard',
  [PERMISSIONS.WIDGET_UNIT_ACTIVITY]:
    'Menampilkan grafik donut/pie aktivitas pengajuan dokumen & surat per unit di dashboard',
  [PERMISSIONS.SYSTEM_BACKUP_MANAGE]:
    'Mengelola backup sistem, jadwal otomatis, & pemicu scheduler',
  [PERMISSIONS.SYSTEM_BACKUP_RESTORE]: 'Melakukan restore atomik database & berkas backup',
  [PERMISSIONS.SYSTEM_HEALTH_VIEW]: 'Melihat halaman Kesehatan Sistem & status layanan runtime',
  [PERMISSIONS.AUDIT_LOG_VIEW]: 'Melihat halaman Riwayat Aktivitas (Audit Trail forensik)',
};

export { DASHBOARD_WIDGET_PERMISSIONS };

export interface SeedPermissionDefinition {
  name: string;
  group: string;
  description: string;
}

export function buildAllPermissionDefinitions(): SeedPermissionDefinition[] {
  const result: SeedPermissionDefinition[] = [];

  for (const cfg of RESOURCE_CONFIG) {
    for (const affix of cfg.affixes) {
      const actionLabel = AFFIX_LABEL_ID[affix] ?? affix;
      result.push({
        name: `${affix}:${cfg.subject}`,
        group: cfg.subject,
        description: `${actionLabel} ${cfg.label}`,
      });
    }
  }

  // Activity Log bersifat append-only
  result.push(
    {
      name: 'view_any:activity_log',
      group: 'activity_log',
      description: 'Melihat daftar Riwayat Aktivitas (Audit Trail)',
    },
    {
      name: 'view:activity_log',
      group: 'activity_log',
      description: 'Melihat detail & visual diff Riwayat Aktivitas',
    },
  );

  // Dashboard widgets
  for (const widgetPerm of DASHBOARD_WIDGET_PERMISSIONS) {
    result.push({
      name: widgetPerm,
      group: 'dashboard',
      description: WIDGET_DESCRIPTION_ID[widgetPerm] ?? `Akses widget dashboard ${widgetPerm}`,
    });
  }

  // Custom capability-based permissions
  for (const permName of Object.values(PERMISSIONS)) {
    const group = permName.includes('.') ? (permName.split('.')[0] ?? 'custom') : 'dashboard';
    result.push({
      name: permName,
      group,
      description: CAPABILITY_DESCRIPTION_ID[permName] ?? `Izin kapabilitas ${permName}`,
    });
  }

  // Deduplicate by name & pastikan 100% selaras ACTIVE_PERMISSION_SET
  const uniqueMap = new Map<string, SeedPermissionDefinition>();
  for (const item of result) {
    if (ACTIVE_PERMISSION_SET.has(item.name)) {
      uniqueMap.set(item.name, item);
    }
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
  PERMISSIONS.WIDGET_UNIT_ACTIVITY,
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
        PERMISSIONS.WIDGET_UNIT_ACTIVITY,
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
        PERMISSIONS.WIDGET_UNIT_ACTIVITY,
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
        'view_any:outgoing_letter',
        'view:outgoing_letter',
        'create:outgoing_letter',
        'update:outgoing_letter',
        'delete:outgoing_letter',
        'view_any:research_permit_request',
        'view:research_permit_request',
        'update:research_permit_request',
        'delete:research_permit_request',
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
        PERMISSIONS.WIDGET_UNIT_ACTIVITY,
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
      permissions: [...UNIT_LEADER_PERMISSIONS, PERMISSIONS.WIDGET_UNIT_ACTIVITY],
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
