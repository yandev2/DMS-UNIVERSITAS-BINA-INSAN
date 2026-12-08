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
  varchar,
} from 'drizzle-orm/pg-core';
import { units } from './units.js';

export const academicYears = pgTable(
  'academic_years',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    name: varchar('name', { length: 50 }).notNull(),
    semester: varchar('semester', { length: 20 }).notNull().default('ganjil'),
    startDate: date('start_date'),
    endDate: date('end_date'),
    isActive: boolean('is_active').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_academic_years_name_unique').on(table.name),
    index('idx_academic_years_is_active').on(table.isActive),
  ],
);

export const documentCategories = pgTable(
  'document_categories',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    name: varchar('name', { length: 100 }).notNull(),
    slug: varchar('slug', { length: 100 }).notNull(),
    code: varchar('code', { length: 50 }).notNull(),
    /**
     * Domain substansi untuk pemisahan wewenang Warek I, Warek II, Ketua Senat, SPMI, dan Rektor.
     */
    domain: varchar('domain', { length: 50 }).notNull().default('general'),
    numberFormat: varchar('number_format', { length: 255 })
      .notNull()
      .default('{seq}/UNIVBI.{unit}/{cat}/{roman_month}/{year}'),
    requiresApproval: boolean('requires_approval').notNull().default(false),
    allowManualNumber: boolean('allow_manual_number').notNull().default(true),
    requiresWetSignature: boolean('requires_wet_signature').notNull().default(false),
    hasExpiry: boolean('has_expiry').notNull().default(false),
    defaultVisibility: varchar('default_visibility', { length: 30 }).notNull().default('internal'),
    stampPosition: varchar('stamp_position', { length: 30 }).notNull().default('footer'),
    stampXOffset: integer('stamp_x_offset').notNull().default(0),
    stampYOffset: integer('stamp_y_offset').notNull().default(0),
    allowedUnitTypes: jsonb('allowed_unit_types').$type<string[] | null>(),
    description: text('description'),
    templateFilePath: varchar('template_file_path', { length: 255 }),
    templateFileName: varchar('template_file_name', { length: 255 }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_doc_categories_slug_unique').on(table.slug),
    index('idx_doc_categories_is_active').on(table.isActive),
    index('idx_doc_categories_code_active').on(table.code, table.isActive),
    index('idx_doc_categories_domain_active').on(table.domain, table.isActive),
  ],
);

export const categoryApprovalFlows = pgTable(
  'category_approval_flows',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    documentCategoryId: bigint('document_category_id', { mode: 'number' })
      .notNull()
      .references(() => documentCategories.id, { onDelete: 'cascade' }),
    stepOrder: integer('step_order').notNull(),
    approverRole: varchar('approver_role', { length: 100 }).notNull(),
    stepLabel: varchar('step_label', { length: 100 }),
    isMandatory: boolean('is_mandatory').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_cat_flow_step_unique').on(table.documentCategoryId, table.stepOrder),
    index('idx_cat_flow_approver_role').on(table.approverRole),
  ],
);

export const documentCategoryUnit = pgTable(
  'document_category_unit',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    documentCategoryId: bigint('document_category_id', { mode: 'number' })
      .notNull()
      .references(() => documentCategories.id, { onDelete: 'cascade' }),
    unitId: bigint('unit_id', { mode: 'number' })
      .notNull()
      .references(() => units.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_doc_category_unit_unique').on(table.documentCategoryId, table.unitId),
  ],
);

export const accreditationCriteria = pgTable(
  'accreditation_criteria',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    code: varchar('code', { length: 20 }).notNull(),
    name: varchar('name', { length: 255 }).notNull(),
    instrumentSource: varchar('instrument_source', { length: 100 }).notNull().default('BAN-PT'),
    description: text('description'),
    orderIndex: integer('order_index').notNull().default(1),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_accred_criteria_code_instrument').on(table.code, table.instrumentSource),
    index('idx_accred_criteria_instrument').on(table.instrumentSource),
    index('idx_accred_criteria_order').on(table.orderIndex, table.isActive),
  ],
);

export const settings = pgTable(
  'settings',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    key: varchar('key', { length: 100 }).notNull(),
    value: text('value'),
    group: varchar('group', { length: 50 }).notNull().default('general'),
    displayName: varchar('display_name', { length: 150 }).notNull(),
    type: varchar('type', { length: 30 }).notNull().default('string'),
    isPublic: boolean('is_public').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_settings_key_unique').on(table.key),
    index('idx_settings_group_public').on(table.group, table.isPublic),
  ],
);

export const landingPageSettings = pgTable('landing_page_settings', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),

  // 1. Identitas Institusi & Header
  universityName: varchar('university_name', { length: 255 })
    .notNull()
    .default('Universitas Bina Insan'),
  universityAcronym: varchar('university_acronym', { length: 20 }).notNull().default('UNIVBI'),
  systemName: varchar('system_name', { length: 255 })
    .notNull()
    .default('Sistem Informasi e-Arsip Terpadu & Publikasi Kampus'),
  systemTagline: varchar('system_tagline', { length: 255 })
    .notNull()
    .default('Pangkalan Data Naskah Dinas Sah, Akreditasi Borang & Portal Warta Kampus'),
  universityLogoPath: varchar('university_logo_path', { length: 255 }),
  faviconPath: varchar('favicon_path', { length: 255 }),

  // 2. Hero Section & Banner Beranda
  heroBadge: varchar('hero_badge', { length: 255 })
    .notNull()
    .default('Pusat Publikasi & Arsip Resmi Kampus'),
  heroTitle: varchar('hero_title', { length: 255 })
    .notNull()
    .default('Satu Gerbang Naskah Resmi, Dokumentasi & Akreditasi'),
  heroSubtitle: text('hero_subtitle'),
  heroBannerPath: varchar('hero_banner_path', { length: 255 }),
  heroCtaPrimaryLabel: varchar('hero_cta_primary_label', { length: 255 })
    .notNull()
    .default('Jelajahi Dokumen Publik'),
  heroCtaPrimaryUrl: varchar('hero_cta_primary_url', { length: 255 })
    .notNull()
    .default('#dokumen-publik'),
  heroCtaSecondaryLabel: varchar('hero_cta_secondary_label', { length: 255 })
    .notNull()
    .default('Verifikasi Naskah QR'),
  heroCtaSecondaryUrl: varchar('hero_cta_secondary_url', { length: 255 })
    .notNull()
    .default('/verify'),

  // 3. Konfigurasi Seksi Dokumen Publik
  docsSectionBadge: varchar('docs_section_badge', { length: 255 })
    .notNull()
    .default('Transparansi Informasi Publik'),
  docsSectionTitle: varchar('docs_section_title', { length: 255 })
    .notNull()
    .default('Daftar Naskah Dinas & Dokumen Publik'),
  docsSectionDescription: text('docs_section_description'),
  docsPerPage: smallint('docs_per_page').notNull().default(10),

  // 4. Konfigurasi Seksi Berita & Pengumuman
  newsSectionBadge: varchar('news_section_badge', { length: 255 })
    .notNull()
    .default('Kabar & Kegiatan'),
  newsSectionTitle: varchar('news_section_title', { length: 255 })
    .notNull()
    .default('Warta & Publikasi Kampus Terbaru'),
  newsSectionDescription: text('news_section_description'),
  newsMaxItems: smallint('news_max_items').notNull().default(5),
  newsViewAllLabel: varchar('news_view_all_label', { length: 255 })
    .notNull()
    .default('Lihat Semua Warta Kampus'),

  // 5. Kontak & Alamat Institusi (Footer)
  campusAddress: text('campus_address'),
  campusPhone: varchar('campus_phone', { length: 255 }),
  campusEmail: varchar('campus_email', { length: 255 }),
  campusMapsUrl: varchar('campus_maps_url', { length: 255 }),

  // 6. Media Sosial Resmi Universitas
  socialInstagram: varchar('social_instagram', { length: 255 }),
  socialYoutube: varchar('social_youtube', { length: 255 }),
  socialFacebook: varchar('social_facebook', { length: 255 }),
  socialLinkedin: varchar('social_linkedin', { length: 255 }),
  socialTwitter: varchar('social_twitter', { length: 255 }),

  // 7. Informasi Developer & Hak Cipta (Footer)
  developerName: varchar('developer_name', { length: 255 }).notNull().default('RIAN DINATA'),
  developerEmail: varchar('developer_email', { length: 255 })
    .notNull()
    .default('ryanxxjr@gmail.com'),
  developerWebsite: varchar('developer_website', { length: 255 }),
  copyrightText: varchar('copyright_text', { length: 255 })
    .notNull()
    .default('© 2026 Universitas Bina Insan. Hak Cipta Dilindungi Undang-Undang.'),

  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
