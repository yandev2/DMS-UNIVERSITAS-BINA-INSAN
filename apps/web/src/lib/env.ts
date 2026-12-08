import { parseClientEnv as parseEnvFromPackage, type ClientEnv } from '@dms/env/web';

export type { ClientEnv };

interface DmsBuildDefines {
  readonly __DMS_VITE_API_BASE_URL__?: string;
  readonly __DMS_VITE_APP_NAME__?: string;
  readonly __DMS_VITE_APP_URL__?: string;
}

function readBuildTimeDefines(): Record<string, unknown> {
  const injected = globalThis as typeof globalThis & DmsBuildDefines;
  const out: Record<string, unknown> = {};
  if (typeof injected.__DMS_VITE_API_BASE_URL__ === 'string') {
    out['VITE_API_BASE_URL'] = injected.__DMS_VITE_API_BASE_URL__;
  }
  if (typeof injected.__DMS_VITE_APP_NAME__ === 'string') {
    out['VITE_APP_NAME'] = injected.__DMS_VITE_APP_NAME__;
  }
  if (typeof injected.__DMS_VITE_APP_URL__ === 'string') {
    out['VITE_APP_URL'] = injected.__DMS_VITE_APP_URL__;
  }
  return out;
}

export function parseClientEnv(rawEnv?: Record<string, unknown>): ClientEnv {
  if (rawEnv) {
    return parseEnvFromPackage(rawEnv);
  }

  const metaEnv =
    typeof import.meta !== 'undefined' && import.meta.env
      ? { ...(import.meta.env as Record<string, unknown>) }
      : {};

  // Gabungkan Vite build-time define (dari GitHub Actions / vite build) agar paket terkompilasi tetap sinkron
  const merged: Record<string, unknown> = {
    ...readBuildTimeDefines(),
    ...metaEnv,
  };

  return parseEnvFromPackage(merged);
}

export const clientEnv: ClientEnv = parseClientEnv();
export const API_BASE_URL: string = clientEnv.VITE_API_BASE_URL;
export const APP_NAME: string = clientEnv.VITE_APP_NAME;
export const APP_URL: string = clientEnv.VITE_APP_URL;

/**
 * Mengembalikan base URL yang aman untuk `fetch` baik di browser maupun saat SSR di Node.js.
 * - Di browser: memakai `API_BASE_URL` (kosong `''` = same-origin `/api/v1/*` via Nginx).
 * - Di server SSR (Node.js): bila `API_BASE_URL` kosong (same-origin), arahkan langsung ke loopback API lokal.
 */
export function resolveApiClientBaseUrl(): string {
  if (typeof window !== 'undefined') {
    return API_BASE_URL;
  }
  if (API_BASE_URL) {
    return API_BASE_URL;
  }
  const proc = (
    globalThis as { readonly process?: { readonly env?: Record<string, string | undefined> } }
  ).process;
  const internalUrl = proc?.env?.['API_INTERNAL_URL']?.trim();
  if (internalUrl) {
    return internalUrl.replace(/\/+$/, '');
  }
  const apiPort = proc?.env?.['API_PORT']?.trim() || '4000';
  return `http://127.0.0.1:${apiPort}`;
}
