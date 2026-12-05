'use client';

// Slide to confirm, the website twin of the phone's (mobile/src/slide.tsx). Anything that moves money
// is one slide, not a click, so a stray tap never places a bet. An ink pill with a white knob; the fill
// behind the knob grows in the side's colour as you drag. Past 85% it snaps to the end and confirms;
// let go earlier and it springs back with nothing sent. A plain click nudges the knob to show it
// slides. Keyboard users press Enter or Space. With reduced motion the shine stops.

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

const KNOB = 48;
const PAD = 4;
const SNAP = 0.85;

export function Slide({ label, onConfirm, disabled = false, tone = 'up', a11y }: {
  /** What the track says, e.g. "Slide to bet $10". */
  label: string;
  onConfirm: () => void;
  disabled?: boolean;
  /** The fill: green to back a side or cash out, red to go short. */
  tone?: 'up' | 'dn';
  /** What a screen reader says the slide does, e.g. "Place bet, $10 on Chelsea". */
  a11y?: string;
}) {
  const track = useRef<HTMLDivElement>(null);
  const from = useRef<{ px: number; x: number; moved: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [x, setX] = useState(0);
  const [held, setHeld] = useState(false);
  const [nudge, setNudge] = useState(false);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  useEffect(() => { if (disabled) { setX(0); setHeld(false); } }, [disabled]);

  const run = () => Math.max(1, (track.current?.clientWidth ?? 0) - KNOB - PAD * 2);
  const later = (fn: () => void, ms: number) => { if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(fn, ms); };

  const confirm = () => {
    if (disabled) return;
    setX(run());
    try { navigator.vibrate?.(12); } catch {}
    onConfirm();
    // If the sheet stays open (a refusal, or the price moved), the knob comes back.
    later(() => setX(0), 700);
  };

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (disabled || e.button > 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    from.current = { px: e.clientX, x, moved: false };
    setHeld(true);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const f = from.current;
    if (!f) return;
    const dx = e.clientX - f.px;
    if (Math.abs(dx) > 3) f.moved = true;
    setX(Math.min(run(), Math.max(0, f.x + dx)));
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const f = from.current;
    from.current = null;
    setHeld(false);
    if (!f) return;
    const at = Math.min(run(), Math.max(0, f.x + (e.clientX - f.px)));
    if (at / run() >= SNAP) { confirm(); return; }
    setX(0);
    if (!f.moved) { setNudge(true); later(() => setNudge(false), 650); }
  };
  const cancel = () => { from.current = null; setHeld(false); setX(0); };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); confirm(); }
  };

  const p = x / run();
  return (
    <div ref={track} className={`gd-slide ${tone}${held ? ' held' : ''}${nudge ? ' nudge' : ''}`} role="button" tabIndex={disabled ? -1 : 0}
      aria-label={a11y ?? label} aria-disabled={disabled || undefined} aria-keyshortcuts="Enter"
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onKeyDown={key}>
      <span className="fill" style={{ width: x + KNOB + PAD * 2, opacity: x > 4 ? 1 : 0 }} aria-hidden />
      <span className="t" style={{ opacity: Math.max(0, 1 - p * 1.6) }} aria-hidden>{label}</span>
      <span className="knob" style={{ transform: `translateX(${x}px)` }} aria-hidden>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h13M13 6l6 6-6 6" /></svg>
      </span>
    </div>
  );
}
