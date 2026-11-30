'use client';

// Sesame's mark: the arched door of the cave in "open sesame", shut but for one blade of light in
// the crack. The crack sits off-centre, the way a market splits its odds, and the light is the
// live vermilion used everywhere a game is in play. Hovering the brand opens the door a little.
//
// Drawn on a 64-unit grid: the arch spans x 15–49 and y 6–59 (door proportions); the crack runs
// from x 34.8–38.6 at the top to 35.6–41.4 at the floor, so the light widens as it falls.

import { useId } from 'react';

const ARCH = 'M15 59V23A17 17 0 0 1 49 23V59Z';

export function SesameMark({ size = 32, light = false, className = '' }: { size?: number; light?: boolean; className?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    // Cropped to the door (x 14–50, y 5–60) so it sits as close to the word as a letter would.
    <svg className={`gd-sesame${light ? ' light' : ''} ${className}`} width={Math.round((size * 36) / 55)} height={size} viewBox="14 5 36 55" aria-hidden focusable="false">
      <defs><clipPath id={`${id}a`}><path d={ARCH} /></clipPath></defs>
      <g clipPath={`url(#${id}a)`}>
        <path d="M30 0H50V64H30Z" fill="#E8461F" />
        <path className="door" d="M0 0H34.8L35.6 64H0Z" />
        <path className="door leaf" d="M38.6 0H64V64H41.4Z" />
      </g>
    </svg>
  );
}

/** The mark and the name, as the header and footer show them. */
export function SesameLogo({ size = 30, light = false }: { size?: number; light?: boolean }) {
  return (
    <span className="gd-logo-lock">
      <SesameMark size={size} light={light} />
      <span className="gd-word">sesame</span>
    </span>
  );
}
