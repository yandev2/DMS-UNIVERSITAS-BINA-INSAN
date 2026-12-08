import { z } from 'zod';

export const INSECURE_PLACEHOLDER_SECRETS = new Set([
  'dev-better-auth-secret-change-me-in-production-32chars',
  'change-this-to-a-secure-32-char-random-secret-key',
  'GANTI_DENGAN_64_HEX_RANDOM_SECRET',
  'GANTI_DENGAN_64_HEX_RANDOM_WORKER_SECRET',
  'GANTI_DENGAN_64_HEX_RANDOM_ASSESSOR_SECRET',
]);

export function isWeakProductionSecret(value: string): boolean {
  const trimmed = value.trim();
  return (
    trimmed.length < 32 ||
    INSECURE_PLACEHOLDER_SECRETS.has(trimmed) ||
    trimmed.startsWith('GANTI_DENGAN_') ||
    trimmed.startsWith('dev-')
  );
}

export const optionalTrimmedString = z
  .string()
  .optional()
  .transform((v) => (v && v.trim().length > 0 ? v.trim() : undefined));

export const logLevelSchema = z
  .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace'])
  .default('info');

export const nodeEnvSchema = z.enum(['development', 'test', 'production']).default('development');
