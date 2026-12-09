import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import QRCode from 'qrcode';
import { z } from 'zod';
import {
  bulkIssueResearchPermitSchema,
  issueResearchPermitSchema,
  rejectResearchPermitSchema,
  RESEARCH_PERMIT_DELETE_PERMISSIONS,
  RESEARCH_PERMIT_MANAGE_PERMISSIONS,
  RESEARCH_PERMIT_VIEW_PERMISSIONS,
  researchPermitListQuerySchema,
  submitPublicResearchPermitSchema,
  trackResearchPermitQuerySchema,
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
import { verifyInternalWorkerToken } from '../../core/security/crypto-keys.js';
import { processResearchPermitRequest } from './research-permit.processor.js';
import * as permitService from './research-permit.service.js';

function parsePositiveId(raw: string, label: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new BadRequestError(`ID ${label} tidak valid.`);
  }
  return id;
}

const internalProcessBodySchema = z.object({
  requestId: z.coerce.number().int().positive(),
  actorId: z.coerce.number().int().positive(),
  requiresWetSignature: z.boolean().optional(),
  letterDate: z.string().date().optional(),
});

export const publicResearchPermitRoutes = new Hono()
  .get('/prodis', async (c) => {
    const prodis = await permitService.listPublicProdiOptions();
    return c.json(ok(prodis));
  })
  .post('/', zValidator('json', submitPublicResearchPermitSchema), async (c) => {
    const result = await permitService.submitPublicResearchPermit(
      c.req.valid('json'),
      getClientMeta(c),
    );
    return c.json(ok(result), 201);
  })
  .get('/track', zValidator('query', trackResearchPermitQuerySchema), async (c) => {
    const { code, nim } = c.req.valid('query');
    const result = await permitService.trackPublicResearchPermit(code, nim);
    return c.json(ok(result));
  })
  .get('/download', zValidator('query', trackResearchPermitQuerySchema), async (c) => {
    const { code, nim } = c.req.valid('query');
    const file = await permitService.downloadPublicResearchPermitPdf(code, nim, getClientMeta(c));
    return new Response(new Uint8Array(file.buffer), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${file.fileName}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    });
  });

export const adminResearchPermitRoutes = new Hono<{ Variables: AppVariables }>()
  .use('*', requireAuth)
  .get('/portal-qr', requirePermission(...RESEARCH_PERMIT_VIEW_PERMISSIONS), async (c) => {
    const portalUrl = `${env.WEB_PUBLIC_URL.replace(/\/+$/, '')}/izin-penelitian`;
    const isDownload = c.req.query('download') === '1';
    const qrOptions = {
      type: 'png' as const,
      width: 600,
      margin: 2,
      errorCorrectionLevel: 'H' as const,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    };

    if (isDownload) {
      const pngBuffer = await QRCode.toBuffer(portalUrl, qrOptions);
      return new Response(new Uint8Array(pngBuffer), {
        headers: {
          'Content-Type': 'image/png',
          'Content-Disposition': 'attachment; filename="qr-portal-izin-penelitian.png"',
          'Cross-Origin-Resource-Policy': 'cross-origin',
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'private, max-age=300',
        },
      });
    }

    const dataUrl = await QRCode.toDataURL(portalUrl, {
      type: 'image/png',
      width: 600,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    });
    return c.json(ok({ portalUrl, dataUrl }));
  })
  .get(
    '/',
    requirePermission(...RESEARCH_PERMIT_VIEW_PERMISSIONS),
    zValidator('query', researchPermitListQuerySchema),
    async (c) => {
      const result = await permitService.listResearchPermitRequests(
        c.get('authUser'),
        c.req.valid('query'),
      );
      return c.json(ok(result.items, result.meta));
    },
  )
  .post(
    '/:id/issue',
    requirePermission(...RESEARCH_PERMIT_MANAGE_PERMISSIONS),
    zValidator('json', issueResearchPermitSchema),
    async (c) => {
      const id = parsePositiveId(c.req.param('id'), 'permohonan');
      const result = await permitService.issueSingleResearchPermit(
        id,
        c.req.valid('json'),
        c.get('authUser'),
      );
      return c.json(ok(result));
    },
  )
  .post(
    '/bulk-issue',
    requirePermission(...RESEARCH_PERMIT_MANAGE_PERMISSIONS),
    zValidator('json', bulkIssueResearchPermitSchema),
    async (c) => {
      const result = await permitService.issueBulkResearchPermits(
        c.req.valid('json'),
        c.get('authUser'),
      );
      return c.json(ok(result));
    },
  )
  .post(
    '/:id/reject',
    requirePermission(...RESEARCH_PERMIT_MANAGE_PERMISSIONS),
    zValidator('json', rejectResearchPermitSchema),
    async (c) => {
      const id = parsePositiveId(c.req.param('id'), 'permohonan');
      await permitService.rejectResearchPermit(
        id,
        c.req.valid('json').rejectionReason,
        c.get('authUser'),
        getClientMeta(c),
      );
      return c.json(ok({ rejected: true }));
    },
  )
  .delete('/:id', requirePermission(...RESEARCH_PERMIT_DELETE_PERMISSIONS), async (c) => {
    const id = parsePositiveId(c.req.param('id'), 'permohonan');
    await permitService.deleteResearchPermitRequest(id, c.get('authUser'), getClientMeta(c));
    return c.json(ok({ deleted: true }));
  })
  .get('/templates', requirePermission(...RESEARCH_PERMIT_VIEW_PERMISSIONS), async (c) => {
    const items = await permitService.listUnitTemplates(c.get('authUser'));
    return c.json(ok(items));
  })
  .post(
    '/templates/:unitId',
    requirePermission(...RESEARCH_PERMIT_MANAGE_PERMISSIONS),
    async (c) => {
      const unitId = parsePositiveId(c.req.param('unitId'), 'unit');
      const body = await c.req.parseBody();
      const rawFile = body['file'];
      if (!(rawFile instanceof File) || rawFile.size === 0) {
        throw new BadRequestError('Berkas template .docx wajib diunggah.');
      }
      const buffer = Buffer.from(await rawFile.arrayBuffer());
      const updated = await permitService.uploadUnitTemplate(
        unitId,
        { buffer, fileName: rawFile.name },
        c.get('authUser'),
        getClientMeta(c),
      );
      return c.json(ok(updated));
    },
  )
  .get(
    '/templates/:unitId/download',
    requirePermission(...RESEARCH_PERMIT_VIEW_PERMISSIONS),
    async (c) => {
      const unitId = parsePositiveId(c.req.param('unitId'), 'unit');
      const file = await permitService.downloadUnitTemplate(unitId, c.get('authUser'));
      return new Response(new Uint8Array(file.buffer), {
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'Content-Disposition': `attachment; filename="${file.fileName}"`,
          'X-Content-Type-Options': 'nosniff',
        },
      });
    },
  )
  .delete(
    '/templates/:unitId',
    requirePermission(...RESEARCH_PERMIT_MANAGE_PERMISSIONS),
    async (c) => {
      const unitId = parsePositiveId(c.req.param('unitId'), 'unit');
      await permitService.deleteUnitTemplate(unitId, c.get('authUser'), getClientMeta(c));
      return c.json(ok({ deleted: true }));
    },
  );

export const internalResearchPermitRoutes = new Hono().post(
  '/process',
  zValidator('json', internalProcessBodySchema),
  async (c) => {
    verifyInternalWorkerToken(c.req.header('x-internal-worker-token'));
    const body = c.req.valid('json');
    const result = await processResearchPermitRequest(body);
    return c.json(ok(result));
  },
);
