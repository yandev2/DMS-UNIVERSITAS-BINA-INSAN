import { z } from 'zod';
import {
  backupScheduleSchema,
  changePasswordSchema,
  configureAssessorAccessSchema,
  createBackupSchema,
  createBulkExportSchema,
  createPostSchema,
  loginSchema,
  restoreBackupSchema,
  submitPublicResearchPermitSchema,
  updatePostSchema,
  updateProfileSchema,
} from '@dms/shared';
import { env } from '../env.js';

function toSchema(schema: z.ZodType): Record<string, unknown> {
  return z.toJSONSchema(schema, { io: 'input' }) as Record<string, unknown>;
}

/**
 * Menghasilkan spesifikasi kontrak formal OpenAPI 3.1.0 secara dinamis dari skema Zod `@dms/shared`
 * (Pasal 20: API Governance & Contract-First Documentation).
 */
export function buildOpenApiDocument(): Record<string, unknown> {
  return {
    openapi: '3.1.0',
    info: {
      title: 'DMS UNIVBI API',
      version: '1.0.0',
      description:
        'API Resmi Sistem e-Arsip, Persuratan Dinas, Bank Data Borang Akreditasi & Portal Warta Universitas Bina Insan.',
    },
    servers: [
      {
        url: env.WEB_PUBLIC_URL,
        description: `Environment (${env.NODE_ENV})`,
      },
    ],
    components: {
      securitySchemes: {
        cookieAuth: {
          type: 'apiKey',
          in: 'cookie',
          name: 'dms_session',
          description: 'HttpOnly session cookie (disimpan sebagai SHA-256 hash di database).',
        },
        internalWorkerHmac: {
          type: 'apiKey',
          in: 'header',
          name: 'x-internal-worker-token',
          description: 'HMAC-SHA256 token terpisah khusus komunikasi internal Worker -> API.',
        },
      },
      schemas: {
        LoginInput: toSchema(loginSchema),
        UpdateProfileInput: toSchema(updateProfileSchema),
        ChangePasswordInput: toSchema(changePasswordSchema),
        CreatePostInput: toSchema(createPostSchema),
        UpdatePostInput: toSchema(updatePostSchema),
        ConfigureAssessorAccessInput: toSchema(configureAssessorAccessSchema),
        SubmitPublicResearchPermitInput: toSchema(submitPublicResearchPermitSchema),
        CreateBulkExportInput: toSchema(createBulkExportSchema),
        CreateBackupInput: toSchema(createBackupSchema),
        RestoreBackupInput: toSchema(restoreBackupSchema),
        BackupScheduleConfig: toSchema(backupScheduleSchema),
        ErrorEnvelope: {
          type: 'object',
          required: ['success', 'error'],
          properties: {
            success: { const: false },
            error: {
              type: 'object',
              required: ['code', 'message'],
              properties: {
                code: { type: 'string' },
                message: { type: 'string' },
                details: {},
                requestId: { type: 'string' },
              },
            },
          },
        },
      },
    },
    paths: {
      '/api/v1/health/live': {
        get: {
          tags: ['Health'],
          summary: 'Liveness probe (zero-I/O)',
          responses: { '200': { description: 'Process alive' } },
        },
      },
      '/api/v1/health/ready': {
        get: {
          tags: ['Health'],
          summary: 'Readiness probe (PostgreSQL, Cache, Storage)',
          responses: {
            '200': { description: 'All dependencies ready' },
            '503': { description: 'One or more dependencies down' },
          },
        },
      },
      '/api/v1/auth/login': {
        post: {
          tags: ['Auth'],
          summary: 'Autentikasi dual identifier (Email / NIDN / NIP)',
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/LoginInput' } },
            },
          },
          responses: {
            '200': { description: 'Authenticated + HttpOnly session cookie issued' },
            '401': { description: 'Invalid credentials' },
            '429': { description: 'Rate limit / progressive lockout active' },
          },
        },
      },
      '/api/v1/auth/me': {
        get: {
          tags: ['Auth'],
          summary: 'Profil pengguna aktif, RBAC & shortcut',
          security: [{ cookieAuth: [] }],
          responses: { '200': { description: 'Current authenticated user profile' } },
        },
      },
      '/api/v1/auth/change-password': {
        post: {
          tags: ['Auth'],
          summary: 'Ganti kata sandi & cabut sesi lain',
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/ChangePasswordInput' } },
            },
          },
          responses: { '200': { description: 'Password updated' } },
        },
      },
      '/api/v1/documents': {
        get: {
          tags: ['Documents'],
          summary: 'Daftar naskah dinas & arsip terpaginasi (RBAC unit-scoped)',
          security: [{ cookieAuth: [] }],
          responses: { '200': { description: 'Paginated documents' } },
        },
      },
      '/api/v1/incoming-letters': {
        get: {
          tags: ['Letters'],
          summary: 'Daftar surat masuk & disposisi',
          security: [{ cookieAuth: [] }],
          responses: { '200': { description: 'Paginated incoming letters' } },
        },
      },
      '/api/v1/outgoing-letters': {
        get: {
          tags: ['Letters'],
          summary: 'Daftar surat keluar & penomoran resmi',
          security: [{ cookieAuth: [] }],
          responses: { '200': { description: 'Paginated outgoing letters' } },
        },
      },
      '/api/v1/posts': {
        get: {
          tags: ['Posts & CMS'],
          summary: 'Daftar warta berita admin',
          security: [{ cookieAuth: [] }],
          responses: { '200': { description: 'Paginated admin posts' } },
        },
        post: {
          tags: ['Posts & CMS'],
          summary: 'Buat warta berita baru',
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/CreatePostInput' } },
            },
          },
          responses: { '201': { description: 'Post created' } },
        },
      },
      '/api/v1/public/cms/landing': {
        get: {
          tags: ['Public Portal'],
          summary: 'Konfigurasi CMS Beranda, statistik publik & akreditasi aktif',
          responses: { '200': { description: 'Public landing payload' } },
        },
      },
      '/api/v1/public/posts': {
        get: {
          tags: ['Public Portal'],
          summary: 'Feed warta berita publik terbit',
          responses: { '200': { description: 'Paginated public posts' } },
        },
      },
      '/api/v1/public/research-permits': {
        post: {
          tags: ['Public Portal'],
          summary: 'Pengajuan surat izin penelitian mahasiswa',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/SubmitPublicResearchPermitInput' },
              },
            },
          },
          responses: { '201': { description: 'Permit submitted' } },
        },
      },
      '/api/v1/borang/assessor-configs/{unitId}': {
        patch: {
          tags: ['Borang'],
          summary: 'Konfigurasi akses & passcode (scrypt) Portal Asesor unit',
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ConfigureAssessorAccessInput' },
              },
            },
          },
          responses: { '200': { description: 'Assessor access updated' } },
        },
      },
      '/api/v1/exports': {
        post: {
          tags: ['Operations'],
          summary: 'Buat pekerjaan ekspor massal Excel/ZIP (BullMQ)',
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/CreateBulkExportInput' },
              },
            },
          },
          responses: { '201': { description: 'Export queued' } },
        },
      },
      '/api/v1/system/backups': {
        post: {
          tags: ['System'],
          summary: 'Picu backup database/full (Super Admin)',
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/CreateBackupInput' } },
            },
          },
          responses: { '202': { description: 'Backup job queued' } },
        },
      },
      '/api/v1/system/backups/restore': {
        post: {
          tags: ['System'],
          summary: 'Restore atomik backup dengan re-autentikasi kata sandi (Super Admin)',
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/RestoreBackupInput' } },
            },
          },
          responses: { '202': { description: 'Restore job queued' } },
        },
      },
    },
  };
}
