'use client';

// Light or dark. Uses the site's one theme system (lib/theme.ts): a stored choice wins, otherwise
// the device's setting. The root layout applies it to <html data-theme> before the first paint,
// so a dark page never flashes white, and this switch stores a new choice.

import { useSyncExternalStore } from 'react';
import { setStoredTheme } from '@/lib/theme';

const EVT = 'sesame-theme';
type Theme = 'light' | 'dark';

function current(): Theme {
  const t = document.documentElement.dataset.theme;
  if (t === 'light' || t === 'dark') return t;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
function subscribe(cb: () => void) {
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  mq.addEventListener('change', cb);
  window.addEventListener(EVT, cb);
  return () => { mq.removeEventListener('change', cb); window.removeEventListener(EVT, cb); };
}

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, current, () => 'light' as Theme);
  const next: Theme = theme === 'dark' ? 'light' : 'dark';
  const set = () => {
    setStoredTheme(next);
    window.dispatchEvent(new Event(EVT));
  };
  return (
    <button type="button" className="gd-pill glass xs gd-theme" onClick={set} aria-label={`Switch to ${next} mode`} title={`Switch to ${next} mode`}>
      {theme === 'dark' ? (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
          <circle cx="12" cy="12" r="4.2" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
        </svg>
      ) : (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z" />
        </svg>
      )}
    </button>
  );
}
