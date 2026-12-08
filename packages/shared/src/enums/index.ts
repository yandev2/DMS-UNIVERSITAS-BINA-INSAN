export const ACCREDITATION_INSTRUMENTS = [
  'BAN-PT',
  'LAM-INFOKOM',
  'LAMEMBA',
  'LAM-TEKNIK',
  'LAMDIK',
  'LAMSAMA',
  'LAM-PTKes',
  'Akreditasi Internasional',
  'Instrumen Khusus / Lainnya',
] as const;
export type AccreditationInstrument = (typeof ACCREDITATION_INSTRUMENTS)[number];

export const ACCREDITATION_INSTRUMENT_LABELS: Record<AccreditationInstrument, string> = {
  'BAN-PT': 'BAN-PT (Institusi & Umum)',
  'LAM-INFOKOM': 'LAM-INFOKOM (Informatika & Komputer)',
  LAMEMBA: 'LAMEMBA (Ekonomi, Manajemen & Bisnis)',
  'LAM-TEKNIK': 'LAM-TEKNIK (Keteknikan & Rekayasa)',
  LAMDIK: 'LAMDIK (Kependidikan)',
  LAMSAMA: 'LAMSAMA (Sains Alam & Ilmu Formal)',
  'LAM-PTKes': 'LAM-PTKes (Kesehatan)',
  'Akreditasi Internasional': 'Akreditasi Internasional',
  'Instrumen Khusus / Lainnya': 'Instrumen Khusus / Lainnya',
};

export const ACCREDITATION_GRADES = [
  'Unggul',
  'Baik Sekali',
  'Baik',
  'A',
  'B',
  'C',
  'Terakreditasi',
  'Terakreditasi Sementara',
] as const;
export type AccreditationGrade = (typeof ACCREDITATION_GRADES)[number];

export const ACCREDITATION_BODIES = [
  'BAN-PT',
  'LAM-INFOKOM',
  'LAMEMBA',
  'LAM-TEKNIK',
  'LAMDIK',
  'LAMSAMA',
  'LAM-PTKes',
  'Akreditasi Internasional',
] as const;
export type AccreditationBody = (typeof ACCREDITATION_BODIES)[number];

export const DOCUMENT_STATUSES = [
  'draft',
  'pending',
  'revision',
  'waiting_signature',
  'approved',
  'rejected',
  'expired',
  'archived',
] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

export const APPROVAL_STATUSES = [
  'waiting',
  'pending',
  'approved',
  'revision',
  'rejected',
] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export const VISIBILITY_LEVELS = ['public', 'internal', 'confidential'] as const;
export type VisibilityLevel = (typeof VISIBILITY_LEVELS)[number];

export const STAMPING_POSITIONS = [
  'top_right',
  'top_left',
  'bottom_center',
  'footer',
  'none',
] as const;
export type StampingPosition = (typeof STAMPING_POSITIONS)[number];

export const REMINDER_INTERVALS = ['h60', 'h30', 'h7'] as const;
export type ReminderInterval = (typeof REMINDER_INTERVALS)[number];

export const STORAGE_DISKS = ['private', 'public'] as const;
export type StorageDisk = (typeof STORAGE_DISKS)[number];

export const UNIT_TYPES = [
  'rektorat',
  'pimpinan',
  'fakultas',
  'prodi',
  'biro',
  'lembaga',
  'upt',
  'unit_pendukung',
] as const;
export type UnitType = (typeof UNIT_TYPES)[number];

export const DEGREE_LEVELS = ['D3', 'D4', 'S1', 'S2', 'S3', 'Profesi'] as const;
export type DegreeLevel = (typeof DEGREE_LEVELS)[number];

export const CATEGORY_DOMAINS = [
  'academic',
  'student_affairs',
  'research_community',
  'hr_finance',
  'governance_cooperation',
  'senate_policy',
  'quality_assurance',
  'general',
] as const;
export type CategoryDomain = (typeof CATEGORY_DOMAINS)[number];

export const ROLE_NAMES = [
  'super_admin',
  'rektor',
  'warek_1',
  'warek_2',
  'ketua_senat',
  'ketua_spmi',
  'staf_spmi',
  'humas',
  'dekan',
  'kaprodi',
  'kepala_unit',
  'staf_unit',
] as const;
export type RoleName = (typeof ROLE_NAMES)[number];

export const APPROVER_ROLES = [
  'kaprodi',
  'kepala_unit',
  'dekan',
  'humas',
  'ketua_spmi',
  'ketua_senat',
  'warek_1',
  'warek_2',
  'rektor',
] as const;
export type ApproverRole = (typeof APPROVER_ROLES)[number];

export const INCOMING_LETTER_STATUSES = ['in_progress', 'completed'] as const;
export type IncomingLetterStatus = (typeof INCOMING_LETTER_STATUSES)[number];

export const INCOMING_RECIPIENT_STATUSES = ['waiting', 'unread', 'read'] as const;
export type IncomingRecipientStatus = (typeof INCOMING_RECIPIENT_STATUSES)[number];

export const OUTGOING_LETTER_STATUSES = [
  'pending_humas',
  'revision',
  'waiting_signature',
  'published',
  'rejected',
] as const;
export type OutgoingLetterStatus = (typeof OUTGOING_LETTER_STATUSES)[number];

export const LETTER_PRIORITIES = ['biasa', 'penting', 'segera', 'rahasia'] as const;
export type LetterPriority = (typeof LETTER_PRIORITIES)[number];

export const CORRESPONDENCE_LETTER_TYPES = ['incoming_letter', 'outgoing_letter'] as const;
export type CorrespondenceLetterType = (typeof CORRESPONDENCE_LETTER_TYPES)[number];

export const LETTER_RELATION_TYPES = ['reply', 'follow_up', 'revision'] as const;
export type LetterRelationType = (typeof LETTER_RELATION_TYPES)[number];

export const RESEARCH_PERMIT_STATUSES = ['pending_humas', 'queued', 'rejected'] as const;
export type ResearchPermitStatus = (typeof RESEARCH_PERMIT_STATUSES)[number];

export const BORANG_SOURCE_TYPES = ['document', 'incoming_letter', 'outgoing_letter'] as const;
export type BorangSourceType = (typeof BORANG_SOURCE_TYPES)[number];

export const POST_STATUSES = [
  'draft',
  'pending_review',
  'revision',
  'published',
  'archived',
] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

export const POST_PERIODS = ['daily', 'weekly', 'monthly'] as const;
export type PostPeriod = (typeof POST_PERIODS)[number];

export const BULK_EXPORT_STATUSES = ['pending', 'processing', 'completed', 'failed'] as const;
export type BulkExportStatus = (typeof BULK_EXPORT_STATUSES)[number];
