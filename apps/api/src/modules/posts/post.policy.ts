import { PERMISSIONS } from '@dms/shared';
import {
  hasPermission,
  isSuperAdmin,
  type AuthUserContext,
} from '../../core/policy/access-policy.js';

export interface PostOwnershipTarget {
  unitId: number;
  authorId: number;
}

export function canModeratePostsPolicy(actor: AuthUserContext): boolean {
  return isSuperAdmin(actor) || hasPermission(actor, PERMISSIONS.POST_MODERATE);
}

/**
 * Aturan hak edit warta berita:
 * - Super Admin: dapat mengedit SEMUA berita dari unit mana pun.
 * - User non-Super Admin: wajib memiliki izin `update:post` DAN berasal dari
 *   unit yang membuat berita tersebut (`actor.unitId === post.unitId`).
 *   User dari unit lain tidak berwenang (tombol Edit disembunyikan & API menolak 403).
 */
export function canEditPostPolicy(actor: AuthUserContext, post: PostOwnershipTarget): boolean {
  if (isSuperAdmin(actor)) return true;
  if (!hasPermission(actor, 'update:post')) return false;
  if (actor.unitId !== null) {
    return actor.unitId === post.unitId;
  }
  return post.authorId === actor.id;
}

/**
 * Aturan hak hapus warta berita:
 * - Super Admin: dapat menghapus semua berita.
 * - User non-Super Admin: wajib memiliki izin `delete:post` DAN berasal dari unit pembuat berita.
 */
export function canDeletePostPolicy(actor: AuthUserContext, post: PostOwnershipTarget): boolean {
  if (isSuperAdmin(actor)) return true;
  if (!hasPermission(actor, 'delete:post')) return false;
  if (actor.unitId !== null) {
    return actor.unitId === post.unitId;
  }
  return post.authorId === actor.id;
}
