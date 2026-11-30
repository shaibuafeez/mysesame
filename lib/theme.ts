// Theme: dark (default) + a cream light mode drawn from the brand films
// (#F4EEE3 paper / #141210 ink / #D93E1F vermilion / #2E6B4F matcha).
// Persisted per-browser; first visit with no stored choice follows the OS.
const STORAGE_KEY = 'sesame_theme';
// The app's former key: a choice saved under it moves to STORAGE_KEY once, then it is deleted.
const LEGACY_KEY = 'yosuku_theme';

export type Theme = 'dark' | 'light';

function migrate(): void {
  try {
    const old = localStorage.getItem(LEGACY_KEY);
    if (old == null) return;
    if (localStorage.getItem(STORAGE_KEY) == null && (old === 'light' || old === 'dark')) localStorage.setItem(STORAGE_KEY, old);
    localStorage.removeItem(LEGACY_KEY);
  } catch { /* storage blocked */ }
}

export function getStoredTheme(): Theme | null {
  if (typeof window === 'undefined') return null;
  migrate();
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v === 'light' || v === 'dark' ? v : null;
  } catch {
    return null;
  }
}

function osPrefersLight(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-color-scheme: light)').matches;
}

/** Stored choice wins; else follow the OS; else dark. */
export function resolveTheme(): Theme {
  return getStoredTheme() ?? (osPrefersLight() ? 'light' : 'dark');
}

function apply(theme: Theme): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme);
  }
}

export function setStoredTheme(theme: Theme): void {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch { /* ignore */ }
  apply(theme);
}

export function toggleTheme(current: Theme): Theme {
  const next: Theme = current === 'dark' ? 'light' : 'dark';
  setStoredTheme(next);
  return next;
}

/** Idempotent: set the attribute from the resolved theme, return it. */
export function initTheme(): Theme {
  const theme = resolveTheme();
  apply(theme);
  return theme;
}

// Blocking snippet injected into <head> so the correct theme paints on the
// FIRST frame — no flash of dark before hydration. Kept tiny + dependency-free;
// mirrors resolveTheme() above (stored → OS → dark), after the same one-time key move.
export const THEME_INIT_SCRIPT = `(()=>{try{var o=localStorage.getItem('${LEGACY_KEY}');if(o!==null){if(localStorage.getItem('${STORAGE_KEY}')===null&&(o==='light'||o==='dark'))localStorage.setItem('${STORAGE_KEY}',o);localStorage.removeItem('${LEGACY_KEY}');}var t=localStorage.getItem('${STORAGE_KEY}');if(t!=='light'&&t!=='dark'){t=window.matchMedia&&window.matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';}document.documentElement.setAttribute('data-theme',t);}catch(e){document.documentElement.setAttribute('data-theme','dark');}})();`;
