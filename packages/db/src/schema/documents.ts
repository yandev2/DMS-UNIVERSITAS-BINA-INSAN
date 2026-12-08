import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { users } from './auth.js';
import { academicYears, accreditationCriteria, documentCategories } from './master.js';
import { units } from './units.js';

export const documents = pgTable(
  'documents',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    uuid: uuid('uuid').defaultRandom().notNull(),
    title: varchar('title', { length: 255 }).notNull(),
    slug: varchar('slug', { length: 255 }).notNull(),
    unitId: bigint('unit_id', { mode: 'number' })
      .notNull()
      .references(() => units.id, { onDelete: 'cascade' }),
    documentCategoryId: bigint('document_category_id', { mode: 'number' })
      .notNull()
      .references(() => documentCategories.id, { onDelete: 'cascade' }),
    academicYearId: bigint('academic_year_id', { mode: 'number' }).references(
      () => academicYears.id,
      { onDelete: 'set null' },
    ),
    uploadedBy: bigint('uploaded_by', { mode: 'number' })
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),

    // Penomoran Dokumen (Otomatis vs Manual Backdate)
    isManualNumber: boolean('is_manual_number').notNull().default(false),
    sequenceYear: integer('sequence_year'),
    sequenceNumber: integer('sequence_number'),
    documentNumber: varchar('document_number', { length: 150 }),

    // Tata Kelola Akses, Alur Approval & Snapshot Pengesahan
    visibility: varchar('visibility', { length: 30 }).notNull().default('internal'),
    status: varchar('status', { length: 30 }).notNull().default('draft'),
    currentStep: integer('current_step').notNull().default(0),
    totalSteps: integer('total_steps').notNull().default(0),
    finalApprovedBy: bigint('final_approved_by', { mode: 'number' }).references(() => users.id, {
      onDelete: 'set null',
    }),
    finalScanUploadedBy: bigint('final_scan_uploaded_by', { mode: 'number' }).references(
      () => users.id,
      { onDelete: 'set null' },
    ),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    finalScanUploadedAt: timestamp('final_scan_uploaded_at', { withTimezone: true }),
    signerNameSnapshot: varchar('signer_name_snapshot', { length: 255 }),
    signerPositionSnapshot: varchar('signer_position_snapshot', { length: 150 }),

    // Borang Akreditasi, TTD Basah, Masa Berlaku & Rantai Pembaruan Dokumen
    isBorang: boolean('is_borang').notNull().default(false),
    requiresWetSignature: boolean('requires_wet_signature').notNull().default(false),
    hasExpiry: boolean('has_expiry').notNull().default(false),
    issuedDate: date('issued_date').notNull(),
    expiredDate: date('expired_date'),
    reminderIntervals: jsonb('reminder_intervals').$type<string[] | null>(),
    reminderRecipients: jsonb('reminder_recipients').$type<string[] | null>(),
    replacesDocumentId: bigint('replaces_document_id', { mode: 'number' }).references(
      (): AnyPgColumn => documents.id,
      { onDelete: 'set null' },
    ),

    // Metadata Ekstensibel, Deskripsi & Statistik Akses
    customMetadata: jsonb('custom_metadata').$type<Record<string, unknown> | null>(),
    description: text('description'),
    viewsCount: integer('views_count').notNull().default(0),
    downloadsCount: integer('downloads_count').notNull().default(0),

    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('idx_documents_uuid').on(table.uuid),
    uniqueIndex('idx_documents_doc_number')
      .on(table.documentNumber)
      .where(sql`${table.deletedAt} IS NULL`),
    index('idx_documents_issued_date').on(table.issuedDate),
    index('idx_documents_unit_status').on(table.unitId, table.status),
    index('idx_documents_status_visibility').on(table.status, table.visibility),
    index('idx_documents_borang_lookup').on(
      table.isBorang,
      table.status,
      table.unitId,
      table.academicYearId,
    ),
    index('idx_documents_expiry_cron').on(table.hasExpiry, table.expiredDate, table.status),
    index('idx_documents_seq_lock').on(
      table.documentCategoryId,
      table.unitId,
      table.sequenceYear,
      table.sequenceNumber,
    ),
    index('idx_documents_uploader_status').on(table.uploadedBy, table.status),
    index('idx_documents_created_at').on(table.createdAt),
    index('idx_documents_deleted_at').on(table.deletedAt),
    index('idx_documents_status_created').on(table.status, table.createdAt),
    index('idx_documents_vis_created').on(table.visibility, table.createdAt),
    index('idx_documents_cat_created').on(table.documentCategoryId, table.createdAt),
    index('idx_documents_year_created').on(table.academicYearId, table.createdAt),
    index('idx_documents_expired_date').on(table.expiredDate),
    index('idx_documents_replaces_doc_id').on(table.replacesDocumentId),
  ],
);

export const documentFiles = pgTable(
  'document_files',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    documentId: bigint('document_id', { mode: 'number' })
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    uploadedBy: bigint('uploaded_by', { mode: 'number' }).references(() => users.id, {
      onDelete: 'set null',
    }),
    isPrimary: boolean('is_primary').notNull().default(true),
    label: varchar('label', { length: 150 }),
    orderIndex: integer('order_index').notNull().default(1),
    version: integer('version').notNull().default(1),

    // Penamaan Otomatis & Penyimpanan Dual-File (Draft vs Stamped Official)
    originalFileName: varchar('original_file_name', { length: 255 }).notNull(),
    standardizedFileName: varchar('standardized_file_name', { length: 255 }).notNull(),
    originalFilePath: varchar('original_file_path', { length: 500 }).notNull(),
    stampedFilePath: varchar('stamped_file_path', { length: 500 }),
    disk: varchar('disk', { length: 20 }).notNull().default('private'),

    // Atribut Teknis & Validasi Integritas Berkas
    mimeType: varchar('mime_type', { length: 100 }).notNull(),
    fileExtension: varchar('file_extension', { length: 20 }).notNull(),
    fileSize: bigint('file_size', { mode: 'number' }).notNull(),
    pageCount: integer('page_count'),
    fileHashSha256: varchar('file_hash_sha256', { length: 64 }),
    stampedFileHashSha256: varchar('stamped_file_hash_sha256', { length: 64 }),
    isActive: boolean('is_active').notNull().default(true),

    // Sinkronisasi Cloud (Google Drive Backup)
    googleDriveId: varchar('google_drive_id', { length: 255 }),
    googleDriveUrl: varchar('google_drive_url', { length: 500 }),
    isSynced: boolean('is_synced').notNull().default(false),
    syncedAt: timestamp('synced_at', { withTimezone: true }),

    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_doc_files_disk').on(table.disk),
    index('idx_doc_files_hash').on(table.fileHashSha256),
    index('idx_doc_files_stamped_hash').on(table.stampedFileHashSha256),
    index('idx_doc_files_gdrive_id').on(table.googleDriveId),
    index('idx_doc_files_doc_active_primary').on(table.documentId, table.isActive, table.isPrimary),
    index('idx_doc_files_doc_order').on(table.documentId, table.orderIndex),
    index('idx_doc_files_version').on(table.documentId, table.version),
    index('idx_doc_files_gdrive_sync').on(table.isSynced, table.isActive),
  ],
);

export const documentApprovals = pgTable(
  'document_approvals',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    documentId: bigint('document_id', { mode: 'number' })
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    revisionRound: integer('revision_round').notNull().default(1),
    stepOrder: integer('step_order').notNull(),
    approverRole: varchar('approver_role', { length: 100 }).notNull(),
    targetUnitId: bigint('target_unit_id', { mode: 'number' }).references(() => units.id, {
      onDelete: 'set null',
    }),
    status: varchar('status', { length: 30 }).notNull().default('waiting'),
    approvedBy: bigint('approved_by', { mode: 'number' }).references(() => users.id, {
      onDelete: 'set null',
    }),
    approverPositionSnapshot: varchar('approver_position_snapshot', { length: 150 }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_doc_approvals_timeline').on(table.documentId, table.revisionRound, table.stepOrder),
    uniqueIndex('idx_doc_approvals_round_step_unique').on(
      table.documentId,
      table.revisionRound,
      table.stepOrder,
    ),
    index('idx_doc_approvals_queue_widget').on(
      table.status,
      table.approverRole,
      table.targetUnitId,
    ),
    index('idx_doc_approvals_user_status').on(table.approvedBy, table.status),
    // Index baru untuk mempercepat evaluasi isUserInvolvedInDocument() pada skala jutaan baris
    index('idx_doc_approvals_doc_role').on(table.documentId, table.approverRole),
    index('idx_doc_approvals_approved_by').on(table.approvedBy),
  ],
);

export const criterionDocument = pgTable(
  'criterion_document',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    documentId: bigint('document_id', { mode: 'number' })
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    accreditationCriterionId: bigint('accreditation_criterion_id', { mode: 'number' })
      .notNull()
      .references(() => accreditationCriteria.id, { onDelete: 'cascade' }),
    indicatorCode: varchar('indicator_code', { length: 50 }),
    orderIndex: integer('order_index').notNull().default(1),
    note: varchar('note', { length: 255 }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_crit_doc_unique').on(table.documentId, table.accreditationCriterionId),
    index('idx_crit_doc_reverse').on(
      table.accreditationCriterionId,
      table.orderIndex,
      table.documentId,
    ),
  ],
);

export const reminderLogs = pgTable(
  'reminder_logs',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    documentId: bigint('document_id', { mode: 'number' })
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    recipientUserId: bigint('recipient_user_id', { mode: 'number' }).references(() => users.id, {
      onDelete: 'set null',
    }),
    recipientEmail: varchar('recipient_email', { length: 255 }).notNull(),
    intervalType: varchar('interval_type', { length: 20 }).notNull(),
    sentDate: date('sent_date').notNull(),
    expiredDateSnapshot: date('expired_date_snapshot'),
    sentAt: timestamp('sent_at', { withTimezone: true }).notNull(),
    isSuccess: boolean('is_success').notNull().default(true),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_reminder_logs_sent_date').on(table.sentDate),
    index('idx_reminder_logs_doc_interval').on(table.documentId, table.intervalType),
    index('idx_reminder_logs_lookup').on(
      table.documentId,
      table.recipientEmail,
      table.intervalType,
      table.expiredDateSnapshot,
      table.isSuccess,
    ),
  ],
);

export const documentShares = pgTable(
  'document_shares',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    documentId: bigint('document_id', { mode: 'number' })
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    targetUserId: bigint('target_user_id', { mode: 'number' }).references(() => users.id, {
      onDelete: 'cascade',
    }),
    targetUnitId: bigint('target_unit_id', { mode: 'number' }).references(() => units.id, {
      onDelete: 'cascade',
    }),
    permissionType: varchar('permission_type', { length: 30 }).notNull().default('read'),
    sharedBy: bigint('shared_by', { mode: 'number' }).references(() => users.id, {
      onDelete: 'set null',
    }),
    note: text('note'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_doc_shares_doc').on(table.documentId),
    index('idx_doc_shares_user').on(table.targetUserId, table.documentId),
    index('idx_doc_shares_unit').on(table.targetUnitId, table.documentId),
  ],
);
