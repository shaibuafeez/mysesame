'use client';

// Pick your teams. Never the first thing a visitor sees: after their first tap, scroll or key, a
// small card offers it, and "Not now" is remembered. Picking opens one dark screen over the board
// with the teams playing this week, grouped by league. Tap a crest to follow it: it lifts, gets a
// ring, and a copy of it arcs into the tray at the bottom. "Show my games" lands on For you, where
// those teams' games now lead. Offered once per device (?welcome=1 opens it at once, for a demo).
// The picks are the same list the For you sheet edits (lib/gd/teams.ts): kept on this device.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Game, Score } from '@/lib/gd/types';
import { teamKey, useTeams } from '@/lib/gd/teams';
import { useLockScroll } from '@/lib/gd/lockScroll';
import { kindOf } from './parts';
import { SesameMark } from './Mark';

const SEEN = 'sesame.welcomed';
const SPORTS = ['Soccer', 'Basketball', 'Football', 'Hockey', 'Tennis', 'MMA', 'Baseball', 'Cricket', 'Esports'];
/** Crests per league on the All view: two rows on a phone, one on a laptop. */
const PER_LEAGUE = 8;
/** Picked crests shown in the tray before it says "+N". */
const STACK = 3;
const HOUR = 3_600_000;

interface Pick {
  key: string; name: string; abbr: string | null; logo: string | null; color: string | null;
  sport: string; league: string; leagueName: string; live: boolean; vol: number;
}
interface League { code: string; name: string; sport: string; teams: Pick[] }

/** Every side of every game that is live or starts within a week, once each. */
function teamsOf(games: Game[], scores: Record<string, Score | undefined>, now: number): Pick[] {
  const m = new Map<string, Pick>();
  for (const g of games) {
    if (scores[g.id]?.ended) continue;
    const at = g.beginAt ? g.beginAt * 1000 : null;
    if (!g.live && (!at || at < now - 4 * HOUR || at - now > 7 * 24 * HOUR)) continue;
    for (const t of [g.left, g.right]) {
      if (t.bare || !t.name?.trim()) continue;
      const key = teamKey(t, g.sport);
      const cur = m.get(key);
      const live = !!g.live || !!cur?.live;
      if (!cur || cur.vol < g.volumeUsd) {
        m.set(key, { key, name: t.name.trim(), abbr: t.abbr, logo: t.logo, color: t.color, sport: g.sport, league: g.league, leagueName: g.leagueName, live, vol: g.volumeUsd });
      } else if (live) cur.live = true;
    }
  }
  return [...m.values()];
}

/** Leagues in the order a fan scans: by sport, pro before college, bigger leagues first. */
function leaguesOf(teams: Pick[]): League[] {
  const m = new Map<string, League>();
  for (const t of teams) {
    const l = m.get(t.league) ?? { code: t.league, name: t.leagueName, sport: t.sport, teams: [] };
    l.teams.push(t);
    m.set(t.league, l);
  }
  const rank = (s: string) => { const i = SPORTS.indexOf(s); return i < 0 ? SPORTS.length - 1 : i; };
  const college = (l: League) => (/college|ncaa/i.test(l.name) ? 1 : 0);
  const out = [...m.values()].sort((a, b) => rank(a.sport) - rank(b.sport) || college(a) - college(b) || b.teams.length - a.teams.length || a.name.localeCompare(b.name));
  for (const l of out) l.teams.sort((a, b) => Number(b.live) - Number(a.live) || b.vol - a.vol || a.name.localeCompare(b.name));
  return out;
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const glowOf = (c: string | null) => (c && /^#[0-9a-f]{6}$/i.test(c) ? `${c}80` : 'rgba(255, 255, 255, .14)');
const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ── pieces ─────────────────────────────────────────────────────────────────────────────────────

const Check = () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
const SearchIcon = () => <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></svg>;

/** A team's badge on a disc: the crest on white, a flag edge to edge, or its letters on its colour. */
function Disc({ t }: { t: Pick }) {
  const [bad, setBad] = useState(false);
  // World's badges are square tiles of the team's colour: they fill the disc instead of sitting on white.
  const k = bad ? 'mono' : /\/\/m\.world\.xyz\//.test(t.logo ?? '') ? 'tile' : kindOf(t.logo);
  const letters = (t.abbr || t.name.split(/[\s/]+/).map((x) => x[0]).join('')).slice(0, 3).toUpperCase();
  return (
    <span className={`disc ${k}`} style={k === 'mono' ? { background: t.color || '#3A3A3C' } : undefined} aria-hidden>
      {k === 'mono'
        ? <b>{letters}</b>
        // eslint-disable-next-line @next/next/no-img-element -- remote team badges from the venue's CDN.
        : <img src={t.logo!} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setBad(true)} />}
    </span>
  );
}

/** A copy of the crest arcs from the grid into its tray slot: X eases straight across while Y first
 *  lifts, then drops, so the path curves the way a tossed thing does. Interrupting is harmless: the
 *  copy is decoration and the pick is already saved. */
function fly(from: HTMLElement, to: HTMLElement, host: HTMLElement, done: () => void) {
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  const outer = document.createElement('div');
  outer.className = 'gd-wel-fly';
  Object.assign(outer.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` });
  const inner = document.createElement('div');
  inner.className = 'in';
  inner.appendChild(from.cloneNode(true));
  outer.appendChild(inner);
  host.appendChild(outer);
  const dx = b.left + b.width / 2 - (a.left + a.width / 2);
  const dy = b.top + b.height / 2 - (a.top + a.height / 2);
  const s = b.width / a.width;
  const D = 640;
  outer.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${dx}px)` }], { duration: D, easing: 'cubic-bezier(.45, 0, .25, 1)', fill: 'forwards' });
  const y = inner.animate([{ transform: 'translateY(0) scale(1)' }, { transform: `translateY(${dy}px) scale(${s})` }], { duration: D, easing: 'cubic-bezier(.45, -.4, .7, 1)', fill: 'forwards' });
  const end = () => { outer.remove(); done(); };
  y.onfinish = end;
  y.oncancel = end;
}

// ── the screen ─────────────────────────────────────────────────────────────────────────────────

function Sheet({ teams, onDone }: { teams: Pick[]; onDone: (landOnTeams: boolean) => void }) {
  const mine = useTeams();
  const [filter, setFilter] = useState('All');
  const [q, setQ] = useState<string | null>(null);
  const [flying, setFlying] = useState<string[]>([]);
  const [glow, setGlow] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  useLockScroll(true, null);

  const root = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const chips = useRef<HTMLDivElement>(null);
  const ind = useRef<HTMLSpanElement>(null);
  const more = useRef<HTMLSpanElement>(null);
  const crests = useRef(new Map<string, HTMLElement>());
  const slots = useRef(new Map<string, HTMLElement>());
  const queued = useRef<string[]>([]);
  const toLeague = useRef<string | null>(null);

  const byKey = useMemo(() => new Map(teams.map((t) => [t.key, t])), [teams]);
  const leagues = useMemo(() => leaguesOf(teams), [teams]);
  const sports = useMemo(() => [...new Set(leagues.map((l) => l.sport))], [leagues]);
  const liveCount = useMemo(() => teams.filter((t) => t.live).length, [teams]);
  // Oldest first, so a new pick always lands at the right-hand end of the stack.
  const picked = useMemo(() => mine.list.filter((k) => byKey.has(k)).reverse().map((k) => byKey.get(k)!), [mine.list, byKey]);
  const searching = q != null;
  const results = useMemo(() => {
    const s = norm(q?.trim() ?? '');
    return s ? teams.filter((t) => norm(`${t.name} ${t.abbr ?? ''} ${t.leagueName}`).includes(s)).slice(0, 48) : null;
  }, [q, teams]);
  const view = filter === 'All' ? leagues : leagues.filter((l) => l.sport === filter);

  const leave = (landOnTeams: boolean) => {
    if (leaving) return;
    setLeaving(true);
    setTimeout(() => onDone(landOnTeams), reduced() ? 120 : 460);
  };

  useEffect(() => {
    root.current?.focus({ preventScroll: true });
    const esc = (e: KeyboardEvent) => { if (e.key !== 'Escape') return; if (q != null) setQ(null); else leave(false); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  });

  // The white pill under the selected sport slides to it, and the row scrolls it into view.
  useLayoutEffect(() => {
    const row = chips.current, pill = ind.current;
    if (!row || !pill) return;
    const place = () => {
      const on = row.querySelector<HTMLElement>('button[aria-pressed="true"]');
      if (!on) return;
      pill.style.setProperty('--x', `${on.offsetLeft}px`);
      pill.style.setProperty('--w', `${on.offsetWidth}px`);
      const l = on.offsetLeft - 24, r = on.offsetLeft + on.offsetWidth + 24 - row.clientWidth;
      if (l < row.scrollLeft) row.scrollTo({ left: l, behavior: 'smooth' });
      else if (r > row.scrollLeft) row.scrollTo({ left: r, behavior: 'smooth' });
    };
    // Fade an edge only while there is more to scroll that way.
    const edges = () => {
      row.style.setProperty('--l', row.scrollLeft > 2 ? '22px' : '0px');
      row.style.setProperty('--r', row.scrollLeft + row.clientWidth < row.scrollWidth - 2 ? '22px' : '0px');
    };
    place(); edges();
    requestAnimationFrame(() => pill.classList.add('ready'));
    window.addEventListener('resize', place);
    row.addEventListener('scroll', edges, { passive: true });
    return () => { window.removeEventListener('resize', place); row.removeEventListener('scroll', edges); };
  }, [filter, searching]);

  // After "See all", open the sport at that league.
  useLayoutEffect(() => {
    const code = toLeague.current;
    if (!code) return;
    toLeague.current = null;
    const el = scroller.current?.querySelector<HTMLElement>(`[data-lg="${CSS.escape(code)}"]`);
    if (el && scroller.current) scroller.current.scrollTop = el.offsetTop - 4;
  }, [filter]);

  // Launch the copies for picks made in the last render, now that their tray slots exist.
  useLayoutEffect(() => {
    if (!queued.current.length) return;
    for (const k of queued.current.splice(0)) {
      const from = crests.current.get(k)?.querySelector<HTMLElement>('.disc');
      const i = picked.findIndex((p) => p.key === k);
      const to = i >= 0 && i < STACK ? slots.current.get(k) : more.current;
      const land = () => setFlying((f) => f.filter((x) => x !== k));
      if (from && to && root.current) fly(from, to, root.current, land);
      else requestAnimationFrame(land);
    }
  });

  const tap = (t: Pick) => {
    const on = mine.set.has(t.key);
    mine.toggle(t.key);
    if (on) { setFlying((f) => f.filter((x) => x !== t.key)); return; }
    navigator.vibrate?.(8);
    setGlow(t.color);
    if (!reduced()) { queued.current.push(t.key); setFlying((f) => [...f, t.key]); }
  };

  const pickSport = (s: string) => {
    setFilter(s);
    scroller.current?.scrollTo({ top: 0 });
  };

  let n = 0; // running index for the entrance stagger
  const crest = (t: Pick) => {
    const on = mine.set.has(t.key);
    const i = n++;
    return (
      <button key={t.key} type="button" className="gd-wel-t" aria-pressed={on} onClick={() => tap(t)} style={{ '--i': i, '--tc': glowOf(t.color) } as React.CSSProperties}
        ref={(el) => { if (el) crests.current.set(t.key, el); else crests.current.delete(t.key); }}>
        <span className="crest">
          <Disc t={t} />
          <span className="ck"><Check /></span>
          {t.live && <span className="lv" aria-label="Playing now" />}
        </span>
        <span className="nm">{t.name}</span>
      </button>
    );
  };

  const shown = picked.slice(0, STACK);
  const has = picked.length > 0;

  return (
    <div ref={root} className={`gd-wel${leaving ? ' out' : ''}`} role="dialog" aria-modal="true" aria-label="Pick your teams" tabIndex={-1} style={{ '--glow': glowOf(glow) } as React.CSSProperties}>
      <div className="gd-wel-body">
        <header className="gd-wel-head">
          <div className="gd-wel-bar">
            <SesameMark size={30} light />
            <button type="button" className="gd-wel-skip" onClick={() => leave(false)}>Skip</button>
          </div>
          <h1 className="d">Pick your teams</h1>
          {liveCount > 0 && <p className="gd-wel-live"><i />{liveCount} playing now</p>}
          <div className="gd-wel-tools">
            {searching ? (
              <div className="gd-wel-q">
                <SearchIcon />
                <input autoFocus type="search" placeholder="Search teams" value={q ?? ''} onChange={(e) => setQ(e.target.value)} aria-label="Search teams" enterKeyHint="search" />
                <button type="button" onClick={() => setQ(null)}>Cancel</button>
              </div>
            ) : (
              <>
                <div ref={chips} className="gd-wel-chips" role="group" aria-label="Sport">
                  <span ref={ind} className="ind" aria-hidden />
                  {['All', ...sports].map((s) => <button key={s} type="button" aria-pressed={filter === s} onClick={() => pickSport(s)}>{s}</button>)}
                </div>
                <button type="button" className="gd-wel-find" aria-label="Search teams" onClick={() => setQ('')}><SearchIcon /></button>
              </>
            )}
          </div>
        </header>

        <div ref={scroller} className="gd-wel-scroll">
          {results ? (
            <div key="q" className="gd-wel-view">
              {results.length ? <div className="gd-wel-grid">{results.map(crest)}</div> : <p className="gd-wel-none">No team by that name plays this week.</p>}
            </div>
          ) : (
            <div key={filter} className="gd-wel-view">
              {view.map((l) => {
                const cap = filter === 'All' && l.teams.length > PER_LEAGUE;
                return (
                  <section key={l.code} className="gd-wel-lg" data-lg={l.code} aria-label={l.name}>
                    <h2>
                      <span>{l.name}</span>
                      {cap && <button type="button" onClick={() => { toLeague.current = l.code; pickSport(l.sport); }}>See all {l.teams.length}</button>}
                    </h2>
                    <div className="gd-wel-grid">{(cap ? l.teams.slice(0, PER_LEAGUE) : l.teams).map(crest)}</div>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className={`gd-wel-tray${has ? ' has' : ''}`}>
        <div className="gd-wel-stack" aria-label={has ? `${picked.length} picked` : undefined}>
          {shown.map((t) => (
            <button key={t.key} type="button" className={`s on${flying.includes(t.key) ? ' wait' : ''}`} aria-label={`Remove ${t.name}`} onClick={() => mine.toggle(t.key)}
              ref={(el) => { if (el) slots.current.set(t.key, el); else slots.current.delete(t.key); }}>
              <Disc t={t} />
            </button>
          ))}
          {Array.from({ length: STACK - shown.length }, (_, i) => <span key={`g${i}`} className="s ghost" aria-hidden />)}
          {picked.length > STACK && <span key={picked.length} ref={more} className="more d">+{picked.length - STACK}</span>}
        </div>
        <button type="button" className={`gd-wel-go${has ? ' on' : ''}`} onClick={() => leave(has)}>
          <span className="a" aria-hidden={!has}>Show my games</span>
          <span className="b" aria-hidden={has}>Skip</span>
        </button>
      </div>
    </div>
  );
}

/** A small card offering the picker: shown after the visitor's first tap, scroll or key, never
 *  over the board on arrival. "Not now" is remembered like a finished pick. */
function Ask({ teams, onPick, onLater }: { teams: Pick[]; onPick: () => void; onLater: () => void }) {
  const faces = useMemo(() => [...teams].sort((a, b) => Number(!!b.logo) - Number(!!a.logo) || b.vol - a.vol).slice(0, 3), [teams]);
  return (
    <div className="gd-wel-ask" role="dialog" aria-label="Pick your teams">
      <span className="faces" aria-hidden>{faces.map((t) => <span key={t.key} className="f"><Disc t={t} /></span>)}</span>
      <span className="t"><b>Pick your teams</b><span>Their games show first.</span></span>
      <button type="button" className="gd-pill ink sm" onClick={onPick}>Pick teams</button>
      <button type="button" className="x" aria-label="Not now" onClick={onLater}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </div>
  );
}

/** Mounted on the board. Decides once whether this visitor is offered the picker. */
export default function Welcome({ games, scores, now, owner }: { games: Game[]; scores: Record<string, Score | undefined>; now: number; owner: string | null }) {
  const [list, setList] = useState<Pick[] | null>(null);
  const [ask, setAsk] = useState(false);
  const [poked, setPoked] = useState(false);
  const decided = useRef(false);
  const teams = useMemo(() => teamsOf(games, scores, now), [games, scores, now]);

  useEffect(() => {
    if (decided.current || teams.length < 4) return;
    const force = new URLSearchParams(window.location.search).get('welcome') === '1';
    if (force) {
      // Asked for by address (?welcome=1): open it now. A timer, so the open is a response to the page, not part of this render.
      decided.current = true;
      const t = setTimeout(() => setList(teams), 0);
      return () => clearTimeout(t);
    }
    let seen = false;
    try { seen = localStorage.getItem(SEEN) === '1' || JSON.parse(localStorage.getItem('sesame.teams') ?? '[]').length > 0; } catch { seen = true; }
    if (seen || owner) { decided.current = true; return; }
    // Wait for the visitor to do something first (a tap, a scroll, a key), then offer it a moment later.
    const first = () => { if (decided.current) return; decided.current = true; off(); setPoked(true); };
    const onScroll = () => { if (window.scrollY > 160) first(); };
    const off = () => { window.removeEventListener('pointerdown', first); window.removeEventListener('keydown', first); window.removeEventListener('scroll', onScroll); };
    window.addEventListener('pointerdown', first, { passive: true });
    window.addEventListener('keydown', first);
    window.addEventListener('scroll', onScroll, { passive: true });
    return off;
  }, [teams, owner]);
  useEffect(() => {
    if (!poked) return;
    const t = setTimeout(() => setAsk(true), 1400);
    return () => clearTimeout(t);
  }, [poked]);

  const later = () => { try { localStorage.setItem(SEEN, '1'); } catch { /* private window */ } setAsk(false); };
  if (ask && !list && !owner) return <Ask teams={teams} onPick={() => { setAsk(false); setList(teams); }} onLater={later} />;
  if (!list) return null;
  return (
    <Sheet teams={list} onDone={(landOnTeams) => {
      try { localStorage.setItem(SEEN, '1'); } catch { /* private window */ }
      setList(null);
      // Land on For you, just under the sticky header.
      if (landOnTeams) setTimeout(() => {
        const el = document.getElementById('fyf-h');
        if (!el) return;
        const head = document.querySelector('.gd-h')?.getBoundingClientRect().bottom ?? 0;
        window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - Math.max(0, head) - 20, behavior: reduced() ? 'auto' : 'smooth' });
      }, 80);
    }} />
  );
}
