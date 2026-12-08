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
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { users } from './auth.js';
import { academicYears, accreditationCriteria } from './master.js';
import { units } from './units.js';

export const incomingLetters = pgTable(
  'incoming_letters',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    uuid: uuid('uuid').defaultRandom().notNull(),
    unitId: bigint('unit_id', { mode: 'number' })
      .notNull()
      .references(() => units.id, { onDelete: 'restrict' }),
    academicYearId: bigint('academic_year_id', { mode: 'number' }).references(
      () => academicYears.id,
      { onDelete: 'set null' },
    ),

    // Rantai Korespondensi Dua Arah & Borang
    threadUuid: uuid('thread_uuid'),
    replyToLetterType: varchar('reply_to_letter_type', { length: 32 }),
    replyToLetterId: bigint('reply_to_letter_id', { mode: 'number' }),
    relationType: varchar('relation_type', { length: 32 }),
    isBorang: boolean('is_borang').notNull().default(false),

    registeredBy: bigint('registered_by', { mode: 'number' })
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),

    senderName: varchar('sender_name', { length: 255 }).notNull(),
    externalLetterNumber: varchar('external_letter_number', { length: 255 }),
    externalLetterDate: date('external_letter_date'),
    receivedDate: date('received_date').notNull(),

    agendaNumber: varchar('agenda_number', { length: 255 }),
    sequenceYear: smallint('sequence_year'),
    sequenceNumber: integer('sequence_number'),

    subject: varchar('subject', { length: 255 }).notNull(),
    summary: text('summary'),
    priority: varchar('priority', { length: 30 }).notNull().default('biasa'),
    status: varchar('status', { length: 30 }).notNull().default('in_progress'),
    currentStep: smallint('current_step').notNull().default(1),
    totalSteps: smallint('total_steps').notNull().default(0),

    originalFilePath: varchar('original_file_path', { length: 500 }),
    stampedFilePath: varchar('stamped_file_path', { length: 500 }),
    fileName: varchar('file_name', { length: 255 }),

    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('idx_incoming_uuid_unique').on(table.uuid),
    uniqueIndex('idx_incoming_agenda_number_unique')
      .on(table.agendaNumber)
      .where(sql`${table.deletedAt} IS NULL`),
    index('idx_incoming_unit_seq').on(table.unitId, table.sequenceYear, table.sequenceNumber),
    index('idx_incoming_status_step').on(table.status, table.currentStep),
    index('idx_incoming_created_at').on(table.createdAt),
    index('idx_incoming_status_created').on(table.status, table.createdAt),
    index('idx_incoming_unit_created').on(table.unitId, table.createdAt),
    index('idx_incoming_reg_created').on(table.registeredBy, table.createdAt),
    index('idx_incoming_borang_unit_date').on(table.isBorang, table.unitId, table.receivedDate),
    index('idx_incoming_thread_uuid').on(table.threadUuid),
    index('idx_incoming_reply_to').on(table.replyToLetterType, table.replyToLetterId),
  ],
);

export const incomingLetterRecipients = pgTable(
  'incoming_letter_recipients',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    incomingLetterId: bigint('incoming_letter_id', { mode: 'number' })
      .notNull()
      .references(() => incomingLetters.id, { onDelete: 'cascade' }),
    stepOrder: smallint('step_order').notNull(),
    recipientUserId: bigint('recipient_user_id', { mode: 'number' })
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    targetUnitId: bigint('target_unit_id', { mode: 'number' }).references(() => units.id, {
      onDelete: 'set null',
    }),
    recipientPositionSnapshot: varchar('recipient_position_snapshot', { length: 255 }),
    instructionNote: text('instruction_note'),
    dispositionNote: text('disposition_note'),
    status: varchar('status', { length: 30 }).notNull().default('waiting'),
    notifiedAt: timestamp('notified_at', { withTimezone: true }),
    openedAt: timestamp('opened_at', { withTimezone: true }),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_inc_recip_step').on(table.incomingLetterId, table.stepOrder),
    index('idx_inc_recip_user_status').on(table.recipientUserId, table.status),
    index('idx_inc_recip_turn_lookup').on(
      table.recipientUserId,
      table.status,
      table.incomingLetterId,
      table.stepOrder,
    ),
    index('idx_inc_recip_user_step_letter').on(
      table.recipientUserId,
      table.stepOrder,
      table.incomingLetterId,
    ),
  ],
);

export const outgoingLetters = pgTable(
  'outgoing_letters',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    uuid: uuid('uuid').defaultRandom().notNull(),
    unitId: bigint('unit_id', { mode: 'number' })
      .notNull()
      .references(() => units.id, { onDelete: 'restrict' }),
    academicYearId: bigint('academic_year_id', { mode: 'number' }).references(
      () => academicYears.id,
      { onDelete: 'set null' },
    ),

    // Rantai Korespondensi Dua Arah & Borang
    threadUuid: uuid('thread_uuid'),
    replyToLetterType: varchar('reply_to_letter_type', { length: 32 }),
    replyToLetterId: bigint('reply_to_letter_id', { mode: 'number' }),
    relationType: varchar('relation_type', { length: 32 }),
    isBorang: boolean('is_borang').notNull().default(false),

    createdBy: bigint('created_by', { mode: 'number' })
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    reviewedBy: bigint('reviewed_by', { mode: 'number' }).references(() => users.id, {
      onDelete: 'set null',
    }),
    finalScanUploadedBy: bigint('final_scan_uploaded_by', { mode: 'number' }).references(
      () => users.id,
      { onDelete: 'set null' },
    ),

    destinationOrganization: varchar('destination_organization', { length: 255 }).notNull(),
    subject: varchar('subject', { length: 255 }).notNull(),
    description: text('description'),
    letterDate: date('letter_date').notNull(),

    letterNumber: varchar('letter_number', { length: 255 }),
    sequenceYear: smallint('sequence_year'),
    sequenceNumber: integer('sequence_number'),

    status: varchar('status', { length: 30 }).notNull().default('pending_humas'),
    requiresWetSignature: boolean('requires_wet_signature').notNull().default(false),
    reviewNote: text('review_note'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    finalScanUploadedAt: timestamp('final_scan_uploaded_at', { withTimezone: true }),

    originalFilePath: varchar('original_file_path', { length: 500 }),
    stampedFilePath: varchar('stamped_file_path', { length: 500 }),
    fileName: varchar('file_name', { length: 255 }),

    // Jejak Izin Penelitian Mahasiswa
    permitRequestCode: varchar('permit_request_code', { length: 32 }),
    permitStudentNim: varchar('permit_student_nim', { length: 30 }),

    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('idx_outgoing_uuid_unique').on(table.uuid),
    uniqueIndex('idx_outgoing_letter_number_unique')
      .on(table.letterNumber)
      .where(sql`${table.deletedAt} IS NULL`),
    uniqueIndex('idx_outgoing_permit_req_code_unique')
      .on(table.permitRequestCode)
      .where(sql`${table.deletedAt} IS NULL`),
    index('idx_outgoing_unit_seq').on(table.unitId, table.sequenceYear, table.sequenceNumber),
    index('idx_outgoing_status_unit').on(table.status, table.unitId),
    index('idx_outgoing_created_at').on(table.createdAt),
    index('idx_outgoing_status_created').on(table.status, table.createdAt),
    index('idx_outgoing_unit_created').on(table.unitId, table.createdAt),
    index('idx_outgoing_creator_created').on(table.createdBy, table.createdAt),
    index('idx_outgoing_borang_status_unit').on(
      table.isBorang,
      table.status,
      table.unitId,
      table.letterDate,
    ),
    index('idx_outgoing_permit_student_nim').on(table.permitStudentNim),
    index('idx_outgoing_thread_uuid').on(table.threadUuid),
    index('idx_outgoing_reply_to').on(table.replyToLetterType, table.replyToLetterId),
  ],
);

export const criterionIncomingLetter = pgTable(
  'criterion_incoming_letter',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    incomingLetterId: bigint('incoming_letter_id', { mode: 'number' })
      .notNull()
      .references(() => incomingLetters.id, { onDelete: 'cascade' }),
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
    uniqueIndex('idx_crit_inc_letter_unique').on(
      table.incomingLetterId,
      table.accreditationCriterionId,
    ),
    index('idx_crit_inc_letter_reverse').on(
      table.accreditationCriterionId,
      table.orderIndex,
      table.incomingLetterId,
    ),
  ],
);

export const criterionOutgoingLetter = pgTable(
  'criterion_outgoing_letter',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    outgoingLetterId: bigint('outgoing_letter_id', { mode: 'number' })
      .notNull()
      .references(() => outgoingLetters.id, { onDelete: 'cascade' }),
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
    uniqueIndex('idx_crit_out_letter_unique').on(
      table.outgoingLetterId,
      table.accreditationCriterionId,
    ),
    index('idx_crit_out_letter_reverse').on(
      table.accreditationCriterionId,
      table.orderIndex,
      table.outgoingLetterId,
    ),
  ],
);

export const researchPermitRequests = pgTable(
  'research_permit_requests',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    uuid: uuid('uuid').defaultRandom().notNull(),
    requestCode: varchar('request_code', { length: 32 }).notNull(),
    studentName: varchar('student_name', { length: 150 }).notNull(),
    nim: varchar('nim', { length: 30 }).notNull(),
    phone: varchar('phone', { length: 25 }),
    unitId: bigint('unit_id', { mode: 'number' })
      .notNull()
      .references(() => units.id, { onDelete: 'restrict' }),
    academicYearId: bigint('academic_year_id', { mode: 'number' }).references(
      () => academicYears.id,
      { onDelete: 'set null' },
    ),
    destinationAttention: varchar('destination_attention', { length: 255 }),
    researchLocation: varchar('research_location', { length: 255 }).notNull(),
    researchTitle: varchar('research_title', { length: 500 }).notNull(),
    status: varchar('status', { length: 32 }).notNull().default('pending_humas'),
    rejectionReason: text('rejection_reason'),
    errorMessage: text('error_message'),
    adminNotes: text('admin_notes'),
    generationOptions: jsonb('generation_options').$type<Record<string, unknown> | null>(),
    processedBy: bigint('processed_by', { mode: 'number' }).references(() => users.id, {
      onDelete: 'set null',
    }),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_research_permit_uuid_unique').on(table.uuid),
    uniqueIndex('idx_research_permit_code_unique').on(table.requestCode),
    index('idx_research_permit_nim').on(table.nim),
    index('idx_research_permit_status').on(table.status),
    index('idx_research_permit_status_created').on(table.status, table.createdAt),
  ],
);
