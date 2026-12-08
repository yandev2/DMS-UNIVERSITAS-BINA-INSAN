import { describe, expect, it } from 'vitest';
import { PERMISSIONS } from '@dms/shared';
import type { AuthUserContext } from '../../core/policy/access-policy.js';
import {
  canDeleteDocument,
  canDownloadPrivateDocument,
  canEditDocument,
  canPubliclyStreamDocument,
  canUploadFinalSignedScan,
  type DocumentPolicyTarget,
} from './document.policy.js';

function makeAuth(overrides: Partial<AuthUserContext>): AuthUserContext {
  return {
    id: 10,
    name: 'Pegawai',
    email: 'pegawai@univbi.ac.id',
    nidnNip: null,
    positionTitle: null,
    unitId: 28,
    unitCode: 'TI',
    unitName: 'Prodi Informatika',
    unitMaterializedPath: 'REKTORAT.FIT.TI',
    roles: ['staf_unit'],
    permissions: new Set(['update:document', PERMISSIONS.DOCUMENT_DOWNLOAD_PRIVATE]),
    ...overrides,
  };
}

describe('Document Policy Guards', () => {
  const baseDoc: DocumentPolicyTarget = {
    unitId: 28,
    unitMaterializedPath: 'REKTORAT.FIT.TI',
    categoryDomain: 'academic',
    visibility: 'internal',
    uploadedBy: 10,
    status: 'draft',
    deletedAt: null,
    approvals: [],
  };

  it('allows editing only in draft or revision by uploader or command subtree', () => {
    const uploader = makeAuth({ id: 10 });
    expect(canEditDocument(uploader, { ...baseDoc, status: 'draft' })).toBe(true);
    expect(canEditDocument(uploader, { ...baseDoc, status: 'revision' })).toBe(true);
    expect(canEditDocument(uploader, { ...baseDoc, status: 'pending' })).toBe(false);
    expect(canEditDocument(uploader, { ...baseDoc, status: 'approved' })).toBe(false);
  });

  it('allows final wet-signature scan upload by uploader, command unit, or Humas capability', () => {
    const waitingDoc: DocumentPolicyTarget = { ...baseDoc, status: 'waiting_signature' };
    const uploader = makeAuth({ id: 10 });
    const humas = makeAuth({
      id: 99,
      unitId: 5,
      unitCode: 'HUMAS',
      unitMaterializedPath: 'REKTORAT.HUMAS',
      roles: ['humas'],
      permissions: new Set([PERMISSIONS.LETTER_MANAGE_CENTRAL]),
    });
    const outsider = makeAuth({
      id: 77,
      unitId: 10,
      unitCode: 'SDM',
      unitMaterializedPath: 'REKTORAT.WAREK2.SDM',
      roles: ['staf_unit'],
    });

    expect(canUploadFinalSignedScan(uploader, waitingDoc)).toBe(true);
    expect(canUploadFinalSignedScan(humas, waitingDoc)).toBe(true);
    expect(canUploadFinalSignedScan(outsider, waitingDoc)).toBe(false);
    expect(canUploadFinalSignedScan(uploader, { ...baseDoc, status: 'approved' })).toBe(false);
  });

  it('enforces ConfidentialGuard on private downloads and delete permissions', () => {
    const confidentialDoc: DocumentPolicyTarget = {
      ...baseDoc,
      visibility: 'confidential',
      uploadedBy: 55,
      status: 'approved',
    };
    const sameUnitStaf = makeAuth({ id: 10, unitId: 28 });
    const uploader = makeAuth({ id: 55, unitId: 28 });

    expect(canDownloadPrivateDocument(sameUnitStaf, confidentialDoc)).toBe(false);
    expect(canDownloadPrivateDocument(uploader, confidentialDoc)).toBe(true);
    expect(canDeleteDocument(sameUnitStaf, confidentialDoc)).toBe(false);
  });

  it('allows public QR streaming only for non-trashed public approved/archived documents', () => {
    expect(
      canPubliclyStreamDocument({ visibility: 'public', status: 'approved', deletedAt: null }),
    ).toBe(true);
    expect(
      canPubliclyStreamDocument({ visibility: 'public', status: 'archived', deletedAt: null }),
    ).toBe(true);
    expect(
      canPubliclyStreamDocument({ visibility: 'public', status: 'pending', deletedAt: null }),
    ).toBe(false);
    expect(
      canPubliclyStreamDocument({ visibility: 'internal', status: 'approved', deletedAt: null }),
    ).toBe(false);
    expect(
      canPubliclyStreamDocument({
        visibility: 'public',
        status: 'approved',
        deletedAt: new Date(),
      }),
    ).toBe(false);
  });
});
