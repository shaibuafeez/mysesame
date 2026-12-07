'use client';

// A button that opens a short menu of links: More in the header, the tab bar and the category row.

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';

/** A button that opens a short menu of links, from above or below it. Closes on a tap outside,
 *  on Escape, and when the page changes. */
export function More({ items, place = 'down', align = 'end', active, label, children }: { items: { href: string; label: string; icon?: ReactNode }[]; place?: 'up' | 'down'; align?: 'start' | 'end'; active?: boolean; label: string; children: ReactNode }) {
  const path = usePathname();
  // Open for the page it was opened on: moving to another page closes it without an effect.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === path;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpenOn(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpenOn(null); };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div ref={box} className={`gd-more ${place} ${align}${open ? ' open' : ''}`}>
      <button type="button" aria-label={label} aria-haspopup="menu" aria-expanded={open} aria-current={active ? 'page' : undefined} onClick={() => setOpenOn(open ? null : path)}>{children}</button>
      <div className="gd-more-pop" role="menu" aria-label={label}>
        {items.map((it) => (
          <Link key={it.href} href={it.href} role="menuitem" className={path === it.href ? 'on' : undefined} onClick={() => setOpenOn(null)}>{it.icon}<span>{it.label}</span></Link>
        ))}
      </div>
    </div>
  );
}

