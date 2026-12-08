import { z } from 'zod';
import {
  CORRESPONDENCE_LETTER_TYPES,
  INCOMING_LETTER_STATUSES,
  LETTER_PRIORITIES,
  LETTER_RELATION_TYPES,
  OUTGOING_LETTER_STATUSES,
} from '../enums/index.js';
import { paginationQuerySchema } from './common.js';

export const CORRESPONDENCE_MIN_SEARCH_LENGTH = 3;
export const CORRESPONDENCE_MAX_CHAIN_DEPTH = 25;
export const CORRESPONDENCE_MAX_THREAD_NODES = 100;

export const incomingRecipientInputSchema = z.object({
  stepOrder: z.coerce.number().int().min(1).max(6),
  recipientUserId: z.coerce.number().int().positive('Penerima disposisi wajib dipilih'),
  instructionNote: z.string().trim().max(1000).nullable().optional(),
});

export type IncomingRecipientInput = z.infer<typeof incomingRecipientInputSchema>;

export const incomingLetterListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(INCOMING_LETTER_STATUSES).optional(),
  priority: z.enum(LETTER_PRIORITIES).optional(),
  unitId: z.coerce.number().int().positive().optional(),
  academicYearId: z.coerce.number().int().positive().optional(),
  isBorang: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  hasThread: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  hasFile: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  dateFrom: z.string().date().optional(),
  dateTo: z.string().date().optional(),
  missingFile: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  myTurn: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  trashed: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export type IncomingLetterListQuery = z.infer<typeof incomingLetterListQuerySchema>;

export const createIncomingLetterSchema = z.object({
  unitId: z.coerce.number().int().positive('Unit tujuan wajib dipilih'),
  academicYearId: z.coerce.number().int().positive().nullable().optional(),
  senderName: z.string().trim().min(2, 'Pengirim surat wajib diisi').max(255),
  externalLetterNumber: z.string().trim().max(255).nullable().optional(),
  externalLetterDate: z.string().date().nullable().optional(),
  receivedDate: z.string().date('Tanggal diterima wajib format YYYY-MM-DD'),
  subject: z.string().trim().min(3, 'Perihal surat minimal 3 karakter').max(255),
  summary: z.string().trim().max(4000).nullable().optional(),
  priority: z.enum(LETTER_PRIORITIES).default('biasa'),
  isBorang: z.coerce.boolean().default(false),
  criterionIds: z.array(z.coerce.number().int().positive()).default([]),
  replyToLetterType: z.enum(CORRESPONDENCE_LETTER_TYPES).nullable().optional(),
  replyToLetterId: z.coerce.number().int().positive().nullable().optional(),
  relationType: z.enum(LETTER_RELATION_TYPES).nullable().optional(),
  recipients: z
    .array(incomingRecipientInputSchema)
    .max(6, 'Maksimal 6 tahap disposisi')
    .default([]),
});

export type CreateIncomingLetterInput = z.infer<typeof createIncomingLetterSchema>;

export const markIncomingReadSchema = z.object({
  dispositionNote: z.string().trim().max(2000).nullable().optional(),
});

export type MarkIncomingReadInput = z.infer<typeof markIncomingReadSchema>;

export const outgoingLetterListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(OUTGOING_LETTER_STATUSES).optional(),
  unitId: z.coerce.number().int().positive().optional(),
  academicYearId: z.coerce.number().int().positive().optional(),
  isBorang: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  hasThread: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  hasFile: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  requiresWetSignature: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  dateFrom: z.string().date().optional(),
  dateTo: z.string().date().optional(),
  missingFile: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  trashed: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export type OutgoingLetterListQuery = z.infer<typeof outgoingLetterListQuerySchema>;

export const createOutgoingLetterSchema = z.object({
  unitId: z.coerce.number().int().positive('Unit pengusul wajib dipilih'),
  academicYearId: z.coerce.number().int().positive().nullable().optional(),
  destinationOrganization: z
    .string()
    .trim()
    .min(2, 'Tujuan instansi/penerima wajib diisi')
    .max(255),
  subject: z.string().trim().min(3, 'Perihal surat minimal 3 karakter').max(255),
  description: z.string().trim().max(4000).nullable().optional(),
  letterDate: z.string().date('Tanggal surat wajib format YYYY-MM-DD'),
  requiresWetSignature: z.coerce.boolean().default(false),
  isBorang: z.coerce.boolean().default(false),
  criterionIds: z.array(z.coerce.number().int().positive()).default([]),
  replyToLetterType: z.enum(CORRESPONDENCE_LETTER_TYPES).nullable().optional(),
  replyToLetterId: z.coerce.number().int().positive().nullable().optional(),
  relationType: z.enum(LETTER_RELATION_TYPES).nullable().optional(),
});

export type CreateOutgoingLetterInput = z.infer<typeof createOutgoingLetterSchema>;

export const quickTakeNumberSchema = z.object({
  unitId: z.coerce.number().int().positive('Unit wajib dipilih'),
  academicYearId: z.coerce.number().int().positive().nullable().optional(),
  letterDate: z.string().date('Tanggal surat wajib format YYYY-MM-DD'),
  destinationOrganization: z.string().trim().min(2, 'Tujuan surat wajib diisi').max(255),
  subject: z.string().trim().min(3, 'Perihal surat wajib diisi').max(255),
  description: z.string().trim().max(2000).nullable().optional(),
  isBorang: z.coerce.boolean().default(false),
  criterionIds: z.array(z.coerce.number().int().positive()).default([]),
});

export type QuickTakeNumberInput = z.infer<typeof quickTakeNumberSchema>;

export const reviewOutgoingLetterSchema = z
  .object({
    action: z.enum(['approve', 'revision', 'reject']),
    reviewNote: z.string().trim().max(2000).nullable().optional(),
    requiresWetSignature: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.action === 'approve' ||
      (data.reviewNote !== null && data.reviewNote !== undefined && data.reviewNote.length >= 3),
    {
      message: 'Catatan review minimal 3 karakter wajib diisi untuk revisi atau penolakan.',
      path: ['reviewNote'],
    },
  );

export type ReviewOutgoingLetterInput = z.infer<typeof reviewOutgoingLetterSchema>;

export const correspondenceSearchQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(
      CORRESPONDENCE_MIN_SEARCH_LENGTH,
      `Kata kunci pencarian korespondensi minimal ${CORRESPONDENCE_MIN_SEARCH_LENGTH} karakter`,
    )
    .max(150),
  excludeType: z.enum(CORRESPONDENCE_LETTER_TYPES).optional(),
  excludeId: z.coerce.number().int().positive().optional(),
});

export type CorrespondenceSearchQuery = z.infer<typeof correspondenceSearchQuerySchema>;

export const updateIncomingLetterSchema = z.object({
  unitId: z.coerce.number().int().positive('Unit tujuan wajib dipilih').optional(),
  academicYearId: z.coerce.number().int().positive().nullable().optional(),
  senderName: z.string().trim().min(2, 'Pengirim surat minimal 2 karakter').max(255).optional(),
  externalLetterNumber: z.string().trim().max(255).nullable().optional(),
  externalLetterDate: z.string().date().nullable().optional(),
  receivedDate: z.string().date('Tanggal diterima wajib format YYYY-MM-DD').optional(),
  subject: z.string().trim().min(3, 'Perihal surat minimal 3 karakter').max(255).optional(),
  summary: z.string().trim().max(4000).nullable().optional(),
  priority: z.enum(LETTER_PRIORITIES).optional(),
  isBorang: z.coerce.boolean().optional(),
  criterionIds: z.array(z.coerce.number().int().positive()).optional(),
});

export type UpdateIncomingLetterInput = z.infer<typeof updateIncomingLetterSchema>;

export const updateOutgoingLetterSchema = z.object({
  unitId: z.coerce.number().int().positive('Unit pengusul wajib dipilih').optional(),
  academicYearId: z.coerce.number().int().positive().nullable().optional(),
  destinationOrganization: z
    .string()
    .trim()
    .min(2, 'Tujuan instansi/penerima minimal 2 karakter')
    .max(255)
    .optional(),
  subject: z.string().trim().min(3, 'Perihal surat minimal 3 karakter').max(255).optional(),
  description: z.string().trim().max(4000).nullable().optional(),
  letterDate: z.string().date('Tanggal surat wajib format YYYY-MM-DD').optional(),
  requiresWetSignature: z.coerce.boolean().optional(),
  isBorang: z.coerce.boolean().optional(),
  criterionIds: z.array(z.coerce.number().int().positive()).optional(),
});

export type UpdateOutgoingLetterInput = z.infer<typeof updateOutgoingLetterSchema>;
