import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { publicDocumentsQuerySchema, updateLandingPageSettingsSchema } from '@dms/shared';
import { getClientMeta, requireAuth, type AppVariables } from '../../core/auth/middleware.js';
import { BadRequestError, ForbiddenError } from '../../core/errors/app-error.js';
import { ok } from '../../core/http/response.js';
import { isSuperAdmin } from '../../core/policy/access-policy.js';
import * as cmsService from './cms.service.js';

export const adminCmsRoutes = new Hono<{ Variables: AppVariables }>()
  .use('*', requireAuth)
  .use('*', async (c, next) => {
    if (!isSuperAdmin(c.get('authUser'))) {
      throw new ForbiddenError('Halaman CMS hanya dapat diakses oleh Super Admin.');
    }
    await next();
  })
  .get('/landing-page', async (c) => {
    const settings = await cmsService.getOrCreateLandingPageSettings();
    return c.json(ok(settings));
  })
  .patch('/landing-page', zValidator('json', updateLandingPageSettingsSchema), async (c) => {
    const updated = await cmsService.updateLandingPageSettings(
      c.req.valid('json'),
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(updated));
  })
  .post('/landing-page/asset/:field', async (c) => {
    const field = c.req.param('field');
    if (field !== 'logo' && field !== 'favicon' && field !== 'banner') {
      throw new BadRequestError("Field aset harus 'logo', 'favicon', atau 'banner'.");
    }
    const body = await c.req.parseBody();
    const rawFile = body['file'];
    if (!(rawFile instanceof File) || rawFile.size === 0) {
      throw new BadRequestError('Berkas gambar wajib diunggah.');
    }
    const buffer = Buffer.from(await rawFile.arrayBuffer());
    const updated = await cmsService.uploadLandingAsset(
      field,
      { buffer, fileName: rawFile.name },
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(updated));
  });

export const publicCmsRoutes = new Hono()
  .get('/landing', async (c) => {
    const payload = await cmsService.getPublicLandingPayload();
    return c.json(ok(payload));
  })
  .get('/documents', zValidator('query', publicDocumentsQuerySchema), async (c) => {
    const result = await cmsService.searchPublicDocuments(c.req.valid('query'));
    return c.json(ok(result.items, result.meta));
  });
