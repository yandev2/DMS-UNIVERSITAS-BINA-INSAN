import {
  bigint,
  bigserial,
  boolean,
  date,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { users } from './auth.js';
import { academicYears, accreditationCriteria } from './master.js';
import { units } from './units.js';

export const borangEvidences = pgTable(
  'borang_evidences',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    uuid: uuid('uuid').defaultRandom().notNull(),
    sourceType: varchar('source_type', { length: 32 }).notNull(),
    sourceId: bigint('source_id', { mode: 'number' }).notNull(),
    unitId: bigint('unit_id', { mode: 'number' })
      .notNull()
      .references(() => units.id, { onDelete: 'restrict' }),
    academicYearId: bigint('academic_year_id', { mode: 'number' }).references(
      () => academicYears.id,
      { onDelete: 'set null' },
    ),
    uploadedBy: bigint('uploaded_by', { mode: 'number' }).references(() => users.id, {
      onDelete: 'set null',
    }),

    referenceNumber: varchar('reference_number', { length: 255 }),
    title: varchar('title', { length: 255 }).notNull(),
    description: text('description'),
    categoryLabel: varchar('category_label', { length: 120 }).notNull().default('-'),
    originOrDestination: varchar('origin_or_destination', { length: 255 }),
    visibility: varchar('visibility', { length: 32 }).notNull().default('internal'),

    issuedDate: date('issued_date'),
    hasExpiry: boolean('has_expiry').notNull().default(false),
    expiredDate: date('expired_date'),

    signerName: varchar('signer_name', { length: 255 }),
    signerPosition: varchar('signer_position', { length: 255 }),

    fileDisk: varchar('file_disk', { length: 32 }).notNull().default('private'),
    filePath: varchar('file_path', { length: 500 }),
    fileExtension: varchar('file_extension', { length: 16 }),
    fileSize: bigint('file_size', { mode: 'number' }),
    isStamped: boolean('is_stamped').notNull().default(false),

    isEligible: boolean('is_eligible').notNull().default(false),
    viewsCount: bigint('views_count', { mode: 'number' }).notNull().default(0),
    downloadsCount: bigint('downloads_count', { mode: 'number' }).notNull().default(0),

    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_borang_evidences_uuid_unique').on(table.uuid),
    uniqueIndex('idx_borang_evidences_source_unique').on(table.sourceType, table.sourceId),
    index('idx_borang_evidences_portal').on(
      table.isEligible,
      table.unitId,
      table.issuedDate,
      table.title,
    ),
    index('idx_borang_evidences_source_unit').on(table.isEligible, table.sourceType, table.unitId),
    index('idx_borang_evidences_year_unit').on(
      table.isEligible,
      table.academicYearId,
      table.unitId,
    ),
  ],
);

export const borangEvidenceCriterion = pgTable(
  'borang_evidence_criterion',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    borangEvidenceId: bigint('borang_evidence_id', { mode: 'number' })
      .notNull()
      .references(() => borangEvidences.id, { onDelete: 'cascade' }),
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
    uniqueIndex('idx_borang_ev_crit_unique').on(
      table.borangEvidenceId,
      table.accreditationCriterionId,
    ),
    index('idx_borang_ev_crit_reverse').on(
      table.accreditationCriterionId,
      table.orderIndex,
      table.borangEvidenceId,
    ),
  ],
);
