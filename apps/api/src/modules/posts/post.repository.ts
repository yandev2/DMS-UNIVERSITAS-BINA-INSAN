import { and, asc, eq, isNull } from 'drizzle-orm';
import { documents, postCategories, postDocument, postPhotos, posts } from '@dms/db/schema';
import { db } from '../../core/db.js';

export async function findAllPostCategories() {
  return db
    .select()
    .from(postCategories)
    .orderBy(asc(postCategories.orderIndex), asc(postCategories.name));
}

export async function findActivePostById(id: number) {
  const [row] = await db
    .select()
    .from(posts)
    .where(and(eq(posts.id, id), isNull(posts.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function findActivePostBySlug(slug: string) {
  const [row] = await db
    .select()
    .from(posts)
    .where(and(eq(posts.slug, slug), isNull(posts.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function findPostPhotosByPostId(postId: number) {
  return db
    .select()
    .from(postPhotos)
    .where(eq(postPhotos.postId, postId))
    .orderBy(asc(postPhotos.orderIndex), asc(postPhotos.id));
}

export async function findAttachedDocumentsByPostId(postId: number) {
  return db
    .select({
      documentId: postDocument.documentId,
      customButtonLabel: postDocument.customButtonLabel,
      orderIndex: postDocument.orderIndex,
      uuid: documents.uuid,
      title: documents.title,
      documentNumber: documents.documentNumber,
      visibility: documents.visibility,
      status: documents.status,
    })
    .from(postDocument)
    .innerJoin(documents, eq(postDocument.documentId, documents.id))
    .where(and(eq(postDocument.postId, postId), isNull(documents.deletedAt)))
    .orderBy(asc(postDocument.orderIndex), asc(postDocument.id));
}
