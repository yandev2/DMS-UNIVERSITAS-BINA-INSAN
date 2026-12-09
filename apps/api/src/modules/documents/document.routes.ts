import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import {
  createDocumentSchema,
  createDocumentShareSchema,
  documentApprovalActionSchema,
  documentListQuerySchema,
  returnToRevisionSchema,
  updateDocumentSchema,
} from '@dms/shared';
import {
  getClientMeta,
  requireAuth,
  requirePermission,
  type AppVariables,
} from '../../core/auth/middleware.js';
import { BadRequestError } from '../../core/errors/app-error.js';
import { ok } from '../../core/http/response.js';
import * as docService from './document.service.js';

function parseDocId(raw: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new BadRequestError('ID dokumen tidak valid.');
  }
  return id;
}

async function extractUploadedFile(
  rawFile: unknown,
): Promise<docService.UploadedFilePayload | null> {
  if (rawFile instanceof File && rawFile.size > 0) {
    const arrBuf = await rawFile.arrayBuffer();
    return {
      buffer: Buffer.from(arrBuf),
      fileName: rawFile.name,
    };
  }
  return null;
}

function parseOptionalJsonArray<T>(val: unknown): T[] | undefined {
  if (typeof val !== 'string' || val.trim() === '') return undefined;
  try {
    const parsed = JSON.parse(val) as unknown;
    return Array.isArray(parsed) ? (parsed as T[]) : undefined;
  } catch {
    return undefined;
  }
}

export const documentRoutes = new Hono<{ Variables: AppVariables }>()
  .use('*', requireAuth)
  .get(
    '/',
    requirePermission('view_any:document'),
    zValidator('query', documentListQuerySchema),
    async (c) => {
      const result = await docService.listDocuments(c.get('authUser'), c.req.valid('query'));
      return c.json(ok(result.items, result.meta));
    },
  )
  .get('/:id', requirePermission('view:document'), async (c) => {
    const id = parseDocId(c.req.param('id'));
    const detail = await docService.getDocumentDetail(id, c.get('authUser'));
    return c.json(ok(detail));
  })
  .post('/', requirePermission('create:document'), async (c) => {
    const contentType = c.req.header('content-type') ?? '';
    let rawPayload: Record<string, unknown>;
    let uploadedFile: docService.UploadedFilePayload | null = null;

    if (contentType.includes('multipart/form-data')) {
      const body = await c.req.parseBody();
      uploadedFile = await extractUploadedFile(body['file']);
      rawPayload = {
        title: body['title'],
        unitId: body['unitId'],
        documentCategoryId: body['documentCategoryId'],
        academicYearId: body['academicYearId'] || null,
        visibility: body['visibility'] || 'internal',
        isManualNumber: body['isManualNumber'] === 'true',
        manualDocumentNumber: body['manualDocumentNumber'] || null,
        issuedDate: body['issuedDate'],
        expiredDate: body['expiredDate'] || null,
        isBorang: body['isBorang'] === 'true',
        requiresWetSignature:
          body['requiresWetSignature'] !== undefined
            ? body['requiresWetSignature'] === 'true'
            : undefined,
        replacesDocumentId: body['replacesDocumentId'] || null,
        description: body['description'] || null,
        reminderIntervals: parseOptionalJsonArray<string>(body['reminderIntervals']) ?? null,
        reminderRecipients: parseOptionalJsonArray<string>(body['reminderRecipients']) ?? null,
        criterionIds: parseOptionalJsonArray<number>(body['criterionIds']) ?? [],
        submitNow: body['submitNow'] !== 'false',
      };
    } else {
      rawPayload = (await c.req.json()) as Record<string, unknown>;
    }

    const input = createDocumentSchema.parse(rawPayload);
    const created = await docService.createDocument(
      input,
      uploadedFile,
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(created), 201);
  })
  .patch('/:id', async (c) => {
    const id = parseDocId(c.req.param('id'));
    const contentType = c.req.header('content-type') ?? '';
    let rawPayload: Record<string, unknown>;
    let uploadedFile: docService.UploadedFilePayload | null = null;

    if (contentType.includes('multipart/form-data')) {
      const body = await c.req.parseBody();
      uploadedFile = await extractUploadedFile(body['file']);
      rawPayload = {
        ...(body['title'] !== undefined ? { title: body['title'] } : {}),
        ...(body['unitId'] !== undefined ? { unitId: body['unitId'] } : {}),
        ...(body['documentCategoryId'] !== undefined
          ? { documentCategoryId: body['documentCategoryId'] }
          : {}),
        ...(body['academicYearId'] !== undefined
          ? { academicYearId: body['academicYearId'] || null }
          : {}),
        ...(body['visibility'] !== undefined ? { visibility: body['visibility'] } : {}),
        ...(body['isManualNumber'] !== undefined
          ? { isManualNumber: body['isManualNumber'] === 'true' }
          : {}),
        ...(body['manualDocumentNumber'] !== undefined
          ? { manualDocumentNumber: body['manualDocumentNumber'] || null }
          : {}),
        ...(body['issuedDate'] !== undefined ? { issuedDate: body['issuedDate'] } : {}),
        ...(body['expiredDate'] !== undefined ? { expiredDate: body['expiredDate'] || null } : {}),
        ...(body['isBorang'] !== undefined ? { isBorang: body['isBorang'] === 'true' } : {}),
        ...(body['requiresWetSignature'] !== undefined
          ? { requiresWetSignature: body['requiresWetSignature'] === 'true' }
          : {}),
        ...(body['replacesDocumentId'] !== undefined
          ? { replacesDocumentId: body['replacesDocumentId'] || null }
          : {}),
        ...(body['description'] !== undefined ? { description: body['description'] || null } : {}),
        ...(body['reminderIntervals'] !== undefined
          ? { reminderIntervals: parseOptionalJsonArray<string>(body['reminderIntervals']) ?? null }
          : {}),
        ...(body['criterionIds'] !== undefined
          ? { criterionIds: parseOptionalJsonArray<number>(body['criterionIds']) ?? [] }
          : {}),
      };
    } else {
      rawPayload = (await c.req.json()) as Record<string, unknown>;
    }

    const input = updateDocumentSchema.parse(rawPayload);
    const updated = await docService.updateDocument(
      id,
      input,
      uploadedFile,
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(updated));
  })
  .post('/:id/submit', requirePermission('update:document'), async (c) => {
    const id = parseDocId(c.req.param('id'));
    const updated = await docService.initializeApprovalFlow(
      id,
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(updated));
  })
  .post('/:id/approval', zValidator('json', documentApprovalActionSchema), async (c) => {
    const id = parseDocId(c.req.param('id'));
    const updated = await docService.processApprovalAction(
      id,
      c.req.valid('json'),
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(updated));
  })
  .post('/:id/resubmit', requirePermission('update:document'), async (c) => {
    const id = parseDocId(c.req.param('id'));
    const contentType = c.req.header('content-type') ?? '';
    let uploadedFile: docService.UploadedFilePayload | null = null;
    if (contentType.includes('multipart/form-data')) {
      const body = await c.req.parseBody();
      uploadedFile = await extractUploadedFile(body['file']);
    }

    const updated = await docService.resubmitDocument(
      id,
      uploadedFile,
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(updated));
  })
  .post('/:id/final-scan', async (c) => {
    const id = parseDocId(c.req.param('id'));
    const body = await c.req.parseBody();
    const uploadedFile = await extractUploadedFile(body['file']);
    if (!uploadedFile) {
      throw new BadRequestError('Berkas scan PDF final TTD basah wajib diunggah.');
    }

    const updated = await docService.uploadFinalSignedScan(
      id,
      uploadedFile,
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(updated));
  })
  .post('/:id/return-revision', zValidator('json', returnToRevisionSchema), async (c) => {
    const id = parseDocId(c.req.param('id'));
    const updated = await docService.returnWaitingSignatureToRevision(
      id,
      c.req.valid('json').note,
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(updated));
  })
  .get('/:id/stream', requirePermission('view:document'), async (c) => {
    const id = parseDocId(c.req.param('id'));
    const file = await docService.getAuthenticatedDocumentStream(
      id,
      'stream',
      c.get('authUser'),
      getClientMeta(c),
    );
    return new Response(new Uint8Array(file.buffer), {
      headers: {
        'Content-Type': file.mimeType,
        'Content-Disposition': `inline; filename="${file.fileName}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-cache, must-revalidate',
      },
    });
  })
  .get('/:id/download', requirePermission('view:document'), async (c) => {
    const id = parseDocId(c.req.param('id'));
    const file = await docService.getAuthenticatedDocumentStream(
      id,
      'download',
      c.get('authUser'),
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
  })
  .delete('/:id', requirePermission('delete:document'), async (c) => {
    const id = parseDocId(c.req.param('id'));
    await docService.softDeleteDocument(id, c.get('authUser'), getClientMeta(c));
    return c.json(ok({ deleted: true }));
  })
  .post('/:id/restore', requirePermission('restore:document'), async (c) => {
    const id = parseDocId(c.req.param('id'));
    const restored = await docService.restoreDocument(id, c.get('authUser'), getClientMeta(c));
    return c.json(ok(restored));
  })
  .delete('/:id/force', requirePermission('force_delete:document'), async (c) => {
    const id = parseDocId(c.req.param('id'));
    await docService.forceDeleteDocument(id, c.get('authUser'), getClientMeta(c));
    return c.json(ok({ forceDeleted: true }));
  })
  .post('/:id/shares', zValidator('json', createDocumentShareSchema), async (c) => {
    const id = parseDocId(c.req.param('id'));
    const share = await docService.shareDocument(
      id,
      c.req.valid('json'),
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(share), 201);
  })
  .delete('/:id/shares/:shareId', async (c) => {
    const id = parseDocId(c.req.param('id'));
    const shareId = parseDocId(c.req.param('shareId'));
    await docService.revokeDocumentShare(id, shareId, c.get('authUser'), getClientMeta(c));
    return c.json(ok({ revoked: true }));
  });
