'use client';

// The board as the app film shows it, on a phone: "Your night" (what your open bets are worth now, and
// how that moved tonight, drawn from the venue's own price history), and each live game as one quiet card
// with your bet and its cash out on it. Practice bets stand in for real ones while demo mode is on, and
// are labelled as such. Goals are marked only when the score feed showed this device the score change.

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { cashOutUsd, money, odds, positionState, sideLabel, signed } from '@/lib/gd/client';
import { cashOutDemo, demoSellPrice, useDemo } from '@/lib/gd/demo';
import type { Chance, Game, Position, Score } from '@/lib/gd/types';
import { leadOf, Logo, Photo, type Pic, sideName, sides, statusOf } from './parts';
import { useGD } from './GD';

/** One open bet, real or practice, in the shape the board draws. */
export interface NightBet {
  key: string; eventId: string; marketId: string; isYes: boolean; label: string;
  cost: number; value: number; contracts: number; at: number; practice: boolean;
  /** Where its cash out goes: a real position's sell page, or a practice bet's id. */
  sell: { href: string } | { demoId: string } | null;
}

/** The open bets the board shows: practice ones while demo mode is on, else the wallet's own. */
export function useNightBets(positions: Position[], games: Game[]): NightBet[] {
  const demo = useDemo();
  return useMemo(() => {
    if (demo.on) {
      const byMarket = new Map(games.flatMap((g) => g.winner.map((m) => [m.id, m] as const)));
      return demo.bets.filter((b) => b.status === 'open' && b.kind !== 'market').map((b) => {
        const m = byMarket.get(b.marketId);
        const px = m ? demoSellPrice(m, b.isYes) : null;
        return {
          key: b.id, eventId: b.eventId, marketId: b.marketId, isYes: b.isYes, label: b.label, cost: b.amount,
          value: px != null ? b.shares * px : b.amount, contracts: b.shares, at: b.at, practice: true,
          sell: px != null ? { demoId: b.id } : null,
        };
      });
    }
    return positions.filter((p) => p.eventId && positionState(p).tone === 'live').map((p) => ({
      key: p.pubkey, eventId: p.eventId!, marketId: p.marketId, isYes: p.isYes, label: sideLabel(p), cost: p.costUsd,
      value: p.valueUsd ?? p.costUsd, contracts: p.contracts, at: p.openedAt * (p.openedAt < 1e12 ? 1000 : 1), practice: false,
      sell: cashOutUsd(p) != null ? { href: `/gameday/${encodeURIComponent(p.eventId!)}?sell=${p.pubkey}` } : null,
    }));
  }, [demo, positions, games]);
}

// ── goals, as this device saw them ────────────────────────────────────────────────────────────────
type Mark = { t: number; side: 'left' | 'right' };
type Seen = Record<string, { l: number; r: number; at: number; marks: Mark[] }>;
const GOALS = 'sesame.goals.v1';

/** Watches the live scores of the games you hold and keeps the moments a side scored. */
export function useGoalMarks(scores: Record<string, Score>, ids: string[]): Seen {
  const [seen, setSeen] = useState<Seen>({});
  useEffect(() => { try { setSeen(JSON.parse(localStorage.getItem(GOALS) ?? '{}')); } catch { /* private window */ } }, []);
  const key = ids.map((id) => `${id}:${scores[id]?.left}-${scores[id]?.right}`).join('|');
  useEffect(() => {
    setSeen((prev) => {
      const next: Seen = {};
      const day = Date.now() - 24 * 3600_000;
      for (const [id, v] of Object.entries(prev)) if (v.at > day) next[id] = v;
      let changed = Object.keys(next).length !== Object.keys(prev).length;
      for (const id of ids) {
        const s = scores[id];
        const l = Number(s?.left), r = Number(s?.right);
        if (!s || !Number.isFinite(l) || !Number.isFinite(r) || s.ended) continue;
        const was = next[id];
        const marks = [...(was?.marks ?? [])];
        if (was && l > was.l) marks.push({ t: Date.now(), side: 'left' });
        if (was && r > was.r) marks.push({ t: Date.now(), side: 'right' });
        if (!was || was.l !== l || was.r !== r) { next[id] = { l, r, at: Date.now(), marks }; changed = true; }
      }
      if (!changed) return prev;
      try { localStorage.setItem(GOALS, JSON.stringify(next)); } catch { /* private window */ }
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` carries the scores that matter.
  }, [key]);
  return seen;
}

// ── your night ────────────────────────────────────────────────────────────────────────────────────
const W = 390, H = 112, TOP = 14, BOT = 12;

/** Every held game's price history, fetched once a minute. */
function useHistories(ids: string[]): Record<string, Chance> {
  const [h, setH] = useState<Record<string, Chance>>({});
  const list = ids.join(',');
  useEffect(() => {
    if (!list) return;
    let live = true;
    const load = () => Promise.all(list.split(',').map((id) => fetch(`/api/gd/chance?event=${encodeURIComponent(id)}`).then((r) => r.json()).then((j) => [id, j?.data ?? j] as const).catch(() => null)))
      .then((rows) => { if (live) setH((prev) => ({ ...prev, ...Object.fromEntries(rows.filter((x): x is readonly [string, Chance] => !!x && !!x[1]?.sides)) })); });
    load();
    const t = setInterval(load, 60_000);
    return () => { live = false; clearInterval(t); };
  }, [list]);
  return h;
}

/** The worth of all the bets at time t: each bet is worth its cost until it was placed, then its share of the price. */
function worthAt(bets: NightBet[], hist: Record<string, Chance>, t: number): number {
  let sum = 0;
  for (const b of bets) {
    if (t < b.at) { sum += b.cost; continue; }
    const pts = hist[b.eventId]?.sides.find((s) => s.marketId === b.marketId)?.points;
    let pct: number | null = null;
    if (pts?.length) for (const [pt, v] of pts) { if (pt <= t) pct = v; else break; }
    sum += pct == null ? b.cost : b.contracts * (b.isYes ? pct : 100 - pct) / 100;
  }
  return sum;
}

export function NightHero({ bets, games, scores, seen, theirs }: { bets: NightBet[]; games: Game[]; scores: Record<string, Score>; seen: Seen; theirs?: boolean }) {
  const ids = useMemo(() => [...new Set(bets.map((b) => b.eventId))], [bets]);
  const hist = useHistories(ids);
  const cost = bets.reduce((a, b) => a + b.cost, 0);
  const worth = bets.reduce((a, b) => a + b.value, 0);
  const gain = worth - cost;
  const liveN = ids.filter((id) => statusOf(games.find((g) => g.id === id) ?? ({ live: false, beginAt: null } as Game), scores[id], Date.now()).live).length;
  const practice = bets.some((b) => b.practice);

  // From the first bet tonight (or six hours back, whichever is later) to now.
  const now = Date.now();
  // The line only covers time the venue has prices for: it starts where the price history of the bets starts.
  const histStart = Math.max(...ids.map((id) => Math.min(...(hist[id]?.sides.flatMap((x) => x.points.map((p) => p[0])) ?? [now]))));
  const t0 = Math.max(Math.min(...bets.map((b) => b.at)) - 10 * 60_000, now - 6 * 3600_000, Math.min(histStart, now - 15 * 60_000));
  const N = 72;
  // The line is the market's own price history; the number above it is what the bets sell for now, so
  // the two differ by the spread. Small moves stay small: the scale is never tighter than a tenth of the stake.
  const vals = Array.from({ length: N }, (_, i) => worthAt(bets, hist, t0 + ((now - t0) * i) / (N - 1)));
  const end = vals[N - 1];
  const mid = (Math.min(cost, ...vals) + Math.max(cost, ...vals)) / 2;
  const half = Math.max((Math.max(cost, ...vals) - Math.min(cost, ...vals)) / 2, cost * 0.1, 0.1);
  const lo = mid - half, hi = mid + half, pad = half * 0.15;
  const x = (t: number) => ((t - t0) / Math.max(1, now - t0)) * (W - 18);
  const y = (v: number) => TOP + ((hi + pad - v) / (hi - lo + 2 * pad)) * (H - TOP - BOT);
  const d = vals.map((v, i) => `${i ? 'L' : 'M'}${x(t0 + ((now - t0) * i) / (N - 1)).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const marks = ids.flatMap((id) => {
    const g = games.find((x) => x.id === id);
    return g ? (seen[id]?.marks ?? []).filter((m) => m.t >= t0).map((m) => ({ ...m, g })) : [];
  });

  return (
    <section className="nb-night" aria-label={theirs ? 'Their night' : 'Your night'}>
      <div className="l"><span>{theirs ? 'Their night' : practice ? 'Your night, practice money' : 'Your night'}</span>{liveN > 0 && <span className="nb-live">{liveN} live</span>}</div>
      <div className="v d" title="Live value, updates with prices">{money(worth)}</div>
      <div className="s"><span className={gain > 0.004 ? 'up' : gain < -0.004 ? 'dn' : ''}>{signed(gain)}</span><span>on {money(cost)}</span></div>
      <div className="nb-chart">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
          <defs><linearGradient id="nbf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--sky)" stopOpacity=".2" /><stop offset="1" stopColor="var(--sky)" stopOpacity="0" /></linearGradient></defs>
          <path d={`M0 ${y(cost)}H${W}`} className="base" />
          <path d={`${d} L${x(now)} ${H} L0 ${H}Z`} fill="url(#nbf)" />
          <path d={d} className="ln" />
        </svg>
        {marks.map((m, i) => {
          const v = worthAt(bets, hist, m.t + 60_000);
          const t = m.side === 'left' ? m.g.left : m.g.right;
          return <span key={i} className="nb-mk" style={{ left: `${(x(m.t) / W) * 100}%`, top: y(v) }} title={`${sideName(t, m.g.sport)} scored`}><Logo t={t} size={18} /></span>;
        })}
        <span className="nb-now" style={{ left: `${(x(now) / W) * 100}%`, top: y(end) }} />
      </div>
    </section>
  );
}

// ── one live game ─────────────────────────────────────────────────────────────────────────────────
type Look = 'stage' | 'row' | 'tall';

/** Kick-off as a clock and a day word, for a game that has not started. */
function kick(g: Game, now: number): { time: string; day: string } | null {
  if (!g.beginAt) return null;
  const d = new Date(g.beginAt * 1000), n = new Date(now);
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  const tmr = new Date(n); tmr.setDate(n.getDate() + 1);
  const day = d.toDateString() === n.toDateString() ? 'Today' : d.toDateString() === tmr.toDateString() ? 'Tomorrow' : d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  return { time, day };
}

/** A game on the phone board as a photo card: the stadium (or the broadcast) behind, the teams on
 *  it, and either the odds or your bet in glass at the foot. Three sizes: the stage (the night's
 *  big game), a row, and a tall card for the rail of later games. The whole card opens the game. */
export function GameCard({ g, s, now, bets, seen, theirs, p, look = 'row' }: { g: Game; s?: Score; now: number; bets: NightBet[]; seen: Seen; theirs?: boolean; p: Pic; look?: Look }) {
  const { own } = useGD();
  const [open, setOpen] = useState(false);
  const st = statusOf(g, s, now);
  const [l, r] = leadOf(s);
  const last = seen[g.id]?.marks.at(-1);
  const goal = !!last && now - last.t < 3 * 60_000;
  const cost = bets.reduce((a, b) => a + b.cost, 0);
  const worth = bets.reduce((a, b) => a + b.value, 0);
  const pays = bets.reduce((a, b) => a + b.contracts, 0);
  const lead = [...bets].sort((a, b) => b.cost - a.cost)[0];
  const sell = lead?.sell;
  const href = `/gameday/${encodeURIComponent(g.id)}`;
  const ln = sideName(g.left, g.sport), rn = sideName(g.right, g.sport);
  const ss = sides(g);
  const teams = ss.filter((x) => !x.draw);
  const sideOf = (i: 0 | 1) => teams[i === 0 ? 0 : teams.length - 1];
  const scored = !!s && (s.left != null || s.right != null) && st.live;
  const k = kick(g, now);
  const go = (x: (typeof ss)[number]) => `${href}?m=${encodeURIComponent(x.m.id)}&side=yes`;
  const shown = ss.filter((x) => x.pct != null);
  const tot = shown.reduce((a, x) => a + (x.pct ?? 0), 0);
  return (
    <article className={`nb-pc ${look}${goal ? ' goal' : ''}${p?.light ? ' light' : ''}${st.live ? ' on' : ''}`}>
      <div className="bg" aria-hidden><Photo g={g} p={p} eager={look === 'stage'} /></div>
      <Link href={href} className="hit" aria-label={`Open ${ln} v ${rn}`} />
      <div className="tp">
        {look !== 'tall' && <span className="ch lg">{g.leagueName}</span>}
        {goal && <b className="ch gl">Goal</b>}
        {(st.live || look !== 'stage' || !k) && <span className={`ch${st.live ? ' lv' : ''}`}>{st.live && <i />}{st.live || !k ? st.text : look === 'tall' && k.day === 'Today' ? k.time : st.text}</span>}
      </div>
      {look === 'stage' ? (
        <div className="vs">
          <span className="t"><Logo t={g.left} size={58} big /><span className="n">{ln}</span></span>
          <span className="m">
            {scored ? <b className="d">{s?.left ?? 0}<i>:</i>{s?.right ?? 0}</b> : <b className="d">{k?.time ?? st.text}</b>}
            <small>{scored ? st.text : k?.day ?? ''}</small>
          </span>
          <span className="t"><Logo t={g.right} size={58} big /><span className="n">{rn}</span></span>
        </div>
      ) : (
        <div className="tms">
          {([[g.left, ln, s?.left, r, 0], [g.right, rn, s?.right, l, 1]] as const).map(([t, n, sc, trail, i]) => {
            const x = sideOf(i);
            return (
              <span key={i} className={`tm${trail ? ' trail' : ''}`}>
                <Logo t={t} size={look === 'tall' ? 22 : 28} /><span className="n">{n}</span>
                {look === 'tall' ? (x && x.pct != null ? <b className="d od">{odds(x.m.price.buyYes)}</b> : null) : <b className="d">{st.live ? sc ?? '' : ''}</b>}
              </span>
            );
          })}
        </div>
      )}
      {lead ? (
        <div className="ft">
          <button type="button" className="mine" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            <span className="you">{lead.practice ? 'Practice' : theirs ? 'They' : 'You'}</span>
            <span className="w1">{lead.label}{bets.length > 1 ? ` and ${bets.length - 1} more` : ''}, {money(cost)}</span>
            <span className="w">Worth <b className="d">{money(worth)}</b></span>
          </button>
          {open && (
            <div className="acts">
              <div className="win"><span>Pays if right</span><b className="d">{money(pays)}</b></div>
              {sell && 'href' in sell && own && !theirs && <Link className="co" href={sell.href}>Cash out {money(lead.value)}</Link>}
              {sell && 'demoId' in sell && <button type="button" className="co" onClick={() => cashOutDemo(sell.demoId, lead.value)}>Cash out {money(lead.value)}</button>}
            </div>
          )}
        </div>
      ) : look !== 'tall' && ss.length > 0 ? (
        <div className="ft">
          <div className="odds">
            {ss.map((x) => x.pct == null
              ? <span key={x.m.id} className="o off"><span>{x.draw ? 'Draw' : shortN(x.name)}</span><b>-</b></span>
              : <Link key={x.m.id} className="o" href={go(x)}><span>{x.draw ? 'Draw' : shortN(x.name)}</span><b className="d">{odds(x.m.price.buyYes)}</b></Link>)}
          </div>
          {look === 'stage' && tot > 0 && shown.length === ss.length && (
            <div className="bar" aria-hidden>{shown.map((x, i) => <span key={x.m.id} className={i === 0 ? 'a' : i === shown.length - 1 ? 'c' : 'b'} style={{ flexGrow: x.pct ?? 0 }} />)}</div>
          )}
        </div>
      ) : null}
    </article>
  );
}

const shortN = (n: string) => n.replace(/\s+(FC|SC|AFC|EC|CF|CD|AC)$/i, '').split(' ').slice(0, 2).join(' ');
