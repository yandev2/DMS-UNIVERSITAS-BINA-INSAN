import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

let hasLoadedRootEnv = false;

/**
 * Menelusuri direktori ke atas hingga menemukan root monorepo (`pnpm-workspace.yaml`),
 * agar pemuatan `.env` dan resolusi storage konsisten baik saat berjalan dari `apps/*`,
 * `packages/*`, maupun root rilis PM2 (`/var/www/dms-univbi/current`).
 */
export function findMonorepoRoot(startDir?: string): string {
  let currentDir = startDir ?? dirname(fileURLToPath(import.meta.url));

  for (let depth = 0; depth < 8; depth++) {
    if (existsSync(resolve(currentDir, 'pnpm-workspace.yaml'))) {
      return currentDir;
    }

    const parent = dirname(currentDir);
    if (parent === currentDir) {
      break;
    }
    currentDir = parent;
  }

  return process.cwd();
}

export function loadRootEnv(options?: { readonly force?: boolean; readonly startDir?: string }): {
  readonly rootDir: string;
  readonly envFilePath: string;
  readonly loaded: boolean;
} {
  const rootDir = findMonorepoRoot(options?.startDir);
  const envFilePath = resolve(rootDir, '.env');

  if (hasLoadedRootEnv && !options?.force) {
    return { rootDir, envFilePath, loaded: false };
  }

  hasLoadedRootEnv = true;

  if (!existsSync(envFilePath)) {
    return { rootDir, envFilePath, loaded: false };
  }

  // Jangan pernah menimpa variabel yang sudah diinjeksi host / PM2 / systemd / Docker.
  dotenv.config({ path: envFilePath, override: false, quiet: true });

  return { rootDir, envFilePath, loaded: true };
}
