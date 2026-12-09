import { Hono } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import {
  assessorUnlockSchema,
  BORANG_VIEW_PERMISSIONS,
  borangListQuerySchema,
  borangStatsQuerySchema,
  configureAssessorAccessSchema,
  publicAssessorPortalQuerySchema,
} from '@dms/shared';
import {
  getClientMeta,
  requireAuth,
  requirePermission,
  type AppVariables,
} from '../../core/auth/middleware.js';
import { env } from '../../core/env.js';
import { BadRequestError } from '../../core/errors/app-error.js';
import { ok } from '../../core/http/response.js';
import * as assessorService from './assessor-portal.service.js';
import * as borangService from './borang.service.js';

function parseUnitId(raw: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new BadRequestError('ID unit tidak valid.');
  }
  return id;
}

function parseUuid(raw: string): string {
  return z.string().uuid('UUID bukti borang tidak valid.').parse(raw);
}

export const adminBorangRoutes = new Hono<{ Variables: AppVariables }>()
  .use('*', requireAuth)
  .get(
    '/',
    requirePermission(...BORANG_VIEW_PERMISSIONS),
    zValidator('query', borangListQuerySchema),
    async (c) => {
      const result = await borangService.listAdminBorangEvidences(
        c.get('authUser'),
        c.req.valid('query'),
      );
      return c.json(ok(result.items, result.meta));
    },
  )
  .get(
    '/stats',
    requirePermission(...BORANG_VIEW_PERMISSIONS),
    zValidator('query', borangStatsQuerySchema),
    async (c) => {
      const stats = await borangService.getBorangDashboardStats(
        c.get('authUser'),
        c.req.valid('query'),
      );
      return c.json(ok(stats));
    },
  )
  .get('/assessor-configs', requirePermission(...BORANG_VIEW_PERMISSIONS), async (c) => {
    const configs = await borangService.listAssessorUnitConfigs(c.get('authUser'));
    return c.json(ok(configs));
  })
  .patch(
    '/assessor-configs/:unitId',
    zValidator('json', configureAssessorAccessSchema),
    async (c) => {
      const unitId = parseUnitId(c.req.param('unitId'));
      const updated = await borangService.configureUnitAssessorAccess(
        unitId,
        c.req.valid('json'),
        c.get('authUser'),
        getClientMeta(c),
      );
      return c.json(ok(updated));
    },
  )
  .post('/rebuild', async (c) => {
    const summary = await borangService.triggerBorangRebuild(c.get('authUser'), getClientMeta(c));
    return c.json(ok(summary));
  })
  .get('/evidences/:uuid/stream', requirePermission(...BORANG_VIEW_PERMISSIONS), async (c) => {
    const uuid = parseUuid(c.req.param('uuid'));
    const file = await borangService.streamAdminBorangEvidence(uuid, c.get('authUser'));
    return new Response(new Uint8Array(file.buffer), {
      headers: {
        'Content-Type': file.mimeType,
        'Content-Disposition': `inline; filename="${file.fileName}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-cache',
      },
    });
  });

export const publicBorangRoutes = new Hono()
  .get('/unit/:unitCode', async (c) => {
    const unitCode = c.req.param('unitCode');
    // Baca cookie token berdasarkan unitId setelah lookup (cek semua cookie dms_assessor_u_*)
    const gate = await assessorService.getAssessorPortalGate(unitCode, undefined);
    const actualToken = getCookie(c, assessorService.getAssessorCookieName(gate.unit.id));
    const verifiedGate = await assessorService.getAssessorPortalGate(unitCode, actualToken);
    return c.json(ok(verifiedGate));
  })
  .post('/unit/:unitCode/unlock', zValidator('json', assessorUnlockSchema), async (c) => {
    const unitCode = c.req.param('unitCode');
    const result = await assessorService.unlockAssessorPortal(
      unitCode,
      c.req.valid('json').passcode,
      getClientMeta(c),
    );

    setCookie(c, result.cookieName, result.token, {
      httpOnly: true,
      sameSite: 'Lax',
      secure: env.NODE_ENV === 'production',
      path: '/',
      maxAge: 8 * 60 * 60,
    });

    return c.json(ok({ unlocked: true, unit: result.unit }));
  })
  .get(
    '/unit/:unitCode/evidences',
    zValidator('query', publicAssessorPortalQuerySchema),
    async (c) => {
      const unitCode = c.req.param('unitCode');
      const gate = await assessorService.getAssessorPortalGate(unitCode, undefined);
      const token = getCookie(c, assessorService.getAssessorCookieName(gate.unit.id));
      const dossier = await assessorService.getPublicAssessorDossier(
        unitCode,
        c.req.valid('query'),
        token,
      );
      return c.json(ok(dossier));
    },
  )
  .get('/evidence/:uuid', async (c) => {
    const uuid = parseUuid(c.req.param('uuid'));
    const detail = await assessorService.getPublicEvidenceDetail(uuid, (name) =>
      getCookie(c, name),
    );
    return c.json(ok(detail));
  })
  .get('/evidence/:uuid/stream', async (c) => {
    const uuid = parseUuid(c.req.param('uuid'));
    const file = await assessorService.streamOrDownloadPublicEvidence(
      uuid,
      'stream',
      (name) => getCookie(c, name),
      getClientMeta(c),
    );
    return new Response(new Uint8Array(file.buffer), {
      headers: {
        'Content-Type': file.mimeType,
        'Content-Disposition': `inline; filename="${file.fileName}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-cache',
      },
    });
  })
  .get('/evidence/:uuid/download', async (c) => {
    const uuid = parseUuid(c.req.param('uuid'));
    const file = await assessorService.streamOrDownloadPublicEvidence(
      uuid,
      'download',
      (name) => getCookie(c, name),
      getClientMeta(c),
    );
    return new Response(new Uint8Array(file.buffer), {
      headers: {
        'Content-Type': file.mimeType,
        'Content-Disposition': `attachment; filename="${file.fileName}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    });
  });
