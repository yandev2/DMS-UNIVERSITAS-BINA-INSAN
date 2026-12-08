import { z } from 'zod';
import { ACCREDITATION_INSTRUMENTS, BORANG_SOURCE_TYPES } from '../enums/index.js';
import { paginationQuerySchema } from './common.js';

export const borangListQuerySchema = paginationQuerySchema.extend({
  unitId: z.coerce.number().int().positive().optional(),
  sourceType: z.enum(BORANG_SOURCE_TYPES).optional(),
  criterionId: z.coerce.number().int().positive().optional(),
  academicYearId: z.coerce.number().int().positive().optional(),
  instrument: z.enum(ACCREDITATION_INSTRUMENTS).optional(),
  onlyEligible: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
});

export type BorangListQuery = z.infer<typeof borangListQuerySchema>;

export const borangStatsQuerySchema = z.object({
  unitId: z.coerce.number().int().positive().optional(),
  instrument: z.enum(ACCREDITATION_INSTRUMENTS).optional(),
  academicYearId: z.coerce.number().int().positive().optional(),
});

export type BorangStatsQuery = z.infer<typeof borangStatsQuerySchema>;

export const configureAssessorAccessSchema = z
  .object({
    isAssessorAccessActive: z.boolean(),
    assessorAccessStart: z.string().date().nullable().optional(),
    assessorAccessEnd: z.string().date().nullable().optional(),
    assessorPasscode: z
      .string()
      .trim()
      .min(4, 'Passcode asesor minimal 4 karakter')
      .max(50)
      .nullable()
      .optional(),
    clearPasscode: z.boolean().optional(),
    assessorNotes: z.string().trim().max(2000).nullable().optional(),
  })
  .refine(
    (data) => {
      if (data.assessorAccessStart && data.assessorAccessEnd) {
        return data.assessorAccessStart <= data.assessorAccessEnd;
      }
      return true;
    },
    {
      message: 'Tanggal selesai akses asesor harus sama atau setelah tanggal mulai.',
      path: ['assessorAccessEnd'],
    },
  );

export type ConfigureAssessorAccessInput = z.infer<typeof configureAssessorAccessSchema>;

export const assessorUnlockSchema = z.object({
  passcode: z.string().trim().min(1, 'Passcode wajib diisi').max(50),
});

export type AssessorUnlockInput = z.infer<typeof assessorUnlockSchema>;

export const publicAssessorPortalQuerySchema = paginationQuerySchema.extend({
  criterionId: z.coerce.number().int().positive().optional(),
  academicYearId: z.coerce.number().int().positive().optional(),
  sourceType: z.enum(BORANG_SOURCE_TYPES).optional(),
});

export type PublicAssessorPortalQuery = z.infer<typeof publicAssessorPortalQuerySchema>;
