'use client';

import { useEffect } from 'react';
import { initTheme } from '@/lib/theme';

/**
 * Re-applies the theme after hydration. The blocking script in the layout sets data-theme on
 * <html> for the first paint, but when React recovers from a hydration mismatch it re-creates the
 * root and drops that attribute, so production rendered dark for everyone who chose light.
 * The observer puts it back if anything removes it again.
 */
export default function ThemeSync() {
  useEffect(() => {
    initTheme();
    const el = document.documentElement;
    const obs = new MutationObserver(() => { if (!el.hasAttribute('data-theme')) initTheme(); });
    obs.observe(el, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, []);
  return null;
}
