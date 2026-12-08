import { describe, expect, it } from 'vitest';
import { PERMISSIONS } from '@dms/shared';
import type { AuthUserContext } from '../../core/policy/access-policy.js';
import {
  canAccessIncomingLetter,
  canAccessOutgoingLetter,
  canForceDeleteIncomingLetter,
  canForceDeleteOutgoingLetter,
  canMarkIncomingStepRead,
  canRestoreIncomingLetter,
  canRestoreOutgoingLetter,
  canUploadOutgoingFinalScan,
  type IncomingLetterPolicyTarget,
  type OutgoingLetterPolicyTarget,
} from './letter.policy.js';

function makeUser(overrides: Partial<AuthUserContext>): AuthUserContext {
  return {
    id: 1,
    name: 'User',
    email: 'u@univbi.ac.id',
    nidnNip: null,
    positionTitle: null,
    unitId: 1,
    unitCode: 'REKTORAT',
    unitName: 'Rektorat',
    unitMaterializedPath: 'REKTORAT',
    roles: ['staf_unit'],
    permissions: new Set(),
    ...overrides,
  };
}

describe('Letter Access & Disposition Isolation Policy', () => {
  const warek1 = makeUser({
    id: 2,
    unitId: 6,
    unitCode: 'WAREK1',
    unitMaterializedPath: 'REKTORAT.WAREK1',
    roles: ['warek_1'],
  });
  const warek2 = makeUser({
    id: 3,
    unitId: 7,
    unitCode: 'WAREK2',
    unitMaterializedPath: 'REKTORAT.WAREK2',
    roles: ['warek_2'],
  });
  const kaBaak = makeUser({
    id: 10,
    unitId: 8,
    unitCode: 'BAAK',
    unitMaterializedPath: 'REKTORAT.WAREK1.BAAK',
    roles: ['kepala_unit'],
  });
  const humas = makeUser({
    id: 6,
    unitId: 5,
    unitCode: 'HUMAS',
    unitMaterializedPath: 'REKTORAT.HUMAS',
    roles: ['humas'],
    permissions: new Set([PERMISSIONS.LETTER_MANAGE_CENTRAL]),
  });

  it('enforces stepped disposition visibility (step_order <= current_step) and isolates Warek I vs Warek II', () => {
    const incomingToBidang1: IncomingLetterPolicyTarget = {
      unitId: 8,
      unitMaterializedPath: 'REKTORAT.WAREK1.BAAK',
      registeredBy: 6,
      status: 'in_progress',
      currentStep: 1,
      deletedAt: null,
      recipients: [
        { recipientUserId: 2, stepOrder: 1, status: 'unread' }, // Warek I
        { recipientUserId: 10, stepOrder: 2, status: 'waiting' }, // Kepala BAAK
      ],
    };

    // Pada step 1: Humas & Warek I bisa melihat; BAAK belum gilirannya; Warek II dilarang keras
    expect(canAccessIncomingLetter(humas, incomingToBidang1)).toBe(true);
    expect(canAccessIncomingLetter(warek1, incomingToBidang1)).toBe(true);
    expect(canMarkIncomingStepRead(warek1, incomingToBidang1)).toBe(true);
    expect(canAccessIncomingLetter(kaBaak, incomingToBidang1)).toBe(false);
    expect(canAccessIncomingLetter(warek2, incomingToBidang1)).toBe(false);

    // Setelah Warek I baca -> giliran maju ke step 2 (BAAK)
    const step2: IncomingLetterPolicyTarget = {
      ...incomingToBidang1,
      currentStep: 2,
      recipients: [
        { recipientUserId: 2, stepOrder: 1, status: 'read' },
        { recipientUserId: 10, stepOrder: 2, status: 'unread' },
      ],
    };
    expect(canAccessIncomingLetter(warek1, step2)).toBe(true);
    expect(canMarkIncomingStepRead(warek1, step2)).toBe(false);
    expect(canAccessIncomingLetter(kaBaak, step2)).toBe(true);
    expect(canMarkIncomingStepRead(kaBaak, step2)).toBe(true);
    expect(canAccessIncomingLetter(warek2, step2)).toBe(false);
  });

  it('isolates outgoing letters by command subtree and allows central manager / creator final scan upload', () => {
    const baakOutgoing: OutgoingLetterPolicyTarget = {
      unitId: 8,
      unitMaterializedPath: 'REKTORAT.WAREK1.BAAK',
      createdBy: 10,
      status: 'waiting_signature',
      deletedAt: null,
    };

    expect(canAccessOutgoingLetter(warek1, baakOutgoing)).toBe(true);
    expect(canAccessOutgoingLetter(kaBaak, baakOutgoing)).toBe(true);
    expect(canAccessOutgoingLetter(humas, baakOutgoing)).toBe(true);
    expect(canAccessOutgoingLetter(warek2, baakOutgoing)).toBe(false);

    expect(canUploadOutgoingFinalScan(humas, baakOutgoing)).toBe(true);
    expect(canUploadOutgoingFinalScan(kaBaak, baakOutgoing)).toBe(true);
    expect(canUploadOutgoingFinalScan(warek2, baakOutgoing)).toBe(false);
  });

  it('enforces RBAC permissions for letter restore and force delete and blocks actions on trashed letters', () => {
    const superAdmin = makeUser({ id: 99, roles: ['super_admin'], permissions: new Set() });
    const restorer = makeUser({
      id: 11,
      roles: ['humas'],
      permissions: new Set(['restore:incoming_letter', 'restore:outgoing_letter']),
    });
    const staff = makeUser({ id: 12, roles: ['staf_unit'], permissions: new Set() });

    expect(canRestoreIncomingLetter(superAdmin)).toBe(true);
    expect(canForceDeleteIncomingLetter(superAdmin)).toBe(true);
    expect(canRestoreOutgoingLetter(superAdmin)).toBe(true);
    expect(canForceDeleteOutgoingLetter(superAdmin)).toBe(true);

    expect(canRestoreIncomingLetter(restorer)).toBe(true);
    expect(canForceDeleteIncomingLetter(restorer)).toBe(false);
    expect(canRestoreOutgoingLetter(restorer)).toBe(true);
    expect(canForceDeleteOutgoingLetter(restorer)).toBe(false);

    expect(canRestoreIncomingLetter(staff)).toBe(false);
    expect(canForceDeleteIncomingLetter(staff)).toBe(false);
    expect(canRestoreOutgoingLetter(staff)).toBe(false);
    expect(canForceDeleteOutgoingLetter(staff)).toBe(false);

    // Surat yang berada di Tempat Sampah (deletedAt !== null) tidak boleh ditandai baca / diunggah scan final
    const trashedIncoming: IncomingLetterPolicyTarget = {
      unitId: 8,
      unitMaterializedPath: 'REKTORAT.WAREK1.BAAK',
      registeredBy: 6,
      status: 'in_progress',
      currentStep: 1,
      deletedAt: new Date(),
      recipients: [{ recipientUserId: 2, stepOrder: 1, status: 'unread' }],
    };
    const trashedOutgoing: OutgoingLetterPolicyTarget = {
      unitId: 8,
      unitMaterializedPath: 'REKTORAT.WAREK1.BAAK',
      createdBy: 10,
      status: 'waiting_signature',
      deletedAt: new Date(),
    };

    expect(canMarkIncomingStepRead(warek1, trashedIncoming)).toBe(false);
    expect(canUploadOutgoingFinalScan(humas, trashedOutgoing)).toBe(false);
  });
});
