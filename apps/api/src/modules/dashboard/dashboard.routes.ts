import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { dashboardQuerySchema } from '@dms/shared';
import { requireAuth, type AppVariables } from '../../core/auth/middleware.js';
import { ok } from '../../core/http/response.js';
import * as dashboardService from './dashboard.service.js';

export const dashboardRoutes = new Hono<{ Variables: AppVariables }>()
  .use('*', requireAuth)
  .get('/', zValidator('query', dashboardQuerySchema), async (c) => {
    const data = await dashboardService.getTwoZoneDashboard(
      c.get('authUser'),
      c.req.valid('query'),
    );
    return c.json(ok(data));
  });
