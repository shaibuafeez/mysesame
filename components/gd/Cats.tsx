'use client';

// What you can bet on, always in view: one row of categories under the header. Sports is the
// board and Esports its own board (matches come from Jupiter, which lists what World does not; see
// lib/gd/venue.ts). Every other category is a page of questions from World. Neither venue has tech.

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

export const CATS = [
  { key: 'sports', label: 'Sports', href: '/gameday' },
  { key: 'esports', label: 'Esports', href: '/gameday/c/esports' },
  { key: 'politics', label: 'Politics', href: '/gameday/c/politics' },
  { key: 'crypto', label: 'Crypto', href: '/gameday/c/crypto' },
  { key: 'economics', label: 'Economy', href: '/gameday/c/economics' },
  { key: 'culture', label: 'Culture', href: '/gameday/c/culture' },
  { key: 'finance', label: 'Finance', href: '/gameday/c/finance' },
  { key: 'weather', label: 'Weather', href: '/gameday/c/weather' },
] as const;
export type CatKey = (typeof CATS)[number]['key'];
export const catLabel = (k: string) => CATS.find((c) => c.key === k)?.label ?? k;

export function CatIcon({ k, size = 16 }: { k: string; size?: number }) {
  const p = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  switch (k) {
    case 'sports': return <svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 8l3.2 2.3-1.2 3.7h-4l-1.2-3.7z" /><path d="M12 8V3.5M15.2 10.3l4.3-1.4M14 14l2.6 3.6M10 14l-2.6 3.6M8.8 10.3L4.5 8.9" /></svg>;
    case 'esports': return <svg {...p}><path d="M7.5 8h9a4.5 4.5 0 014.4 5.4l-.7 3.3a2 2 0 01-3.5.9L15 15.5H9l-1.7 2.1a2 2 0 01-3.5-.9l-.7-3.3A4.5 4.5 0 017.5 8z" /><path d="M8 10.5v3M6.5 12h3" /></svg>;
    case 'politics': return <svg {...p}><path d="M4 20h16M5 20V10M19 20V10M9 20v-7M15 20v-7M3.5 10L12 4l8.5 6z" /></svg>;
    case 'crypto': return <svg {...p}><circle cx="12" cy="12" r="9" /><path d="M9.5 7.5h4a2.2 2.2 0 010 4.5h-4zM9.5 12h4.6a2.2 2.2 0 010 4.5H9.5zM9.5 7.5v9M11 6v1.5M11 16.5V18M13 6v1.5M13 16.5V18" /></svg>;
    case 'economics': return <svg {...p}><path d="M4 19h16M6 16l4-5 3 3 5-7" /><path d="M15 7h3v3" /></svg>;
    case 'culture': return <svg {...p}><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z" /></svg>;
    case 'tech': return <svg {...p}><rect x="6" y="6" width="12" height="12" rx="2.5" /><path d="M9.5 9.5h5v5h-5zM9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3" /></svg>;
    case 'finance': return <svg {...p}><path d="M3 21h18M5 21V11M10 21V7M15 21v-6M20 21V4" /></svg>;
    case 'weather': return <svg {...p}><path d="M7 18.5a4 4 0 01-.6-8 5.5 5.5 0 0110.6-1.4A4.2 4.2 0 0117.2 18.5z" /></svg>;
    default: return null;
  }
}

export function CatBar() {
  const path = usePathname();
  const active = path === '/gameday' ? 'sports' : path.startsWith('/gameday/c/') ? path.split('/')[3] : null;
  const row = useRef<HTMLDivElement>(null);
  // On a phone the row scrolls sideways: bring the current category into view without moving the page.
  useEffect(() => {
    const el = row.current?.querySelector<HTMLElement>('[aria-current="page"]');
    const box = row.current;
    if (!el || !box || box.scrollWidth <= box.clientWidth) return;
    box.scrollTo({ left: Math.max(0, el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2), behavior: 'smooth' });
  }, [active]);
  return (
    <nav className="gd-cats" aria-label="What you can bet on">
      <div className="gd-cats-in" ref={row}>
        {CATS.map((c) => (
          <Link key={c.key} href={c.href} aria-current={active === c.key ? 'page' : undefined}>
            <CatIcon k={c.key} />{c.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
