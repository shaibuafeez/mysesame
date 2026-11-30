'use client';

// Watch the match where you bet on it. When a match has a free broadcast (esports: the channel
// Polymarket settles it from), the scoreboard's Watch button swaps the photo for the stream, in
// place. Under the video one bar keeps the bet in reach: the score, each side's live price (tap
// to open the ticket), full screen and close. A price opens the ticket over the video (on a phone,
// outside full screen, as the usual bottom sheet), so nobody has to leave the match to bet.

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { cents, isOver } from '@/lib/gd/client';
import type { Game, Score } from '@/lib/gd/types';
import { Photo, photoFor, shortName, sides } from './parts';
import Ticket, { type Pick } from './Ticket';
import { Roll } from './Roll';

export const PLATFORM = { twitch: 'Twitch', kick: 'Kick', youtube: 'YouTube' } as const;

/** The platform's own embed player, muted so it starts on every browser; the viewer turns it up. */
function embedUrl(g: Game): string {
  const st = g.stream!;
  if (st.kind === 'twitch') {
    // Twitch only plays inside pages it is told about: `parent` must be this page's own host.
    return `https://player.twitch.tv/?channel=${encodeURIComponent(st.channel)}&parent=${encodeURIComponent(window.location.hostname)}&autoplay=true&muted=true`;
  }
  if (st.kind === 'kick') return `https://player.kick.com/${encodeURIComponent(st.channel)}?autoplay=true&muted=true`;
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(st.channel)}?autoplay=1&mute=1&rel=0`;
}

const I = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };

export function LivePlayer({ g, s, pick, onPick, showTicket, full, setFull, onClose }: {
  g: Game; s: Score | null; pick: Pick | null; onPick: (p: Pick | null) => void; showTicket: boolean;
  full: boolean; setFull: (f: boolean) => void; onClose: () => void;
}) {
  const box = useRef<HTMLElement>(null);
  const ss = sides(g);
  // A platform's player cannot tell this page whether its stream is live: an offline channel just
  // shows black. If the player has not loaded after eight seconds (blocked, or the platform is
  // down), the game's poster replaces it, with the way to the platform; if it loaded, a hint offers
  // the same way out and a manual "Hide video". Either way the prices and ticket keep working.
  const [loaded, setLoaded] = useState(false);
  const [late, setLate] = useState(false);
  const [failed, setFailed] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [hintOff, setHintOff] = useState(false);
  useEffect(() => { const t = setTimeout(() => setLate(true), 8000); return () => clearTimeout(t); }, [g.id]);
  const poster = hidden || failed || (late && !loaded);
  const hint = late && loaded && !hintOff && !poster;

  // Leaving native full screen (Esc, the system gesture) ends ours too; Esc also ends the
  // in-page version used where a page cannot go full screen (iPhone Safari).
  useEffect(() => {
    if (!full) return;
    const fs = () => { if (!document.fullscreenElement) setFull(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.fullscreenElement) setFull(false); };
    document.addEventListener('fullscreenchange', fs);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('fullscreenchange', fs); document.removeEventListener('keydown', key); };
  }, [full, setFull]);

  const toggleFull = () => {
    if (full) {
      if (document.fullscreenElement) void document.exitFullscreen();
      setFull(false);
      return;
    }
    setFull(true);
    const el = box.current;
    if (el && document.fullscreenEnabled && el.requestFullscreen) el.requestFullscreen().catch(() => { /* stays in-page full */ });
  };
  const close = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    onClose();
  };
  const picked = (id: string) => pick?.kind === 'buy' && pick.m.id === id && pick.isYes;

  return (
    <section ref={box} className={`gd-live${full ? ' full' : ''}`} aria-label={`${g.title}, live on ${PLATFORM[g.stream!.kind]}`}>
      <div className="gd-live-v">
        {/* The player stays mounted behind a timed-out poster, so a slow one still takes over when it loads. */}
        {!hidden && !failed && (
          <iframe src={embedUrl(g)} title={`${g.title}, live on ${PLATFORM[g.stream!.kind]}`} allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowFullScreen
            onLoad={() => setLoaded(true)} onError={() => setFailed(true)} />
        )}
        {poster && (
          <div className="gd-live-off">
            <Photo g={g} p={g.sport === 'Esports' ? null : photoFor(g)} />
            <div className="msg">
              <b>Stream unavailable</b>
              <a href={g.stream!.url} target="_blank" rel="noreferrer">Open on {PLATFORM[g.stream!.kind]}</a>
            </div>
          </div>
        )}
        {hint && (
          <div className="gd-live-hint">
            <span>Not playing?</span>
            <a href={g.stream!.url} target="_blank" rel="noreferrer">Open on {PLATFORM[g.stream!.kind]}</a>
            <button type="button" onClick={() => setHidden(true)}>Hide video</button>
            <button type="button" className="x" aria-label="Dismiss" onClick={() => setHintOff(true)}>×</button>
          </div>
        )}
      </div>
      <div className="gd-live-bar">
        <div className="who">
          {!full && <Link href="/gameday" className="gd-live-btn" aria-label="Back to the board"><svg {...I}><path d="M15 6l-6 6 6 6" /></svg></Link>}
          <span className="sc">
            <span className="st"><span className="gd-dot" />{g.leagueName}</span>
            <b>{shortName(g.left.name)}</b>
            {s?.left != null ? <em className="d">{s.left}<i>:</i>{s.right}</em> : <em className="d v">v</em>}
            <b>{shortName(g.right.name)}</b>
          </span>
        </div>
        <div className="px" role="group" aria-label="Live prices: tap one to bet">
          {ss.map((x) => (
            <button key={x.m.id} type="button" aria-pressed={picked(x.m.id)} disabled={x.m.status !== 'open' || x.m.price.buyYes == null || isOver(s)}
              onClick={() => onPick(picked(x.m.id) ? null : { kind: 'buy', m: x.m, isYes: true })}>
              <small>{x.draw ? 'Draw' : shortName(x.name)}</small><b className="d"><Roll text={cents(x.m.price.buyYes)} /></b>
            </button>
          ))}
        </div>
        <div className="act">
          <button type="button" className="gd-live-btn" onClick={toggleFull} aria-label={full ? 'Leave full screen' : 'Full screen'} title={full ? 'Leave full screen' : 'Full screen'}>
            {full ? <svg {...I}><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /></svg> : <svg {...I}><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>}
          </button>
          <button type="button" className="gd-live-btn" onClick={close} aria-label="Stop watching" title="Stop watching"><svg {...I}><path d="M6 6l12 12M18 6L6 18" /></svg></button>
        </div>
      </div>
      {showTicket && pick && <div className="gd-live-tk"><Ticket pick={pick} g={g} over={isOver(s)} onClose={() => onPick(null)} /></div>}
    </section>
  );
}
