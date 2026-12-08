import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import {
  createUserDelegationSchema,
  createUserSchema,
  paginationQuerySchema,
  updateUserSchema,
} from '@dms/shared';
import {
  getClientMeta,
  requireAuth,
  requirePermission,
  type AppVariables,
} from '../../core/auth/middleware.js';
import { BadRequestError } from '../../core/errors/app-error.js';
import { ok } from '../../core/http/response.js';
import * as userService from './user.service.js';

const listUsersQuerySchema = paginationQuerySchema.extend({
  unitId: z.coerce.number().int().positive().optional(),
  roleId: z.coerce.number().int().positive().optional(),
  isActive: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
});

export const userRoutes = new Hono<{ Variables: AppVariables }>()
  .use('*', requireAuth)
  .get(
    '/',
    requirePermission('view_any:user'),
    zValidator('query', listUsersQuerySchema),
    async (c) => {
      const result = await userService.listUsers(c.req.valid('query'));
      return c.json(ok(result.items, result.meta));
    },
  )
  .post('/', requirePermission('create:user'), zValidator('json', createUserSchema), async (c) => {
    const created = await userService.createUser(
      c.req.valid('json'),
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(created), 201);
  })
  .get('/delegations', requirePermission('view_any:user'), async (c) => {
    const items = await userService.listUserDelegations();
    return c.json(ok(items));
  })
  .post(
    '/delegations',
    requirePermission('update:user'),
    zValidator('json', createUserDelegationSchema),
    async (c) => {
      const created = await userService.createUserDelegation(
        c.req.valid('json'),
        c.get('authUser'),
        getClientMeta(c),
      );
      return c.json(ok(created), 201);
    },
  )
  .delete('/delegations/:id', requirePermission('update:user'), async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) throw new BadRequestError('ID delegasi tidak valid');
    await userService.revokeUserDelegation(id, c.get('authUser'), getClientMeta(c));
    return c.json(ok({ revoked: true }));
  })
  .patch(
    '/:id',
    requirePermission('update:user'),
    zValidator('json', updateUserSchema),
    async (c) => {
      const id = Number(c.req.param('id'));
      if (!Number.isInteger(id) || id <= 0) throw new BadRequestError('ID pegawai tidak valid');
      const updated = await userService.updateUser(
        id,
        c.req.valid('json'),
        c.get('authUser'),
        getClientMeta(c),
      );
      return c.json(ok(updated));
    },
  )
  .delete('/:id', requirePermission('delete:user'), async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) throw new BadRequestError('ID pegawai tidak valid');
    await userService.deleteUser(id, c.get('authUser'), getClientMeta(c));
    return c.json(ok({ deleted: true }));
  });
