import { describe, expect, it } from 'vitest';
import { PERMISSIONS } from '@dms/shared';
import type { AuthUserContext } from '../../core/policy/access-policy.js';
import {
  canViewUnitActivityWidget,
  mergeUnitActivityCounts,
  resolveUnitActivityScope,
} from './dashboard-activity.js';

function makeActor(overrides: Partial<AuthUserContext> = {}): AuthUserContext {
  return {
    id: 1,
    name: 'Test User',
    email: 'test@univbi.ac.id',
    nidnNip: '1001',
    positionTitle: 'Staf',
    unitId: 10,
    unitCode: 'TI',
    unitName: 'Prodi Teknik Informatika',
    unitMaterializedPath: '1.2.10',
    roles: ['staf_unit'],
    permissions: new Set<string>(),
    ...overrides,
  };
}

describe('Dashboard Unit Activity RBAC & Aggregation', () => {
  it('hanya mengizinkan akses widget untuk super_admin atau role berizin view:unit_activity_pie_widget', () => {
    expect(
      canViewUnitActivityWidget(makeActor({ roles: ['super_admin'], permissions: new Set() })),
    ).toBe(true);
    expect(
      canViewUnitActivityWidget(
        makeActor({ roles: ['dekan'], permissions: new Set([PERMISSIONS.WIDGET_UNIT_ACTIVITY]) }),
      ),
    ).toBe(true);
    expect(
      canViewUnitActivityWidget(
        makeActor({
          roles: ['staf_unit'],
          permissions: new Set(['view:document_overview_widget']),
        }),
      ),
    ).toBe(false);
  });

  it('menerapkan RBAC Strict scope (global vs subtree vs unit tunggal)', () => {
    expect(
      resolveUnitActivityScope(makeActor({ roles: ['super_admin'], permissions: new Set() })),
    ).toBe('global');
    expect(
      resolveUnitActivityScope(
        makeActor({ roles: ['rektor'], permissions: new Set([PERMISSIONS.DOCUMENT_SCOPE_GLOBAL]) }),
      ),
    ).toBe('global');
    expect(
      resolveUnitActivityScope(
        makeActor({ roles: ['humas'], permissions: new Set([PERMISSIONS.LETTER_MANAGE_CENTRAL]) }),
      ),
    ).toBe('global');
    expect(
      resolveUnitActivityScope(
        makeActor({
          roles: ['ketua_spmi'],
          permissions: new Set([PERMISSIONS.DOCUMENT_QUALITY_AUDIT]),
        }),
      ),
    ).toBe('global');
    expect(
      resolveUnitActivityScope(
        makeActor({
          roles: ['dekan'],
          unitId: 2,
          unitMaterializedPath: '1.2',
          permissions: new Set([PERMISSIONS.DOCUMENT_SCOPE_SUBTREE]),
        }),
      ),
    ).toBe('subtree');
    expect(
      resolveUnitActivityScope(
        makeActor({ roles: ['staf_unit'], unitId: 10, permissions: new Set() }),
      ),
    ).toBe('unit');
    expect(
      resolveUnitActivityScope(
        makeActor({ roles: ['staf_unit'], unitId: null, unitMaterializedPath: null }),
      ),
    ).toBe('none');
  });

  it('menggabungkan jumlah dokumen, surat masuk, dan surat keluar lalu mengurutkan unit teraktif', () => {
    const result = mergeUnitActivityCounts(
      'global',
      [
        { unitId: 1, unitCode: 'TI', unitName: 'Prodi Teknik Informatika', total: 5 },
        { unitId: 2, unitCode: 'MNJ', unitName: 'Prodi Manajemen', total: 8 },
      ],
      [
        { unitId: 1, unitCode: 'TI', unitName: 'Prodi Teknik Informatika', total: 7 },
        { unitId: 3, unitCode: 'HUMAS', unitName: 'Biro Humas', total: 4 },
      ],
      [
        { unitId: 1, unitCode: 'TI', unitName: 'Prodi Teknik Informatika', total: 3 },
        { unitId: 2, unitCode: 'MNJ', unitName: 'Prodi Manajemen', total: 2 },
      ],
    );

    expect(result.scope).toBe('global');
    expect(result.totals).toEqual({
      documents: 13,
      incomingLetters: 11,
      outgoingLetters: 5,
      all: 29,
    });
    expect(result.units.map((u) => ({ code: u.unitCode, total: u.total }))).toEqual([
      { code: 'TI', total: 15 },
      { code: 'MNJ', total: 10 },
      { code: 'HUMAS', total: 4 },
    ]);
    expect(result.units[0]).toMatchObject({
      unitCode: 'TI',
      documents: 5,
      incomingLetters: 7,
      outgoingLetters: 3,
      total: 15,
    });
  });
});
