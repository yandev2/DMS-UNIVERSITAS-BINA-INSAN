import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { createRoleSchema, updateRoleSchema } from '@dms/shared';
import {
  getClientMeta,
  requireAuth,
  requirePermission,
  type AppVariables,
} from '../../core/auth/middleware.js';
import { BadRequestError } from '../../core/errors/app-error.js';
import { ok } from '../../core/http/response.js';
import * as roleService from './role.service.js';

export const roleRoutes = new Hono<{ Variables: AppVariables }>()
  .use('*', requireAuth)
  .get('/', requirePermission('view_any:role'), async (c) => {
    const data = await roleService.listRolesAndPermissions();
    return c.json(ok(data));
  })
  .post('/', requirePermission('create:role'), zValidator('json', createRoleSchema), async (c) => {
    const created = await roleService.createRole(
      c.req.valid('json'),
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(created), 201);
  })
  .patch(
    '/:id',
    requirePermission('update:role'),
    zValidator('json', updateRoleSchema),
    async (c) => {
      const id = Number(c.req.param('id'));
      if (!Number.isInteger(id) || id <= 0) throw new BadRequestError('ID role tidak valid');
      const updated = await roleService.updateRole(
        id,
        c.req.valid('json'),
        c.get('authUser'),
        getClientMeta(c),
      );
      return c.json(ok(updated));
    },
  )
  .delete('/:id', requirePermission('delete:role'), async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) throw new BadRequestError('ID role tidak valid');
    await roleService.deleteRole(id, c.get('authUser'), getClientMeta(c));
    return c.json(ok({ deleted: true }));
  });
