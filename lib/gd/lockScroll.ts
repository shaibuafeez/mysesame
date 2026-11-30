'use client';

import { useEffect } from 'react';

/** While `on`, the page behind a sheet stays still: scrolling a sheet must never scroll the board
 *  under it. The page scrolls on <html> (globals.css clips overflow-x there), so locking <body>
 *  alone does nothing: both are locked. `query`: only on screens that match (null: always). */
export function useLockScroll(on: boolean, query: string | null = '(max-width: 760px)') {
  useEffect(() => {
    if (!on || (query && !window.matchMedia(query).matches)) return;
    const html = document.documentElement, body = document.body;
    const prev = [html.style.overflow, body.style.overflow];
    html.style.overflow = 'hidden'; body.style.overflow = 'hidden';
    return () => { html.style.overflow = prev[0]; body.style.overflow = prev[1]; };
  }, [on, query]);
}
