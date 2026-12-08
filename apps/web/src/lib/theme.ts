export type ThemePreference = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'color-scheme';

export function readStoredTheme(): ThemePreference {
  if (typeof window === 'undefined') return 'system';
  try {
    const val = window.localStorage.getItem(STORAGE_KEY);
    if (val === 'light' || val === 'dark') return val;
  } catch {
    // Ignore storage access errors in restricted environments
  }
  return 'system';
}

export function applyThemePreference(pref: ThemePreference): void {
  if (typeof document === 'undefined') return;

  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  const contentValue = pref === 'system' ? 'light dark' : pref;

  if (meta) {
    meta.content = contentValue;
  }

  try {
    if (pref === 'system') {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, pref);
    }
  } catch {
    // Theme still applies to the active document even if persistence is blocked
  }
}

export const THEME_INIT_SCRIPT = `(function(){try{var m=document.querySelector('meta[name="color-scheme"]');if(m){var v=localStorage.getItem('color-scheme');m.content=(v==='light'||v==='dark')?v:'light dark';}}catch(e){}})();`;
