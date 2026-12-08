import { describe, expect, it } from 'vitest';
import { getAllowedDomainsForRoles } from './index.js';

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
});
