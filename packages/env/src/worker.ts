import { z } from 'zod';
import { loadRootEnv } from './load.js';
import {
  isWeakProductionSecret,
  logLevelSchema,
  nodeEnvSchema,
  optionalTrimmedString,
} from './shared.js';

function firstNonEmpty(...values: Array<string | undefined>): string | undefined {
  for (const val of values) {
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return undefined;
}

const rawWorkerEnvSchema = z.object({
  NODE_ENV: nodeEnvSchema,
  DATABASE_URL: z
    .string()
    .default('postgresql://dms_user:dms_secret_dev@localhost:5432/dms_univbi'),
  REDIS_URL: optionalTrimmedString,
  VALKEY_URL: optionalTrimmedString,
  API_INTERNAL_URL: z.string().url().default('http://127.0.0.1:4000'),
  AUTH_SECRET: optionalTrimmedString,
  BETTER_AUTH_SECRET: optionalTrimmedString,
  INTERNAL_WORKER_SECRET: optionalTrimmedString,
  LOG_LEVEL: logLevelSchema,
});

export const workerEnvSchema = rawWorkerEnvSchema
  .transform((raw) => {
    const authSecret =
      firstNonEmpty(raw.AUTH_SECRET, raw.BETTER_AUTH_SECRET) ??
      'dev-better-auth-secret-change-me-in-production-32chars';
    const redisUrl = firstNonEmpty(raw.REDIS_URL, raw.VALKEY_URL);

    return {
      NODE_ENV: raw.NODE_ENV,
      DATABASE_URL: raw.DATABASE_URL,
      REDIS_URL: redisUrl,
      VALKEY_URL: redisUrl,
      API_INTERNAL_URL: raw.API_INTERNAL_URL,
      AUTH_SECRET: authSecret,
      BETTER_AUTH_SECRET: authSecret,
      INTERNAL_WORKER_SECRET: raw.INTERNAL_WORKER_SECRET,
      LOG_LEVEL: raw.LOG_LEVEL,
    };
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV !== 'production') return;

    if (isWeakProductionSecret(data.AUTH_SECRET)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['AUTH_SECRET'],
        message:
          'AUTH_SECRET (atau BETTER_AUTH_SECRET) wajib minimal 32 karakter acak dan bukan placeholder saat NODE_ENV=production.',
      });
    }
    if (data.INTERNAL_WORKER_SECRET && isWeakProductionSecret(data.INTERNAL_WORKER_SECRET)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['INTERNAL_WORKER_SECRET'],
        message:
          'INTERNAL_WORKER_SECRET wajib minimal 32 karakter acak dan bukan placeholder saat NODE_ENV=production.',
      });
    }
    if (data.DATABASE_URL.includes('dms_secret_dev')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['DATABASE_URL'],
        message:
          'DATABASE_URL tidak boleh menggunakan password dev default saat NODE_ENV=production.',
      });
    }
  });

export type WorkerEnv = z.infer<typeof workerEnvSchema>;

export function loadWorkerEnv(rawEnv?: NodeJS.ProcessEnv): WorkerEnv {
  if (!rawEnv) {
    loadRootEnv();
  }
  return workerEnvSchema.parse(rawEnv ?? process.env);
}
