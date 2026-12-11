import { z } from 'zod';
import { POST_PERIODS, POST_STATUSES } from '../enums/index.js';
import { paginationQuerySchema } from './common.js';

export const createPostCategorySchema = z.object({
  name: z.string().trim().min(2, 'Nama kategori minimal 2 karakter').max(100),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .regex(/^[a-z0-9-]+$/, 'Slug hanya boleh huruf kecil, angka, dan strip (-)'),
  color: z.string().trim().max(50).default('blue'),
  description: z.string().trim().max(1000).nullable().optional(),
  orderIndex: z.coerce.number().int().min(1).default(1),
  isActive: z.boolean().default(true),
});

export type CreatePostCategoryInput = z.infer<typeof createPostCategorySchema>;
export const updatePostCategorySchema = createPostCategorySchema.partial();
export type UpdatePostCategoryInput = z.infer<typeof updatePostCategorySchema>;

export const postListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(POST_STATUSES).optional(),
  period: z.enum(POST_PERIODS).optional(),
  unitId: z.coerce.number().int().positive().optional(),
  postCategoryId: z.coerce.number().int().positive().optional(),
  isBorang: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
});

export type PostListQuery = z.infer<typeof postListQuerySchema>;

export const publicPostsQuerySchema = paginationQuerySchema.extend({
  categorySlug: z.string().trim().max(100).optional(),
  period: z.enum(POST_PERIODS).optional(),
  unitId: z.coerce.number().int().positive().optional(),
});

export type PublicPostsQuery = z.infer<typeof publicPostsQuerySchema>;

export const publicDocumentsQuerySchema = paginationQuerySchema.extend({
  unitId: z.coerce.number().int().positive().optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  academicYearId: z.coerce.number().int().positive().optional(),
});

export type PublicDocumentsQuery = z.infer<typeof publicDocumentsQuerySchema>;

export const postDocumentLinkSchema = z.object({
  documentId: z.coerce.number().int().positive(),
  customButtonLabel: z.string().trim().max(150).nullable().optional(),
});

function stripHtmlForLengthCheck(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const createPostSchema = z.object({
  title: z.string().trim().min(5, 'Judul berita minimal 5 karakter').max(255),
  slug: z
    .string()
    .trim()
    .min(3)
    .max(255)
    .regex(/^[a-z0-9-]+$/, 'Slug hanya boleh huruf kecil, angka, dan strip (-)')
    .optional(),
  postCategoryId: z.coerce.number().int().positive('Kategori berita wajib dipilih'),
  period: z.enum(POST_PERIODS).default('daily'),
  unitId: z.coerce.number().int().positive('Unit penerbit wajib dipilih'),
  academicYearId: z.coerce.number().int().positive().nullable().optional(),
  eventDate: z.string().date().nullable().optional(),
  eventLocation: z.string().trim().max(255).nullable().optional(),
  excerpt: z.string().trim().max(1000).nullable().optional(),
  content: z
    .string()
    .trim()
    .refine(
      (val) => stripHtmlForLengthCheck(val).length >= 10,
      'Isi berita minimal 10 karakter teks',
    )
    .max(100_000, 'Isi berita terlalu panjang (maksimal 100.000 karakter)'),
  thumbnailCaption: z.string().trim().max(255).nullable().optional(),
  allowPublicZipDownload: z.boolean().default(true),
  isFeatured: z.boolean().default(false),
  isPinned: z.boolean().default(false),
  isBorang: z.boolean().default(false),
  attachedDocuments: z.array(postDocumentLinkSchema).default([]),
  submitNow: z.boolean().default(false),
});

export type CreatePostInput = z.infer<typeof createPostSchema>;
export const updatePostSchema = createPostSchema.partial();
export type UpdatePostInput = z.infer<typeof updatePostSchema>;

export const moderatePostSchema = z
  .object({
    action: z.enum(['publish', 'revision', 'archive']),
    moderationNote: z.string().trim().max(2000).nullable().optional(),
  })
  .refine(
    (data) =>
      data.action !== 'revision' ||
      (data.moderationNote !== null &&
        data.moderationNote !== undefined &&
        data.moderationNote.length >= 3),
    {
      message: 'Catatan moderasi minimal 3 karakter wajib diisi saat meminta revisi.',
      path: ['moderationNote'],
    },
  );

export type ModeratePostInput = z.infer<typeof moderatePostSchema>;

export const updatePostPhotoSchema = z
  .object({
    caption: z.string().trim().max(255).nullable().optional(),
    isCover: z.boolean().optional(),
  })
  .refine((data) => data.caption !== undefined || data.isCover !== undefined, {
    message: 'Minimal satu perubahan metadata foto (caption atau isCover) wajib dikirim.',
  });

export type UpdatePostPhotoInput = z.infer<typeof updatePostPhotoSchema>;

export const updateLandingPageSettingsSchema = z.object({
  universityName: z.string().trim().min(2).max(255).optional(),
  universityAcronym: z.string().trim().min(2).max(20).optional(),
  systemName: z.string().trim().min(2).max(255).optional(),
  systemTagline: z.string().trim().min(2).max(255).optional(),
  heroBadge: z.string().trim().min(2).max(255).optional(),
  heroTitle: z.string().trim().min(2).max(255).optional(),
  heroSubtitle: z.string().trim().max(2000).nullable().optional(),
  heroCtaPrimaryLabel: z.string().trim().min(2).max(255).optional(),
  heroCtaPrimaryUrl: z.string().trim().min(1).max(255).optional(),
  heroCtaSecondaryLabel: z.string().trim().min(2).max(255).optional(),
  heroCtaSecondaryUrl: z.string().trim().min(1).max(255).optional(),
  docsSectionBadge: z.string().trim().min(2).max(255).optional(),
  docsSectionTitle: z.string().trim().min(2).max(255).optional(),
  docsSectionDescription: z.string().trim().max(2000).nullable().optional(),
  docsPerPage: z.coerce.number().int().min(5).max(50).optional(),
  newsSectionBadge: z.string().trim().min(2).max(255).optional(),
  newsSectionTitle: z.string().trim().min(2).max(255).optional(),
  newsSectionDescription: z.string().trim().max(2000).nullable().optional(),
  newsMaxItems: z.coerce.number().int().min(1).max(20).optional(),
  newsViewAllLabel: z.string().trim().min(2).max(255).optional(),
  campusAddress: z.string().trim().max(1000).nullable().optional(),
  campusPhone: z.string().trim().max(255).nullable().optional(),
  campusEmail: z.string().trim().max(255).nullable().optional(),
  campusMapsUrl: z.string().trim().max(255).nullable().optional(),
  socialInstagram: z.string().trim().max(255).nullable().optional(),
  socialYoutube: z.string().trim().max(255).nullable().optional(),
  socialFacebook: z.string().trim().max(255).nullable().optional(),
  socialLinkedin: z.string().trim().max(255).nullable().optional(),
  socialTwitter: z.string().trim().max(255).nullable().optional(),
  developerName: z.string().trim().min(2).max(255).optional(),
  developerEmail: z.string().trim().min(2).max(255).optional(),
  developerWebsite: z.string().trim().max(255).nullable().optional(),
  copyrightText: z.string().trim().min(2).max(255).optional(),
});

export type UpdateLandingPageSettingsInput = z.infer<typeof updateLandingPageSettingsSchema>;
