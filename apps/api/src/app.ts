import crypto from 'node:crypto';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { ZodError } from 'zod';
import { env } from './core/env.js';
import { AppError, ForbiddenError, TooManyRequestsError } from './core/errors/app-error.js';
import { extractSessionToken } from './core/auth/middleware.js';
import { loadAuthUserBySessionToken } from './core/auth/session.js';
import { buildOpenApiDocument } from './core/http/openapi.js';
import { fail } from './core/http/response.js';
import { logger } from './core/logger.js';
import { isSuperAdmin } from './core/policy/access-policy.js';
import { globalApiRateLimiter, requireTrustedOrigin } from './core/security/rate-limiter.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { documentRoutes } from './modules/documents/document.routes.js';
import { verifyRoutes } from './modules/documents/verify.routes.js';
import { healthRoutes } from './modules/health/health.routes.js';
import {
  correspondenceRoutes,
  incomingLetterRoutes,
  outgoingLetterRoutes,
} from './modules/letters/letter.routes.js';
import {
  adminResearchPermitRoutes,
  internalResearchPermitRoutes,
  publicResearchPermitRoutes,
} from './modules/research-permits/research-permit.routes.js';
import { adminBorangRoutes, publicBorangRoutes } from './modules/borang/borang.routes.js';
import { adminCmsRoutes, publicCmsRoutes } from './modules/cms/cms.routes.js';
import {
  adminPostRoutes,
  internalPostRoutes,
  postCategoryRoutes,
  publicMediaRoutes,
  publicPostRoutes,
} from './modules/posts/post.routes.js';
import {
  academicYearRoutes,
  accreditationCriterionRoutes,
  documentCategoryRoutes,
} from './modules/master/master.routes.js';
import { dashboardRoutes } from './modules/dashboard/dashboard.routes.js';
import { exportRoutes, internalExportRoutes } from './modules/exports/export.routes.js';
import { internalSchedulerRoutes, systemRoutes } from './modules/system/system.routes.js';
import { roleRoutes } from './modules/roles/role.routes.js';
import { unitRoutes } from './modules/units/unit.routes.js';
import { userRoutes } from './modules/users/user.routes.js';

const JSON_BODY_LIMIT_BYTES = 2 * 1024 * 1024; // 2 MB untuk payload JSON standar
const CHUNK_UPLOAD_BODY_LIMIT_BYTES = 12 * 1024 * 1024; // 12 MB untuk chunk binary backup upload
const MULTIPART_BODY_LIMIT_BYTES = 60 * 1024 * 1024; // 60 MB untuk upload file (selaras Caddyfile)
const SAFE_REQUEST_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

export function createApp() {
  const app = new Hono<{ Variables: { requestId: string } }>();

  app.use('*', async (c, next) => {
    const incomingId = c.req.header('x-request-id')?.trim();
    const requestId =
      incomingId && SAFE_REQUEST_ID_RE.test(incomingId) ? incomingId : crypto.randomUUID();
    c.set('requestId', requestId);
    c.header('X-Request-Id', requestId);

    const startMs = Date.now();
    await next();
    const durationMs = Date.now() - startMs;

    if (!c.req.path.startsWith('/api/v1/health/live') && !c.req.path.startsWith('/health/live')) {
      const status = c.res.status;
      const logPayload = {
        requestId,
        method: c.req.method,
        path: c.req.path,
        status,
        durationMs,
      };
      if (status >= 500) {
        logger.error(logPayload, 'HTTP request failed');
      } else if (status >= 400) {
        logger.warn(logPayload, 'HTTP request client error');
      } else {
        logger.debug(logPayload, 'HTTP request completed');
      }
    }
  });

  app.use('*', (c, next) => {
    if (c.req.path.startsWith('/api/v1/public/media/')) {
      return secureHeaders({ crossOriginResourcePolicy: 'cross-origin' })(c, next);
    }
    return secureHeaders()(c, next);
  });
  app.use(
    '*',
    cors({
      origin: env.CORS_ORIGIN.split(',').map((o) => o.trim()),
      credentials: true,
      exposeHeaders: [
        'X-Request-Id',
        'Retry-After',
        'X-RateLimit-Limit',
        'X-RateLimit-Remaining',
        'X-RateLimit-Reset',
      ],
    }),
  );

  app.use('/api/v1/*', globalApiRateLimiter);
  app.use('/api/v1/*', requireTrustedOrigin);
  app.use('/api/v1/*', (c, next) => {
    const contentType = c.req.header('content-type')?.toLowerCase() ?? '';
    const isBackupChunkRoute =
      c.req.method === 'PUT' &&
      c.req.path.startsWith('/api/v1/system/backups/upload/') &&
      c.req.path.includes('/chunk/');
    const maxSize = contentType.includes('multipart/form-data')
      ? MULTIPART_BODY_LIMIT_BYTES
      : isBackupChunkRoute
        ? CHUNK_UPLOAD_BODY_LIMIT_BYTES
        : JSON_BODY_LIMIT_BYTES;
    return bodyLimit({
      maxSize,
      onError: (ctx) =>
        ctx.json(
          fail(
            'PAYLOAD_TOO_LARGE',
            'Ukuran permintaan melebihi batas keamanan.',
            undefined,
            ctx.get('requestId'),
          ),
          413,
        ),
    })(c, next);
  });

  app.onError((err, c) => {
    const requestId = c.get('requestId');
    if (err instanceof TooManyRequestsError && err.retryAfterSeconds) {
      c.header('Retry-After', String(err.retryAfterSeconds));
    }
    if (err instanceof AppError) {
      return c.json(fail(err.code, err.message, err.details, requestId), err.statusCode);
    }
    if (err instanceof ZodError) {
      return c.json(
        fail('VALIDATION_ERROR', 'Validasi input gagal', err.flatten(), requestId),
        422,
      );
    }

    logger.error({ err, requestId, path: c.req.path, method: c.req.method }, 'Unhandled API error');
    return c.json(
      fail('INTERNAL_ERROR', 'Terjadi kesalahan internal pada server', undefined, requestId),
      500,
    );
  });

  app.notFound((c) => {
    const requestId = c.get('requestId');
    return c.json(
      fail(
        'NOT_FOUND',
        `Endpoint ${c.req.method} ${c.req.path} tidak ditemukan`,
        undefined,
        requestId,
      ),
      404,
    );
  });

  const routes = app
    .route('/health', healthRoutes)
    .get('/api/v1/openapi.json', async (c) => {
      if (env.NODE_ENV === 'production') {
        const token = extractSessionToken(c);
        const user = token ? await loadAuthUserBySessionToken(token) : null;
        if (!user || !isSuperAdmin(user)) {
          throw new ForbiddenError(
            'Dokumentasi OpenAPI hanya tersedia untuk Super Admin di produksi.',
          );
        }
      }
      return c.json(buildOpenApiDocument());
    })
    .route('/api/v1/health', healthRoutes)
    .route('/api/v1/auth', authRoutes)
    .route('/api/v1/units', unitRoutes)
    .route('/api/v1/users', userRoutes)
    .route('/api/v1/roles', roleRoutes)
    .route('/api/v1/academic-years', academicYearRoutes)
    .route('/api/v1/document-categories', documentCategoryRoutes)
    .route('/api/v1/accreditation-criteria', accreditationCriterionRoutes)
    .route('/api/v1/documents', documentRoutes)
    .route('/api/v1/verify', verifyRoutes)
    .route('/api/v1/incoming-letters', incomingLetterRoutes)
    .route('/api/v1/outgoing-letters', outgoingLetterRoutes)
    .route('/api/v1/correspondence', correspondenceRoutes)
    .route('/api/v1/public/research-permits', publicResearchPermitRoutes)
    .route('/api/v1/research-permits', adminResearchPermitRoutes)
    .route('/api/v1/internal/research-permits', internalResearchPermitRoutes)
    .route('/api/v1/borang', adminBorangRoutes)
    .route('/api/v1/public/borang', publicBorangRoutes)
    .route('/api/v1/post-categories', postCategoryRoutes)
    .route('/api/v1/posts', adminPostRoutes)
    .route('/api/v1/public/posts', publicPostRoutes)
    .route('/api/v1/public/media', publicMediaRoutes)
    .route('/api/v1/internal/posts', internalPostRoutes)
    .route('/api/v1/cms', adminCmsRoutes)
    .route('/api/v1/public/cms', publicCmsRoutes)
    .route('/api/v1/dashboard', dashboardRoutes)
    .route('/api/v1/exports', exportRoutes)
    .route('/api/v1/internal/exports', internalExportRoutes)
    .route('/api/v1/system', systemRoutes)
    .route('/api/v1/internal/scheduler', internalSchedulerRoutes);

  return routes;
}

export const app = createApp();
export type AppType = typeof app;
