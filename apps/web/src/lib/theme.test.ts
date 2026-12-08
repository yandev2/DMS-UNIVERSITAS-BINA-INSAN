import { describe, expect, it } from 'vitest';
import { readStoredTheme, THEME_INIT_SCRIPT } from './theme';

describe('Theme Utilities & Anti-FOUC Script', () => {
  it('returns system preference safely during SSR when window is undefined', () => {
    expect(readStoredTheme()).toBe('system');
  });

  it('keeps THEME_INIT_SCRIPT self-contained and bounded to color-scheme meta tag', () => {
    expect(THEME_INIT_SCRIPT).toContain('meta[name="color-scheme"]');
    expect(THEME_INIT_SCRIPT).toContain('localStorage.getItem');
    expect(THEME_INIT_SCRIPT).not.toContain('eval(');
  });
});
