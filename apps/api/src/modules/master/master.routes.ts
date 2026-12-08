import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import {
  createAcademicYearSchema,
  createAccreditationCriterionSchema,
  createDocumentCategorySchema,
  updateAcademicYearSchema,
  updateAccreditationCriterionSchema,
  updateDocumentCategorySchema,
} from '@dms/shared';
import {
  getClientMeta,
  requireAuth,
  requirePermission,
  type AppVariables,
} from '../../core/auth/middleware.js';
import { BadRequestError } from '../../core/errors/app-error.js';
import { ok } from '../../core/http/response.js';
import * as masterService from './master.service.js';

function parsePositiveId(raw: string, label: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new BadRequestError(`ID ${label} tidak valid`);
  }
  return id;
}

export const academicYearRoutes = new Hono<{ Variables: AppVariables }>()
  .use('*', requireAuth)
  .get('/', requirePermission('view_any:academic_year'), async (c) => {
    const items = await masterService.listAcademicYears();
    return c.json(ok(items));
  })
  .post(
    '/',
    requirePermission('create:academic_year'),
    zValidator('json', createAcademicYearSchema),
    async (c) => {
      const created = await masterService.createAcademicYear(
        c.req.valid('json'),
        c.get('authUser'),
        getClientMeta(c),
      );
      return c.json(ok(created), 201);
    },
  )
  .patch(
    '/:id',
    requirePermission('update:academic_year'),
    zValidator('json', updateAcademicYearSchema),
    async (c) => {
      const id = parsePositiveId(c.req.param('id'), 'tahun akademik');
      const updated = await masterService.updateAcademicYear(
        id,
        c.req.valid('json'),
        c.get('authUser'),
        getClientMeta(c),
      );
      return c.json(ok(updated));
    },
  )
  .delete('/:id', requirePermission('delete:academic_year'), async (c) => {
    const id = parsePositiveId(c.req.param('id'), 'tahun akademik');
    await masterService.deleteAcademicYear(id, c.get('authUser'), getClientMeta(c));
    return c.json(ok({ deleted: true }));
  });

export const documentCategoryRoutes = new Hono<{ Variables: AppVariables }>()
  .use('*', requireAuth)
  .get('/', requirePermission('view_any:document_category'), async (c) => {
    const items = await masterService.listDocumentCategories();
    return c.json(ok(items));
  })
  .post(
    '/',
    requirePermission('create:document_category'),
    zValidator('json', createDocumentCategorySchema),
    async (c) => {
      const result = await masterService.createDocumentCategory(
        c.req.valid('json'),
        c.get('authUser'),
        getClientMeta(c),
      );
      return c.json(ok(result.category, { warnings: result.warnings }), 201);
    },
  )
  .patch(
    '/:id',
    requirePermission('update:document_category'),
    zValidator('json', updateDocumentCategorySchema),
    async (c) => {
      const id = parsePositiveId(c.req.param('id'), 'kategori dokumen');
      const result = await masterService.updateDocumentCategory(
        id,
        c.req.valid('json'),
        c.get('authUser'),
        getClientMeta(c),
      );
      return c.json(ok(result.category, { warnings: result.warnings }));
    },
  )
  .delete('/:id', requirePermission('delete:document_category'), async (c) => {
    const id = parsePositiveId(c.req.param('id'), 'kategori dokumen');
    await masterService.deleteDocumentCategory(id, c.get('authUser'), getClientMeta(c));
    return c.json(ok({ deleted: true }));
  });

export const accreditationCriterionRoutes = new Hono<{ Variables: AppVariables }>()
  .use('*', requireAuth)
  .get('/', requirePermission('view_any:accreditation_criterion'), async (c) => {
    const instrument = c.req.query('instrument') || undefined;
    const items = await masterService.listAccreditationCriteria(instrument);
    return c.json(ok(items));
  })
  .post(
    '/',
    requirePermission('create:accreditation_criterion'),
    zValidator('json', createAccreditationCriterionSchema),
    async (c) => {
      const created = await masterService.createAccreditationCriterion(
        c.req.valid('json'),
        c.get('authUser'),
        getClientMeta(c),
      );
      return c.json(ok(created), 201);
    },
  )
  .patch(
    '/:id',
    requirePermission('update:accreditation_criterion'),
    zValidator('json', updateAccreditationCriterionSchema),
    async (c) => {
      const id = parsePositiveId(c.req.param('id'), 'kriteria akreditasi');
      const updated = await masterService.updateAccreditationCriterion(
        id,
        c.req.valid('json'),
        c.get('authUser'),
        getClientMeta(c),
      );
      return c.json(ok(updated));
    },
  )
  .delete('/:id', requirePermission('delete:accreditation_criterion'), async (c) => {
    const id = parsePositiveId(c.req.param('id'), 'kriteria akreditasi');
    await masterService.deleteAccreditationCriterion(id, c.get('authUser'), getClientMeta(c));
    return c.json(ok({ deleted: true }));
  });
