import { z } from 'zod';
import {
  ACCREDITATION_INSTRUMENTS,
  APPROVER_ROLES,
  CATEGORY_DOMAINS,
  DEGREE_LEVELS,
  STAMPING_POSITIONS,
  UNIT_TYPES,
  VISIBILITY_LEVELS,
} from '../enums/index.js';
import {
  DEFAULT_NUMBER_FORMAT,
  validateDocumentNumberFormat,
} from '../utils/document-numbering.js';

// ======================== UNITS ========================
export const createUnitSchema = z.object({
  name: z.string().trim().min(2, 'Nama unit minimal 2 karakter').max(150),
  code: z
    .string()
    .trim()
    .min(2, 'Kode unit minimal 2 karakter')
    .max(50)
    .regex(/^[A-Z0-9-]+$/, 'Kode unit hanya boleh huruf kapital, angka, dan tanda hubung (-)'),
  type: z.enum(UNIT_TYPES).default('prodi'),
  degreeLevel: z.enum(DEGREE_LEVELS).nullable().optional(),
  parentId: z.number().int().positive().nullable().optional(),
  primaryDomain: z.enum(CATEGORY_DOMAINS).nullable().optional(),
  headUserId: z.number().int().positive().nullable().optional(),
  accreditationGrade: z.string().trim().max(50).nullable().optional(),
  accreditationBody: z.string().trim().max(100).nullable().optional(),
  accreditationInstrument: z.enum(ACCREDITATION_INSTRUMENTS).nullable().optional(),
  accreditationSkNumber: z.string().trim().max(150).nullable().optional(),
  accreditationExpiredDate: z.string().date().nullable().optional(),
  isAssessorAccessActive: z.boolean().default(false),
  description: z.string().trim().max(2000).nullable().optional(),
  isActive: z.boolean().default(true),
});

export type CreateUnitInput = z.infer<typeof createUnitSchema>;
export const updateUnitSchema = createUnitSchema.partial();
export type UpdateUnitInput = z.infer<typeof updateUnitSchema>;

// ======================== USERS ========================
export const createUserSchema = z.object({
  name: z.string().trim().min(2, 'Nama minimal 2 karakter').max(255),
  email: z.string().trim().email('Format email tidak valid').max(255),
  nidnNip: z.string().trim().max(50).nullable().optional(),
  positionTitle: z.string().trim().max(150).nullable().optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  password: z.string().min(8, 'Kata sandi minimal 8 karakter').max(255),
  unitId: z.number().int().positive().nullable().optional(),
  roleIds: z.array(z.number().int().positive()).min(1, 'Minimal pilih 1 role'),
  isActive: z.boolean().default(true),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = createUserSchema
  .omit({ password: true })
  .partial()
  .extend({
    password: z.string().min(8, 'Kata sandi minimal 8 karakter').max(255).optional(),
  });

export type UpdateUserInput = z.infer<typeof updateUserSchema>;

// ======================== ROLES ========================
export const createRoleSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .regex(/^[a-z0-9_]+$/, 'Nama role hanya boleh huruf kecil, angka, dan underscore (_)'),
  displayName: z.string().trim().min(2).max(150),
  description: z.string().trim().max(500).nullable().optional(),
  permissionIds: z.array(z.number().int().positive()).default([]),
});

export type CreateRoleInput = z.infer<typeof createRoleSchema>;

export const updateRoleSchema = z.object({
  displayName: z.string().trim().min(2).max(150).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  permissionIds: z.array(z.number().int().positive()).optional(),
});

export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;

// ======================== ACADEMIC YEARS ========================
export const createAcademicYearSchema = z.object({
  name: z.string().trim().min(4, 'Nama tahun akademik minimal 4 karakter').max(50),
  semester: z.enum(['ganjil', 'genap', 'pendek']).default('ganjil'),
  startDate: z.string().date().nullable().optional(),
  endDate: z.string().date().nullable().optional(),
  isActive: z.boolean().default(false),
});

export type CreateAcademicYearInput = z.infer<typeof createAcademicYearSchema>;
export const updateAcademicYearSchema = createAcademicYearSchema.partial();
export type UpdateAcademicYearInput = z.infer<typeof updateAcademicYearSchema>;

// ======================== DOCUMENT CATEGORIES ========================
export const approvalFlowStepSchema = z.object({
  stepOrder: z.number().int().min(1).max(20),
  approverRole: z.enum(APPROVER_ROLES),
  stepLabel: z.string().trim().max(100).nullable().optional(),
  isMandatory: z.boolean().default(true),
});

export const createDocumentCategorySchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .regex(/^[a-z0-9-]+$/, 'Slug hanya boleh huruf kecil, angka, dan tanda hubung (-)'),
  code: z.string().trim().min(1).max(50),
  domain: z.enum(CATEGORY_DOMAINS).default('general'),
  numberFormat: z
    .string()
    .trim()
    .min(3)
    .max(255)
    .superRefine((val, ctx) => {
      const res = validateDocumentNumberFormat(val);
      if (!res.valid) {
        ctx.addIssue({
          code: 'custom',
          message: res.errors[0] ?? 'Format penomoran dokumen tidak valid.',
        });
      }
    })
    .default(DEFAULT_NUMBER_FORMAT),
  requiresApproval: z.boolean().default(false),
  allowManualNumber: z.boolean().default(true),
  requiresWetSignature: z.boolean().default(false),
  hasExpiry: z.boolean().default(false),
  defaultVisibility: z.enum(VISIBILITY_LEVELS).default('internal'),
  stampPosition: z.enum(STAMPING_POSITIONS).default('footer'),
  stampXOffset: z.number().int().default(0),
  stampYOffset: z.number().int().default(0),
  description: z.string().trim().max(1000).nullable().optional(),
  isActive: z.boolean().default(true),
  allowedUnitIds: z.array(z.number().int().positive()).default([]),
  approvalFlows: z.array(approvalFlowStepSchema).default([]),
});

export type CreateDocumentCategoryInput = z.infer<typeof createDocumentCategorySchema>;
export const updateDocumentCategorySchema = createDocumentCategorySchema.partial();
export type UpdateDocumentCategoryInput = z.infer<typeof updateDocumentCategorySchema>;

// ======================== ACCREDITATION CRITERIA ========================
export const createAccreditationCriterionSchema = z.object({
  code: z.string().trim().min(1).max(20),
  name: z.string().trim().min(2).max(255),
  instrumentSource: z.enum(ACCREDITATION_INSTRUMENTS).default('BAN-PT'),
  description: z.string().trim().max(2000).nullable().optional(),
  orderIndex: z.number().int().min(1).default(1),
  isActive: z.boolean().default(true),
});

export type CreateAccreditationCriterionInput = z.infer<typeof createAccreditationCriterionSchema>;
export const updateAccreditationCriterionSchema = createAccreditationCriterionSchema.partial();
export type UpdateAccreditationCriterionInput = z.infer<typeof updateAccreditationCriterionSchema>;

// ======================== DELEGASI PLT / PLH & MUTASI UNIT ========================
export const DELEGATION_TYPES = ['plt', 'plh'] as const;
export type DelegationType = (typeof DELEGATION_TYPES)[number];

export const createUserDelegationSchema = z
  .object({
    delegatorUserId: z.number().int().positive(),
    delegateUserId: z.number().int().positive(),
    unitId: z.number().int().positive().nullable().optional(),
    delegationType: z.enum(DELEGATION_TYPES).default('plh'),
    reason: z.string().trim().max(500).nullable().optional(),
    validFrom: z.string().datetime(),
    validUntil: z.string().datetime(),
  })
  .refine((v) => v.delegatorUserId !== v.delegateUserId, {
    message: 'Pemberi dan penerima delegasi tidak boleh orang yang sama.',
  })
  .refine((v) => new Date(v.validUntil) > new Date(v.validFrom), {
    message: 'Tanggal berakhir delegasi harus setelah tanggal mulai.',
  });

export type CreateUserDelegationInput = z.infer<typeof createUserDelegationSchema>;

export const transferUnitHeadSchema = z.object({
  newHeadUserId: z.number().int().positive(),
  newPositionTitle: z.string().trim().max(150).nullable().optional(),
  demotePreviousHeadToRole: z.string().trim().max(100).optional(),
});

export type TransferUnitHeadInput = z.infer<typeof transferUnitHeadSchema>;
