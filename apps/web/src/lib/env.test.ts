import { describe, expect, it } from 'vitest';
import { parseClientEnv } from './env';

describe('Client ENV Validation (apps/web/src/lib/env.ts)', () => {
  it('falls back to localhost:4000 when VITE_API_BASE_URL is omitted', () => {
    expect(parseClientEnv({}).VITE_API_BASE_URL).toBe('http://localhost:4000');
    expect(parseClientEnv({ VITE_API_URL: '   ' }).VITE_API_URL).toBe('http://localhost:4000');
  });

  it('supports explicit empty VITE_API_BASE_URL for same-origin Nginx reverse proxy', () => {
    const parsed = parseClientEnv({ VITE_API_BASE_URL: '' });
    expect(parsed.VITE_API_BASE_URL).toBe('');
    expect(parsed.VITE_API_URL).toBe('');
  });

  it('normalizes trailing slashes from valid VITE_API_BASE_URL and legacy VITE_API_URL', () => {
    expect(
      parseClientEnv({ VITE_API_BASE_URL: 'https://dms.univbinainsan.ac.id///' }).VITE_API_BASE_URL,
    ).toBe('https://dms.univbinainsan.ac.id');
    expect(
      parseClientEnv({ VITE_API_URL: 'https://dms.univbinainsan.ac.id///' }).VITE_API_URL,
    ).toBe('https://dms.univbinainsan.ac.id');
  });

  it('rejects malformed VITE_API_BASE_URL values fail-fast', () => {
    expect(() => parseClientEnv({ VITE_API_BASE_URL: 'not-a-valid-url' })).toThrow();
    expect(() => parseClientEnv({ VITE_API_URL: 'not-a-valid-url' })).toThrow();
  });
});
