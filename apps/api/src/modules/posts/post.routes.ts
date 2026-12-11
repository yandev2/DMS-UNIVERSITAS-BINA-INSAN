import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import {
  createPostCategorySchema,
  createPostSchema,
  moderatePostSchema,
  PERMISSIONS,
  postListQuerySchema,
  publicPostsQuerySchema,
  updatePostCategorySchema,
  updatePostPhotoSchema,
  updatePostSchema,
} from '@dms/shared';
import {
  getClientMeta,
  requireAuth,
  requirePermission,
  type AppVariables,
} from '../../core/auth/middleware.js';
import { BadRequestError } from '../../core/errors/app-error.js';
import { ok } from '../../core/http/response.js';
import { verifyInternalWorkerToken } from '../../core/security/crypto-keys.js';
import * as postService from './post.service.js';

function parsePositiveId(raw: string, label: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new BadRequestError(`ID ${label} tidak valid.`);
  }
  return id;
}

export const postCategoryRoutes = new Hono<{ Variables: AppVariables }>()
  .use('*', requireAuth)
  .get('/', async (c) => {
    const items = await postService.listPostCategories();
    return c.json(ok(items));
  })
  .post('/', zValidator('json', createPostCategorySchema), async (c) => {
    const created = await postService.createPostCategory(
      c.req.valid('json'),
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(created), 201);
  })
  .patch('/:id', zValidator('json', updatePostCategorySchema), async (c) => {
    const id = parsePositiveId(c.req.param('id'), 'kategori berita');
    const updated = await postService.updatePostCategory(
      id,
      c.req.valid('json'),
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(updated));
  })
  .delete('/:id', async (c) => {
    const id = parsePositiveId(c.req.param('id'), 'kategori berita');
    await postService.deletePostCategory(id, c.get('authUser'), getClientMeta(c));
    return c.json(ok({ deleted: true }));
  });

export const adminPostRoutes = new Hono<{ Variables: AppVariables }>()
  .use('*', requireAuth)
  .get(
    '/',
    requirePermission('view_any:post'),
    zValidator('query', postListQuerySchema),
    async (c) => {
      const result = await postService.listAdminPosts(c.get('authUser'), c.req.valid('query'));
      return c.json(ok(result.items, result.meta));
    },
  )
  .get('/:id', requirePermission('view:post'), async (c) => {
    const id = parsePositiveId(c.req.param('id'), 'berita');
    const detail = await postService.getAdminPostDetail(id, c.get('authUser'));
    return c.json(ok(detail));
  })
  .post('/', requirePermission('create:post'), zValidator('json', createPostSchema), async (c) => {
    const created = await postService.createPost(
      c.req.valid('json'),
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(created), 201);
  })
  .patch(
    '/:id',
    requirePermission('update:post'),
    zValidator('json', updatePostSchema),
    async (c) => {
      const id = parsePositiveId(c.req.param('id'), 'berita');
      const updated = await postService.updatePost(
        id,
        c.req.valid('json'),
        c.get('authUser'),
        getClientMeta(c),
      );
      return c.json(ok(updated));
    },
  )
  .post(
    '/:id/moderate',
    requirePermission(PERMISSIONS.POST_MODERATE),
    zValidator('json', moderatePostSchema),
    async (c) => {
      const id = parsePositiveId(c.req.param('id'), 'berita');
      const updated = await postService.moderatePost(
        id,
        c.req.valid('json'),
        c.get('authUser'),
        getClientMeta(c),
      );
      return c.json(ok(updated));
    },
  )
  .post('/:id/photos', requirePermission('update:post'), async (c) => {
    const id = parsePositiveId(c.req.param('id'), 'berita');
    const body = await c.req.parseBody();
    const rawFile = body['file'];
    if (!(rawFile instanceof File) || rawFile.size === 0) {
      throw new BadRequestError('Berkas foto wajib diunggah.');
    }
    const buffer = Buffer.from(await rawFile.arrayBuffer());
    const caption = typeof body['caption'] === 'string' ? body['caption'] : null;
    const isCover = body['isCover'] === 'true';

    const result = await postService.uploadPostPhoto(
      id,
      { buffer, fileName: rawFile.name },
      { caption, isCover },
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(result), 201);
  })
  .patch(
    '/:id/photos/:photoId',
    requirePermission('update:post'),
    zValidator('json', updatePostPhotoSchema),
    async (c) => {
      const id = parsePositiveId(c.req.param('id'), 'berita');
      const photoId = parsePositiveId(c.req.param('photoId'), 'foto');
      const updated = await postService.updatePostPhoto(
        id,
        photoId,
        c.req.valid('json'),
        c.get('authUser'),
        getClientMeta(c),
      );
      return c.json(ok(updated));
    },
  )
  .delete('/:id/photos/:photoId', requirePermission('update:post'), async (c) => {
    const id = parsePositiveId(c.req.param('id'), 'berita');
    const photoId = parsePositiveId(c.req.param('photoId'), 'foto');
    const updated = await postService.deletePostPhoto(
      id,
      photoId,
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(updated));
  })
  .delete('/:id', requirePermission('delete:post', PERMISSIONS.POST_MODERATE), async (c) => {
    const id = parsePositiveId(c.req.param('id'), 'berita');
    await postService.deletePost(id, c.get('authUser'), getClientMeta(c));
    return c.json(ok({ deleted: true }));
  });

export const publicPostRoutes = new Hono()
  .get('/', zValidator('query', publicPostsQuerySchema), async (c) => {
    const data = await postService.listPublicPosts(c.req.valid('query'));
    return c.json(ok(data));
  })
  .get('/sitemap', async (c) => {
    const items = await postService.listPublicPostSitemapItems();
    return c.json(ok(items));
  })
  .get('/:slug', async (c) => {
    const detail = await postService.getPublicPostBySlug(c.req.param('slug'));
    return c.json(ok(detail));
  })
  .get('/:slug/photos.zip', async (c) => {
    const zip = await postService.buildPublicPostPhotosZip(c.req.param('slug'), getClientMeta(c));
    return new Response(zip.stream, {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${zip.fileName}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    });
  });

export const publicMediaRoutes = new Hono().get('/*', async (c) => {
  const fullPath = c.req.path;
  const marker = '/api/v1/public/media/';
  const idx = fullPath.indexOf(marker);
  const relPath = idx >= 0 ? decodeURIComponent(fullPath.slice(idx + marker.length)) : '';
  if (!relPath) throw new BadRequestError('Path media tidak valid.');

  const file = await postService.readPublicMediaFile(relPath);
  return new Response(new Uint8Array(file.buffer), {
    headers: {
      'Content-Type': file.mimeType,
      'Cache-Control': 'public, max-age=604800',
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'X-Content-Type-Options': 'nosniff',
    },
  });
});

export const internalPostRoutes = new Hono().post(
  '/compress-photo',
  zValidator('json', z.object({ photoId: z.coerce.number().int().positive() })),
  async (c) => {
    verifyInternalWorkerToken(c.req.header('x-internal-worker-token'));
    const res = await postService.compressStoredPostPhotoById(c.req.valid('json').photoId);
    return c.json(ok(res));
  },
);
