import { z } from 'zod';
import {
  ACCREDITATION_INSTRUMENTS,
  BORANG_SOURCE_TYPES,
  LETTER_PRIORITIES,
  VISIBILITY_LEVELS,
} from '../enums/index.js';
import { paginationQuerySchema } from './common.js';

export const EXPORT_MODULE_TYPES = [
  'documents',
  'incoming_letters',
  'outgoing_letters',
  'borang',
] as const;
export type ExportModuleType = (typeof EXPORT_MODULE_TYPES)[number];

export const EXPORT_FORMATS = ['xlsx', 'zip'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export const dashboardQuerySchema = z.object({
  year: z.coerce.number().int().min(2020).max(2100).optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
});

export type DashboardQuery = z.infer<typeof dashboardQuerySchema>;

export const createBulkExportSchema = z.object({
  moduleType: z.enum(EXPORT_MODULE_TYPES),
  format: z.enum(EXPORT_FORMATS).default('xlsx'),
  unitId: z.coerce.number().int().positive().optional(),
  q: z.string().trim().max(150).optional(),
  status: z.string().trim().max(40).optional(),
  year: z.coerce.number().int().min(2020).max(2100).optional(),
  academicYearId: z.coerce.number().int().positive().optional(),
  documentCategoryId: z.coerce.number().int().positive().optional(),
  visibility: z.enum(VISIBILITY_LEVELS).optional(),
  priority: z.enum(LETTER_PRIORITIES).optional(),
  isBorang: z.boolean().optional(),
  dateFrom: z.string().date().optional(),
  dateTo: z.string().date().optional(),
  accreditationInstrument: z.enum(ACCREDITATION_INSTRUMENTS).optional(),
  accreditationCriterionId: z.coerce.number().int().positive().optional(),
  sourceType: z.enum(BORANG_SOURCE_TYPES).optional(),
});

export type CreateBulkExportInput = z.infer<typeof createBulkExportSchema>;

export const auditLogQuerySchema = paginationQuerySchema.extend({
  logName: z.string().trim().max(100).optional(),
  event: z.string().trim().max(100).optional(),
  causerId: z.coerce.number().int().positive().optional(),
  dateFrom: z.string().date().optional(),
  dateTo: z.string().date().optional(),
});

export type AuditLogQuery = z.infer<typeof auditLogQuerySchema>;

export const createBackupSchema = z
  .object({
    mode: z.enum(['db_only', 'full']).default('db_only'),
  })
  .strict();

export type CreateBackupInput = z.infer<typeof createBackupSchema>;

export const restoreBackupSchema = z
  .object({
    fileName: z
      .string()
      .trim()
      .min(5)
      .max(200)
      .regex(/^[A-Za-z0-9._-]+\.zip$/, 'Nama berkas backup tidak valid (wajib .zip tanpa path).'),
    currentPassword: z.string().min(1, 'Kata sandi saat ini wajib diisi untuk konfirmasi restore.'),
  })
  .strict();

export type RestoreBackupInput = z.infer<typeof restoreBackupSchema>;

export const backupScheduleSchema = z
  .object({
    enabled: z.boolean(),
    frequency: z.enum(['daily', 'weekly']).default('daily'),
    timeWib: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Format jam WIB wajib HH:mm (contoh: 02:30)'),
    mode: z.enum(['db_only', 'full']).default('db_only'),
    retentionDays: z.coerce.number().int().min(1).max(365).default(14),
  })
  .strict();

export type BackupScheduleConfig = z.infer<typeof backupScheduleSchema>;
