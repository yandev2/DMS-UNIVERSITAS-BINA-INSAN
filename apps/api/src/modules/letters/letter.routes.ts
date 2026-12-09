import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import {
  correspondenceSearchQuerySchema,
  createIncomingLetterSchema,
  createOutgoingLetterSchema,
  incomingLetterListQuerySchema,
  markIncomingReadSchema,
  outgoingLetterListQuerySchema,
  PERMISSIONS,
  quickTakeNumberSchema,
  reviewOutgoingLetterSchema,
  updateIncomingLetterSchema,
  updateOutgoingLetterSchema,
} from '@dms/shared';
import {
  getClientMeta,
  requireAuth,
  requirePermission,
  type AppVariables,
} from '../../core/auth/middleware.js';
import { BadRequestError } from '../../core/errors/app-error.js';
import { ok } from '../../core/http/response.js';
import * as correspondenceService from './correspondence.service.js';
import * as incomingService from './incoming-letter.service.js';
import * as outgoingService from './outgoing-letter.service.js';

function parseLetterId(raw: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new BadRequestError('ID surat tidak valid.');
  }
  return id;
}

async function extractUploadedFile(
  rawFile: unknown,
): Promise<incomingService.UploadedLetterFile | null> {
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

const previewNumberQuerySchema = z.object({
  unitId: z.coerce.number().int().positive('Unit wajib dipilih'),
  letterDate: z.string().date().optional(),
});

export const incomingLetterRoutes = new Hono<{ Variables: AppVariables }>()
  .use('*', requireAuth)
  .get(
    '/',
    requirePermission('view_any:incoming_letter'),
    zValidator('query', incomingLetterListQuerySchema),
    async (c) => {
      const result = await incomingService.listIncomingLetters(
        c.get('authUser'),
        c.req.valid('query'),
      );
      return c.json(ok(result.items, result.meta));
    },
  )
  .get('/recipient-candidates', requirePermission('view_any:incoming_letter'), async (c) => {
    const candidates = await incomingService.listRecipientCandidates();
    return c.json(ok(candidates));
  })
  .get('/:id', requirePermission('view:incoming_letter'), async (c) => {
    const id = parseLetterId(c.req.param('id'));
    const detail = await incomingService.getIncomingLetterDetail(id, c.get('authUser'));
    return c.json(ok(detail));
  })
  .post('/', requirePermission('create:incoming_letter'), async (c) => {
    const contentType = c.req.header('content-type') ?? '';
    let rawPayload: Record<string, unknown>;
    let pdfFile: incomingService.UploadedLetterFile | null = null;

    if (contentType.includes('multipart/form-data')) {
      const body = await c.req.parseBody();
      pdfFile = await extractUploadedFile(body['file']);
      rawPayload = {
        unitId: body['unitId'],
        academicYearId: body['academicYearId'] || null,
        senderName: body['senderName'],
        externalLetterNumber: body['externalLetterNumber'] || null,
        externalLetterDate: body['externalLetterDate'] || null,
        receivedDate: body['receivedDate'],
        subject: body['subject'],
        summary: body['summary'] || null,
        priority: body['priority'] || 'biasa',
        isBorang: body['isBorang'] === 'true',
        criterionIds: parseOptionalJsonArray<number>(body['criterionIds']) ?? [],
        replyToLetterType: body['replyToLetterType'] || null,
        replyToLetterId: body['replyToLetterId'] || null,
        relationType: body['relationType'] || null,
        recipients: parseOptionalJsonArray<Record<string, unknown>>(body['recipients']) ?? [],
      };
    } else {
      rawPayload = (await c.req.json()) as Record<string, unknown>;
    }

    const input = createIncomingLetterSchema.parse(rawPayload);
    const created = await incomingService.createIncomingLetter(
      input,
      pdfFile,
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(created), 201);
  })
  .post(
    '/:id/mark-read',
    requirePermission('view:incoming_letter'),
    zValidator('json', markIncomingReadSchema),
    async (c) => {
      const id = parseLetterId(c.req.param('id'));
      const updated = await incomingService.markIncomingAsRead(
        id,
        c.req.valid('json').dispositionNote,
        c.get('authUser'),
        getClientMeta(c),
      );
      return c.json(ok(updated));
    },
  )
  .post('/:id/upload-scan', requirePermission('update:incoming_letter'), async (c) => {
    const id = parseLetterId(c.req.param('id'));
    const body = await c.req.parseBody();
    const pdfFile = await extractUploadedFile(body['file']);
    if (!pdfFile) {
      throw new BadRequestError('Berkas scan PDF surat masuk wajib diunggah.');
    }

    const updated = await incomingService.uploadIncomingScanPdf(
      id,
      pdfFile,
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(updated));
  })
  .get('/:id/stream', requirePermission('view:incoming_letter'), async (c) => {
    const id = parseLetterId(c.req.param('id'));
    const file = await incomingService.streamOrDownloadIncoming(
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
  .get('/:id/download', requirePermission('view:incoming_letter'), async (c) => {
    const id = parseLetterId(c.req.param('id'));
    const file = await incomingService.streamOrDownloadIncoming(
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
  .patch(
    '/:id',
    requirePermission('update:incoming_letter'),
    zValidator('json', updateIncomingLetterSchema),
    async (c) => {
      const id = parseLetterId(c.req.param('id'));
      const updated = await incomingService.updateIncomingLetter(
        id,
        c.req.valid('json'),
        c.get('authUser'),
        getClientMeta(c),
      );
      return c.json(ok(updated));
    },
  )
  .delete('/:id', requirePermission('delete:incoming_letter'), async (c) => {
    const id = parseLetterId(c.req.param('id'));
    await incomingService.deleteIncomingLetter(id, c.get('authUser'), getClientMeta(c));
    return c.json(ok({ deleted: true }));
  })
  .post('/:id/restore', requirePermission('restore:incoming_letter'), async (c) => {
    const id = parseLetterId(c.req.param('id'));
    const restored = await incomingService.restoreIncomingLetter(
      id,
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(restored));
  })
  .delete('/:id/force', requirePermission('force_delete:incoming_letter'), async (c) => {
    const id = parseLetterId(c.req.param('id'));
    await incomingService.forceDeleteIncomingLetter(id, c.get('authUser'), getClientMeta(c));
    return c.json(ok({ forceDeleted: true }));
  });

export const outgoingLetterRoutes = new Hono<{ Variables: AppVariables }>()
  .use('*', requireAuth)
  .get(
    '/',
    requirePermission('view_any:outgoing_letter'),
    zValidator('query', outgoingLetterListQuerySchema),
    async (c) => {
      const result = await outgoingService.listOutgoingLetters(
        c.get('authUser'),
        c.req.valid('query'),
      );
      return c.json(ok(result.items, result.meta));
    },
  )
  .get(
    '/preview-number',
    requirePermission('create:outgoing_letter'),
    zValidator('query', previewNumberQuerySchema),
    async (c) => {
      const { unitId, letterDate } = c.req.valid('query');
      const preview = await outgoingService.previewNextOutgoingNumber(unitId, letterDate);
      return c.json(ok(preview));
    },
  )
  .post(
    '/quick-take-number',
    requirePermission(PERMISSIONS.LETTER_MANAGE_CENTRAL),
    zValidator('json', quickTakeNumberSchema),
    async (c) => {
      const created = await outgoingService.quickTakePhysicalNumber(
        c.req.valid('json'),
        c.get('authUser'),
        getClientMeta(c),
      );
      return c.json(ok(created), 201);
    },
  )
  .get('/:id', requirePermission('view:outgoing_letter'), async (c) => {
    const id = parseLetterId(c.req.param('id'));
    const detail = await outgoingService.getOutgoingLetterDetail(id, c.get('authUser'));
    return c.json(ok(detail));
  })
  .post('/', requirePermission('create:outgoing_letter'), async (c) => {
    const contentType = c.req.header('content-type') ?? '';
    let rawPayload: Record<string, unknown>;
    let uploadedFile: incomingService.UploadedLetterFile | null = null;

    if (contentType.includes('multipart/form-data')) {
      const body = await c.req.parseBody();
      uploadedFile = await extractUploadedFile(body['file']);
      rawPayload = {
        unitId: body['unitId'],
        academicYearId: body['academicYearId'] || null,
        destinationOrganization: body['destinationOrganization'],
        subject: body['subject'],
        description: body['description'] || null,
        letterDate: body['letterDate'],
        requiresWetSignature: body['requiresWetSignature'] === 'true',
        isBorang: body['isBorang'] === 'true',
        criterionIds: parseOptionalJsonArray<number>(body['criterionIds']) ?? [],
        replyToLetterType: body['replyToLetterType'] || null,
        replyToLetterId: body['replyToLetterId'] || null,
        relationType: body['relationType'] || null,
      };
    } else {
      rawPayload = (await c.req.json()) as Record<string, unknown>;
    }

    const input = createOutgoingLetterSchema.parse(rawPayload);
    const created = await outgoingService.createOutgoingLetter(
      input,
      uploadedFile,
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(created), 201);
  })
  .post(
    '/:id/review',
    requirePermission(PERMISSIONS.LETTER_MANAGE_CENTRAL),
    zValidator('json', reviewOutgoingLetterSchema),
    async (c) => {
      const id = parseLetterId(c.req.param('id'));
      const updated = await outgoingService.reviewOutgoingLetter(
        id,
        c.req.valid('json'),
        c.get('authUser'),
        getClientMeta(c),
      );
      return c.json(ok(updated));
    },
  )
  .post('/:id/resubmit', requirePermission('update:outgoing_letter'), async (c) => {
    const id = parseLetterId(c.req.param('id'));
    const contentType = c.req.header('content-type') ?? '';
    let uploadedFile: incomingService.UploadedLetterFile | null = null;
    if (contentType.includes('multipart/form-data')) {
      const body = await c.req.parseBody();
      uploadedFile = await extractUploadedFile(body['file']);
    }
    const updated = await outgoingService.resubmitOutgoingLetter(
      id,
      uploadedFile,
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(updated));
  })
  .post('/:id/final-scan', async (c) => {
    const id = parseLetterId(c.req.param('id'));
    const body = await c.req.parseBody();
    const pdfFile = await extractUploadedFile(body['file']);
    if (!pdfFile) {
      throw new BadRequestError('Berkas scan PDF final TTD basah wajib diunggah.');
    }

    const updated = await outgoingService.uploadOutgoingFinalScan(
      id,
      pdfFile,
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(updated));
  })
  .get('/:id/stream', requirePermission('view:outgoing_letter'), async (c) => {
    const id = parseLetterId(c.req.param('id'));
    const file = await outgoingService.streamOrDownloadOutgoing(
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
  .get('/:id/download', requirePermission('view:outgoing_letter'), async (c) => {
    const id = parseLetterId(c.req.param('id'));
    const file = await outgoingService.streamOrDownloadOutgoing(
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
  .get('/:id/download-word', requirePermission('view:outgoing_letter'), async (c) => {
    const id = parseLetterId(c.req.param('id'));
    const file = await outgoingService.streamOrDownloadOutgoing(
      id,
      'download-word',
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
  .patch(
    '/:id',
    requirePermission('update:outgoing_letter'),
    zValidator('json', updateOutgoingLetterSchema),
    async (c) => {
      const id = parseLetterId(c.req.param('id'));
      const updated = await outgoingService.updateOutgoingLetter(
        id,
        c.req.valid('json'),
        c.get('authUser'),
        getClientMeta(c),
      );
      return c.json(ok(updated));
    },
  )
  .delete('/:id', requirePermission('delete:outgoing_letter'), async (c) => {
    const id = parseLetterId(c.req.param('id'));
    await outgoingService.deleteOutgoingLetter(id, c.get('authUser'), getClientMeta(c));
    return c.json(ok({ deleted: true }));
  })
  .post('/:id/restore', requirePermission('restore:outgoing_letter'), async (c) => {
    const id = parseLetterId(c.req.param('id'));
    const restored = await outgoingService.restoreOutgoingLetter(
      id,
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(restored));
  })
  .delete('/:id/force', requirePermission('force_delete:outgoing_letter'), async (c) => {
    const id = parseLetterId(c.req.param('id'));
    await outgoingService.forceDeleteOutgoingLetter(id, c.get('authUser'), getClientMeta(c));
    return c.json(ok({ forceDeleted: true }));
  });

export const correspondenceRoutes = new Hono<{ Variables: AppVariables }>()
  .use('*', requireAuth)
  .get('/search', zValidator('query', correspondenceSearchQuerySchema), async (c) => {
    const options = await correspondenceService.searchAccessibleCorrespondenceOptions(
      c.get('authUser'),
      c.req.valid('query'),
    );
    return c.json(ok(options));
  })
  .get('/threads/:threadUuid', async (c) => {
    const threadUuid = c.req.param('threadUuid');
    const parsed = z.string().uuid('Thread UUID tidak valid').parse(threadUuid);
    const timeline = await correspondenceService.getThreadTimeline(parsed, c.get('authUser'));
    return c.json(ok(timeline));
  });
