import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  date,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { users } from './auth.js';
import { documents } from './documents.js';

export const units = pgTable(
  'units',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    name: varchar('name', { length: 150 }).notNull(),
    code: varchar('code', { length: 50 }).notNull(),
    type: varchar('type', { length: 30 }).notNull().default('prodi'),
    degreeLevel: varchar('degree_level', { length: 20 }),
    parentId: bigint('parent_id', { mode: 'number' }).references((): AnyPgColumn => units.id, {
      onDelete: 'set null',
    }),
    /**
     * Garis komando terdenormalisasi untuk query subtree instan (contoh: REKTORAT.WAREK1.BAAK).
     * Dilengkapi B-Tree index varchar_pattern_ops di migrasi SQL native PostgreSQL.
     */
    materializedPath: varchar('materialized_path', { length: 1000 }).notNull().default(''),
    primaryDomain: varchar('primary_domain', { length: 50 }),
    headUserId: bigint('head_user_id', { mode: 'number' }).references((): AnyPgColumn => users.id, {
      onDelete: 'set null',
    }),

    // Atribut Akreditasi Program Studi / Institusi
    accreditationGrade: varchar('accreditation_grade', { length: 50 }),
    accreditationBody: varchar('accreditation_body', { length: 100 }),
    accreditationInstrument: varchar('accreditation_instrument', { length: 100 }),
    accreditationSkNumber: varchar('accreditation_sk_number', { length: 150 }),
    accreditationExpiredDate: date('accreditation_expired_date'),
    accreditationDocumentId: bigint('accreditation_document_id', { mode: 'number' }).references(
      (): AnyPgColumn => documents.id,
      { onDelete: 'set null' },
    ),

    // Portal Akses Asesor Akreditasi Publik
    isAssessorAccessActive: boolean('is_assessor_access_active').notNull().default(false),
    assessorAccessStart: date('assessor_access_start'),
    assessorAccessEnd: date('assessor_access_end'),
    assessorPasscode: varchar('assessor_passcode', { length: 255 }),
    assessorNotes: text('assessor_notes'),

    // Metadata & Template Surat Izin Penelitian Mahasiswa
    description: text('description'),
    researchPermitTemplatePath: varchar('research_permit_template_path', { length: 255 }),
    researchPermitTemplateName: varchar('research_permit_template_name', { length: 255 }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('idx_units_code_unique')
      .on(table.code)
      .where(sql`${table.deletedAt} IS NULL`),
    index('idx_units_type_active').on(table.type, table.isActive),
    index('idx_units_head_user_id').on(table.headUserId),
    index('idx_units_parent_id').on(table.parentId),
    index('idx_units_accred_expiry').on(table.accreditationExpiredDate),
    index('idx_units_accred_doc_id').on(table.accreditationDocumentId),
    index('idx_units_accred_instrument').on(table.accreditationInstrument),
    index('idx_units_assessor_window').on(
      table.isAssessorAccessActive,
      table.assessorAccessStart,
      table.assessorAccessEnd,
    ),
  ],
);

export type UnitRow = typeof units.$inferSelect;
export type NewUnitRow = typeof units.$inferInsert;
