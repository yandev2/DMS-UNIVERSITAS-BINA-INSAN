import { describe, expect, it } from 'vitest';
import type { AuthUserContext } from '../../core/policy/access-policy.js';
import { canDeletePostPolicy, canEditPostPolicy } from './post.policy.js';

function makeActor(overrides: Partial<AuthUserContext> = {}): AuthUserContext {
  return {
    id: 10,
    name: 'Pegawai Uji',
    email: 'pegawai@univbinainsan.ac.id',
    nidnNip: 'NIP010',
    positionTitle: 'Staf',
    unitId: 5,
    unitCode: 'HUMAS',
    unitName: 'Humas & Protokoler',
    unitMaterializedPath: 'REKTORAT.HUMAS',
    isUnitHead: false,
    roles: ['staf_unit'],
    permissions: new Set([
      'view_any:post',
      'view:post',
      'create:post',
      'update:post',
      'delete:post',
    ]),
    ...overrides,
  };
}

describe('Post Edit & Delete Authorization Policy', () => {
  const postByUnit5 = { unitId: 5, authorId: 10 };
  const postByUnit12 = { unitId: 12, authorId: 99 };

  it('Super Admin berwenang mengedit dan menghapus semua berita dari unit mana pun', () => {
    const superAdmin = makeActor({
      id: 1,
      unitId: 5,
      roles: ['super_admin'],
      permissions: new Set(),
    });

    expect(canEditPostPolicy(superAdmin, postByUnit5)).toBe(true);
    expect(canEditPostPolicy(superAdmin, postByUnit12)).toBe(true);
    expect(canDeletePostPolicy(superAdmin, postByUnit12)).toBe(true);
  });

  it('User dari unit yang membuat berita dengan izin update:post diperbolehkan mengedit', () => {
    const colleagueSameUnit = makeActor({ id: 25, unitId: 5 });
    expect(canEditPostPolicy(colleagueSameUnit, postByUnit5)).toBe(true);
    expect(canDeletePostPolicy(colleagueSameUnit, postByUnit5)).toBe(true);
  });

  it('User dari unit lain (termasuk Humas/moderator non-super_admin) TIDAK boleh mengedit berita unit lain', () => {
    const humasUser = makeActor({
      id: 7,
      unitId: 5,
      roles: ['humas', 'kepala_unit'],
      permissions: new Set([
        'view_any:post',
        'view:post',
        'update:post',
        'delete:post',
        'post.moderate',
      ]),
    });
    const dekanOtherUnit = makeActor({
      id: 8,
      unitId: 10,
      roles: ['dekan'],
      permissions: new Set(['view_any:post', 'view:post', 'update:post']),
    });

    expect(canEditPostPolicy(humasUser, postByUnit12)).toBe(false);
    expect(canDeletePostPolicy(humasUser, postByUnit12)).toBe(false);
    expect(canEditPostPolicy(dekanOtherUnit, postByUnit12)).toBe(false);
  });

  it('User di unit yang sama tetapi TANPA permission update:post tidak diperbolehkan mengedit', () => {
    const readOnlyUnitUser = makeActor({
      id: 30,
      unitId: 5,
      permissions: new Set(['view_any:post', 'view:post']),
    });

    expect(canEditPostPolicy(readOnlyUnitUser, postByUnit5)).toBe(false);
    expect(canDeletePostPolicy(readOnlyUnitUser, postByUnit5)).toBe(false);
  });
});
