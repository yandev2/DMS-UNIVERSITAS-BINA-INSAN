import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.output/**',
      '**/.turbo/**',
      '**/.tanstack/**',
      '**/routeTree.gen.ts',
      'playwright-report/**',
      'test-results/**',
      'deploy/**/*.cjs',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
    },
  },
  // Pasal 2.1 & 3.2: @dms/shared wajib 100% isomorfik (bebas Node.js & DB)
  {
    files: ['packages/shared/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['node:*', '@dms/db', '@dms/db/*', 'pg', 'ioredis', 'bullmq', 'pino', 'sharp'],
              message:
                'packages/shared harus tetap isomorfik dan tidak boleh mengimpor modul Node.js atau database.',
            },
          ],
        },
      ],
    },
  },
  // Pasal 3.2 & 4.1: Frontend dilarang mengimpor modul server-only dan wajib lewat src/lib/env.ts
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    ignores: ['apps/web/src/lib/env.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['node:*', '@dms/db', '@dms/db/*', 'pg', 'ioredis', 'bullmq', 'pino', 'sharp'],
              message: 'Kode frontend tidak boleh mengimpor modul server-only secara langsung.',
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'MemberExpression[object.type="MetaProperty"][object.meta.name="import"][object.property.name="meta"][property.name="env"]',
          message:
            'Gunakan clientEnv / API_BASE_URL dari "@/lib/env" alih-alih membaca import.meta.env secara langsung (Pasal 4.1).',
        },
      ],
    },
  },
  // Pasal 4.1: Backend API & Worker wajib membaca ENV lewat modul env.ts terpusat
  {
    files: ['apps/api/src/**/*.ts', 'apps/worker/src/**/*.ts'],
    ignores: ['apps/api/src/core/env.ts', 'apps/worker/src/env.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'MemberExpression[object.name="process"][property.name="env"]',
          message:
            'Gunakan objek `env` tervalidasi dari modul env.ts alih-alih membaca process.env secara langsung (Pasal 4.1).',
        },
      ],
    },
  },
  // Pasal 5: Operasi filesystem di API wajib melewati abstraksi storage.ts terpusat
  {
    files: ['apps/api/src/**/*.ts'],
    ignores: ['apps/api/src/core/files/storage.ts', 'apps/api/src/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'node:fs',
              message:
                'Gunakan helper abstraksi di apps/api/src/core/files/storage.ts alih-alih mengimpor node:fs langsung (Pasal 5).',
            },
            {
              name: 'node:fs/promises',
              message:
                'Gunakan helper abstraksi di apps/api/src/core/files/storage.ts alih-alih mengimpor node:fs/promises langsung (Pasal 5).',
            },
          ],
        },
      ],
    },
  },
);
