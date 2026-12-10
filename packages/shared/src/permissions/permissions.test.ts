import { describe, expect, it } from 'vitest';
import {
  ACTIVE_PERMISSION_NAMES,
  ACTIVE_PERMISSION_SET,
  getAllowedDomainsForRoles,
  PERMISSION_GROUP_META,
  PERMISSIONS,
  RESEARCH_PERMIT_VIEW_PERMISSIONS,
} from './index.js';

describe('ROLE_ALLOWED_DOMAINS', () => {
  it('isolates warek_1 strictly to academic, student_affairs, and research_community', () => {
    const domains = getAllowedDomainsForRoles(['warek_1']);
    expect(domains).toEqual(['academic', 'student_affairs', 'research_community']);
    expect(domains).not.toContain('hr_finance');
    expect(domains).not.toContain('governance_cooperation');
    expect(domains).not.toContain('senate_policy');
  });

  it('isolates warek_2 strictly to hr_finance and governance_cooperation', () => {
    const domains = getAllowedDomainsForRoles(['warek_2']);
    expect(domains).toEqual(['hr_finance', 'governance_cooperation']);
    expect(domains).not.toContain('academic');
    expect(domains).not.toContain('student_affairs');
  });

  it('isolates ketua_senat strictly to senate_policy', () => {
    expect(getAllowedDomainsForRoles(['ketua_senat'])).toEqual(['senate_policy']);
  });

  it('excludes ghost permissions and keeps active permissions + Indonesian group metadata consistent', () => {
    expect(ACTIVE_PERMISSION_SET.size).toBe(ACTIVE_PERMISSION_NAMES.length);
    for (const perm of Object.values(PERMISSIONS)) {
      expect(ACTIVE_PERMISSION_SET.has(perm)).toBe(true);
    }
    for (const rpPerm of RESEARCH_PERMIT_VIEW_PERMISSIONS) {
      expect(ACTIVE_PERMISSION_SET.has(rpPerm)).toBe(true);
    }
    for (const name of ACTIVE_PERMISSION_NAMES) {
      expect(name).not.toMatch(/^(replicate|reorder|delete_any|restore_any|force_delete_any):/);
    }
    expect(ACTIVE_PERMISSION_SET.has(PERMISSIONS.WIDGET_UNIT_ACTIVITY)).toBe(true);
    expect(PERMISSION_GROUP_META['research_permit_request']?.label).toBe(
      'Izin Penelitian Mahasiswa',
    );
  });
});
