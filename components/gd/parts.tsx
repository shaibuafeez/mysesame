'use client';

// Game day's building blocks: the photograph behind each sport, team logos (the venue's own tiles,
// crests and flags), the market's odds as a bar, and the live tile, later tile and list row.

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ago, isStale, odds, kickoff, periodLabel } from '@/lib/gd/client';
import type { Game, Mkt, Score, Team } from '@/lib/gd/types';
import { chanceOf, isThin } from '@/lib/gd/odds';

// ── photographs (Unsplash licence) ──────────────────────────────────────────────────────────────

const PHOTOS: Record<string, string[]> = {
  Basketball: ['/gameday/ph-basketball.jpg', '/gameday/ph-court.jpg'],
  Soccer: ['/gameday/ph-soccer.jpg', '/gameday/ph-soccer3.jpg', '/gameday/ph-stadium.jpg', '/gameday/ph-soccer4.jpg'],
  Football: ['/gameday/ph-football.jpg'],
  Hockey: ['/gameday/ph-hockey.jpg'],
  Tennis: ['/gameday/ph-tennis2.jpg', '/gameday/ph-tennis.jpg', '/gameday/ph-tennis3.jpg', '/gameday/ph-tennis4.jpg', '/gameday/ph-tennis5.jpg'],
  Baseball: ['/gameday/ph-stadium.jpg'],
  Cricket: ['/gameday/ph-cricket.jpg', '/gameday/ph-cricket2.jpg'],
};
/** Photos bright enough that white glass needs a darker tint to stay readable. */
const LIGHT = new Set(['/gameday/ph-hockey.jpg', '/gameday/ph-tennis3.jpg', '/gameday/ph-tennis5.jpg', '/gameday/ph-cricket.jpg']);

export type Pic = { src: string; light: boolean } | null;

/** An esports match shows a frame of its own broadcast instead of a stock photo: while live,
 *  Twitch's public channel preview (refreshed by Twitch every few minutes) or YouTube's live
 *  thumbnail; YouTube also keeps a broadcast's thumbnail after it ends, so a finished or upcoming
 *  YouTube match keeps its picture. Kick does not let other sites load its frames, so Kick matches
 *  (and Twitch ones once the stream is over) get the game-art cover in Photo below. */
type Picked = Pick<Game, 'sport'> & Partial<Pick<Game, 'live' | 'stream'>>;
function broadcastPic(g: Picked): Pic {
  if (!g.stream) return null;
  if (g.stream.kind === 'youtube') return { src: `https://i.ytimg.com/vi/${g.stream.channel}/${g.live ? 'maxresdefault_live' : 'maxresdefault'}.jpg`, light: false };
  if (g.live && g.stream.kind === 'twitch') return { src: `https://static-cdn.jtvnw.net/previews-ttv/live_user_${g.stream.channel.toLowerCase()}-1280x720.jpg`, light: false };
  return null;
}

/** One photo per game, stable for that game (used where a game stands alone, like its own page). */
export function photoFor(g: Pick<Game, 'id' | 'sport'> & Partial<Pick<Game, 'live' | 'stream'>>, salt = 0): Pic {
  const live = broadcastPic(g);
  if (live) return live;
  const list = PHOTOS[g.sport];
  if (!list) return null;
  let h = salt;
  for (const c of g.id) h = (h * 31 + c.charCodeAt(0)) | 0;
  const src = list[Math.abs(h) % list.length];
  return { src, light: LIGHT.has(src) };
}

/** Hands out a sport's photos in turn, so a screen full of tennis never shows the same court twice
 *  until it has used every one. Make one per render and call it in the order things are drawn. */
export function makePicker() {
  const used = new Map<string, number>();
  return (g: Picked): Pic => {
    const live = broadcastPic(g);
    if (live) return live;
    const list = PHOTOS[g.sport];
    if (!list) return null;
    const n = used.get(g.sport) ?? 0;
    used.set(g.sport, n + 1);
    const src = list[n % list.length];
    return { src, light: LIGHT.has(src) };
  };
}

export function Photo({ g, p, pos, eager }: { g: Game; p: Pic; pos?: string; eager?: boolean }) {
  // An esports match with no frame to show: a dark stage with the game's own mark, not a colour split.
  if (!p && g.sport === 'Esports') {
    return (
      <div className="gd-esc" aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element -- the game's artwork from Polymarket's CDN, blurred into a backdrop. */}
        {g.image && <img className="bg" src={g.image} alt="" loading="lazy" />}
        {/* eslint-disable-next-line @next/next/no-img-element -- the game's artwork from Polymarket's CDN. */}
        {g.image && <img className="mk" src={g.image} alt="" loading="lazy" />}
        <div className="gd-shade" />
      </div>
    );
  }
  if (!p) {
    const a = g.left.color || '#2B2A27', b = g.right.color || '#57534C';
    return <div className="gd-split" style={{ background: `linear-gradient(120deg, ${a} 0%, ${a} 49.8%, ${b} 50.2%, ${b} 100%)` }} />;
  }
  return <><img className="gd-ph" src={p.src} alt="" loading={eager ? 'eager' : 'lazy'} fetchPriority={eager ? 'high' : undefined} style={pos ? { objectPosition: pos } : undefined} /><div className="gd-shade" /></>;
}

/** What a fan calls a side: a tennis player by surname, a club without its "FC". */
export function sideName(t: Team, sport: string): string {
  if (sport === 'Tennis' && !t.name.includes('/') && /\s/.test(t.name)) return t.name.trim().split(/\s+/).pop()!;
  return shortName(t.name);
}

// ── logos ───────────────────────────────────────────────────────────────────────────────────────

/** The venue's stand-in for a player with no country (the UN flag): not a flag worth showing. */
const placeholderFlag = (url: string | null) => !!url && /country-flags\/(un|world|xx|xxx|unk|unknown|none|int)\.\w+$/i.test(url);

export function kindOf(url: string | null): 'tile' | 'crest' | 'flag' | 'mono' {
  if (!url) return 'mono';
  if (/country-flags/i.test(url)) return 'flag';
  if (/Team(\+|%20| )Logos/i.test(url)) return 'tile';
  return 'crest';
}

export function Logo({ t, size = 30, big }: { t: Team; size?: number; big?: boolean }) {
  const [broken, setBroken] = useState(false);
  // Until the picture arrives the badge shows the team's letters, never an empty circle.
  const [shown, setShown] = useState<string | null>(null);
  // A player with no real flag gets no icon at all: no placeholder, no letters.
  if (t.bare || placeholderFlag(t.logo)) return null;
  const k = broken ? 'mono' : kindOf(t.logo);
  const ready = k !== 'mono' && shown === t.logo;
  const w = k === 'flag' ? Math.round(size * 1.45) : size;
  const mono = (t.abbr || t.name.split(/[\s/]+/).map((x) => x[0]).join('')).slice(0, 3).toUpperCase();
  const letters = k === 'mono' || !ready;
  return (
    <span className={`gd-logo ${letters ? 'mono' : k}${big ? ' big' : ''}`} style={{ width: w, height: size, ...(letters ? { background: t.color || undefined, fontSize: Math.max(9, size * .3) } : {}) }} aria-hidden>
      {letters && mono}
      {k !== 'mono' && (
        <img src={t.logo!} alt="" loading={big ? 'eager' : 'lazy'} className={ready ? undefined : 'gd-logo-wait'}
          ref={(el) => { if (el?.complete && el.naturalWidth > 0 && shown !== t.logo) setShown(t.logo); }}
          onLoad={() => setShown(t.logo)} onError={() => setBroken(true)} />
      )}
    </span>
  );
}

// ── odds ────────────────────────────────────────────────────────────────────────────────────────

/** The winner markets as left, draw, right with a percentage each (null when nobody is offering). */
export function sides(g: Game): { m: Mkt; pct: number | null; name: string; draw: boolean }[] {
  // Each side's chance is its mid price, unscaled: the same number its market row and the ticket
  // show, so a game never reads 70% in one place and 71% in another. Mid prices already drop the
  // spread, so the sides add up to about 100%. A book too thin to trust shows no chance.
  const raw = g.winner.map((m) => (isThin(m.price) ? null : chanceOf(m.price)));
  return g.winner.map((m, i) => {
    const p = raw[i];
    const ok = p != null && p > 0.005 && p < 0.995;
    const draw = /^draw$/i.test(m.title);
    return { m, pct: ok ? Math.round(p! * 100) : null, draw, name: draw ? 'Draw' : m.title };
  });
}

/** A side's odds to buy it now, or a dash when the book is too thin to trust. */
export const sideOdds = (s: { m: Mkt; pct: number | null }) => (s.pct == null ? '-' : odds(s.m.price.buyYes ?? s.pct / 100));

const usable = (c: string | null | undefined) => !!c && /^#[0-9a-f]{6}$/i.test(c);

export function Odds({ g, names = true, big, labels = true }: { g: Game; names?: boolean; big?: boolean; labels?: boolean }) {
  const ss = sides(g);
  if (!ss.length) return <span />;
  const total = ss.reduce((a, s) => a + (s.pct ?? 0), 0) || 1;
  const two = ss.length === 2 && usable(g.left.color) && usable(g.right.color) && g.left.color!.toLowerCase() !== g.right.color!.toLowerCase();
  const color = (s: (typeof ss)[number], i: number) => s.draw ? 'var(--ink5)' : two ? (i === 0 ? g.left.color! : g.right.color!) : i === 0 ? 'var(--ink)' : 'var(--ink4)';
  return (
    <div className="gd-odds">
      {/* Odds, the same number the side's button and the ticket show; the bar's widths are the chances. */}
      {labels && <div className="lb">
        {ss.map((s, i) => (
          <span key={s.m.id}>
            {s.draw ? <>Draw <b>{sideOdds(s)}</b></> : i === 0
              ? <><b>{sideOdds(s)}</b>{names ? ` ${s.name}` : ''}</>
              : <>{names ? `${s.name} ` : ''}<b>{sideOdds(s)}</b></>}
          </span>
        ))}
      </div>}
      <div className={`gd-bar${big ? ' lg' : ''}`}>
        {ss.map((s, i) => <span key={s.m.id} style={{ width: `${((s.pct ?? 0) / total) * 100}%`, background: color(s, i) }} />)}
      </div>
    </div>
  );
}

// ── status ──────────────────────────────────────────────────────────────────────────────────────

export function countdown(unix: number | null, now: number): string {
  if (!unix) return '';
  const m = Math.round((unix * 1000 - now) / 60000);
  if (m <= 0) return 'starting';
  if (m < 60) return `in ${m}m`;
  const h = Math.floor(m / 60), r = m % 60;
  return h >= 24 ? '' : `in ${h}h${r ? ` ${r}m` : ''}`;
}

export function statusOf(g: Game, s: Score | undefined, now: number): { live: boolean; text: string; stale: boolean } {
  if (s?.ended) return { live: false, text: 'Final', stale: false };
  if (s && (s.live || g.live)) return { live: true, text: periodLabel(s), stale: isStale(s, now) };
  if (g.live) return { live: true, text: 'Live', stale: false };
  return { live: false, text: kickoff(g.beginAt, now), stale: false };
}

export const leadOf = (s?: Score | null) => {
  if (!s?.left || !s?.right || /\s/.test(s.left)) return [false, false];
  return [Number(s.left) > Number(s.right), Number(s.right) > Number(s.left)];
};

/** The sides of a game as buttons: one tap opens the ticket on that side. */
export function SidePills({ g }: { g: Game }) {
  const ss = sides(g);
  if (!ss.length) return null;
  return (
    <div className="gd-sides">
      {ss.map((s) => s.pct == null
        ? <span key={s.m.id} className="gd-pill glass gd-side off"><span className="n">{shortName(s.name)}</span><b>-</b></span>
        : <Link key={s.m.id} href={`/gameday/${encodeURIComponent(g.id)}?m=${encodeURIComponent(s.m.id)}&side=yes`} className="gd-pill glass gd-side"><span className="n">{shortName(s.name)}</span><b>{odds(s.m.price.buyYes)}</b></Link>)}
    </div>
  );
}

export const shortName = (n: string) => n.replace(/\s+(FC|SC|AFC|EC|CF|CD|AC)$/i, '').replace(/^(FC|AA|CSD|CD|SC)\s+/i, '');

// ── tiles and rows ──────────────────────────────────────────────────────────────────────────────

export function PlayGlyph({ size = 11 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 12 12" fill="currentColor" aria-hidden><path d="M3 1.6v8.8a.6.6 0 00.9.5l7-4.4a.6.6 0 000-1L3.9 1.1a.6.6 0 00-.9.5z" /></svg>;
}

export function LiveTile({ g, s, now, p = photoFor(g) }: { g: Game; s?: Score; now: number; p?: Pic }) {
  const st = statusOf(g, s, now);
  const [l, r] = leadOf(s);
  // A match with a stream opens playing, with its prices under the video.
  return (
    <Link href={`/gameday/${g.id}${g.stream ? '?watch=1' : ''}`} data-vt className={`gd-photo gd-tile gd-lift${p?.light ? ' gd-dk' : ''}`}>
      <Photo g={g} p={p} />
      <div className="gd-top">
        <span className="gd-gchip">{g.leagueName}</span>
        {g.stream && <span className={`gd-gchip watch ${g.stream.kind}`}><PlayGlyph />Watch</span>}
        <span className="gd-gchip r">{st.live && <span className="gd-dot" />}{st.text}</span>
      </div>
      <div className="gd-sheet">
        <div className={`gd-team${r ? ' trail' : ''}`}><Logo t={g.left} size={30} /><b>{sideName(g.left, g.sport)}</b><span className="sc">{s?.left ?? ''}</span></div>
        <div className={`gd-team${l ? ' trail' : ''}`}><Logo t={g.right} size={30} /><b>{sideName(g.right, g.sport)}</b><span className="sc">{s?.right ?? ''}</span></div>
        <Odds g={g} names={false} />
      </div>
    </Link>
  );
}

export function LaterTile({ g, now, p = photoFor(g, 1) }: { g: Game; now: number; p?: Pic }) {
  const cd = countdown(g.beginAt, now);
  return (
    <Link href={`/gameday/${g.id}`} data-vt className={`gd-photo gd-tile later gd-lift${p?.light ? ' gd-dk' : ''}`}>
      <Photo g={g} p={p} />
      {!p && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-around', paddingBottom: 96 }}>
          <Logo t={g.left} size={84} big /><Logo t={g.right} size={84} big />
        </div>
      )}
      <div className="gd-top">
        <span className="gd-gchip">{g.leagueName}</span>
        <span className="gd-gchip r">{kickoff(g.beginAt, now)}{cd && <i>{cd}</i>}</span>
      </div>
      <div className="gd-sheet" style={{ padding: '16px 18px' }}>
        <div className="gd-vrow"><Logo t={g.left} size={34} /><b>{sideName(g.left, g.sport)}</b><span className="v">v</span><b>{sideName(g.right, g.sport)}</b><Logo t={g.right} size={34} /></div>
        <Odds g={g} names={false} />
      </div>
    </Link>
  );
}

/** A row's square picture: the photo or broadcast frame, or for an esports match with neither (a
 *  Kick stream, or a Twitch frame that will not load) the game's own mark on its blurred art. */
function Thumb({ g, p }: { g: Game; p: Pic }) {
  const [broken, setBroken] = useState<string | null>(null);
  const pic = p && p.src !== broken ? p : null;
  // eslint-disable-next-line @next/next/no-img-element -- stock photos and broadcast frames, sized by CSS.
  if (pic) return <img src={pic.src} alt="" loading="lazy" onError={() => setBroken(pic.src)} />;
  return g.sport === 'Esports' ? <Photo g={g} p={null} /> : null;
}

export function Row({ g, s, now, p = photoFor(g, 2) }: { g: Game; s?: Score; now: number; p?: Pic }) {
  const st = statusOf(g, s, now);
  const [l, r] = leadOf(s);
  // A phone has no room for the odds bar, so each side's odds sit at the end of its line.
  const ss = sides(g).filter((x) => !x.draw);
  const lo = ss[0] && s?.ended !== true ? sideOdds(ss[0]) : null, ro = ss[1] && s?.ended !== true ? sideOdds(ss[1]) : null;
  return (
    <Link href={`/gameday/${g.id}`} className="gd-row">
      <span className="gd-thumb"><Thumb g={g} p={p} />{st.live && <b />}</span>
      <span className="meta">
        <span className="k">{g.leagueName}</span>
        <span className="st">{st.live && <span className="gd-dot" />}{st.text}</span>
        {st.stale && s && <span className="st stale">Score {ago(s.updatedAt, now)}</span>}
      </span>
      <span className="teams">
        <span className="k rowk" style={{ display: 'none', fontSize: 9.5 }}>{g.leagueName} · {st.text}</span>
        <span className={r ? 'trail' : ''}><Logo t={g.left} size={24} /><span>{g.left.name}</span>{lo && <em className="ro d">{lo}</em>}</span>
        <span className={l ? 'trail' : ''}><Logo t={g.right} size={24} /><span>{g.right.name}</span>{ro && <em className="ro d">{ro}</em>}</span>
      </span>
      <span className="pts">
        {s?.left != null ? <><span className={r ? 'trail' : ''}>{s.left}</span><span className={l ? 'trail' : ''}>{s.right}</span></> : s?.raw && s.raw.length <= 12 && !/[|]|missing/i.test(s.raw) ? <span className="na">{s.raw}</span> : null}
      </span>
      <Odds g={g} names={false} />
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ stroke: 'var(--ink4)' }} strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
    </Link>
  );
}

export function Star({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" className="gd-gbtn" aria-pressed={on} aria-label={on ? `Stop following ${label}` : `Follow ${label}`}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); onClick(); }}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill={on ? '#FFFFFF' : 'none'} stroke="#FFFFFF" strokeWidth="2" strokeLinejoin="round" aria-hidden>
        <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" />
      </svg>
    </button>
  );
}


// ── people ──────────────────────────────────────────────────────────────────────────────────────


// ── motion ──────────────────────────────────────────────────────────────────────────────────────

/** A number that counts to its new value (from zero on first show) over about 0.7 s. Still for
 *  people who ask for reduced motion. */
export function CountUp({ value, format }: { value: number; format: (n: number) => string }) {
  const [shown, setShown] = useState(0);
  const cur = useRef(0);
  useEffect(() => {
    const still = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const from = cur.current, t0 = performance.now(), dur = still ? 0 : 700;
    let raf = 0;
    const tick = (t: number) => {
      const k = dur ? Math.min(1, (t - t0) / dur) : 1, e = 1 - Math.pow(1 - k, 3);
      cur.current = from + (value - from) * e;
      setShown(cur.current);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{format(shown)}</>;
}
