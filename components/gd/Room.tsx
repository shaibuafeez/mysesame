'use client';

// Live, with the game as the room. A feed of live games to swipe through, and for each game one
// screen where everything happening on it is in view: who is live on it, every bet landing (real
// fills from Jupiter's public feed) on a tug-of-war of the sides' chances, how those chances moved
// (Polymarket's price history), and the sides to back. Bets arrive as cards: swipe right for the
// same bet. A goal turns into its moment: who backed it, what your bet is worth now, cash out.

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import { isOpen, isOver, kickoff, money, odds, periodLabel, settledSide, signed, since, useChance, useCrowd, useEventView, useNow, useRecord } from '@/lib/gd/client';
import type { Chance, Game, Mkt, Position, Score, Team, Trade } from '@/lib/gd/types';
import { nameOf, usd0 } from '@/lib/gd/people';
import { useLockScroll } from '@/lib/gd/lockScroll';
import { elapsed, type LiveListed } from '@/lib/live/room';
import { useGD } from './GD';
import Character, { CharacterArt } from './Character';
import { Logo, Photo, photoFor, shortName, sideName, sides } from './parts';
import Ticket, { type Pick as TicketPick, type Tail } from './Ticket';
import { Eye, useLiveList } from './Live';
import { HumanBadge } from './Human';
import { Footer } from './Chrome';

// ── small pieces ────────────────────────────────────────────────────────────────────────────────

/** "League: A vs. B" → "A v B". */
const tidy = (t: string) => t.replace(/^[^:]{2,60}:\s+/, '').replace(/\s+vs\.?\s+/i, ' v ');
const hostsOn = (rooms: LiveListed[] | null, id: string) => (rooms ?? []).filter((r) => r.game?.id === id);
/** Sports where a score is rare enough to be a moment. */
const MOMENTS = /soccer|hockey|football|rugby|handball|lacrosse/i;
const GREEN = '#3CC383';

type Side = { m: Mkt; pct: number | null; draw: boolean; team: Team | null; label: string };
function sidesOf(g: Game): Side[] {
  const ss = sides(g);
  const teams = ss.filter((x) => !x.draw);
  return ss.map((x) => {
    const team = x.draw ? null : x.m.team ?? (teams[0] === x ? g.left : g.right);
    return { m: x.m, pct: x.pct, draw: x.draw, team, label: x.draw ? 'Draw' : team ? sideName(team, g.sport) : shortName(x.name) };
  });
}
const leaderOf = (ss: Side[]) => ss.reduce<Side | null>((a, x) => (x.pct != null && (!a || (a.pct ?? -1) < x.pct) ? x : a), null);
const priceOf = (m: Mkt, isYes: boolean) => (isYes ? m.price.buyYes : m.price.buyNo);
/** A side's odds as the ticket shows them: its buy price, else its last chance. */
const oddsOfSide = (x: Side) => odds(x.m.price.buyYes ?? (x.pct != null ? x.pct / 100 : null));
/** A side's last traded chance from its history, for when its book is too thin to quote. */
function lastOf(c: Chance | null | undefined, id: string): number | null {
  const p = c?.sides.find((x) => x.marketId === id)?.points;
  const v = p?.length ? p[p.length - 1][1] : null;
  return v != null && v > 0.005 && v < 0.995 ? Math.round(v * 100) : null;
}

const X = ({ s = 18 }: { s?: number }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>;
const Back = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 6l-6 6 6 6" /></svg>;
const Chev = ({ up }: { up?: boolean }) => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={up ? 'M6 15l6-6 6 6' : 'M9 6l6 6-6 6'} /></svg>;
const Cam = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="6.5" width="13" height="11" rx="3" /><path d="M16 10.5l5-3v9l-5-3" /></svg>;
const Down = ({ c }: { c: string }) => <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="3.4" strokeLinecap="round" aria-hidden><path d="M12 5v14M6 13l6 6 6-6" /></svg>;
const ShareI = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 4v11M7.5 8.5L12 4l4.5 4.5M5 14v4.5A1.5 1.5 0 006.5 20h11a1.5 1.5 0 001.5-1.5V14" /></svg>;
const List = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" /></svg>;
const Check = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
const People = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="9" cy="8.5" r="3.2" /><path d="M3.5 19.5a5.5 5.5 0 0111 0" /><circle cx="16.5" cy="9.5" r="2.6" /><path d="M16 14.2a4.6 4.6 0 014.8 5.3" /></svg>;

/** The score, big, between the crests. Tennis shows the set being played. */
function Scoreline({ g, s, size, idle = 'Live' }: { g: Game; s: Score | null; size: number; idle?: string }) {
  const sets = !!s?.left && /\s/.test(s.left);
  const l = sets ? s!.left!.trim().split(/\s+/).pop() : s?.left;
  const r = sets ? s!.right?.trim().split(/\s+/).pop() : s?.right;
  const has = l != null && r != null && l !== '' && r !== '';
  return (
    <div className="gd-rm-score" style={{ '--sz': `${size}px` } as CSSProperties}>
      <Logo t={g.left} size={Math.round(size * 1.02)} big />
      <b className={has ? 'n' : 'n pre'} aria-label={has ? `${g.left.name} ${l}, ${g.right.name} ${r}` : undefined}>{has ? <>{l}<i>:</i>{r}</> : idle}</b>
      <Logo t={g.right} size={Math.round(size * 1.02)} big />
    </div>
  );
}

/** Each side's chance as one bar: the leader in green. */
function Split({ ss, labels = true }: { ss: Side[]; labels?: boolean }) {
  const total = ss.reduce((a, x) => a + (x.pct ?? 0), 0) || 1;
  const lead = leaderOf(ss);
  return (
    <div className="gd-rm-split">
      <div className="bar" role="img" aria-label={ss.map((x) => `${x.label} odds ${oddsOfSide(x)}`).join(', ')}>
        {ss.map((x) => <span key={x.m.id} className={x === lead ? 'on' : x.draw ? 'dr' : ''} style={{ width: `${((x.pct ?? 0) / total) * 100}%` }} />)}
      </div>
      {labels && (
        <div className="lb">
          {ss.map((x) => <span key={x.m.id} className={x === lead ? 'on' : ''}>{x.label} <b className="d">{oddsOfSide(x)}</b></span>)}
        </div>
      )}
    </div>
  );
}

/** Buys on this game, newest first, one per bettor and side. */
function buysOf(trades: Trade[] | undefined): Trade[] {
  const seen = new Set<string>();
  return (trades ?? []).filter((t) => t.isBuy && t.amountUsd >= 1 && !seen.has(`${t.owner}:${t.marketId}:${t.isYes}`) && !!seen.add(`${t.owner}:${t.marketId}:${t.isYes}`));
}

// ── the feed ────────────────────────────────────────────────────────────────────────────────────

export function LiveFeed() {
  const { board } = useGD();
  const rooms = useLiveList();
  const { data: crowd } = useCrowd();
  useLockScroll(true, null);
  const box = useRef<HTMLDivElement>(null);
  const games = useMemo(() => {
    const list = (board?.games ?? []).filter((g) => g.live && g.winner.length >= 2 && !isOver(board?.scores[g.id]));
    const n = (id: string) => hostsOn(rooms, id).length;
    // Games in play with a score first; suspended ones after everything that is moving.
    const scored = (id: string) => { const sc = board?.scores[id]; return !sc ? 1 : /^SUS/i.test(sc.period ?? '') || /suspend/i.test(sc.status ?? '') ? 0 : sc.left != null ? 2 : 1; };
    return list.sort((a, b) => n(b.id) - n(a.id) || scored(b.id) - scored(a.id) || b.volumeUsd - a.volumeUsd);
  }, [board, rooms]);
  const bettors = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const t of crowd?.trades ?? []) {
      if (!t.isBuy) continue;
      const a = m.get(t.eventId) ?? [];
      if (!a.includes(t.owner)) a.push(t.owner);
      m.set(t.eventId, a);
    }
    return m;
  }, [crowd]);
  const step = (dir: 1 | -1) => box.current?.scrollBy({ top: dir * box.current.clientHeight, behavior: 'smooth' });
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === 'j') { e.preventDefault(); step(1); }
      if (e.key === 'ArrowUp' || e.key === 'PageUp' || e.key === 'k') { e.preventDefault(); step(-1); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  return (
    <div className="gd-rm gd-rmf" ref={box} aria-label="Live games">
      {!board ? (
        <article className="gd-rmf-card"><div className="gd-rmf-in"><span className="gd-rm-sk" style={{ width: 220, height: 80, margin: 'auto' }} /></div></article>
      ) : !games.length ? (
        <article className="gd-rmf-card empty">
          <div className="gd-rmf-in">
            <div className="gd-rm-top"><span /><Link href="/gameday" className="gd-rm-btn" aria-label="Close"><X /></Link></div>
            <div className="gd-rmf-mid"><b className="t">No games live right now</b><Link href="/gameday" className="gd-rm-cta">See what&rsquo;s on</Link></div>
          </div>
        </article>
      ) : (
        <>
          {!!rooms?.length && <StreamsCard rooms={rooms} next={games[0] ?? null} onNext={() => step(1)} />}
          {games.map((g, i) => (
            <FeedCard key={g.id} g={g} s={board.scores[g.id] ?? null} i={i} n={games.length} hosts={hostsOn(rooms, g.id)} bettors={bettors.get(g.id) ?? []}
              next={games[i + 1] ?? null} onNext={() => step(1)} />
          ))}
          {rooms && !rooms.length && <NobodyCard />}
        </>
      )}
      <Footer over />
    </div>
  );
}

/** People streaming right now, first in the feed: each one a drawn person on sand, tap to watch. */
function StreamsCard({ rooms, next, onNext }: { rooms: LiveListed[]; next: Game | null; onNext: () => void }) {
  const now = useNow(30_000);
  return (
    <article className="gd-rmf-card gd-rmf-streams" aria-label="People live now">
      <div className="gd-rmf-in">
        <div className="gd-rm-top">
          <span className="gd-rm-chip"><i className="live" />{rooms.length} live now</span>
          <span className="gd-rmf-n" />
          <Link href="/gameday/live/go" className="gd-rm-btn" aria-label="Go live"><Cam /></Link>
          <Link href="/gameday" className="gd-rm-btn" aria-label="Close"><X /></Link>
        </div>
        <div className="gd-st-grid">
          {rooms.slice(0, 6).map((r) => (
            <Link key={r.key} href={`/gameday/live/${r.key}`} className="gd-st-card" aria-label={`Watch ${nameOf(r.key)}`}>
              <span className="art"><CharacterArt owner={r.key} width={ST_W} height={ST_H} /></span>
              <span className="top"><i className="pill"><i className="live" />LIVE</i><i className="w"><Eye />{r.watching}</i></span>
              <span className="t">
                <b>{nameOf(r.key)}<HumanBadge owner={r.key} size={12} /></b>
                <small>{tidy(r.game?.title ?? r.title ?? 'Live')}</small>
                {r.bet && <small className="bet">{usd0(r.bet.usd)} on {r.bet.pick}, {odds(r.bet.price)}</small>}
                <small className="ago">{elapsed(now - r.startedAt)}</small>
              </span>
            </Link>
          ))}
        </div>
        <div className="gd-rmf-foot">
          {next && (
            <button type="button" className="gd-rmf-next" onClick={onNext}>
              <span className="i"><Chev up /></span><span className="t"><small>Swipe up for live games</small><b>{tidy(next.title)}</b></span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
const ST_W = 164, ST_H = 218;

/** After the last game when nobody is streaming: the way to be first. */
function NobodyCard() {
  return (
    <article className="gd-rmf-card empty gd-rmf-nobody" aria-label="Nobody is live">
      <div className="gd-rmf-in">
        <div className="gd-rm-top"><span /><span className="gd-rmf-n" /><Link href="/gameday" className="gd-rm-btn" aria-label="Close"><X /></Link></div>
        <div className="gd-rmf-mid">
          <Link href="/gameday/live/go" className="gd-gl-shutter ready" aria-label="Go live"><span className="ring" aria-hidden /><span className="core"><Cam /></span></Link>
          <b className="t">Nobody is live</b>
          <p className="sub">Go live on a game or on Bitcoin. Your bets show on screen as you place them.</p>
          <Link href="/gameday/live/go" className="gd-rm-cta">Go live</Link>
        </div>
      </div>
    </article>
  );
}

function FeedCard({ g, s, i, n, hosts, bettors, next, onNext }: { g: Game; s: Score | null; i: number; n: number; hosts: LiveListed[]; bettors: string[]; next: Game | null; onNext: () => void }) {
  const ss = sidesOf(g);
  const faces = hosts.length ? hosts.map((h) => h.key) : bettors;
  return (
    <article className="gd-rmf-card" aria-label={tidy(g.title)}>
      <div className="gd-rm-bg"><Photo g={g} p={photoFor(g)} /></div>
      <Link href={`/gameday/room/${encodeURIComponent(g.id)}`} className="gd-rmf-hit" aria-label={`Open ${tidy(g.title)}`} />
      <div className="gd-rmf-in">
        <div className="gd-rm-top">
          <span className="gd-rm-chip">{g.leagueName}</span>
          <span className="gd-rm-chip"><i className="live" />{s ? periodLabel(s) : 'Live'}</span>
          <span className="gd-rmf-n"><span className="cnt">{i + 1} of {n} live</span></span>
          <Link href={`/gameday/live/go?game=${encodeURIComponent(g.id)}`} className="gd-rm-btn" aria-label={`Go live on ${tidy(g.title)}`}><Cam /></Link>
          <Link href="/gameday" className="gd-rm-btn" aria-label="Close"><X /></Link>
        </div>
        <div className="gd-rmf-mid">
          <Scoreline g={g} s={s} size={78} />
          <b className="t">{sideName(g.left, g.sport)} v {sideName(g.right, g.sport)}</b>
        </div>
        <div className="gd-rmf-foot">
          <div className="who">
            {faces.length > 0 && <span className={`faces${hosts.length ? ' live' : ''}`}>{faces.slice(0, 3).map((o) => <Character key={o} owner={o} size={32} />)}</span>}
            {faces.length > 0 && <b>{hosts.length ? `${hosts.length} live here` : `${faces.length} betting`}</b>}
            <span className="r">{usd0(g.volumeUsd)} traded</span>
          </div>
          <Split ss={ss} />
          {next && (
            <button type="button" className="gd-rmf-next" onClick={onNext}>
              <span className="i"><Chev up /></span><span className="t"><small>Swipe up</small><b>{tidy(next.title)}</b></span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

// ── the room ────────────────────────────────────────────────────────────────────────────────────

type Moment = { side: 'left' | 'right'; at: number; before: number | null; score: string; minute: string };

/** Watches the score: a goal (in a sport where scoring is rare) becomes a moment, and is kept as a
 *  mark on the chance line. `?moment=left|right` previews one in development. */
function useMoment(g: Game | null, s: Score | null) {
  const prev = useRef<{ l: number; r: number } | null>(null);
  const seen = useRef(new Map<string, number | null>());
  const [m, setM] = useState<Moment | null>(null);
  const [marks, setMarks] = useState<{ at: number; label: string }[]>([]);
  const params = useSearchParams();
  const preview = process.env.NODE_ENV !== 'production' ? params.get('moment') : null;
  const ss = useMemo(() => (g ? sidesOf(g) : []), [g]);
  useEffect(() => {
    if (!g || !s || s.left == null || s.right == null) return;
    const l = Number(s.left), r = Number(s.right);
    if (!Number.isFinite(l) || !Number.isFinite(r)) return;
    const p = prev.current;
    prev.current = { l, r };
    const teams = ss.filter((x) => !x.draw);
    const side: Moment['side'] | null = preview === 'left' || preview === 'right' ? (p ? null : preview) : p && (l > p.l ? 'left' : r > p.r ? 'right' : null);
    if (side && (MOMENTS.test(g.sport) || preview)) {
      const x = side === 'left' ? teams[0] : teams[teams.length - 1];
      const before = preview ? (x?.pct != null ? Math.max(1, x.pct - 17) : null) : x ? seen.current.get(x.m.id) ?? null : null;
      const at = Date.now();
      const mo = { side, at, before, score: `${l}:${r}`, minute: periodLabel(s) };
      setTimeout(() => { setM(mo); setMarks((a) => [...a, { at, label: mo.score }]); }, 0);
    }
  }, [g, s, ss, preview]);
  // Each side's last chance before the next score, for "52% → 69%".
  useEffect(() => { for (const x of ss) seen.current.set(x.m.id, x.pct); }, [ss]);
  return { moment: m, close: () => setM(null), marks };
}

export function GameRoom({ id }: { id: string }) {
  const { board, book, own, owner } = useGD();
  const { data: v } = useEventView(id);
  const g = v?.game ?? board?.games.find((x) => x.id === id) ?? null;
  const s = v?.score ?? board?.scores[id] ?? null;
  const { data: chance } = useChance(id);
  const { data: crowd } = useCrowd(id);
  const rooms = useLiveList();
  const now = useNow(5000);
  const hosts = hostsOn(rooms, id);
  const [pick, setPick] = useState<TicketPick | null>(null);
  const [tail, setTail] = useState<Tail | null>(null);
  const [deck, setDeck] = useState(false);
  const { moment, close: closeMoment, marks } = useMoment(g, s);
  useLockScroll(true, null);

  const over = isOver(s);
  const base = useMemo(() => (g ? sidesOf(g) : []), [g]);
  const ss = useMemo(() => base.map((x) => (x.pct != null ? x : { ...x, pct: lastOf(chance, x.m.id) })), [base, chance]);
  const won = over ? ss.find((x) => settledSide(x.m) === 'yes') ?? null : null;
  const lead = won ?? leaderOf(ss);
  const buys = useMemo(() => buysOf(crowd?.trades), [crowd]);
  const markets = useMemo(() => new Map([...(v?.markets ?? []), ...(g?.winner ?? [])].map((m) => [m.id, m])), [v, g]);
  const mine = useMemo(() => (own ? (book?.positions ?? []).filter((p) => p.eventId === id && isOpen(p)) : []), [own, book, id]);
  const watching = hosts.reduce((a, h) => a + (h.watching || 0), 0);

  const buy = (m: Mkt, isYes: boolean, t: Tail | null = null) => { if (over || m.status !== 'open') return; setPick({ kind: 'buy', m, isYes }); setTail(t); };
  const copy = (t: Trade) => { const m = markets.get(t.marketId); if (m) buy(m, t.isYes, { owner: t.owner, price: t.price ?? priceOf(m, t.isYes) ?? 0 }); };

  if (!g) return <div className="gd-rm"><div className="gd-rm-col"><div className="gd-rm-stage"><span className="gd-rm-sk" style={{ position: 'absolute', inset: 0, borderRadius: 0 }} /></div></div></div>;
  // Opened before kickoff (from a link or a game page): the kickoff time, not "Live".
  const pre = !s && !g.live && g.beginAt != null && g.beginAt * 1000 > now;
  const ko = pre ? kickoff(g.beginAt, now) : '';

  return (
    <div className="gd-rm">
      <div className="gd-rm-back" aria-hidden><Photo g={g} p={photoFor(g)} /></div>
      <div className="gd-rm-col">
        <section className="gd-rm-stage" aria-label={tidy(g.title)}>
          <div className="gd-rm-bg"><Photo g={g} p={photoFor(g)} /></div>
          <div className="gd-rm-top">
            <Link href="/gameday/live" className="gd-rm-btn" aria-label="Back to live games"><Back /></Link>
            <span className="gd-rm-chip">{!over && !pre && <i className="live" />}{s ? periodLabel(s) : pre ? ko : 'Live'}</span>
            <span className="gd-rm-chip dark r">{watching > 0 ? <><People />{watching} watching</> : <>{usd0(g.volumeUsd)} traded</>}</span>
            <Link href={`/gameday/${encodeURIComponent(id)}`} className="gd-rm-btn" aria-label="Every market on this game"><List /></Link>
          </div>
          <div className="gd-rm-head">
            <Scoreline g={g} s={s} size={60} idle={pre ? ko.slice(ko.lastIndexOf(' ') + 1) : undefined} />
            <span className="names">{sideName(g.left, g.sport)} v {sideName(g.right, g.sport)}</span>
          </div>
          <div className="gd-rm-hosts" aria-label="Live on this game">
            {!over && (
              <Link href={`/gameday/live/go?game=${encodeURIComponent(id)}`} className="gd-rm-host go">
                <span className="ring"><span className="in"><Cam /></span></span><span className="nm">Go live</span>
              </Link>
            )}
            {hosts.slice(0, 3).map((h) => (
              <Link key={h.key} href={`/gameday/live/${h.key}`} className="gd-rm-host">
                <span className="ring"><Character owner={h.key} size={58} /><i>LIVE</i><HumanBadge owner={h.key} size={16} /></span><span className="nm">{nameOf(h.key)}</span>
              </Link>
            ))}
            {hosts.length > 3 && <span className="gd-rm-host more"><span className="ring"><span className="in">+{hosts.length - 3}</span></span><span className="nm">more</span></span>}
          </div>
        </section>

        {over ? (
          <section className="gd-rm-final" aria-label="Result">
            <small>Final</small>
            <b>{won ? (won.draw ? 'A draw' : `${won.label} won`) : 'Game over'}</b>
          </section>
        ) : (
          <section className="gd-rm-money" aria-label="Bets landing">
            <Drops buys={buys.slice(0, 3)} ss={ss} />
            <Split ss={ss} />
          </section>
        )}

        <ChanceChart chance={chance ?? null} ss={ss} lead={lead} kickoff={chance?.kickoff ?? null} now={now} marks={marks} over={over} />

        {buys.length > 0 && (
          <button type="button" className="gd-rm-deckbtn" onClick={() => setDeck(true)}>
            <span className="faces">{buys.slice(0, 3).map((t) => <Character key={t.id} owner={t.owner} size={28} />)}</span>
            <span className="t"><b>{buys.length} {buys.length === 1 ? 'bet' : 'bets'} on this game</b><small>Swipe to copy one</small></span>
            <Chev />
          </button>
        )}
        {mine.length > 0 && <Holding mine={mine} onSell={(p) => setPick({ kind: 'sell', p })} />}
      </div>

      <nav className="gd-rm-sides" aria-label={over ? 'More live games' : 'Back a side'}>
        {over ? <div className="in"><Link href="/gameday/live" className="gd-rm-next">Next live game</Link></div> : (
        <div className="in" style={{ gridTemplateColumns: `repeat(${ss.length || 1}, minmax(0, 1fr))` }}>
          {ss.map((x) => {
            const p = x.m.price.buyYes;
            return (
              <button key={x.m.id} type="button" className={x === lead ? 'on' : ''} disabled={over || x.m.status !== 'open' || p == null} onClick={() => buy(x.m, true)}>
                {x.team && <Logo t={x.team} size={28} />}
                <span className="t"><small>{x.label}</small><b>{over ? 'Final' : odds(p)}</b></span>
              </button>
            );
          })}
        </div>
        )}
      </nav>

      {deck && <Deck g={g} s={s} buys={buys} markets={markets} now={now} onCopy={copy} onClose={() => setDeck(false)} />}
      {moment && <MomentView m={moment} g={g} ss={ss} buys={buys} mine={mine} me={own ? owner : null} onClose={closeMoment}
        onSell={(p) => { closeMoment(); setPick({ kind: 'sell', p }); }} onBuy={(m) => { closeMoment(); buy(m, true); }} />}
      {pick && (
        <div className="gd-rm-sheetwrap">
          <button type="button" className="scrim" aria-label="Close" onClick={() => { setPick(null); setTail(null); }} />
          <div className="gd-rm-sheet"><Ticket pick={pick} g={g} tail={tail} over={over} onClose={() => { setPick(null); setTail(null); }} /></div>
        </div>
      )}
      <Footer over />
    </div>
  );
}

/** The latest bets, dropping onto the side they backed. */
function Drops({ buys, ss }: { buys: Trade[]; ss: Side[] }) {
  const total = ss.reduce((a, x) => a + (x.pct ?? 0), 0) || 1;
  const centres = new Map<string, number>();
  let acc = 0;
  for (const x of ss) { const w = ((x.pct ?? 0) / total) * 100; centres.set(x.m.id, acc + w / 2); acc += w; }
  const lead = leaderOf(ss);
  if (!buys.length) return <div className="gd-rm-drops none"><span>Bets land here as they happen</span></div>;
  return (
    <div className="gd-rm-drops" aria-live="polite">
      {buys.map((t, i) => {
        const c = centres.get(t.marketId);
        const backs = c != null && t.isYes ? c : c != null ? 100 - c : 50;
        const left = Math.min(84, Math.max(16, backs + (i === 1 ? -14 : i === 2 ? 12 : 0)));
        const colour = lead && lead.m.id === t.marketId && t.isYes ? GREEN : '#AEAEB2';
        return (
          <span key={t.id} className="gd-rm-drop" style={{ left: `${left}%`, top: i === 0 ? 0 : 30, opacity: 1 - i * 0.18 }}>
            <Character owner={t.owner} size={20} />+{usd0(t.amountUsd)}<Down c={colour} />
          </span>
        );
      })}
    </div>
  );
}

/** Moves of 12 points or more inside a quarter of an hour, at most one per 20 minutes. */
function swingsOf(pts: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  let i = 0;
  for (let j = 1; j < pts.length; j++) {
    while (pts[j][0] - pts[i][0] > 15 * 60_000) i++;
    let best = 0;
    for (let q = i; q < j; q++) best = Math.max(best, Math.abs(pts[j][1] - pts[q][1]));
    if (best >= 0.12 && (!out.length || pts[j][0] - out[out.length - 1][0] > 20 * 60_000)) out.push(pts[j]);
  }
  return out.slice(-5);
}
const hhmm = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** The leader's chance through the game, big moves and goals marked. */
function ChanceChart({ chance, ss, lead: given, kickoff, now, marks, over }: { chance: Chance | null; ss: Side[]; lead: Side | null; kickoff: number | null; now: number; marks: { at: number; label: string }[]; over: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // The leader's line; with no leader (or no history for it), the side whose history ends highest.
  const lead = useMemo(() => {
    const has = (x: Side | null) => !!x && (chance?.sides.find((c) => c.marketId === x.m.id)?.points.length ?? 0) > 2;
    if (has(given)) return given;
    const last = (x: Side) => { const p = chance?.sides.find((c) => c.marketId === x.m.id)?.points; return p?.length ? p[p.length - 1][1] : -1; };
    return ss.filter(has).sort((a, b) => last(b) - last(a))[0] ?? given;
  }, [chance, ss, given]);
  const series = useMemo(() => {
    const pts = (chance?.sides.find((x) => x.marketId === lead?.m.id)?.points ?? []).filter((p) => p[1] > 0 && p[1] < 1);
    if (!over && pts.length && lead?.pct != null && now > pts[pts.length - 1][0]) pts.push([now, lead.pct / 100]);
    return pts;
  }, [chance, lead, now, over]);
  const name = lead ? (lead.draw ? 'A draw' : `${lead.label}`) : '';
  const shown = lead?.pct ?? (series.length ? Math.round(series[series.length - 1][1] * 100) : null);
  const H = 150, top = 12, bot = 10;
  if (!chance) return <section className="gd-rm-chart" ref={box}><span className="gd-rm-sk" style={{ height: H + 30 }} /></section>;
  if (series.length < 3 || !lead) return <section className="gd-rm-chart empty" ref={box}><p>The chance line appears once this game has trading history.</p></section>;
  const t0 = series[0][0], t1 = series[series.length - 1][0];
  const ps = series.map((p) => p[1]);
  let lo = Math.min(...ps), hi = Math.max(...ps);
  const pad = Math.max(0.04, (0.24 - (hi - lo)) / 2);
  lo = Math.max(0, lo - pad); hi = Math.min(1, hi + pad);
  const W = Math.max(0, w);
  const xs = (t: number) => 3 + ((t - t0) / Math.max(1, t1 - t0)) * (W - 12);
  const ys = (p: number) => top + (1 - (p - lo) / Math.max(0.01, hi - lo)) * (H - top - bot);
  const d = series.map(([t, p], i) => `${i ? 'L' : 'M'}${xs(t).toFixed(1)} ${ys(p).toFixed(1)}`).join('');
  const area = `${d}L${xs(t1).toFixed(1)} ${H}L${xs(t0).toFixed(1)} ${H}Z`;
  const near = (at: number) => series.reduce((a, p) => (Math.abs(p[0] - at) < Math.abs(a[0] - at) ? p : a), series[0]);
  const dots = [...swingsOf(series).map((p) => ({ p, label: '' })), ...marks.filter((m) => m.at >= t0).map((m) => ({ p: near(m.at), label: m.label }))];
  const ko = kickoff && kickoff > t0 && kickoff < t1 ? xs(kickoff) : null;
  return (
    <section className="gd-rm-chart" ref={box} aria-label={`${name}'s chance through the game`}>
      <div className="hd"><span>{over ? 'How it swung' : lead.draw ? 'Odds of a draw' : `${name} to win, odds`}</span>{!over && shown != null && <b>{lead.m.price.buyYes != null ? odds(lead.m.price.buyYes) : odds(shown / 100)}</b>}</div>
      {W > 0 && (
        <svg width={W} height={H} aria-hidden>
          <defs><linearGradient id="gd-rm-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={GREEN} stopOpacity=".3" /><stop offset="1" stopColor={GREEN} stopOpacity="0" /></linearGradient></defs>
          {ko != null && <line x1={ko} x2={ko} y1={4} y2={H} stroke="#FFFFFF" strokeOpacity=".14" strokeDasharray="2 4" />}
          <path d={area} fill="url(#gd-rm-g)" />
          <path d={d} fill="none" stroke={GREEN} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
          {dots.map(({ p, label }, i) => (
            <g key={i}>
              <line x1={xs(p[0])} x2={xs(p[0])} y1={4} y2={H} stroke="#FFFFFF" strokeOpacity=".16" strokeDasharray="2 4" />
              <circle cx={xs(p[0])} cy={ys(p[1])} r="8" fill="#000" stroke="#FFFFFF" strokeWidth="1.6" />
              <circle cx={xs(p[0])} cy={ys(p[1])} r="2.8" fill="#FFFFFF" />
              {label && <text x={xs(p[0])} y={ys(p[1]) - 14} textAnchor="middle" fill="#FFFFFF" fontSize="12" fontWeight="700">{label}</text>}
            </g>
          ))}
          <circle cx={xs(t1)} cy={ys(series[series.length - 1][1])} r="5" fill={GREEN} stroke="#000" strokeWidth="2" />
        </svg>
      )}
      <div className="ax"><span>{ko != null ? `Kickoff ${hhmm(kickoff!)}` : hhmm(t0)}</span><span>{over ? hhmm(t1) : 'Now'}</span></div>
    </section>
  );
}

/** Your open bets on this game, with what they are worth now. */
function Holding({ mine, onSell }: { mine: Position[]; onSell: (p: Position) => void }) {
  const value = mine.reduce((a, p) => a + (p.valueUsd ?? p.costUsd), 0), cost = mine.reduce((a, p) => a + p.costUsd, 0);
  const top = [...mine].sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0))[0];
  return (
    <section className="gd-rm-mine" aria-label="Your bets on this game">
      <span className="t"><small>Your {money(cost)} is worth</small><b>{money(value)} <em className={value >= cost ? 'up' : 'dn'}>{signed(value - cost)}</em></b></span>
      <button type="button" onClick={() => onSell(top)}>Cash out</button>
    </section>
  );
}

// ── swipe to copy ───────────────────────────────────────────────────────────────────────────────

function Deck({ g, s, buys, markets, now, onCopy, onClose }: { g: Game; s: Score | null; buys: Trade[]; markets: Map<string, Mkt>; now: number; onCopy: (t: Trade) => void; onClose: () => void }) {
  const cards = useMemo(() => buys.filter((t) => markets.get(t.marketId)?.status === 'open'), [buys, markets]);
  const [i, setI] = useState(0);
  const [dx, setDx] = useState(0);
  const [fly, setFly] = useState(false);
  const [drag, setDrag] = useState(false);
  const from = useRef<number | null>(null);
  const top = cards[i];
  const go = (dir: 1 | -1) => {
    if (!top || fly) return;
    setFly(true); setDx(dir * 640);
    setTimeout(() => { if (dir > 0) onCopy(top); setI((n) => n + 1); setDx(0); setFly(false); }, 220);
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  });
  const down = (e: RPointerEvent<HTMLElement>) => { if (fly) return; from.current = e.clientX; setDrag(true); e.currentTarget.setPointerCapture(e.pointerId); };
  const move = (e: RPointerEvent<HTMLElement>) => { if (from.current != null) setDx(e.clientX - from.current); };
  const up = () => { if (from.current == null) return; from.current = null; setDrag(false); if (dx > 110) go(1); else if (dx < -110) go(-1); else setDx(0); };
  return (
    <div className="gd-rm-deck" role="dialog" aria-modal="true" aria-label="Bets on this game">
      <div className="gd-rm-blur" aria-hidden><Photo g={g} p={photoFor(g)} /></div>
      <div className="gd-rm-top">
        <button type="button" className="gd-rm-btn" aria-label="Close" onClick={onClose}><X /></button>
        <span className="gd-rm-mini"><Logo t={g.left} size={20} />{s?.left != null && !/\s/.test(s.left) ? `${s.left} : ${s.right}` : 'v'}<Logo t={g.right} size={20} />{s && <em>{periodLabel(s)}</em>}</span>
        <span className="gd-rmf-n">{Math.min(i + 1, cards.length)} of {cards.length}</span>
      </div>
      <div className="gd-rm-stack">
        {top ? cards.slice(i, i + 3).reverse().map((t, k, a) => {
          const depth = a.length - 1 - k;
          const isTop = depth === 0;
          const style: CSSProperties = isTop
            ? { transform: `translateX(${dx}px) rotate(${dx / 18}deg)`, transition: drag ? 'none' : 'transform 220ms var(--ease-out, ease-out)' }
            : { transform: `translateY(${depth * 14}px) scale(${1 - depth * 0.05})`, opacity: 1 - depth * 0.3 };
          return (
            <article key={t.id} className={`gd-rm-card${isTop ? ' top' : ''}`} style={style}
              onPointerDown={isTop ? down : undefined} onPointerMove={isTop ? move : undefined} onPointerUp={isTop ? up : undefined} onPointerCancel={isTop ? up : undefined}>
              {isTop && <span className="stamp yes" style={{ opacity: Math.max(0, Math.min(1, dx / 100)) }}>SAME BET</span>}
              {isTop && <span className="stamp no" style={{ opacity: Math.max(0, Math.min(1, -dx / 100)) }}>SKIP</span>}
              <BetFace t={t} m={markets.get(t.marketId) ?? null} g={g} now={now} full={isTop} />
            </article>
          );
        }) : (
          <div className="gd-rm-done"><b>That&rsquo;s every bet so far</b><span>New ones land here as they happen.</span><button type="button" className="gd-rm-cta" onClick={onClose}>Back to the game</button></div>
        )}
      </div>
      {top && (
        <div className="gd-rm-deckctl">
          <button type="button" className="skip" aria-label="Skip" onClick={() => go(-1)}><X s={22} /></button>
          <button type="button" className="copy" onClick={() => go(1)}><Check />Same bet</button>
        </div>
      )}
      {top && <p className="gd-rm-hint">Swipe right to copy, left to skip</p>}
    </div>
  );
}

function BetFace({ t, m, g, now, full }: { t: Trade; m: Mkt | null; g: Game; now: number; full: boolean }) {
  const { data: rec } = useRecord(full ? t.owner : null);
  const p = rec?.profile;
  const decided = p ? p.correct + p.wrong : 0;
  const winner = !!m && g.winner.some((x) => x.id === m.id);
  const team = m?.team ?? null;
  const nowPx = m ? priceOf(m, t.isYes) : null;
  const pick = shortName(t.pick);
  return (
    <>
      <Character owner={t.owner} size={96} ring />
      <span className="who"><b>{nameOf(t.owner)}<HumanBadge owner={t.owner} /></b>{decided >= 3 && <small>Right on {p!.correct} of {decided} bets</small>}</span>
      <span className="pick">{team && <Logo t={team} size={36} />}<b>{winner && !/^draw$/i.test(pick) && t.isYes ? `${pick} to win` : pick}</b></span>
      {!winner && m && <span className="mk">{m.title}</span>}
      <span className="px">{usd0(t.amountUsd)} at <b>{odds(t.price)}</b> · {since(t.at, now)} ago</span>
      {nowPx != null && t.price != null && <span className={`now${nowPx > t.price + 0.004 ? ' up' : nowPx < t.price - 0.004 ? ' dn' : ''}`}>Now {odds(nowPx)}</span>}
    </>
  );
}

// ── the moment ──────────────────────────────────────────────────────────────────────────────────

function MomentView({ m, g, ss, buys, mine, me, onClose, onSell, onBuy }: { m: Moment; g: Game; ss: Side[]; buys: Trade[]; mine: Position[]; me: string | null; onClose: () => void; onSell: (p: Position) => void; onBuy: (m: Mkt) => void }) {
  const teams = ss.filter((x) => !x.draw);
  const x = m.side === 'left' ? teams[0] : teams[teams.length - 1];
  const team = m.side === 'left' ? g.left : g.right;
  const name = sideName(team, g.sport);
  const backers = [...new Set(buys.filter((t) => x && t.marketId === x.m.id && t.isYes && t.owner !== me).map((t) => t.owner))];
  const you = mine.some((p) => x && p.marketId === x.m.id && p.isYes);
  const value = mine.reduce((a, p) => a + (p.valueUsd ?? p.costUsd), 0), cost = mine.reduce((a, p) => a + p.costUsd, 0);
  const topPos = [...mine].sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0))[0];
  const [shared, setShared] = useState(false);
  const word = /soccer|hockey|handball|lacrosse/i.test(g.sport) ? 'GOAL' : 'SCORE';
  const share = async () => {
    const url = `${window.location.origin}/gameday/room/${encodeURIComponent(g.id)}`;
    const text = `${name} scored. ${sideName(g.left, g.sport)} ${m.score} ${sideName(g.right, g.sport)}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Sesame', text, url });
      else { await navigator.clipboard.writeText(`${text} ${url}`); setShared(true); }
    } catch { /* closed the share sheet */ }
  };
  const n = backers.length;
  const more = (k: number) => (k > 0 ? ` and ${k} ${k === 1 ? 'other' : 'others'}` : '');
  const line = you ? `You${more(n)} backed ${name}` : n ? `${nameOf(backers[0])}${more(n - 1)} backed ${name}` : null;
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [onClose]);
  return (
    <div className="gd-rm-mo" role="dialog" aria-modal="true" aria-label={`${word}, ${name}`}>
      <div className="gd-rm-bg"><Photo g={g} p={photoFor(g)} /></div>
      <div className="gd-rm-moglow" aria-hidden />
      <div className="gd-rm-top"><span /><button type="button" className="gd-rm-btn" aria-label="Close" onClick={onClose}><X /></button></div>
      <div className="gd-rm-mohead">
        <span className="gd-rm-chip dark"><Logo t={team} size={20} />{name} · {m.minute}</span>
        <b className="word">{word}</b>
        <Scoreline g={g} s={{ left: m.score.split(':')[0], right: m.score.split(':')[1] } as Score} size={40} />
        {x && x.pct != null && (
          <span className="swing">{m.before != null && <><span className="was">{odds(m.before / 100)}</span><svg width="34" height="14" viewBox="0 0 34 14" aria-hidden><path d="M2 12 C 12 12, 14 2, 32 2" fill="none" stroke={GREEN} strokeWidth="2.6" strokeLinecap="round" /><path d="M27 0l6 2-5 4" fill="none" stroke={GREEN} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg></>}<span className="is">{oddsOfSide(x)}</span><small>{name} to win, odds</small></span>
        )}
      </div>
      <section className="gd-rm-mocard">
        {line && <div className="who"><span className="faces">{backers.slice(0, 3).map((o) => <Character key={o} owner={o} size={30} />)}</span><span>{line}</span></div>}
        {mine.length > 0 ? (
          <>
            <div className="val"><span>Your {money(cost)} is worth</span><span className="n"><b>{money(value)}</b><em className={value >= cost ? 'up' : 'dn'}>{signed(value - cost)}</em></span></div>
            <div className="ctl"><button type="button" className="pri" onClick={() => onSell(topPos)}>Cash out {money(value)}</button><button type="button" onClick={() => void share()}><ShareI />{shared ? 'Copied' : 'Share'}</button></div>
          </>
        ) : (
          <div className="ctl">
            {x && x.m.price.buyYes != null && x.m.status === 'open' ? <button type="button" className="pri" onClick={() => onBuy(x.m)}><span className="nm">Back {name}</span><b>{odds(x.m.price.buyYes)}</b></button> : <span />}
            <button type="button" onClick={() => void share()}><ShareI />{shared ? 'Copied' : 'Share'}</button>
          </div>
        )}
      </section>
    </div>
  );
}
