import { z } from 'zod';
import { loadRootEnv } from './load.js';
import { nodeEnvSchema, optionalTrimmedString } from './shared.js';

export const dbEnvSchema = z.object({
  NODE_ENV: nodeEnvSchema,
  DATABASE_URL: z.string().min(1, 'DATABASE_URL wajib diisi'),
  LEGACY_DATABASE_URL: optionalTrimmedString,
  STORAGE_LOCAL_ROOT: optionalTrimmedString,
  STORAGE_PRIVATE_DIR: optionalTrimmedString,
  STORAGE_PRIVATE_ROOT: optionalTrimmedString,
  STORAGE_PUBLIC_DIR: optionalTrimmedString,
  STORAGE_PUBLIC_ROOT: optionalTrimmedString,
});

export type DbEnv = z.infer<typeof dbEnvSchema>;

export function loadDbEnv(rawEnv?: NodeJS.ProcessEnv): DbEnv {
  if (!rawEnv) {
    loadRootEnv();
  }
  return dbEnvSchema.parse(rawEnv ?? process.env);
}
