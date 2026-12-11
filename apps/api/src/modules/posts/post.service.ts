import path from 'node:path';
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import {
  academicYears,
  documents,
  postCategories,
  postDocument,
  postPhotos,
  posts,
  units,
  users,
} from '@dms/db/schema';
import {
  PERMISSIONS,
  type CreatePostCategoryInput,
  type CreatePostInput,
  type ModeratePostInput,
  type PostListQuery,
  type PostPeriod,
  type PostStatus,
  type PublicPostsQuery,
  type UpdatePostCategoryInput,
  type UpdatePostInput,
} from '@dms/shared';
import { recordAuditLog } from '../../core/audit/audit-logger.js';
import type { ClientMeta } from '../../core/auth/middleware.js';
import { db } from '../../core/db.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../core/errors/app-error.js';
import { slugifySafe } from '../../core/files/document-naming.js';
import {
  deleteStorageFile,
  readStorageFile,
  resolveStoragePath,
  storageFileExists,
  writeStorageFile,
} from '../../core/files/storage.js';
import {
  compressImageToWebpLadder,
  shouldCompressImageAsync,
  validateImageBuffer,
} from '../../core/media/image-compressor.js';
import { createStreamingZipWebStream } from '../../core/media/zip-stream.js';
import {
  hasPermission,
  isSubtreeLeader,
  isSuperAdmin,
  isUnitInCommandScope,
  type AuthUserContext,
} from '../../core/policy/access-policy.js';
import {
  enqueueCompressPostPhotoJob,
  isPhotoWorkerQueueAvailable,
} from '../../core/queue/photo-compression-queue.js';
import { canDeletePostPolicy, canEditPostPolicy, canModeratePostsPolicy } from './post.policy.js';
import { findActivePostBySlug, findAllPostCategories } from './post.repository.js';

export function canModeratePosts(actor: AuthUserContext): boolean {
  return canModeratePostsPolicy(actor);
}

/**
 * Sanitasi HTML server-side (defense in depth) untuk konten rich text warta berita:
 * menghapus tag berbahaya (script, iframe, object, embed, style, form, svg),
 * event handler inline (on*=), serta protokol URL berbahaya (javascript:, data:).
 */
function sanitizePostHtmlServer(raw: string): string {
  return raw
    .replace(
      /<(script|style|iframe|object|embed|svg|math|form|input|button|textarea|select)\b[^>]*>[\s\S]*?<\/\1>/gi,
      '',
    )
    .replace(
      /<(script|style|iframe|object|embed|svg|math|form|input|button|textarea|select|meta|link|base)\b[^>]*\/?>/gi,
      '',
    )
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s+style\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*(?:javascript|vbscript|data):[\s\S]*?\2/gi, '$1="#"')
    .trim();
}

function extractPlainExcerpt(htmlOrText: string, maxLength = 220): string {
  const plain = htmlOrText
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.slice(0, maxLength);
}

function buildPublicMediaPath(relativePath: string | null): string | null {
  if (!relativePath) return null;
  if (relativePath.startsWith('http://') || relativePath.startsWith('https://')) {
    return relativePath;
  }
  const clean = relativePath.replace(/^\/+/, '');
  return `/api/v1/public/media/${clean}`;
}

async function ensureUniquePostSlug(baseSlug: string, excludeId?: number): Promise<string> {
  const clean = slugifySafe(baseSlug, 200);
  for (let i = 0; i < 50; i++) {
    const candidate = i === 0 ? clean : `${clean}-${i + 1}`;
    const existing = await findActivePostBySlug(candidate);
    if (!existing || existing.id === excludeId) return candidate;
  }
  return `${clean}-${Date.now()}`;
}

// ======================== POST CATEGORIES ========================
export async function listPostCategories() {
  return findAllPostCategories();
}

export async function createPostCategory(
  input: CreatePostCategoryInput,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  if (!canModeratePosts(actor) && !hasPermission(actor, 'create:post_category')) {
    throw new ForbiddenError('Anda tidak berwenang menambah kategori berita.');
  }

  const [dup] = await db
    .select({ id: postCategories.id })
    .from(postCategories)
    .where(eq(postCategories.slug, input.slug))
    .limit(1);
  if (dup) throw new ConflictError(`Slug kategori '${input.slug}' sudah digunakan.`);

  const [created] = await db
    .insert(postCategories)
    .values({
      name: input.name,
      slug: input.slug,
      color: input.color,
      description: input.description ?? null,
      orderIndex: input.orderIndex,
      isActive: input.isActive,
    })
    .returning();

  await recordAuditLog({
    logName: 'post_category',
    event: 'created',
    description: `${actor.name} membuat kategori berita '${input.name}'`,
    subjectType: 'post_category',
    subjectId: created?.id ?? null,
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  return created;
}

export async function updatePostCategory(
  id: number,
  input: UpdatePostCategoryInput,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  if (!canModeratePosts(actor) && !hasPermission(actor, 'update:post_category')) {
    throw new ForbiddenError('Anda tidak berwenang mengubah kategori berita.');
  }

  const [existing] = await db
    .select()
    .from(postCategories)
    .where(eq(postCategories.id, id))
    .limit(1);
  if (!existing) throw new NotFoundError('Kategori berita tidak ditemukan.');

  const [updated] = await db
    .update(postCategories)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.slug !== undefined ? { slug: input.slug } : {}),
      ...(input.color !== undefined ? { color: input.color } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.orderIndex !== undefined ? { orderIndex: input.orderIndex } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      updatedAt: new Date(),
    })
    .where(eq(postCategories.id, id))
    .returning();

  await recordAuditLog({
    logName: 'post_category',
    event: 'updated',
    description: `${actor.name} memperbarui kategori berita '${updated?.name ?? existing.name}'`,
    subjectType: 'post_category',
    subjectId: id,
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  return updated;
}

export async function deletePostCategory(
  id: number,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<void> {
  if (!canModeratePosts(actor) && !hasPermission(actor, 'delete:post_category')) {
    throw new ForbiddenError('Anda tidak berwenang menghapus kategori berita.');
  }

  const [used] = await db
    .select({ total: count() })
    .from(posts)
    .where(and(eq(posts.postCategoryId, id), isNull(posts.deletedAt)));
  if (Number(used?.total ?? 0) > 0) {
    throw new ConflictError(
      'Kategori tidak dapat dihapus karena masih digunakan oleh berita aktif.',
    );
  }

  await db.delete(postCategories).where(eq(postCategories.id, id));
  await recordAuditLog({
    logName: 'post_category',
    event: 'deleted',
    description: `${actor.name} menghapus kategori berita #${id}`,
    subjectType: 'post_category',
    subjectId: id,
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });
}

// ======================== ADMIN POSTS CRUD & MODERATION ========================
function buildAdminPostScopeSql(actor: AuthUserContext): SQL | undefined {
  if (canModeratePosts(actor) || hasPermission(actor, PERMISSIONS.DOCUMENT_SCOPE_GLOBAL)) {
    return undefined;
  }

  const branches: SQL[] = [eq(posts.authorId, actor.id)];
  if (isSubtreeLeader(actor) && actor.unitMaterializedPath) {
    const prefix = actor.unitMaterializedPath;
    branches.push(
      sql`(${units.materializedPath} = ${prefix} OR ${units.materializedPath} LIKE ${`${prefix}.%`})`,
    );
  } else if (actor.unitId !== null) {
    branches.push(eq(posts.unitId, actor.unitId));
  }
  return or(...branches);
}

export async function listAdminPosts(actor: AuthUserContext, query: PostListQuery) {
  const conditions: SQL[] = [isNull(posts.deletedAt)];
  const scopeSql = buildAdminPostScopeSql(actor);
  if (scopeSql) conditions.push(scopeSql);

  if (query.status) conditions.push(eq(posts.status, query.status));
  if (query.period) conditions.push(eq(posts.period, query.period));
  if (query.unitId) conditions.push(eq(posts.unitId, query.unitId));
  if (query.postCategoryId) conditions.push(eq(posts.postCategoryId, query.postCategoryId));
  if (query.isBorang !== undefined) conditions.push(eq(posts.isBorang, query.isBorang));
  if (query.q) {
    const pattern = `%${query.q}%`;
    conditions.push(
      or(
        ilike(posts.title, pattern),
        ilike(posts.excerpt, pattern),
        ilike(posts.eventLocation, pattern),
      ) as SQL,
    );
  }

  const whereClause = and(...conditions);
  const offset = (query.page - 1) * query.limit;

  const [countRow] = await db
    .select({ total: count() })
    .from(posts)
    .innerJoin(units, eq(posts.unitId, units.id))
    .where(whereClause);

  const total = Number(countRow?.total ?? 0);

  const rows = await db
    .select({
      id: posts.id,
      title: posts.title,
      slug: posts.slug,
      period: posts.period,
      status: posts.status,
      thumbnailUrl: posts.thumbnailUrl,
      eventDate: posts.eventDate,
      eventLocation: posts.eventLocation,
      photosCount: posts.photosCount,
      viewsCount: posts.viewsCount,
      zipDownloadsCount: posts.zipDownloadsCount,
      isFeatured: posts.isFeatured,
      isPinned: posts.isPinned,
      isBorang: posts.isBorang,
      publishedAt: posts.publishedAt,
      createdAt: posts.createdAt,
      categoryId: postCategories.id,
      categoryName: postCategories.name,
      categoryColor: postCategories.color,
      unitId: units.id,
      unitCode: units.code,
      unitName: units.name,
      authorId: users.id,
      authorName: users.name,
    })
    .from(posts)
    .innerJoin(postCategories, eq(posts.postCategoryId, postCategories.id))
    .innerJoin(units, eq(posts.unitId, units.id))
    .innerJoin(users, eq(posts.authorId, users.id))
    .where(whereClause)
    .orderBy(desc(posts.isPinned), desc(posts.createdAt))
    .limit(query.limit)
    .offset(offset);

  const isModerator = canModeratePosts(actor);

  return {
    items: rows.map((r) => ({
      ...r,
      period: r.period as PostPeriod,
      status: r.status as PostStatus,
      thumbnailUrl: buildPublicMediaPath(r.thumbnailUrl),
      canEdit: canEditPostPolicy(actor, { unitId: r.unitId, authorId: r.authorId }),
      canDelete: canDeletePostPolicy(actor, { unitId: r.unitId, authorId: r.authorId }),
      canModerate: isModerator,
    })),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getAdminPostDetail(id: number, actor: AuthUserContext) {
  const [row] = await db
    .select({
      post: posts,
      categoryName: postCategories.name,
      categorySlug: postCategories.slug,
      categoryColor: postCategories.color,
      unitCode: units.code,
      unitName: units.name,
      unitMaterializedPath: units.materializedPath,
      authorName: users.name,
    })
    .from(posts)
    .innerJoin(postCategories, eq(posts.postCategoryId, postCategories.id))
    .innerJoin(units, eq(posts.unitId, units.id))
    .innerJoin(users, eq(posts.authorId, users.id))
    .where(and(eq(posts.id, id), isNull(posts.deletedAt)))
    .limit(1);

  if (!row) throw new NotFoundError('Berita tidak ditemukan.');

  const isModerator = canModeratePosts(actor);
  const canAccess =
    isModerator ||
    hasPermission(actor, PERMISSIONS.DOCUMENT_SCOPE_GLOBAL) ||
    row.post.authorId === actor.id ||
    isUnitInCommandScope(actor, row.post.unitId, row.unitMaterializedPath);

  if (!canAccess) {
    throw new ForbiddenError('Anda tidak memiliki izin mengakses berita ini.');
  }

  const [photoRows, docRows] = await Promise.all([
    db
      .select()
      .from(postPhotos)
      .where(eq(postPhotos.postId, id))
      .orderBy(desc(postPhotos.isCover), asc(postPhotos.orderIndex), asc(postPhotos.id)),
    db
      .select({
        documentId: documents.id,
        uuid: documents.uuid,
        title: documents.title,
        documentNumber: documents.documentNumber,
        visibility: documents.visibility,
        status: documents.status,
        customButtonLabel: postDocument.customButtonLabel,
      })
      .from(postDocument)
      .innerJoin(documents, eq(postDocument.documentId, documents.id))
      .where(eq(postDocument.postId, id))
      .orderBy(asc(postDocument.orderIndex)),
  ]);

  const postTarget = { unitId: row.post.unitId, authorId: row.post.authorId };
  const canEdit = canEditPostPolicy(actor, postTarget);
  const canDelete = canDeletePostPolicy(actor, postTarget);

  return {
    ...row.post,
    period: row.post.period as PostPeriod,
    status: row.post.status as PostStatus,
    thumbnailUrl: buildPublicMediaPath(row.post.thumbnailUrl),
    categoryName: row.categoryName,
    categorySlug: row.categorySlug,
    categoryColor: row.categoryColor,
    unitCode: row.unitCode,
    unitName: row.unitName,
    authorName: row.authorName,
    photos: photoRows.map((p) => ({
      id: p.id,
      uuid: p.uuid,
      originalFileName: p.originalFileName,
      fileUrl: buildPublicMediaPath(p.filePath) ?? '',
      thumbnailUrl: buildPublicMediaPath(p.thumbnailPath ?? p.filePath) ?? '',
      caption: p.caption,
      altText: p.altText,
      fileSize: Number(p.fileSize),
      width: p.width,
      height: p.height,
      fileExtension: p.fileExtension,
      isCover: p.isCover,
      isCompressed: p.fileExtension === 'webp',
    })),
    attachedDocuments: docRows,
    permissions: {
      canEdit,
      canModerate: isModerator,
      canDelete,
    },
  };
}

export async function createPost(input: CreatePostInput, actor: AuthUserContext, meta: ClientMeta) {
  const isModerator = canModeratePosts(actor);
  const slug = await ensureUniquePostSlug(input.slug ?? input.title);
  const now = new Date();

  let initialStatus: PostStatus = 'draft';
  if (input.submitNow) {
    initialStatus = isModerator ? 'published' : 'pending_review';
  }

  let createdId = 0;
  const sanitizedContent = sanitizePostHtmlServer(input.content);

  await db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(posts)
      .values({
        title: input.title,
        slug,
        postCategoryId: input.postCategoryId,
        period: input.period,
        unitId: input.unitId,
        academicYearId: input.academicYearId ?? null,
        authorId: actor.id,
        thumbnailCaption: input.thumbnailCaption ?? null,
        eventDate: input.eventDate ?? null,
        eventLocation: input.eventLocation ?? null,
        excerpt: input.excerpt || extractPlainExcerpt(sanitizedContent, 220),
        content: sanitizedContent,
        status: initialStatus,
        submittedAt: input.submitNow ? now : null,
        approvedBy: initialStatus === 'published' ? actor.id : null,
        approvedAt: initialStatus === 'published' ? now : null,
        publishedAt: initialStatus === 'published' ? now : null,
        allowPublicZipDownload: input.allowPublicZipDownload,
        isFeatured: isModerator ? input.isFeatured : false,
        isPinned: isModerator ? input.isPinned : false,
        isBorang: input.isBorang,
      })
      .returning({ id: posts.id });

    if (!inserted) throw new Error('Gagal membuat berita.');
    createdId = inserted.id;

    if (input.attachedDocuments.length > 0) {
      await tx.insert(postDocument).values(
        input.attachedDocuments.map((d, idx) => ({
          postId: createdId,
          documentId: d.documentId,
          customButtonLabel: d.customButtonLabel ?? null,
          orderIndex: idx + 1,
        })),
      );
    }
  });

  await recordAuditLog({
    logName: 'post',
    event: 'created',
    description: `${actor.name} membuat berita '${input.title}' (${initialStatus})`,
    subjectType: 'post',
    subjectId: createdId,
    newValues: { slug, status: initialStatus, period: input.period, isBorang: input.isBorang },
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  return getAdminPostDetail(createdId, actor);
}

export async function updatePost(
  id: number,
  input: UpdatePostInput,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  const existing = await getAdminPostDetail(id, actor);
  if (!existing.permissions.canEdit) {
    throw new ForbiddenError('Anda tidak berwenang mengubah berita ini.');
  }

  const isModerator = canModeratePosts(actor);
  const nextSlug = input.slug ? await ensureUniquePostSlug(input.slug, id) : existing.slug;
  const now = new Date();

  // Hanya Super Admin yang dapat memindahkan kepemilikan unit berita saat edit
  const nextUnitId =
    isSuperAdmin(actor) && input.unitId !== undefined ? input.unitId : existing.unitId;

  let nextStatus: PostStatus = existing.status;
  if (input.submitNow === true) {
    nextStatus = isModerator ? 'published' : 'pending_review';
  } else if (input.submitNow === false) {
    nextStatus = 'draft';
  }

  const sanitizedContent =
    input.content !== undefined ? sanitizePostHtmlServer(input.content) : undefined;
  const nextExcerpt =
    input.excerpt !== undefined
      ? input.excerpt ||
        (sanitizedContent !== undefined
          ? extractPlainExcerpt(sanitizedContent, 220)
          : existing.excerpt)
      : undefined;

  await db.transaction(async (tx) => {
    await tx
      .update(posts)
      .set({
        ...(input.title !== undefined ? { title: input.title } : {}),
        slug: nextSlug,
        ...(input.postCategoryId !== undefined ? { postCategoryId: input.postCategoryId } : {}),
        ...(input.period !== undefined ? { period: input.period } : {}),
        unitId: nextUnitId,
        ...(input.academicYearId !== undefined ? { academicYearId: input.academicYearId } : {}),
        ...(input.eventDate !== undefined ? { eventDate: input.eventDate } : {}),
        ...(input.eventLocation !== undefined ? { eventLocation: input.eventLocation } : {}),
        ...(nextExcerpt !== undefined ? { excerpt: nextExcerpt } : {}),
        ...(sanitizedContent !== undefined ? { content: sanitizedContent } : {}),
        ...(input.thumbnailCaption !== undefined
          ? { thumbnailCaption: input.thumbnailCaption }
          : {}),
        ...(input.allowPublicZipDownload !== undefined
          ? { allowPublicZipDownload: input.allowPublicZipDownload }
          : {}),
        ...(input.isBorang !== undefined ? { isBorang: input.isBorang } : {}),
        ...(isModerator && input.isFeatured !== undefined ? { isFeatured: input.isFeatured } : {}),
        ...(isModerator && input.isPinned !== undefined ? { isPinned: input.isPinned } : {}),
        status: nextStatus,
        ...(input.submitNow ? { submittedAt: now } : {}),
        ...(nextStatus === 'published' && !existing.publishedAt
          ? { publishedAt: now, approvedBy: actor.id, approvedAt: now }
          : {}),
        updatedAt: now,
      })
      .where(eq(posts.id, id));

    if (input.attachedDocuments !== undefined) {
      await tx.delete(postDocument).where(eq(postDocument.postId, id));
      if (input.attachedDocuments.length > 0) {
        await tx.insert(postDocument).values(
          input.attachedDocuments.map((d, idx) => ({
            postId: id,
            documentId: d.documentId,
            customButtonLabel: d.customButtonLabel ?? null,
            orderIndex: idx + 1,
          })),
        );
      }
    }
  });

  await recordAuditLog({
    logName: 'post',
    event: 'updated',
    description: `${actor.name} memperbarui berita '${input.title ?? existing.title}'`,
    subjectType: 'post',
    subjectId: id,
    newValues: { status: nextStatus },
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  return getAdminPostDetail(id, actor);
}

export async function moderatePost(
  id: number,
  input: ModeratePostInput,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  if (!canModeratePosts(actor)) {
    throw new ForbiddenError('Hanya moderator berita (izin post.moderate) yang dapat memoderasi.');
  }

  const [existing] = await db
    .select()
    .from(posts)
    .where(and(eq(posts.id, id), isNull(posts.deletedAt)))
    .limit(1);
  if (!existing) throw new NotFoundError('Berita tidak ditemukan.');

  const now = new Date();
  const nextStatus: PostStatus =
    input.action === 'publish'
      ? 'published'
      : input.action === 'revision'
        ? 'revision'
        : 'archived';

  await db
    .update(posts)
    .set({
      status: nextStatus,
      moderationNote: input.moderationNote ?? null,
      ...(nextStatus === 'published'
        ? {
            approvedBy: actor.id,
            approvedAt: now,
            publishedAt: existing.publishedAt ?? now,
          }
        : {}),
      updatedAt: now,
    })
    .where(eq(posts.id, id));

  await recordAuditLog({
    logName: 'post',
    event: `moderated_${input.action}`,
    description: `${actor.name} memoderasi berita '${existing.title}' -> ${nextStatus}`,
    subjectType: 'post',
    subjectId: id,
    newValues: { status: nextStatus, moderationNote: input.moderationNote ?? null },
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  return getAdminPostDetail(id, actor);
}

export async function deletePost(
  id: number,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<void> {
  const existing = await getAdminPostDetail(id, actor);
  if (!existing.permissions.canDelete) {
    throw new ForbiddenError('Anda tidak berwenang menghapus berita ini.');
  }

  await db
    .update(posts)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(eq(posts.id, id));

  await recordAuditLog({
    logName: 'post',
    event: 'deleted',
    description: `${actor.name} menghapus berita '${existing.title}'`,
    subjectType: 'post',
    subjectId: id,
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });
}

// ======================== SMART HYBRID PHOTO UPLOAD & COMPRESSION ========================
export async function uploadPostPhoto(
  postId: number,
  file: { buffer: Buffer; fileName: string },
  options: { caption?: string | null; isCover?: boolean },
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  const post = await getAdminPostDetail(postId, actor);
  if (!post.permissions.canEdit) {
    throw new ForbiddenError('Anda tidak berwenang mengunggah foto pada berita ini.');
  }

  const validated = await validateImageBuffer(file.buffer, file.fileName);
  const now = new Date();
  const ym = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const baseSlug = slugifySafe(path.basename(file.fileName, path.extname(file.fileName)), 40);
  const uniqueStamp = `${Date.now()}-${Math.floor(Math.random() * 1000)}`;

  const useAsyncWorker =
    shouldCompressImageAsync(file.buffer.byteLength) && isPhotoWorkerQueueAvailable();

  const shouldBeCover = Boolean(options.isCover) || post.photos.length === 0;
  let storedPath = '';
  let storedThumbPath: string | null = null;
  let storedFileName = '';
  let storedExt = 'webp';
  let storedMime = 'image/webp';
  let storedSize = file.buffer.byteLength;
  let storedWidth = validated.width;
  let storedHeight = validated.height;

  if (useAsyncWorker) {
    // > 1 MB di produksi (Redis/Valkey aktif): simpan sementara lalu kompresi asinkron di worker
    const origExt = path.extname(file.fileName).toLowerCase().replace(/^\./, '') || 'jpg';
    storedFileName = `${baseSlug}-${uniqueStamp}.${origExt}`;
    storedPath = `posts/${ym}/${postId}/raw-${storedFileName}`;
    await writeStorageFile('public', storedPath, file.buffer);
    storedExt = origExt;
    storedMime = `image/${origExt === 'jpg' ? 'jpeg' : origExt}`;
  } else {
    // <= 1 MB atau lokal tanpa Redis: kompresi langsung ke WebP <= 980 KB + thumb 480px
    const compressed = await compressImageToWebpLadder(file.buffer);
    storedFileName = `${baseSlug}-${uniqueStamp}.webp`;
    storedPath = `posts/${ym}/${postId}/${storedFileName}`;
    storedThumbPath = `posts/${ym}/${postId}/${baseSlug}-${uniqueStamp}-thumb.webp`;
    await writeStorageFile('public', storedPath, compressed.mainBuffer);
    await writeStorageFile('public', storedThumbPath, compressed.thumbBuffer);
    storedSize = compressed.size;
    storedWidth = compressed.width;
    storedHeight = compressed.height;
  }

  let createdPhotoId = 0;
  await db.transaction(async (tx) => {
    if (shouldBeCover) {
      await tx.update(postPhotos).set({ isCover: false }).where(eq(postPhotos.postId, postId));
    }

    const [inserted] = await tx
      .insert(postPhotos)
      .values({
        postId,
        uploadedBy: actor.id,
        originalFileName: file.fileName,
        standardizedFileName: storedFileName,
        filePath: storedPath,
        thumbnailPath: storedThumbPath,
        disk: 'public',
        caption: options.caption ?? null,
        altText: options.caption ?? post.title,
        mimeType: storedMime,
        fileExtension: storedExt,
        fileSize: storedSize,
        width: storedWidth,
        height: storedHeight,
        orderIndex: post.photos.length + 1,
        isCover: shouldBeCover,
      })
      .returning({ id: postPhotos.id });

    if (!inserted) throw new Error('Gagal menyimpan metadata foto.');
    createdPhotoId = inserted.id;

    const [photoCountRow] = await tx
      .select({ total: count() })
      .from(postPhotos)
      .where(eq(postPhotos.postId, postId));

    await tx
      .update(posts)
      .set({
        photosCount: Number(photoCountRow?.total ?? 0),
        ...(shouldBeCover ? { thumbnailUrl: storedThumbPath ?? storedPath } : {}),
        updatedAt: new Date(),
      })
      .where(eq(posts.id, postId));
  });

  if (useAsyncWorker) {
    await enqueueCompressPostPhotoJob({ photoId: createdPhotoId });
  }

  await recordAuditLog({
    logName: 'post',
    event: 'photo_uploaded',
    description: `${actor.name} mengunggah foto kegiatan '${file.fileName}' (${useAsyncWorker ? 'queued worker' : 'sync WebP'})`,
    subjectType: 'post',
    subjectId: postId,
    newValues: { photoId: createdPhotoId, mode: useAsyncWorker ? 'async_worker' : 'sync' },
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  return {
    photoId: createdPhotoId,
    compressionMode: useAsyncWorker ? 'async_worker' : 'sync',
    post: await getAdminPostDetail(postId, actor),
  };
}

/**
 * Worker handler untuk `CompressPostPhotoJob` (foto > 1 MB di produksi):
 * Mengonversi berkas sementara menjadi WebP <= 980 KB + thumbnail 480px dan menghapus berkas raw.
 */
export async function compressStoredPostPhotoById(photoId: number) {
  const [photo] = await db.select().from(postPhotos).where(eq(postPhotos.id, photoId)).limit(1);

  if (!photo) throw new NotFoundError(`Foto #${photoId} tidak ditemukan.`);
  if (photo.fileExtension === 'webp' && photo.thumbnailPath) {
    return { alreadyCompressed: true, photoId };
  }

  const rawBuffer = await readStorageFile('public', photo.filePath);
  const compressed = await compressImageToWebpLadder(rawBuffer);

  const dir = path.posix.dirname(photo.filePath);
  const stem = slugifySafe(
    path.posix.basename(photo.filePath, path.posix.extname(photo.filePath)).replace(/^raw-/, ''),
    60,
  );
  const webpPath = `${dir}/${stem}.webp`;
  const thumbPath = `${dir}/${stem}-thumb.webp`;

  await writeStorageFile('public', webpPath, compressed.mainBuffer);
  await writeStorageFile('public', thumbPath, compressed.thumbBuffer);

  await db.transaction(async (tx) => {
    await tx
      .update(postPhotos)
      .set({
        standardizedFileName: `${stem}.webp`,
        filePath: webpPath,
        thumbnailPath: thumbPath,
        mimeType: 'image/webp',
        fileExtension: 'webp',
        fileSize: compressed.size,
        width: compressed.width,
        height: compressed.height,
        updatedAt: new Date(),
      })
      .where(eq(postPhotos.id, photoId));

    if (photo.isCover) {
      await tx
        .update(posts)
        .set({ thumbnailUrl: thumbPath, updatedAt: new Date() })
        .where(eq(posts.id, photo.postId));
    }
  });

  if (photo.filePath !== webpPath) {
    await deleteStorageFile('public', photo.filePath);
  }

  return {
    photoId,
    compressedSize: compressed.size,
    width: compressed.width,
    height: compressed.height,
  };
}

export async function deletePostPhoto(
  postId: number,
  photoId: number,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  const post = await getAdminPostDetail(postId, actor);
  if (!post.permissions.canEdit) {
    throw new ForbiddenError('Anda tidak berwenang menghapus foto pada berita ini.');
  }

  const [photo] = await db
    .select()
    .from(postPhotos)
    .where(and(eq(postPhotos.id, photoId), eq(postPhotos.postId, postId)))
    .limit(1);
  if (!photo) throw new NotFoundError('Foto tidak ditemukan.');

  await db.delete(postPhotos).where(eq(postPhotos.id, photoId));
  await deleteStorageFile('public', photo.filePath);
  if (photo.thumbnailPath) await deleteStorageFile('public', photo.thumbnailPath);

  const remaining = await db
    .select()
    .from(postPhotos)
    .where(eq(postPhotos.postId, postId))
    .orderBy(desc(postPhotos.isCover), asc(postPhotos.orderIndex));

  const nextCover = remaining[0] ?? null;
  if (nextCover && !nextCover.isCover) {
    await db.update(postPhotos).set({ isCover: true }).where(eq(postPhotos.id, nextCover.id));
  }

  await db
    .update(posts)
    .set({
      photosCount: remaining.length,
      thumbnailUrl: nextCover ? (nextCover.thumbnailPath ?? nextCover.filePath) : null,
      updatedAt: new Date(),
    })
    .where(eq(posts.id, postId));

  await recordAuditLog({
    logName: 'post',
    event: 'photo_deleted',
    description: `${actor.name} menghapus foto #${photoId} dari berita #${postId}`,
    subjectType: 'post',
    subjectId: postId,
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  return getAdminPostDetail(postId, actor);
}

export async function updatePostPhoto(
  postId: number,
  photoId: number,
  input: { caption?: string | null; isCover?: boolean },
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  const post = await getAdminPostDetail(postId, actor);
  if (!post.permissions.canEdit) {
    throw new ForbiddenError('Anda tidak berwenang mengubah metadata foto pada berita ini.');
  }

  const [photo] = await db
    .select()
    .from(postPhotos)
    .where(and(eq(postPhotos.id, photoId), eq(postPhotos.postId, postId)))
    .limit(1);
  if (!photo) throw new NotFoundError('Foto tidak ditemukan.');

  const normalizedCaption =
    input.caption !== undefined
      ? input.caption && input.caption.trim().length > 0
        ? input.caption.trim()
        : null
      : undefined;

  await db.transaction(async (tx) => {
    if (input.isCover === true) {
      await tx.update(postPhotos).set({ isCover: false }).where(eq(postPhotos.postId, postId));
    }

    const photoPatch: Partial<typeof postPhotos.$inferInsert> = {};
    if (normalizedCaption !== undefined) {
      photoPatch.caption = normalizedCaption;
      photoPatch.altText = normalizedCaption ?? post.title;
    }
    if (input.isCover === true) {
      photoPatch.isCover = true;
    }

    if (Object.keys(photoPatch).length > 0) {
      await tx.update(postPhotos).set(photoPatch).where(eq(postPhotos.id, photoId));
    }

    if (input.isCover === true) {
      await tx
        .update(posts)
        .set({
          thumbnailUrl: photo.thumbnailPath ?? photo.filePath,
          updatedAt: new Date(),
        })
        .where(eq(posts.id, postId));
    }
  });

  await recordAuditLog({
    logName: 'post',
    event: 'photo_updated',
    description: `${actor.name} memperbarui metadata foto #${photoId} pada berita #${postId}`,
    subjectType: 'post',
    subjectId: postId,
    newValues: {
      photoId,
      ...(normalizedCaption !== undefined ? { caption: normalizedCaption } : {}),
      ...(input.isCover !== undefined ? { isCover: input.isCover } : {}),
    },
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  return getAdminPostDetail(postId, actor);
}

// ======================== PUBLIC NEWS PORTAL & STREAMING ZIP ========================
export async function listPublicPosts(query: PublicPostsQuery) {
  const conditions: SQL[] = [eq(posts.status, 'published'), isNull(posts.deletedAt)];

  if (query.period) conditions.push(eq(posts.period, query.period));
  if (query.unitId) conditions.push(eq(posts.unitId, query.unitId));
  if (query.categorySlug) conditions.push(eq(postCategories.slug, query.categorySlug));
  if (query.q) {
    const pattern = `%${query.q}%`;
    conditions.push(
      or(
        ilike(posts.title, pattern),
        ilike(posts.excerpt, pattern),
        ilike(posts.content, pattern),
      ) as SQL,
    );
  }

  const whereClause = and(...conditions);
  const offset = (query.page - 1) * query.limit;

  const [countRow, rows, categories] = await Promise.all([
    db
      .select({ total: count() })
      .from(posts)
      .innerJoin(postCategories, eq(posts.postCategoryId, postCategories.id))
      .where(whereClause),
    db
      .select({
        id: posts.id,
        title: posts.title,
        slug: posts.slug,
        excerpt: posts.excerpt,
        period: posts.period,
        thumbnailUrl: posts.thumbnailUrl,
        eventDate: posts.eventDate,
        eventLocation: posts.eventLocation,
        photosCount: posts.photosCount,
        viewsCount: posts.viewsCount,
        isFeatured: posts.isFeatured,
        isPinned: posts.isPinned,
        publishedAt: posts.publishedAt,
        categoryName: postCategories.name,
        categorySlug: postCategories.slug,
        categoryColor: postCategories.color,
        unitCode: units.code,
        unitName: units.name,
        authorName: users.name,
      })
      .from(posts)
      .innerJoin(postCategories, eq(posts.postCategoryId, postCategories.id))
      .innerJoin(units, eq(posts.unitId, units.id))
      .innerJoin(users, eq(posts.authorId, users.id))
      .where(whereClause)
      .orderBy(desc(posts.isPinned), desc(posts.publishedAt))
      .limit(query.limit)
      .offset(offset),
    db
      .select({
        id: postCategories.id,
        name: postCategories.name,
        slug: postCategories.slug,
        color: postCategories.color,
      })
      .from(postCategories)
      .where(eq(postCategories.isActive, true))
      .orderBy(asc(postCategories.orderIndex)),
  ]);

  const total = Number(countRow[0]?.total ?? 0);

  return {
    categories,
    items: rows.map((r) => ({
      ...r,
      period: r.period as PostPeriod,
      thumbnailUrl: buildPublicMediaPath(r.thumbnailUrl),
    })),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

/**
 * Mengembalikan daftar slug & waktu pembaruan berita publik terbit untuk generasi sitemap.xml.
 */
export async function listPublicPostSitemapItems() {
  const rows = await db
    .select({
      slug: posts.slug,
      updatedAt: posts.updatedAt,
      publishedAt: posts.publishedAt,
    })
    .from(posts)
    .where(and(eq(posts.status, 'published'), isNull(posts.deletedAt)))
    .orderBy(desc(posts.publishedAt), desc(posts.id))
    .limit(5000);

  return rows.map((row) => ({
    slug: row.slug,
    lastModified: (row.updatedAt ?? row.publishedAt ?? new Date()).toISOString(),
  }));
}

export async function getPublicPostBySlug(slug: string) {
  const [row] = await db
    .select({
      post: posts,
      categoryName: postCategories.name,
      categorySlug: postCategories.slug,
      categoryColor: postCategories.color,
      unitCode: units.code,
      unitName: units.name,
      authorName: users.name,
      academicYearName: academicYears.name,
    })
    .from(posts)
    .innerJoin(postCategories, eq(posts.postCategoryId, postCategories.id))
    .innerJoin(units, eq(posts.unitId, units.id))
    .innerJoin(users, eq(posts.authorId, users.id))
    .leftJoin(academicYears, eq(posts.academicYearId, academicYears.id))
    .where(and(eq(posts.slug, slug), eq(posts.status, 'published'), isNull(posts.deletedAt)))
    .limit(1);

  if (!row) throw new NotFoundError('Berita tidak ditemukan atau belum dipublikasikan.');

  await db
    .update(posts)
    .set({ viewsCount: sql`${posts.viewsCount} + 1` })
    .where(eq(posts.id, row.post.id));

  const [photoRows, attachedDocs, relatedRows] = await Promise.all([
    db
      .select()
      .from(postPhotos)
      .where(eq(postPhotos.postId, row.post.id))
      .orderBy(desc(postPhotos.isCover), asc(postPhotos.orderIndex), asc(postPhotos.id)),
    db
      .select({
        uuid: documents.uuid,
        title: documents.title,
        documentNumber: documents.documentNumber,
        customButtonLabel: postDocument.customButtonLabel,
      })
      .from(postDocument)
      .innerJoin(documents, eq(postDocument.documentId, documents.id))
      .where(
        and(
          eq(postDocument.postId, row.post.id),
          eq(documents.visibility, 'public'),
          inArray(documents.status, ['approved', 'archived']),
          isNull(documents.deletedAt),
        ),
      )
      .orderBy(asc(postDocument.orderIndex)),
    db
      .select({
        id: posts.id,
        title: posts.title,
        slug: posts.slug,
        period: posts.period,
        thumbnailUrl: posts.thumbnailUrl,
        photosCount: posts.photosCount,
        publishedAt: posts.publishedAt,
        createdAt: posts.createdAt,
        categoryName: postCategories.name,
        categorySlug: postCategories.slug,
        unitCode: units.code,
        unitName: units.name,
      })
      .from(posts)
      .innerJoin(postCategories, eq(posts.postCategoryId, postCategories.id))
      .innerJoin(units, eq(posts.unitId, units.id))
      .where(and(eq(posts.status, 'published'), isNull(posts.deletedAt), ne(posts.id, row.post.id)))
      .orderBy(
        desc(sql`CASE WHEN ${posts.postCategoryId} = ${row.post.postCategoryId} THEN 1 ELSE 0 END`),
        desc(posts.publishedAt),
        desc(posts.id),
      )
      .limit(4),
  ]);

  return {
    id: row.post.id,
    title: row.post.title,
    slug: row.post.slug,
    excerpt: row.post.excerpt,
    content: row.post.content,
    period: row.post.period as PostPeriod,
    isFeatured: row.post.isFeatured,
    isPinned: row.post.isPinned,
    thumbnailUrl: buildPublicMediaPath(row.post.thumbnailUrl),
    thumbnailCaption: row.post.thumbnailCaption,
    eventDate: row.post.eventDate,
    eventLocation: row.post.eventLocation,
    publishedAt: row.post.publishedAt,
    createdAt: row.post.createdAt,
    viewsCount: row.post.viewsCount + 1,
    zipDownloadsCount: row.post.zipDownloadsCount,
    allowPublicZipDownload: row.post.allowPublicZipDownload,
    photosCount: photoRows.length,
    categoryName: row.categoryName,
    categorySlug: row.categorySlug,
    categoryColor: row.categoryColor,
    unitCode: row.unitCode,
    unitName: row.unitName,
    authorName: row.authorName,
    academicYearName: row.academicYearName,
    photos: photoRows.map((p) => ({
      uuid: p.uuid,
      fileUrl: buildPublicMediaPath(p.filePath) ?? '',
      thumbnailUrl: buildPublicMediaPath(p.thumbnailPath ?? p.filePath) ?? '',
      caption: p.caption,
      altText: p.altText ?? row.post.title,
      width: p.width,
      height: p.height,
      isCover: p.isCover,
    })),
    attachedDocuments: attachedDocs,
    relatedPosts: relatedRows.map((item) => ({
      ...item,
      period: item.period as PostPeriod,
      thumbnailUrl: buildPublicMediaPath(item.thumbnailUrl),
    })),
  };
}

export async function buildPublicPostPhotosZip(slug: string, meta: ClientMeta) {
  const [post] = await db
    .select({
      id: posts.id,
      slug: posts.slug,
      title: posts.title,
      allowPublicZipDownload: posts.allowPublicZipDownload,
    })
    .from(posts)
    .where(and(eq(posts.slug, slug), eq(posts.status, 'published'), isNull(posts.deletedAt)))
    .limit(1);

  if (!post) throw new NotFoundError('Berita tidak ditemukan.');
  if (!post.allowPublicZipDownload) {
    throw new ForbiddenError('Unduhan galeri ZIP tidak diaktifkan untuk berita ini.');
  }

  const photos = await db
    .select({
      filePath: postPhotos.filePath,
      standardizedFileName: postPhotos.standardizedFileName,
    })
    .from(postPhotos)
    .where(eq(postPhotos.postId, post.id))
    .orderBy(asc(postPhotos.orderIndex), asc(postPhotos.id));

  const validEntries: Array<{ filePath: string; archiveName: string }> = [];
  for (let i = 0; i < photos.length; i++) {
    const p = photos[i];
    if (!p) continue;
    if (await storageFileExists('public', p.filePath)) {
      validEntries.push({
        filePath: resolveStoragePath('public', p.filePath),
        archiveName: `${String(i + 1).padStart(2, '0')}-${p.standardizedFileName}`,
      });
    }
  }

  if (validEntries.length === 0) {
    throw new BadRequestError('Tidak ada berkas foto yang tersedia untuk diunduh.');
  }

  await db
    .update(posts)
    .set({ zipDownloadsCount: sql`${posts.zipDownloadsCount} + 1` })
    .where(eq(posts.id, post.id));

  await recordAuditLog({
    logName: 'post',
    event: 'zip_downloaded_public',
    description: `Unduhan ZIP galeri publik (${validEntries.length} foto) untuk berita '${post.title}'`,
    subjectType: 'post',
    subjectId: post.id,
    context: { ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  return {
    fileName: `dokumentasi-${slugifySafe(post.slug, 60)}.zip`,
    stream: createStreamingZipWebStream(validEntries),
  };
}

export async function readPublicMediaFile(relativePath: string): Promise<{
  buffer: Buffer;
  mimeType: string;
}> {
  const buffer = await readStorageFile('public', relativePath);
  const ext = path.extname(relativePath).toLowerCase();
  const mimeType =
    ext === '.webp'
      ? 'image/webp'
      : ext === '.png'
        ? 'image/png'
        : ext === '.jpg' || ext === '.jpeg'
          ? 'image/jpeg'
          : ext === '.gif'
            ? 'image/gif'
            : 'application/octet-stream';
  return { buffer, mimeType };
}
