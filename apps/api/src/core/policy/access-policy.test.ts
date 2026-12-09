import { describe, expect, it } from 'vitest';
import { PERMISSIONS, type RoleName } from '@dms/shared';
import {
  canApproveDocumentStep,
  canViewDocument,
  getCategoryDomainFlowWarnings,
  getCommandScopeStrategy,
  type AuthUserContext,
  type DocumentAccessTarget,
} from './access-policy.js';

function makeUser(overrides: Partial<AuthUserContext> & { roles: RoleName[] }): AuthUserContext {
  return {
    id: 100,
    name: 'Test User',
    email: 'test@univbi.ac.id',
    nidnNip: null,
    positionTitle: null,
    unitId: 1,
    unitCode: 'REKTORAT',
    unitName: 'Rektorat',
    unitMaterializedPath: 'REKTORAT',
    permissions: new Set<string>(),
    ...overrides,
  };
}

describe('RBAC & Strict Bureaucracy Access Policy (UNIVBI)', () => {
  const rektor = makeUser({
    id: 1,
    roles: ['rektor'],
    unitId: 1,
    unitCode: 'REKTORAT',
    unitMaterializedPath: 'REKTORAT',
    permissions: new Set([
      PERMISSIONS.DOCUMENT_SCOPE_GLOBAL,
      PERMISSIONS.DOCUMENT_VIEW_CONFIDENTIAL_ALL,
      PERMISSIONS.DOCUMENT_APPROVE,
    ]),
  });

  const warek1 = makeUser({
    id: 2,
    roles: ['warek_1'],
    unitId: 6,
    unitCode: 'WAREK1',
    unitMaterializedPath: 'REKTORAT.WAREK1',
    permissions: new Set([
      PERMISSIONS.DOCUMENT_VIEW_CONFIDENTIAL_DOMAIN,
      PERMISSIONS.DOCUMENT_APPROVE,
    ]),
  });

  const warek2 = makeUser({
    id: 3,
    roles: ['warek_2'],
    unitId: 7,
    unitCode: 'WAREK2',
    unitMaterializedPath: 'REKTORAT.WAREK2',
    permissions: new Set([
      PERMISSIONS.DOCUMENT_VIEW_CONFIDENTIAL_DOMAIN,
      PERMISSIONS.DOCUMENT_APPROVE,
    ]),
  });

  const ketuaSenat = makeUser({
    id: 4,
    roles: ['ketua_senat'],
    unitId: 3,
    unitCode: 'SENAT',
    unitMaterializedPath: 'REKTORAT.SENAT',
    permissions: new Set([
      PERMISSIONS.DOCUMENT_VIEW_CONFIDENTIAL_DOMAIN,
      PERMISSIONS.DOCUMENT_APPROVE,
    ]),
  });

  const ketuaSpmi = makeUser({
    id: 5,
    roles: ['ketua_spmi'],
    unitId: 2,
    unitCode: 'SPMI',
    unitMaterializedPath: 'REKTORAT.SPMI',
    permissions: new Set([PERMISSIONS.DOCUMENT_QUALITY_AUDIT, PERMISSIONS.DOCUMENT_APPROVE]),
  });

  const humas = makeUser({
    id: 6,
    roles: ['humas'],
    unitId: 5,
    unitCode: 'HUMAS',
    unitMaterializedPath: 'REKTORAT.HUMAS',
    permissions: new Set([
      PERMISSIONS.LETTER_MANAGE_CENTRAL,
      PERMISSIONS.DOCUMENT_APPROVE_CENTRAL_ADMIN,
    ]),
  });

  const dekanFit = makeUser({
    id: 7,
    roles: ['dekan'],
    unitId: 13,
    unitCode: 'FIT',
    unitMaterializedPath: 'REKTORAT.FIT',
    permissions: new Set([PERMISSIONS.DOCUMENT_APPROVE]),
  });

  it('resolves command subtree strategy automatically without hardcoding dekan', () => {
    expect(getCommandScopeStrategy(rektor)).toEqual({ mode: 'global' });
    expect(getCommandScopeStrategy(warek1)).toEqual({
      mode: 'subtree',
      pathPrefix: 'REKTORAT.WAREK1',
    });
    expect(getCommandScopeStrategy(warek2)).toEqual({
      mode: 'subtree',
      pathPrefix: 'REKTORAT.WAREK2',
    });
    expect(getCommandScopeStrategy(dekanFit)).toEqual({
      mode: 'subtree',
      pathPrefix: 'REKTORAT.FIT',
    });
    expect(getCommandScopeStrategy(humas)).toEqual({ mode: 'unit', unitId: 5 });
  });

  it('isolates Warek I vs Warek II strictly on Internal and Confidential documents', () => {
    const skSdmConfidential: DocumentAccessTarget = {
      unitId: 10,
      unitMaterializedPath: 'REKTORAT.WAREK2.SDM',
      categoryDomain: 'hr_finance',
      visibility: 'confidential',
      uploadedBy: 50,
      approvals: [{ approverRole: 'warek_2', targetUnitId: null, approvedBy: null }],
    };

    const skMengajarInternal: DocumentAccessTarget = {
      unitId: 28,
      unitMaterializedPath: 'REKTORAT.FIT.TI',
      categoryDomain: 'academic',
      visibility: 'internal',
      status: 'pending',
      isBorang: true,
      uploadedBy: 60,
      approvals: [
        { approverRole: 'dekan', targetUnitId: 13, approvedBy: null },
        { approverRole: 'warek_1', targetUnitId: null, approvedBy: null },
      ],
    };

    // SK SDM Confidential: Rektor & Warek II BOLEH; Warek I, Ketua Senat, SPMI, Humas, Dekan DILARANG
    expect(canViewDocument(rektor, skSdmConfidential)).toBe(true);
    expect(canViewDocument(warek2, skSdmConfidential)).toBe(true);
    expect(canViewDocument(warek1, skSdmConfidential)).toBe(false);
    expect(canViewDocument(ketuaSenat, skSdmConfidential)).toBe(false);
    expect(canViewDocument(ketuaSpmi, skSdmConfidential)).toBe(false);
    expect(canViewDocument(humas, skSdmConfidential)).toBe(false);
    expect(canViewDocument(dekanFit, skSdmConfidential)).toBe(false);

    // SK Mengajar Internal Prodi TI: Rektor, Warek I, Dekan FIT, SPMI BOLEH; Warek II & Ketua Senat DILARANG
    expect(canViewDocument(rektor, skMengajarInternal)).toBe(true);
    expect(canViewDocument(warek1, skMengajarInternal)).toBe(true);
    expect(canViewDocument(dekanFit, skMengajarInternal)).toBe(true);
    expect(canViewDocument(ketuaSpmi, skMengajarInternal)).toBe(true);
    expect(canViewDocument(warek2, skMengajarInternal)).toBe(false);
    expect(canViewDocument(ketuaSenat, skMengajarInternal)).toBe(false);
  });

  it('grants access to Warek I, Warek II, or Ketua Senat when explicitly involved in approval flow', () => {
    const crossDomainPolicy: DocumentAccessTarget = {
      unitId: 4,
      unitMaterializedPath: 'REKTORAT.SEKRET',
      categoryDomain: 'general',
      visibility: 'confidential',
      uploadedBy: 80,
      approvals: [
        { approverRole: 'warek_1', targetUnitId: null, approvedBy: null },
        { approverRole: 'warek_2', targetUnitId: null, approvedBy: null },
        { approverRole: 'ketua_senat', targetUnitId: null, approvedBy: null },
      ],
    };

    expect(canViewDocument(warek1, crossDomainPolicy)).toBe(true);
    expect(canViewDocument(warek2, crossDomainPolicy)).toBe(true);
    expect(canViewDocument(ketuaSenat, crossDomainPolicy)).toBe(true);
    // Humas & Dekan tidak terlibat => tetap ditolak
    expect(canViewDocument(humas, crossDomainPolicy)).toBe(false);
    expect(canViewDocument(dekanFit, crossDomainPolicy)).toBe(false);
  });

  it('blocks Warek I from approving warek_2 step and vice versa, and allows Humas via capability', () => {
    expect(canApproveDocumentStep(warek1, { approverRole: 'warek_1', targetUnitId: null })).toBe(
      true,
    );
    expect(canApproveDocumentStep(warek1, { approverRole: 'warek_2', targetUnitId: null })).toBe(
      false,
    );
    expect(canApproveDocumentStep(warek2, { approverRole: 'warek_2', targetUnitId: null })).toBe(
      true,
    );
    expect(canApproveDocumentStep(warek2, { approverRole: 'warek_1', targetUnitId: null })).toBe(
      false,
    );
    expect(
      canApproveDocumentStep(ketuaSenat, { approverRole: 'ketua_senat', targetUnitId: null }),
    ).toBe(true);
    expect(canApproveDocumentStep(humas, { approverRole: 'humas', targetUnitId: null })).toBe(true);

    // Dekan FIT boleh approve step dekan FIT, tapi ditolak untuk step dekan FESH (unitId 12)
    expect(
      canApproveDocumentStep(dekanFit, {
        approverRole: 'dekan',
        targetUnitId: 13,
        targetUnitMaterializedPath: 'REKTORAT.FIT',
      }),
    ).toBe(true);
    expect(
      canApproveDocumentStep(dekanFit, {
        approverRole: 'dekan',
        targetUnitId: 12,
        targetUnitMaterializedPath: 'REKTORAT.FESH',
      }),
    ).toBe(false);
  });

  it('detects domain vs approver_role misconfiguration warnings', () => {
    expect(getCategoryDomainFlowWarnings('academic', ['humas', 'warek_2', 'rektor'])).toHaveLength(
      1,
    );
    expect(
      getCategoryDomainFlowWarnings('hr_finance', ['humas', 'warek_1', 'rektor']),
    ).toHaveLength(1);
    expect(getCategoryDomainFlowWarnings('academic', ['humas', 'warek_1', 'rektor'])).toHaveLength(
      0,
    );
  });

  it('enforces Hybrid RBAC + ReBAC: dynamic deep sub-units, draft protection, Share/CC, Humas queue, SPMI quality audit, and Plt./Plh. delegation', () => {
    const kabagTlk = makeUser({
      id: 11,
      roles: ['kepala_unit'],
      unitId: 20,
      unitCode: 'TLK',
      unitMaterializedPath: 'REKTORAT.WAREK2.TLK',
      isUnitHead: true,
      permissions: new Set([PERMISSIONS.DOCUMENT_SCOPE_SUBTREE, PERMISSIONS.DOCUMENT_APPROVE]),
    });
    const stafTalak = makeUser({
      id: 12,
      roles: ['staf_unit'],
      unitId: 21,
      unitCode: 'TALAK',
      unitMaterializedPath: 'REKTORAT.WAREK2.TLK.TALAK',
    });
    const kaprodiTi = makeUser({
      id: 13,
      roles: ['kaprodi'],
      unitId: 28,
      unitCode: 'TI',
      unitMaterializedPath: 'REKTORAT.FIT.TI',
      isUnitHead: true,
      permissions: new Set([PERMISSIONS.DOCUMENT_SCOPE_SUBTREE, PERMISSIONS.DOCUMENT_APPROVE]),
    });

    // Sub-unit dinamis level 5 (Lab AI di bawah Prodi TI) -> Kaprodi TI otomatis mewarisi akses ke bawah
    const labAiReport: DocumentAccessTarget = {
      unitId: 99,
      unitMaterializedPath: 'REKTORAT.FIT.TI.LABAI',
      categoryDomain: 'academic',
      visibility: 'internal',
      status: 'approved',
      isBorang: false,
      uploadedBy: 900,
      approvals: [],
    };
    expect(canViewDocument(kaprodiTi, labAiReport)).toBe(true);
    expect(canViewDocument(dekanFit, labAiReport)).toBe(true);
    // Test Case #7: WR I tidak melihat dokumen internal Prodi/Lab yang tidak diajukan ke WR I
    expect(canViewDocument(warek1, labAiReport)).toBe(false);

    // Test Case #3 & #5: Kabag Tata Laksana melihat sub-unit Marketing; Staf Talak tidak melihat Marketing
    const docMarketing: DocumentAccessTarget = {
      unitId: 22,
      unitMaterializedPath: 'REKTORAT.WAREK2.TLK.MKT',
      categoryDomain: 'governance_cooperation',
      visibility: 'internal',
      status: 'approved',
      uploadedBy: 901,
      approvals: [],
    };
    expect(canViewDocument(kabagTlk, docMarketing)).toBe(true);
    expect(canViewDocument(warek2, docMarketing)).toBe(true);
    expect(canViewDocument(stafTalak, docMarketing)).toBe(false);

    // Test Case #6: Share / CC eksplisit ke Staf Talak
    const sharedDocSdm: DocumentAccessTarget = {
      unitId: 10,
      unitMaterializedPath: 'REKTORAT.WAREK2.SDM',
      categoryDomain: 'hr_finance',
      visibility: 'internal',
      status: 'approved',
      uploadedBy: 902,
      approvals: [],
      shares: [{ targetUserId: stafTalak.id, targetUnitId: null, permissionType: 'read' }],
    };
    expect(canViewDocument(stafTalak, sharedDocSdm)).toBe(true);
    expect(canViewDocument(kabagTlk, sharedDocSdm)).toBe(false);

    // Test Case #12 & #13: Humas boleh lihat antrean pengesahan, DILARANG lihat draft mentah unit lain
    const sdmDraft: DocumentAccessTarget = {
      unitId: 10,
      unitMaterializedPath: 'REKTORAT.WAREK2.SDM',
      categoryDomain: 'hr_finance',
      visibility: 'internal',
      status: 'draft',
      uploadedBy: 902,
      approvals: [],
    };
    const sdmWaitingSig: DocumentAccessTarget = {
      ...sdmDraft,
      status: 'waiting_signature',
    };
    expect(canViewDocument(humas, sdmDraft)).toBe(false);
    expect(canViewDocument(humas, sdmWaitingSig)).toBe(true);

    // Test Case #14: SPMI hanya read-only dokumen Mutu/Borang (bukan dokumen non-borang unit lain)
    expect(canViewDocument(ketuaSpmi, labAiReport)).toBe(false);
    expect(canViewDocument(ketuaSpmi, { ...labAiReport, isBorang: true })).toBe(true);

    // Delegasi Plt./Plh.: Staf Talak menerima delegasi aktif dari Kabag Tata Laksana
    const stafWithPlh = makeUser({
      ...stafTalak,
      delegatedContexts: [kabagTlk],
    });
    expect(canViewDocument(stafWithPlh, docMarketing)).toBe(true);

    // Custom role tanpa slug struktural namun memiliki capability `document.scope_subtree` otomatis mendapat cakupan subtree
    const customSubtreeAuditor = makeUser({
      id: 77,
      roles: ['auditor_kustom' as RoleName],
      unitId: 20,
      unitCode: 'TLK',
      unitMaterializedPath: 'REKTORAT.WAREK2.TLK',
      isUnitHead: false,
      permissions: new Set([PERMISSIONS.DOCUMENT_SCOPE_SUBTREE]),
    });
    expect(getCommandScopeStrategy(customSubtreeAuditor)).toEqual({
      mode: 'subtree',
      pathPrefix: 'REKTORAT.WAREK2.TLK',
    });
    expect(canViewDocument(customSubtreeAuditor, docMarketing)).toBe(true);
  });
});
