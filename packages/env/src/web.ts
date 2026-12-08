import { z } from 'zod';

const apiBaseUrlSchema = z
  .union([z.literal(''), z.string().url('VITE_API_BASE_URL harus berupa URL valid atau kosong')])
  .optional()
  .transform((value) => {
    if (value !== undefined) {
      return value.replace(/\/+$/, '');
    }
    // Di browser produksi (non-localhost), default same-origin ('') agar Nginx mem-proxy /api/* dalam 1 domain.
    const loc = (globalThis as { readonly location?: { readonly hostname?: string } }).location;
    if (loc?.hostname && loc.hostname !== 'localhost' && loc.hostname !== '127.0.0.1') {
      return '';
    }
    return 'http://localhost:4000';
  });

/**
 * Validasi ENV client-side (100% browser-safe, tanpa import Node.js/dotenv).
 * Selaras dengan pola `absensi-tanstack`:
 * - `VITE_API_BASE_URL` (utama; kosong `''` = same-origin via Nginx reverse proxy)
 * - `VITE_APP_NAME`
 * - `VITE_APP_URL`
 * - Alias backward-compatible: `VITE_API_URL`
 */
export const clientEnvSchema = z
  .object({
    VITE_APP_NAME: z.string().min(1).default('DMS UNIVBI'),
    VITE_API_BASE_URL: apiBaseUrlSchema,
    VITE_APP_URL: z
      .string()
      .url('VITE_APP_URL harus berupa URL valid')
      .default('http://localhost:3000')
      .transform((url) => url.replace(/\/+$/, '')),
  })
  .transform((data) => ({
    ...data,
    /** Alias backward-compatible untuk kode yang membaca VITE_API_URL. */
    VITE_API_URL: data.VITE_API_BASE_URL,
  }));

export type ClientEnv = z.infer<typeof clientEnvSchema>;

export function parseClientEnv(rawEnv?: Record<string, unknown>): ClientEnv {
  const source = rawEnv ?? {};

  // Prioritas: VITE_API_BASE_URL (standar deploy baru), fallback ke VITE_API_URL (lama)
  let rawBaseUrl: string | undefined;
  if (typeof source['VITE_API_BASE_URL'] === 'string') {
    const trimmed = source['VITE_API_BASE_URL'].trim();
    // Pertahankan string kosong eksplisit '' untuk mode same-origin Nginx
    rawBaseUrl = trimmed;
  } else if (typeof source['VITE_API_URL'] === 'string') {
    const trimmed = source['VITE_API_URL'].trim();
    rawBaseUrl = trimmed.length > 0 ? trimmed : undefined;
  }

  const rawAppName =
    typeof source['VITE_APP_NAME'] === 'string' && source['VITE_APP_NAME'].trim().length > 0
      ? source['VITE_APP_NAME'].trim()
      : undefined;

  const rawAppUrl =
    typeof source['VITE_APP_URL'] === 'string' && source['VITE_APP_URL'].trim().length > 0
      ? source['VITE_APP_URL'].trim()
      : undefined;

  return clientEnvSchema.parse({
    VITE_API_BASE_URL: rawBaseUrl,
    VITE_APP_NAME: rawAppName,
    VITE_APP_URL: rawAppUrl,
  });
}
