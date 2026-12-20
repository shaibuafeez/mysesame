'use client';

// Watch the match where you bet on it. When a match has a free broadcast (esports: the channel
// Polymarket settles it from), the scoreboard's Watch button swaps the photo for the stream, in
// place. Under the video one bar keeps the bet in reach: the score, each side's live price (tap
// to open the ticket), full screen and close. A price opens the ticket over the video (on a phone,
// outside full screen, as the usual bottom sheet), so nobody has to leave the match to bet.

import Link from 'next/link';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { isOver, odds } from '@/lib/gd/client';
import { clock, useTz } from '@/lib/gd/time';
import type { Game, Score } from '@/lib/gd/types';
import { Photo, photoFor, shortName, sides } from './parts';
import Ticket, { type Pick } from './Ticket';
import { Roll } from './Roll';

export const PLATFORM = { twitch: 'Twitch', kick: 'Kick', youtube: 'YouTube' } as const;

/** The platform's own embed player, muted so it starts on every browser; the viewer turns it up.
 *  Null while the page's host is not known yet (the server render, and hydration), for Twitch only. */
function embedUrl(g: Game, host: string | null): string | null {
  const st = g.stream!;
  if (st.kind === 'twitch') {
    // Twitch only plays inside pages it is told about: `parent` must be this page's own host.
    if (!host) return null;
    return `https://player.twitch.tv/?channel=${encodeURIComponent(st.channel)}&parent=${encodeURIComponent(host)}&autoplay=true&muted=true`;
  }
  if (st.kind === 'kick') return `https://player.kick.com/${encodeURIComponent(st.channel)}?autoplay=true&muted=true`;
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(st.channel)}?autoplay=1&mute=1&rel=0`;
}

/** This page's host in the browser, null on the server, so rendering never reads `window` there
 *  (a ?watch=1 link renders the player on the server and crashed with "window is not defined"). */
const noSubscribe = () => () => {};
function usePageHost(): string | null {
  return useSyncExternalStore(noSubscribe, () => window.location.hostname, () => null);
}

const I = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };

export function LivePlayer({ g, s, pick, onPick, showTicket, full, setFull, onClose }: {
  g: Game; s: Score | null; pick: Pick | null; onPick: (p: Pick | null) => void; showTicket: boolean;
  full: boolean; setFull: (f: boolean) => void; onClose: () => void;
}) {
  useTz();
  const host = usePageHost();
  const src = embedUrl(g, host);
  const box = useRef<HTMLElement>(null);
  const ss = sides(g);
  // A platform's player cannot tell this page whether its stream is live: an offline channel just
  // shows black, and a live one can take ten seconds or more to start (ads and a pre-roll come
  // first). So until the player has loaded, the game's poster says "Loading the stream", not
  // "unavailable". Only a failed load, or no load at all after 25 seconds, shows "Stream
  // unavailable", with the live score and its updates and the way to the platform. Once loaded,
  // a hint after a while offers the same way out and a manual "Hide video". The prices and the
  // ticket keep working throughout.
  const [loaded, setLoaded] = useState(false);
  const [late, setLate] = useState(false);
  const [gone, setGone] = useState(false);
  const [failed, setFailed] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [hintOff, setHintOff] = useState(false);
  useEffect(() => {
    const a = setTimeout(() => setLate(true), 8000);
    const b = setTimeout(() => setGone(true), 25000);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [g.id]);
  const off = hidden || failed || (gone && !loaded);
  const loading = !off && !loaded;
  const hint = late && loaded && !hintOff && !off;
  // Score changes seen while this page is open: what the fallback shows in place of the stream.
  const [log, setLog] = useState<{ at: number; l: string; r: string; p: string | null }[]>([]);
  const last = useRef('');
  useEffect(() => {
    if (s?.left == null || s.right == null) return;
    const k = `${s.left}-${s.right}`;
    if (k === last.current) return;
    const first = !last.current;
    last.current = k;
    const row = { at: Date.now(), l: s.left, r: s.right, p: s.period };
    // Appends a score the feed just delivered.
    setLog((x) => (first ? [row] : [row, ...x].slice(0, 5)));
  }, [s?.left, s?.right, s?.period]);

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
        {/* The player stays mounted behind the poster, so a slow one still takes over the moment it loads. */}
        {!hidden && !failed && src && (
          <iframe src={src} title={`${g.title}, live on ${PLATFORM[g.stream!.kind]}`} allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowFullScreen
            onLoad={() => setLoaded(true)} onError={() => setFailed(true)} />
        )}
        {(off || loading) && (
          <div className={`gd-live-off${loading ? ' wait' : ''}`}>
            <Photo g={g} p={g.sport === 'Esports' ? null : photoFor(g)} />
            {loading ? (
              <div className="msg" role="status"><span className="gd-live-spin" aria-hidden /><b>Loading the stream</b></div>
            ) : (
              <div className="msg">
                <b>Stream unavailable</b>
                {s?.left != null && (
                  <span className="sc">
                    {shortName(g.left.name)} <em className="d">{s.left}<i>:</i>{s.right}</em> {shortName(g.right.name)}
                    {(s.period || s.elapsed) && <small>{[s.period, s.elapsed].filter(Boolean).join(', ')}</small>}
                  </span>
                )}
                {log.length > 1 && (
                  <ol className="ups" aria-label="Score updates">
                    {log.slice(0, 4).map((x) => <li key={x.at}><span>{clock(x.at)}</span><b className="d">{x.l}:{x.r}</b>{x.p && <small>{x.p}</small>}</li>)}
                  </ol>
                )}
                <a href={g.stream!.url} target="_blank" rel="noreferrer">Open on {PLATFORM[g.stream!.kind]}</a>
              </div>
            )}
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
              <small>{x.draw ? 'Draw' : shortName(x.name)}</small><b className="d"><Roll text={odds(x.m.price.buyYes)} /></b>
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
