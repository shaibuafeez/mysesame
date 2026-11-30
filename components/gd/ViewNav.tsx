'use client';

// Screen-to-screen continuity: tapping a game card morphs it into the game page's scoreboard,
// using the browser's View Transitions (React's <ViewTransition> is still canary-only). Any link
// marked data-vt takes part. The card gets the shared name for this one transition, the game page
// carries it on its scoreboard, and the page tells us when that scoreboard is on screen so the
// browser snapshots the right frame. Reduced motion, a modifier key, or a browser without View
// Transitions all fall back to an ordinary navigation.

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

let pending: (() => void) | null = null;

/** Called by the destination page once its scoreboard has rendered. */
export function finishViewNav() {
  pending?.();
  pending = null;
}

type VTDocument = Document & { startViewTransition?: (cb: () => Promise<void>) => unknown };

export function ViewNavHost() {
  const router = useRouter();
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest<HTMLAnchorElement>('a[data-vt]');
      const href = a?.getAttribute('href');
      const d = document as VTDocument;
      if (!a || !href || !d.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      e.preventDefault();
      a.style.viewTransitionName = 'gd-hero';
      d.startViewTransition(() => new Promise<void>((resolve) => {
        // Never hold the page hostage: if the game page is slow, morph into its loading frame.
        const t = window.setTimeout(() => { pending = null; resolve(); }, 650);
        pending = () => { window.clearTimeout(t); resolve(); };
        router.push(href);
      }));
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [router]);
  return null;
}
