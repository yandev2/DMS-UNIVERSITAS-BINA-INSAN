import { sql } from 'drizzle-orm';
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
import { documents } from './documents.js';
import { academicYears } from './master.js';
import { units } from './units.js';

export const postCategories = pgTable(
  'post_categories',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    name: varchar('name', { length: 100 }).notNull(),
    slug: varchar('slug', { length: 100 }).notNull(),
    color: varchar('color', { length: 50 }).notNull().default('blue'),
    description: text('description'),
    orderIndex: integer('order_index').notNull().default(1),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_post_categories_slug_unique').on(table.slug),
    index('idx_post_categories_active_order').on(table.isActive, table.orderIndex),
  ],
);

export const posts = pgTable(
  'posts',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    title: varchar('title', { length: 255 }).notNull(),
    slug: varchar('slug', { length: 255 }).notNull(),
    postCategoryId: bigint('post_category_id', { mode: 'number' })
      .notNull()
      .references(() => postCategories.id, { onDelete: 'cascade' }),
    period: varchar('period', { length: 20 }).notNull().default('daily'),
    unitId: bigint('unit_id', { mode: 'number' })
      .notNull()
      .references(() => units.id, { onDelete: 'cascade' }),
    academicYearId: bigint('academic_year_id', { mode: 'number' }).references(
      () => academicYears.id,
      { onDelete: 'set null' },
    ),
    authorId: bigint('author_id', { mode: 'number' })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),

    // Konten Utama & Metadata Kegiatan
    thumbnailUrl: varchar('thumbnail_url', { length: 500 }),
    thumbnailCaption: varchar('thumbnail_caption', { length: 255 }),
    eventDate: date('event_date'),
    eventLocation: varchar('event_location', { length: 255 }),
    excerpt: text('excerpt'),
    content: text('content').notNull(),
    status: varchar('status', { length: 30 }).notNull().default('draft'),

    // Alur Moderasi Terpusat
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    approvedBy: bigint('approved_by', { mode: 'number' }).references(() => users.id, {
      onDelete: 'set null',
    }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    moderationNote: text('moderation_note'),

    // Penayangan, Galeri Dokumentasi & Sorotan Portal Publik
    publishedAt: timestamp('published_at', { withTimezone: true }),
    photosCount: integer('photos_count').notNull().default(0),
    allowPublicZipDownload: boolean('allow_public_zip_download').notNull().default(true),
    viewsCount: integer('views_count').notNull().default(0),
    sharesCount: integer('shares_count').notNull().default(0),
    zipDownloadsCount: integer('zip_downloads_count').notNull().default(0),
    isFeatured: boolean('is_featured').notNull().default(false),
    isPinned: boolean('is_pinned').notNull().default(false),
    isBorang: boolean('is_borang').notNull().default(false),

    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('idx_posts_slug_unique')
      .on(table.slug)
      .where(sql`${table.deletedAt} IS NULL`),
    index('idx_posts_public_feed').on(table.status, table.publishedAt),
    index('idx_posts_unit_status_event').on(table.unitId, table.status, table.eventDate),
    index('idx_posts_academic_year_unit').on(table.academicYearId, table.unitId),
    index('idx_posts_category_feed').on(table.postCategoryId, table.status, table.publishedAt),
    index('idx_posts_featured_pinned').on(
      table.status,
      table.isFeatured,
      table.isPinned,
      table.publishedAt,
    ),
    index('idx_posts_author_status').on(table.authorId, table.status),
    index('idx_posts_deleted_at').on(table.deletedAt),
    index('idx_posts_borang_status').on(table.isBorang, table.status),
    index('idx_posts_borang_created').on(table.isBorang, table.createdAt),
    index('idx_posts_status_period_pub').on(table.status, table.period, table.publishedAt),
    index('idx_posts_created_at').on(table.createdAt),
    index('idx_posts_period_created').on(table.period, table.createdAt),
    index('idx_posts_status_created').on(table.status, table.createdAt),
    index('idx_posts_unit_created').on(table.unitId, table.createdAt),
    index('idx_posts_category_created').on(table.postCategoryId, table.createdAt),
  ],
);

export const postDocument = pgTable(
  'post_document',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    postId: bigint('post_id', { mode: 'number' })
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    documentId: bigint('document_id', { mode: 'number' })
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    customButtonLabel: varchar('custom_button_label', { length: 150 }),
    orderIndex: integer('order_index').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_post_doc_unique').on(table.postId, table.documentId),
    index('idx_post_doc_order').on(table.postId, table.orderIndex),
  ],
);

export const postPhotos = pgTable(
  'post_photos',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    uuid: uuid('uuid').defaultRandom().notNull(),
    postId: bigint('post_id', { mode: 'number' })
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    uploadedBy: bigint('uploaded_by', { mode: 'number' }).references(() => users.id, {
      onDelete: 'set null',
    }),

    originalFileName: varchar('original_file_name', { length: 255 }).notNull(),
    standardizedFileName: varchar('standardized_file_name', { length: 255 }).notNull(),
    filePath: varchar('file_path', { length: 500 }).notNull(),
    thumbnailPath: varchar('thumbnail_path', { length: 500 }),
    disk: varchar('disk', { length: 20 }).notNull().default('public'),

    caption: varchar('caption', { length: 255 }),
    altText: varchar('alt_text', { length: 255 }),
    mimeType: varchar('mime_type', { length: 100 }).notNull(),
    fileExtension: varchar('file_extension', { length: 20 }).notNull(),
    fileSize: bigint('file_size', { mode: 'number' }).notNull(),
    width: integer('width'),
    height: integer('height'),
    orderIndex: integer('order_index').notNull().default(1),
    isCover: boolean('is_cover').notNull().default(false),
    downloadsCount: integer('downloads_count').notNull().default(0),

    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_post_photos_uuid_unique').on(table.uuid),
    index('idx_post_photos_post_order').on(table.postId, table.orderIndex),
    index('idx_post_photos_post_cover').on(table.postId, table.isCover),
  ],
);
