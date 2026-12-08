import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import {
  createUnitSchema,
  paginationQuerySchema,
  transferUnitHeadSchema,
  updateUnitSchema,
} from '@dms/shared';
import {
  getClientMeta,
  requireAuth,
  requirePermission,
  type AppVariables,
} from '../../core/auth/middleware.js';
import { BadRequestError } from '../../core/errors/app-error.js';
import { ok } from '../../core/http/response.js';
import * as unitService from './unit.service.js';

const listUnitsQuerySchema = paginationQuerySchema.extend({
  all: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  type: z.string().optional(),
});

export const unitRoutes = new Hono<{ Variables: AppVariables }>()
  .use('*', requireAuth)
  .get(
    '/',
    requirePermission('view_any:unit'),
    zValidator('query', listUnitsQuerySchema),
    async (c) => {
      const result = await unitService.listUnits(c.req.valid('query'));
      return c.json(ok(result.items, result.meta));
    },
  )
  .get('/:id', requirePermission('view:unit'), async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) throw new BadRequestError('ID unit tidak valid');
    const unit = await unitService.getUnitById(id);
    return c.json(ok(unit));
  })
  .post('/', requirePermission('create:unit'), zValidator('json', createUnitSchema), async (c) => {
    const created = await unitService.createUnit(
      c.req.valid('json'),
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(created), 201);
  })
  .patch(
    '/:id',
    requirePermission('update:unit'),
    zValidator('json', updateUnitSchema),
    async (c) => {
      const id = Number(c.req.param('id'));
      if (!Number.isInteger(id) || id <= 0) throw new BadRequestError('ID unit tidak valid');
      const updated = await unitService.updateUnit(
        id,
        c.req.valid('json'),
        c.get('authUser'),
        getClientMeta(c),
      );
      return c.json(ok(updated));
    },
  )
  .delete('/:id', requirePermission('delete:unit'), async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) throw new BadRequestError('ID unit tidak valid');
    await unitService.deleteUnit(id, c.get('authUser'), getClientMeta(c));
    return c.json(ok({ deleted: true }));
  })
  .post(
    '/:id/transfer-head',
    requirePermission('update:unit'),
    zValidator('json', transferUnitHeadSchema),
    async (c) => {
      const id = Number(c.req.param('id'));
      if (!Number.isInteger(id) || id <= 0) throw new BadRequestError('ID unit tidak valid');
      const updated = await unitService.transferUnitHead(
        id,
        c.req.valid('json'),
        c.get('authUser'),
        getClientMeta(c),
      );
      return c.json(ok(updated));
    },
  );
