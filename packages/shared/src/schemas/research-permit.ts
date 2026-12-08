import { z } from 'zod';
import { RESEARCH_PERMIT_STATUSES } from '../enums/index.js';
import { paginationQuerySchema } from './common.js';

export const RESEARCH_PERMIT_RATE_LIMIT_PER_MINUTE = 15;
export const RESEARCH_PERMIT_DEDUP_SECONDS = 300; // 5 menit

export const RESEARCH_PERMIT_PLACEHOLDERS = [
  'NOMOR_SURAT',
  'TANGGAL_SURAT',
  'NAMA_MAHASISWA',
  'NIM',
  'PRODI',
  'FAKULTAS',
  'JENJANG',
  'TUJUAN_SURAT',
  'LOKASI_PENELITIAN',
  'JUDUL_PENELITIAN',
  'KODE_PERMOHONAN',
  'TAHUN_AKADEMIK',
] as const;

export const submitPublicResearchPermitSchema = z.object({
  studentName: z.string().trim().min(3, 'Nama mahasiswa minimal 3 karakter').max(150),
  nim: z
    .string()
    .trim()
    .min(4, 'NIM minimal 4 karakter')
    .max(30)
    .regex(/^[A-Za-z0-9./-]+$/, 'NIM hanya boleh huruf, angka, titik, garis miring, atau strip'),
  phone: z.string().trim().max(25).nullable().optional(),
  unitId: z.coerce.number().int().positive('Program Studi wajib dipilih'),
  destinationAttention: z.string().trim().max(255).nullable().optional(),
  researchLocation: z.string().trim().min(3, 'Lokasi/instansi penelitian wajib diisi').max(255),
  researchTitle: z.string().trim().min(10, 'Judul penelitian minimal 10 karakter').max(500),
  // Honeypot anti-bot (wajib kosong)
  website: z.string().max(200).optional().default(''),
});

export type SubmitPublicResearchPermitInput = z.infer<typeof submitPublicResearchPermitSchema>;

export const trackResearchPermitQuerySchema = z.object({
  code: z.string().trim().min(6, 'Kode permohonan wajib diisi (contoh: IP-202612-0001)').max(32),
  nim: z.string().trim().min(4, 'NIM wajib diisi untuk verifikasi').max(30),
});

export type TrackResearchPermitQuery = z.infer<typeof trackResearchPermitQuerySchema>;

export const researchPermitListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(RESEARCH_PERMIT_STATUSES).optional(),
  unitId: z.coerce.number().int().positive().optional(),
});

export type ResearchPermitListQuery = z.infer<typeof researchPermitListQuerySchema>;

export const issueResearchPermitSchema = z.object({
  requiresWetSignature: z.boolean().default(false),
  letterDate: z.string().date().optional(),
  adminNotes: z.string().trim().max(1000).nullable().optional(),
});

export type IssueResearchPermitInput = z.infer<typeof issueResearchPermitSchema>;

export const bulkIssueResearchPermitSchema = z.object({
  ids: z.array(z.coerce.number().int().positive()).min(1, 'Pilih minimal 1 permohonan').max(50),
  requiresWetSignature: z.boolean().default(false),
  letterDate: z.string().date().optional(),
});

export type BulkIssueResearchPermitInput = z.infer<typeof bulkIssueResearchPermitSchema>;

export const rejectResearchPermitSchema = z.object({
  rejectionReason: z.string().trim().min(5, 'Alasan penolakan minimal 5 karakter').max(1000),
});

export type RejectResearchPermitInput = z.infer<typeof rejectResearchPermitSchema>;
