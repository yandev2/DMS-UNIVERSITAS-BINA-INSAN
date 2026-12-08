import { Hono } from 'hono';
import { getClientMeta } from '../../core/auth/middleware.js';
import { BadRequestError } from '../../core/errors/app-error.js';
import { ok } from '../../core/http/response.js';
import * as docService from './document.service.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertUuid(raw: string): string {
  if (!UUID_REGEX.test(raw)) {
    throw new BadRequestError('Format kode verifikasi UUID tidak valid.');
  }
  return raw;
}

export const verifyRoutes = new Hono()
  .get('/:uuid', async (c) => {
    const uuid = assertUuid(c.req.param('uuid'));
    const payload = await docService.getPublicVerificationPayload(uuid, getClientMeta(c));
    return c.json(ok(payload));
  })
  .get('/:uuid/stream', async (c) => {
    const uuid = assertUuid(c.req.param('uuid'));
    const file = await docService.getPublicDocumentStream(uuid, 'stream');
    return new Response(new Uint8Array(file.buffer), {
      headers: {
        'Content-Type': file.mimeType,
        'Content-Disposition': `inline; filename="${file.fileName}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=3600',
      },
    });
  })
  .get('/:uuid/download', async (c) => {
    const uuid = assertUuid(c.req.param('uuid'));
    const file = await docService.getPublicDocumentStream(uuid, 'download');
    return new Response(new Uint8Array(file.buffer), {
      headers: {
        'Content-Type': file.mimeType,
        'Content-Disposition': `attachment; filename="${file.fileName}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    });
  });
