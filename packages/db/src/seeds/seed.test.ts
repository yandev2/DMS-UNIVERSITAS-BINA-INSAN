import { describe, expect, it } from 'vitest';
import { ACTIVE_PERMISSION_SET, APPROVER_ROLES, PERMISSIONS, ROLE_NAMES } from '@dms/shared';
import { SEED_DOCUMENT_CATEGORIES } from './data/categories.data.js';
import {
  SEED_ACCREDITATION_CRITERIA,
  SEED_DEMO_DOCUMENTS,
  SEED_DEMO_INCOMING_LETTERS,
  SEED_DEMO_OUTGOING_LETTERS,
} from './data/demo-archive.data.js';
import { buildAllPermissionDefinitions, buildSeedRoles } from './data/rbac.data.js';
import { SEED_UNITS } from './data/units.data.js';
import { buildUniversityEmailFromName, SEED_EMPLOYEES } from './data/users.data.js';
import { generateSeedFileBuffer } from './file-generator.js';

describe('Fase 1 Seed Data Integrity', () => {
  it('defines exactly 33 units with valid topological parent_code and materializedPath', () => {
    expect(SEED_UNITS).toHaveLength(33);

    const seen = new Map<string, string>();
    for (const unit of SEED_UNITS) {
      expect(seen.has(unit.code)).toBe(false);

      if (unit.parentCode === null) {
        expect(unit.code).toBe('REKTORAT');
        expect(unit.materializedPath).toBe('REKTORAT');
      } else {
        const parentPath = seen.get(unit.parentCode);
        expect(parentPath).toBeDefined();
        expect(unit.materializedPath).toBe(`${parentPath}.${unit.code}`);
      }

      seen.set(unit.code, unit.materializedPath);
    }

    // Pastikan Garis Komando Warek I & II terpisah tegas
    expect(seen.get('BAAK')).toBe('REKTORAT.WAREK1.BAAK');
    expect(seen.get('KMHS')).toBe('REKTORAT.WAREK1.KMHS');
    expect(seen.get('SDM')).toBe('REKTORAT.WAREK2.SDM');
    expect(seen.get('TLK')).toBe('REKTORAT.WAREK2.TLK');
    expect(seen.get('SENAT')).toBe('REKTORAT.SENAT');
  });

  it('defines all 12 roles with strict isolation on warek_1, warek_2, ketua_senat, and humas', () => {
    const roles = buildSeedRoles();
    const roleMap = new Map(roles.map((r) => [r.name, r]));

    expect(roles).toHaveLength(ROLE_NAMES.length);
    for (const roleName of ROLE_NAMES) {
      expect(roleMap.has(roleName)).toBe(true);
    }

    // Warek I, Warek II, dan Ketua Senat TIDAK boleh punya akses global maupun confidential_all
    for (const restrictedRole of ['warek_1', 'warek_2', 'ketua_senat'] as const) {
      const perms = roleMap.get(restrictedRole)!.permissions;
      expect(perms).not.toContain(PERMISSIONS.DOCUMENT_SCOPE_GLOBAL);
      expect(perms).not.toContain(PERMISSIONS.DOCUMENT_VIEW_CONFIDENTIAL_ALL);
      expect(perms).toContain(PERMISSIONS.DOCUMENT_VIEW_CONFIDENTIAL_DOMAIN);
      expect(perms).toContain(PERMISSIONS.DOCUMENT_APPROVE);
    }

    // Rektor memiliki scope global + confidential_all
    const rektorPerms = roleMap.get('rektor')!.permissions;
    expect(rektorPerms).toContain(PERMISSIONS.DOCUMENT_SCOPE_GLOBAL);
    expect(rektorPerms).toContain(PERMISSIONS.DOCUMENT_VIEW_CONFIDENTIAL_ALL);

    // Humas memakai capability-based permissions tanpa confidential_all
    const humasPerms = roleMap.get('humas')!.permissions;
    expect(humasPerms).toContain(PERMISSIONS.LETTER_MANAGE_CENTRAL);
    expect(humasPerms).toContain(PERMISSIONS.POST_MODERATE);
    expect(humasPerms).toContain(PERMISSIONS.DOCUMENT_APPROVE_CENTRAL_ADMIN);
    expect(humasPerms).not.toContain(PERMISSIONS.DOCUMENT_VIEW_CONFIDENTIAL_ALL);

    // Semua permission yang didefinisikan dan di-assign ke role harus berada di ACTIVE_PERMISSION_SET tanpa izin hantu
    const masterPerms = buildAllPermissionDefinitions();
    const masterPermSet = new Set(masterPerms.map((p) => p.name));
    expect(masterPerms.length).toBe(ACTIVE_PERMISSION_SET.size);
    for (const p of masterPerms) {
      expect(ACTIVE_PERMISSION_SET.has(p.name)).toBe(true);
      expect(p.description).not.toContain('Izin ');
    }
    for (const role of roles) {
      for (const perm of role.permissions) {
        expect(masterPermSet.has(perm)).toBe(true);
      }
    }
  });

  it('uses only valid ApproverRole values and never references legacy merged "warek" role', () => {
    const validApprovers = new Set<string>(APPROVER_ROLES);
    const unitCodes = new Set(SEED_UNITS.map((u) => u.code));

    for (const cat of SEED_DOCUMENT_CATEGORIES) {
      for (const code of cat.unitCodes) {
        expect(unitCodes.has(code)).toBe(true);
      }
      for (const flow of cat.flows) {
        expect(validApprovers.has(flow.approverRole)).toBe(true);
        expect(flow.approverRole as string).not.toBe('warek');
      }
    }
  });

  it('defines all 68 employees with unique emails/NIDNs, valid units, and valid RBAC roles', () => {
    expect(SEED_EMPLOYEES).toHaveLength(68);
    expect(buildUniversityEmailFromName('Dr. Rini Suryani, S.P., M.Si')).toBe(
      'rinisuryani@univbinainsan.ac.id',
    );
    expect(buildUniversityEmailFromName('Vero Faloris, S.Kom')).toBe(
      'verofaloris@univbinainsan.ac.id',
    );
    expect(buildUniversityEmailFromName('Darmanto')).toBe('darmanto@univbinainsan.ac.id');

    const unitCodes = new Set(SEED_UNITS.map((u) => u.code));
    const roleSet = new Set<string>(ROLE_NAMES);
    const seenEmails = new Set<string>();
    const seenNidn = new Set<string>();

    for (const emp of SEED_EMPLOYEES) {
      const email = emp.email.toLowerCase();
      expect(email).toMatch(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);
      expect(seenEmails.has(email)).toBe(false);
      seenEmails.add(email);

      expect(seenNidn.has(emp.nidnNip)).toBe(false);
      seenNidn.add(emp.nidnNip);

      expect(unitCodes.has(emp.unitCode)).toBe(true);
      expect(emp.roles.length).toBeGreaterThan(0);
      for (const r of emp.roles) {
        expect(roleSet.has(r)).toBe(true);
      }
    }
  });

  it('defines >=20 demo documents and >=30 incoming/outgoing letters with referential integrity', () => {
    expect(SEED_DEMO_DOCUMENTS.length).toBeGreaterThanOrEqual(20);
    expect(
      SEED_DEMO_INCOMING_LETTERS.length + SEED_DEMO_OUTGOING_LETTERS.length,
    ).toBeGreaterThanOrEqual(30);

    const unitCodes = new Set(SEED_UNITS.map((u) => u.code));
    const categorySlugs = new Set(SEED_DOCUMENT_CATEGORIES.map((c) => c.slug));
    const employeeEmails = new Set(SEED_EMPLOYEES.map((e) => e.email.toLowerCase()));
    const criterionCodes = new Set(SEED_ACCREDITATION_CRITERIA.map((c) => c.code));

    const docSlugs = new Set<string>();
    for (const doc of SEED_DEMO_DOCUMENTS) {
      expect(docSlugs.has(doc.slug)).toBe(false);
      docSlugs.add(doc.slug);
      expect(unitCodes.has(doc.unitCode)).toBe(true);
      expect(categorySlugs.has(doc.categorySlug)).toBe(true);
      expect(employeeEmails.has(doc.uploaderEmail.toLowerCase())).toBe(true);
      if (doc.signerEmail) {
        expect(employeeEmails.has(doc.signerEmail.toLowerCase())).toBe(true);
      }
      for (const cc of doc.criterionCodes ?? []) {
        expect(criterionCodes.has(cc)).toBe(true);
      }
    }

    const agendaNumbers = new Set<string>();
    for (const inc of SEED_DEMO_INCOMING_LETTERS) {
      expect(agendaNumbers.has(inc.agendaNumber)).toBe(false);
      agendaNumbers.add(inc.agendaNumber);
      expect(unitCodes.has(inc.unitCode)).toBe(true);
      expect(employeeEmails.has(inc.registeredByEmail.toLowerCase())).toBe(true);
      expect(inc.recipients.length).toBeGreaterThan(0);
      for (const rec of inc.recipients) {
        expect(employeeEmails.has(rec.email.toLowerCase())).toBe(true);
      }
    }

    for (const out of SEED_DEMO_OUTGOING_LETTERS) {
      expect(unitCodes.has(out.unitCode)).toBe(true);
      expect(employeeEmails.has(out.createdByEmail.toLowerCase())).toBe(true);
      if (out.replyToIncomingAgendaNumber) {
        expect(agendaNumbers.has(out.replyToIncomingAgendaNumber)).toBe(true);
      }
    }
  });

  it('generates valid PDF, DOCX, and XLSX binary buffers with proper magic bytes', () => {
    const meta = {
      title: 'Dokumen Uji Integritas',
      referenceNumber: '001/UNIVBI/TEST/2026',
      unitCode: 'HUMAS',
      date: '2026-12-07',
      summary: 'Pengujian magic bytes berkas seeder.',
    };

    const pdf = generateSeedFileBuffer('pdf', meta);
    expect(pdf.subarray(0, 8).toString('latin1')).toBe('%PDF-1.4');
    expect(pdf.toString('latin1')).toContain('%%EOF');

    const docx = generateSeedFileBuffer('docx', meta);
    expect(docx.subarray(0, 4).toString('hex')).toBe('504b0304');

    const xlsx = generateSeedFileBuffer('xlsx', meta);
    expect(xlsx.subarray(0, 4).toString('hex')).toBe('504b0304');
  });
});
