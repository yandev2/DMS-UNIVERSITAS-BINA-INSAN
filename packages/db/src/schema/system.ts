import {
  bigint,
  bigserial,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { users } from './auth.js';

export const activityLog = pgTable(
  'activity_log',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    logName: varchar('log_name', { length: 255 }),
    description: text('description').notNull(),
    subjectType: varchar('subject_type', { length: 255 }),
    subjectId: bigint('subject_id', { mode: 'number' }),
    event: varchar('event', { length: 100 }),
    causerType: varchar('causer_type', { length: 255 }),
    causerId: bigint('causer_id', { mode: 'number' }),
    attributeChanges: jsonb('attribute_changes').$type<Record<string, unknown> | null>(),
    properties: jsonb('properties').$type<Record<string, unknown> | null>(),
    ipAddress: varchar('ip_address', { length: 45 }),
    userAgent: text('user_agent'),
    batchUuid: uuid('batch_uuid'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_activity_log_subject').on(table.subjectType, table.subjectId),
    index('idx_activity_log_causer').on(table.causerType, table.causerId),
    index('idx_activity_log_ip').on(table.ipAddress),
    index('idx_activity_log_subject_timeline').on(
      table.subjectType,
      table.subjectId,
      table.createdAt,
    ),
    index('idx_activity_log_causer_timeline').on(table.causerType, table.causerId, table.createdAt),
    index('idx_activity_log_name_event').on(table.logName, table.event),
    index('idx_activity_log_created_at').on(table.createdAt),
    index('idx_activity_log_logname_created').on(table.logName, table.createdAt),
    index('idx_activity_log_event_created').on(table.event, table.createdAt),
    index('idx_activity_log_logname_event_created').on(table.logName, table.event, table.createdAt),
  ],
);

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    type: varchar('type', { length: 255 }).notNull(),
    notifiableType: varchar('notifiable_type', { length: 255 }).notNull().default('User'),
    notifiableId: bigint('notifiable_id', { mode: 'number' }).notNull(),
    data: jsonb('data').$type<Record<string, unknown>>().notNull(),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_notifications_unread_lookup').on(
      table.notifiableType,
      table.notifiableId,
      table.readAt,
    ),
    index('idx_notifications_created_at').on(table.createdAt),
  ],
);

export const bulkExports = pgTable(
  'bulk_exports',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    uuid: uuid('uuid').defaultRandom().notNull(),
    userId: bigint('user_id', { mode: 'number' })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    moduleType: varchar('module_type', { length: 50 }).notNull(),
    recordIds: jsonb('record_ids').$type<unknown>().notNull(),
    totalFiles: integer('total_files').notNull().default(0),
    zipFileName: varchar('zip_file_name', { length: 255 }).notNull(),
    zipFilePath: varchar('zip_file_path', { length: 500 }),
    disk: varchar('disk', { length: 30 }).notNull().default('private'),
    fileSizeBytes: bigint('file_size_bytes', { mode: 'number' }).notNull().default(0),
    status: varchar('status', { length: 30 }).notNull().default('pending'),
    errorMessage: text('error_message'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    downloadedAt: timestamp('downloaded_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_bulk_exports_uuid_unique').on(table.uuid),
    index('idx_bulk_exports_module_type').on(table.moduleType),
    index('idx_bulk_exports_status').on(table.status),
    index('idx_bulk_exports_expires_at').on(table.expiresAt),
  ],
);
