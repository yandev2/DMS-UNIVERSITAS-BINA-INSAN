import { PERMISSIONS } from '@dms/shared';
import {
  hasAnyPermission,
  hasPermission,
  isSubtreeLeader,
  isSuperAdmin,
  type AuthUserContext,
} from '../../core/policy/access-policy.js';

export type UnitActivityScope = 'global' | 'subtree' | 'unit' | 'none';

export interface UnitActivityRawRow {
  unitId: number;
  unitCode: string;
  unitName: string;
  total: number | string;
}

export interface UnitActivityItem {
  unitId: number;
  unitCode: string;
  unitName: string;
  documents: number;
  incomingLetters: number;
  outgoingLetters: number;
  total: number;
}

export interface UnitActivityChartData {
  scope: Exclude<UnitActivityScope, 'none'>;
  totals: {
    documents: number;
    incomingLetters: number;
    outgoingLetters: number;
    all: number;
  };
  units: UnitActivityItem[];
}

export function canViewUnitActivityWidget(actor: AuthUserContext): boolean {
  return isSuperAdmin(actor) || hasPermission(actor, PERMISSIONS.WIDGET_UNIT_ACTIVITY);
}

/**
 * Menentukan cakupan unit untuk grafik monitoring aktivitas per unit (Opsi A — RBAC Strict):
 * - Global: Super Admin, Rektor, Humas, Ketua SPMI (atau role dengan scope global / audit mutu / persuratan pusat)
 * - Subtree: Pimpinan bidang/fakultas (Warek I/II, Dekan, Ketua Senat, dll.) sesuai materialized_path
 * - Unit: Pengguna unit kerja tunggal
 */
export function resolveUnitActivityScope(actor: AuthUserContext): UnitActivityScope {
  if (
    isSuperAdmin(actor) ||
    hasAnyPermission(actor, [
      PERMISSIONS.DOCUMENT_SCOPE_GLOBAL,
      PERMISSIONS.LETTER_MANAGE_CENTRAL,
      PERMISSIONS.DOCUMENT_QUALITY_AUDIT,
    ])
  ) {
    return 'global';
  }
  if (isSubtreeLeader(actor) && Boolean(actor.unitMaterializedPath)) {
    return 'subtree';
  }
  if (actor.unitId !== null) {
    return 'unit';
  }
  return 'none';
}

export function mergeUnitActivityCounts(
  scope: Exclude<UnitActivityScope, 'none'>,
  docRows: readonly UnitActivityRawRow[],
  incomingRows: readonly UnitActivityRawRow[],
  outgoingRows: readonly UnitActivityRawRow[],
): UnitActivityChartData {
  const map = new Map<number, UnitActivityItem>();

  const ensureEntry = (row: UnitActivityRawRow): UnitActivityItem => {
    const existing = map.get(row.unitId);
    if (existing) {
      return existing;
    }
    const created: UnitActivityItem = {
      unitId: row.unitId,
      unitCode: row.unitCode,
      unitName: row.unitName,
      documents: 0,
      incomingLetters: 0,
      outgoingLetters: 0,
      total: 0,
    };
    map.set(row.unitId, created);
    return created;
  };

  for (const row of docRows) {
    const countNum = Math.max(0, Number(row.total) || 0);
    if (countNum === 0) continue;
    ensureEntry(row).documents += countNum;
  }

  for (const row of incomingRows) {
    const countNum = Math.max(0, Number(row.total) || 0);
    if (countNum === 0) continue;
    ensureEntry(row).incomingLetters += countNum;
  }

  for (const row of outgoingRows) {
    const countNum = Math.max(0, Number(row.total) || 0);
    if (countNum === 0) continue;
    ensureEntry(row).outgoingLetters += countNum;
  }

  let totalDocs = 0;
  let totalIncoming = 0;
  let totalOutgoing = 0;

  const mergedUnits = Array.from(map.values())
    .map((item) => {
      const total = item.documents + item.incomingLetters + item.outgoingLetters;
      totalDocs += item.documents;
      totalIncoming += item.incomingLetters;
      totalOutgoing += item.outgoingLetters;
      return { ...item, total };
    })
    .filter((item) => item.total > 0)
    .sort(
      (a, b) =>
        b.total - a.total ||
        b.documents - a.documents ||
        b.outgoingLetters - a.outgoingLetters ||
        a.unitName.localeCompare(b.unitName, 'id'),
    );

  return {
    scope,
    totals: {
      documents: totalDocs,
      incomingLetters: totalIncoming,
      outgoingLetters: totalOutgoing,
      all: totalDocs + totalIncoming + totalOutgoing,
    },
    units: mergedUnits,
  };
}
