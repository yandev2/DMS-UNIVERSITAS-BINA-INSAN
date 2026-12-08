import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { createBulkExportSchema } from '@dms/shared';
import { getClientMeta, requireAuth, type AppVariables } from '../../core/auth/middleware.js';
import { ok } from '../../core/http/response.js';
import { verifyInternalWorkerToken } from '../../core/security/crypto-keys.js';
import * as exportService from './export.service.js';

export const exportRoutes = new Hono<{ Variables: AppVariables }>()
  .use('*', requireAuth)
  .get('/', async (c) => {
    const items = await exportService.listBulkExports(c.get('authUser'));
    return c.json(ok(items));
  })
  .post('/', zValidator('json', createBulkExportSchema), async (c) => {
    const created = await exportService.createBulkExport(
      c.req.valid('json'),
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(created), 201);
  })
  .get('/:uuid/download', async (c) => {
    const uuid = z.string().uuid('UUID ekspor tidak valid').parse(c.req.param('uuid'));
    const file = await exportService.downloadBulkExport(uuid, c.get('authUser'), getClientMeta(c));
    return new Response(new Uint8Array(file.buffer), {
      headers: {
        'Content-Type': file.mimeType,
        'Content-Disposition': `attachment; filename="${file.fileName}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    });
  })
  .delete('/expired/purge', async (c) => {
    const result = await exportService.purgeExpiredBulkExports(c.get('authUser'), getClientMeta(c));
    return c.json(ok(result));
  })
  .delete('/:uuid', async (c) => {
    const uuid = z.string().uuid('UUID ekspor tidak valid').parse(c.req.param('uuid'));
    await exportService.deleteBulkExport(uuid, c.get('authUser'), getClientMeta(c));
    return c.json(ok({ deleted: true }));
  });

export const internalExportRoutes = new Hono().post(
  '/process',
  zValidator(
    'json',
    z.object({
      exportId: z.coerce.number().int().positive(),
      actorId: z.coerce.number().int().positive(),
      input: createBulkExportSchema,
    }),
  ),
  async (c) => {
    verifyInternalWorkerToken(c.req.header('x-internal-worker-token'));
    const body = c.req.valid('json');
    const result = await exportService.processBulkExportJob(
      body.exportId,
      body.actorId,
      body.input,
    );
    return c.json(ok(result));
  },
);
