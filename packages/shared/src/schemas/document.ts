import { z } from 'zod';
import { DOCUMENT_STATUSES, REMINDER_INTERVALS, VISIBILITY_LEVELS } from '../enums/index.js';
import { paginationQuerySchema } from './common.js';

export const documentListQuerySchema = paginationQuerySchema.extend({
  visibility: z.enum(VISIBILITY_LEVELS).optional(),
  status: z.enum(DOCUMENT_STATUSES).optional(),
  unitId: z.coerce.number().int().positive().optional(),
  documentCategoryId: z.coerce.number().int().positive().optional(),
  academicYearId: z.coerce.number().int().positive().optional(),
  isBorang: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  hasExpiry: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  hasFile: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  issuedFrom: z.string().date().optional(),
  issuedTo: z.string().date().optional(),
  trashed: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  pendingMyApproval: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export type DocumentListQuery = z.infer<typeof documentListQuerySchema>;

export const createDocumentSchema = z.object({
  title: z.string().trim().min(3, 'Judul dokumen minimal 3 karakter').max(255),
  unitId: z.coerce.number().int().positive('Unit wajib dipilih'),
  documentCategoryId: z.coerce.number().int().positive('Kategori dokumen wajib dipilih'),
  academicYearId: z.coerce.number().int().positive().nullable().optional(),
  visibility: z.enum(VISIBILITY_LEVELS).default('internal'),
  isManualNumber: z.coerce.boolean().default(false),
  manualDocumentNumber: z.string().trim().max(150).nullable().optional(),
  issuedDate: z.string().date('Tanggal terbit harus format YYYY-MM-DD'),
  expiredDate: z.string().date().nullable().optional(),
  isBorang: z.coerce.boolean().default(false),
  requiresWetSignature: z.coerce.boolean().optional(),
  replacesDocumentId: z.coerce.number().int().positive().nullable().optional(),
  description: z.string().trim().max(4000).nullable().optional(),
  reminderIntervals: z.array(z.enum(REMINDER_INTERVALS)).nullable().optional(),
  reminderRecipients: z.array(z.string().email()).nullable().optional(),
  criterionIds: z.array(z.coerce.number().int().positive()).default([]),
  submitNow: z.coerce.boolean().default(true),
});

export type CreateDocumentInput = z.infer<typeof createDocumentSchema>;

export const updateDocumentSchema = z.object({
  title: z.string().trim().min(3, 'Judul dokumen minimal 3 karakter').max(255).optional(),
  unitId: z.coerce.number().int().positive().optional(),
  documentCategoryId: z.coerce.number().int().positive().optional(),
  description: z.string().trim().max(4000).nullable().optional(),
  visibility: z.enum(VISIBILITY_LEVELS).optional(),
  academicYearId: z.coerce.number().int().positive().nullable().optional(),
  issuedDate: z.string().date('Tanggal terbit harus format YYYY-MM-DD').optional(),
  expiredDate: z.string().date().nullable().optional(),
  reminderIntervals: z.array(z.enum(REMINDER_INTERVALS)).nullable().optional(),
  isManualNumber: z.coerce.boolean().optional(),
  manualDocumentNumber: z.string().trim().max(150).nullable().optional(),
  requiresWetSignature: z.coerce.boolean().optional(),
  isBorang: z.coerce.boolean().optional(),
  criterionIds: z.array(z.coerce.number().int().positive()).optional(),
  replacesDocumentId: z.coerce.number().int().positive().nullable().optional(),
});

export type UpdateDocumentInput = z.infer<typeof updateDocumentSchema>;

export const documentApprovalActionSchema = z
  .object({
    action: z.enum(['approve', 'revision', 'reject']),
    note: z.string().trim().max(2000).nullable().optional(),
  })
  .refine(
    (data) =>
      data.action === 'approve' ||
      (data.note !== null && data.note !== undefined && data.note.length >= 3),
    {
      message: 'Catatan wajib diisi minimal 3 karakter untuk permintaan revisi atau penolakan.',
      path: ['note'],
    },
  );

export type DocumentApprovalActionInput = z.infer<typeof documentApprovalActionSchema>;

export const returnToRevisionSchema = z.object({
  note: z.string().trim().min(3, 'Alasan pengembalian ke revisi wajib diisi').max(2000),
});

export type ReturnToRevisionInput = z.infer<typeof returnToRevisionSchema>;

export const SHARE_PERMISSION_TYPES = ['read', 'download'] as const;
export type SharePermissionType = (typeof SHARE_PERMISSION_TYPES)[number];

export const createDocumentShareSchema = z
  .object({
    targetUserId: z.number().int().positive().nullable().optional(),
    targetUnitId: z.number().int().positive().nullable().optional(),
    permissionType: z.enum(SHARE_PERMISSION_TYPES).default('read'),
    note: z.string().trim().max(500).nullable().optional(),
    expiresAt: z.string().datetime().nullable().optional(),
  })
  .refine((v) => Boolean(v.targetUserId) !== Boolean(v.targetUnitId), {
    message: 'Pilih salah satu target: User atau Unit tujuan berbagi dokumen.',
  });

export type CreateDocumentShareInput = z.infer<typeof createDocumentShareSchema>;
