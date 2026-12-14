'use client';

// One game. A photograph of its sport behind a big scoreboard, the market's odds on glass, your
// positions on it (sell or claim where the venue allows), every market grouped the way a fan thinks,
// a four-step track of how it resolves, and the order ticket (a bottom sheet on a phone).

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useSolWallet } from '@/components/sol/Wallet';
import { txUrl } from '@/lib/sol/config';
import {
  ago, betLine, cashOutUsd, claim, isOver, isStale, kickoff, money, periodLabel, positionState, sellBlock, settledSide, sideLabel, signed, typeHint, typeLabel, typeRank, useChance, useEventView, useNow,
} from '@/lib/gd/client';
import type { EventView, Game, Mkt, Position } from '@/lib/gd/types';
import { isThin, oddsText } from '@/lib/gd/odds';
import { useGD } from './GD';
import { kindOf, leadOf, Logo, Photo, photoFor, PlayGlyph, shortName, sideName, sides, Star, sideOdds } from './parts';
import Ticket, { marketName, type Pick } from './Ticket';
import { AskAgent, XCard } from './Agent';
import { tailFrom } from '@/lib/gd/people';
import { useLockScroll } from '@/lib/gd/lockScroll';
import { GameCrowd } from './Crowd';
import { LivePlayer } from './Watch';
import { SkHero, SkRows, isGone } from './Loading';
import { finishViewNav } from './ViewNav';
import { Roll } from './Roll';

/** The kickoff before a game starts: the day small on top, the time big, so it fits beside both crests. */
function Kickoff({ at, now }: { at: number | null; now: number }) {
  const k = kickoff(at, now);
  const i = k.lastIndexOf(' ');
  return <span className="big pre ko">{i > 0 && <span className="day">{k.slice(0, i)}</span>}{i > 0 ? k.slice(i + 1) : k}</span>;
}

function Scoreboard({ v, onWatch }: { v: EventView; onWatch?: () => void }) {
  const now = useNow(1000);
  const { follows, toggleFollow } = useGD();
  const { game: g, score: s } = v;
  const started = !!s || g.live;
  const stale = isStale(s, now);
  const sets = !!s?.left && /\s/.test(s.left);
  const [l, r] = leadOf(s);
  const p = photoFor(g);
  const ss = sides(g);
  const total = ss.reduce((a, x) => a + (x.pct ?? 0), 0) || 1;
  return (
    <section className={`gd-photo gd-board${p?.light ? ' gd-dk' : ''}`} aria-label="Scoreboard">
      <Photo g={g} p={p} />
      <div className="gd-top">
        <Link href="/gameday" className="gd-gbtn" aria-label="Back to the board">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M15 6l-6 6 6 6" /></svg>
        </Link>
        <span className="gd-gchip">{g.leagueName}</span>
        <span className="gd-gchip">{s?.live && !s.ended && <span className="gd-dot" />}{s ? periodLabel(s) : started ? 'Live' : kickoff(g.beginAt, now)}</span>
        {onWatch && g.stream && <button type="button" className={`gd-gchip watch ${g.stream.kind}`} onClick={onWatch}><PlayGlyph />Watch live</button>}
        {started && !isOver(s) && <Link href={`/gameday/room/${encodeURIComponent(g.id)}`} className="gd-gchip room"><span className="gd-dot" />Live room</Link>}
        <span className="r"><Star on={follows.has(g.id)} onClick={() => toggleFollow(g.id)} label={g.title} /></span>
      </div>
      <div className="gd-sb gd-white">
        <div className="side" style={r ? { opacity: .78 } : undefined}><Logo t={g.left} size={kindOf(g.left.logo) === 'flag' ? 70 : 96} big /><span className="nm">{sideName(g.left, g.sport)}</span></div>
        <div className="mid">
          {s?.left != null
            ? <span className={`big${sets ? ' sets' : ''}`} aria-label={`${g.left.name} ${s.left}, ${g.right.name} ${s.right}`}>{s.left}<span className="sep">:</span>{s.right}</span>
            : started ? <span className="big pre">{s?.raw && s.raw.length <= 12 && !/[|]|missing/i.test(s.raw) ? s.raw : 'Live'}</span>
            : <Kickoff at={g.beginAt} now={now} />}
          <span className="gd-gchip" style={{ textShadow: 'none' }}>{s ? `Updated ${ago(s.updatedAt, now)}${stale ? ', may be behind' : ''}` : started ? 'Score unavailable' : 'Score appears at the start'}</span>
        </div>
        <div className="side" style={l ? { opacity: .78 } : undefined}><Logo t={g.right} size={kindOf(g.right.logo) === 'flag' ? 70 : 96} big /><span className="nm">{sideName(g.right, g.sport)}</span></div>
      </div>
      {ss.length > 0 && !isOver(s) && (
        <div className="gd-gpanel">
          <div className="lb">
            {ss.map((x, i) => (
              <span key={x.m.id}>{i === 0 ? <><b>{sideOdds(x)}</b> {shortName(x.name)}</> : x.draw ? <>Draw <b>{sideOdds(x)}</b></> : <>{shortName(x.name)} <b>{sideOdds(x)}</b></>}</span>
            ))}
          </div>
          <div className="gd-bar">{ss.map((x, i) => <span key={x.m.id} style={{ width: `${((x.pct ?? 0) / total) * 100}%`, background: x.draw ? 'rgba(255,255,255,.45)' : i === 0 ? '#FFFFFF' : 'rgba(255,255,255,.8)' }} />)}</div>
        </div>
      )}
    </section>
  );
}

/** The app film's game header on a phone: crests, the score big between them, and the minute. No photo. */
function FilmHero({ v, onWatch }: { v: EventView; onWatch?: () => void }) {
  const now = useNow(1000);
  const { follows, toggleFollow } = useGD();
  const { game: g, score: s } = v;
  const started = !!s || g.live;
  const [l, r] = leadOf(s);
  const status = s ? periodLabel(s) : started ? 'Live' : kickoff(g.beginAt, now);
  return (
    <section className="nb-mh" aria-label="Scoreboard">
      <div className="bar">
        <Link href="/gameday" className="nb-circ" aria-label="Back to the board"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M15 6l-6 6 6 6" /></svg></Link>
        <span className="lg">{g.leagueName}</span>
        <Star on={follows.has(g.id)} onClick={() => toggleFollow(g.id)} label={g.title} />
      </div>
      <div className="sc">
        <div className={r ? 'sd trail' : 'sd'}><Logo t={g.left} size={56} big /><span>{sideName(g.left, g.sport)}</span></div>
        <div className="mid">
          {s?.left != null ? <b className="d" aria-label={`${g.left.name} ${s.left}, ${g.right.name} ${s.right}`}>{s.left}<i>–</i>{s.right}</b> : <b className="d pre">{started ? 'Live' : kickoff(g.beginAt, now).split(' ').pop()}</b>}
          <span className={s?.live && !s.ended ? 'nb-live' : 'st'}>{s?.live && !s.ended ? status : started ? status : kickoff(g.beginAt, now).split(' ').slice(0, -1).join(' ') || 'Today'}</span>
        </div>
        <div className={l ? 'sd trail' : 'sd'}><Logo t={g.right} size={56} big /><span>{sideName(g.right, g.sport)}</span></div>
      </div>
      {(started && !isOver(s)) || (onWatch && g.stream) ? (
        <div className="go">
          {onWatch && g.stream && <button type="button" onClick={onWatch}><PlayGlyph />Watch live</button>}
          {started && !isOver(s) && <Link href={`/gameday/room/${encodeURIComponent(g.id)}`}><span className="gd-dot" />Live room</Link>}
        </div>
      ) : null}
    </section>
  );
}

/** One side's chance through the game, from the venue's own history, as the film's chart card. */
function ChanceCard({ v, marketId }: { v: EventView; marketId: string | null }) {
  const { data } = useChance(v.game.id);
  const ss = sides(v.game);
  const fav = [...ss].filter((x) => !x.draw).sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0))[0];
  const side = ss.find((x) => x.m.id === marketId) ?? fav;
  const pts = data?.sides.find((x) => x.marketId === side?.m.id)?.points ?? [];
  if (!side || pts.length < 2) return null;
  const W = 350, H = 120, t0 = pts[0][0], t1 = pts[pts.length - 1][0];
  const vs = pts.map((p) => p[1]);
  const lo = Math.max(0, Math.min(...vs) - 4), hi = Math.min(100, Math.max(...vs) + 4);
  const X = (t: number) => ((t - t0) / Math.max(1, t1 - t0)) * W, Y = (c: number) => 8 + ((hi - c) / Math.max(1, hi - lo)) * (H - 16);
  const d = pts.map(([t, c], i) => `${i ? 'L' : 'M'}${X(t).toFixed(1)} ${Y(c).toFixed(1)}`).join(' ');
  const hm = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  const last = pts[pts.length - 1];
  return (
    <section className="nb-chance" aria-label={`${side.name} chance`}>
      <div className="l"><span>{side.draw ? 'Draw' : `${shortName(side.name)} to win`}</span><b className="d">{sideOdds(side)}</b></div>
      <div className="pl">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
          <defs><linearGradient id="nbc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--sky)" stopOpacity=".18" /><stop offset="1" stopColor="var(--sky)" stopOpacity="0" /></linearGradient></defs>
          <path d={`${d} L${W} ${H} L0 ${H}Z`} fill="url(#nbc)" />
          <path d={d} className="ln" />
        </svg>
        <span className="dot" style={{ left: `${(X(last[0]) / W) * 100}%`, top: Y(last[1]) }} />
      </div>
      <div className="ax"><span>{hm(t0)}</span><span>Now</span></div>
    </section>
  );
}

function Mine({ g, positions, onSell }: { g: Game; positions: Position[]; onSell: (p: Position) => void }) {
  const { own, reloadBook, watching } = useGD();
  const { address, signTransaction } = useSolWallet();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Record<string, { t: string; sig?: string; err?: boolean }>>({});
  if (!positions.length) return null;
  const doClaim = async (p: Position) => {
    if (!address) return;
    setBusy(p.pubkey);
    try {
      const sig = await claim(address, p, signTransaction);
      setMsg((m) => ({ ...m, [p.pubkey]: { t: `Collected ${money(p.payoutUsd)}.`, sig } }));
      setTimeout(reloadBook, 2000);
    } catch (e) { setMsg((m) => ({ ...m, [p.pubkey]: { t: e instanceof Error ? e.message : String(e), err: true } })); } finally { setBusy(null); }
  };
  return (
    <section className="gd-sec" aria-labelledby="mine-h">
      <div className="gd-sh"><div><h2 id="mine-h">{watching && !own ? 'Their bets' : 'Your bets'}</h2></div></div>
      <div className="gd-card gd-list">
        {positions.map((p) => {
          const st = positionState(p);
          const why = sellBlock(p);
          const m = msg[p.pubkey];
          const team = p.marketTitle === g.left.name ? g.left : p.marketTitle === g.right.name ? g.right : null;
          return (
            <div key={p.pubkey} className="gd-mk" style={{ alignItems: 'start' }}>
              <div className="t" style={{ alignItems: 'start' }}>
                {team ? <Logo t={team} size={36} /> : <span className="gd-logo mono" style={{ width: 36, height: 36, background: 'var(--track)', color: 'var(--ink3)' }}>{/^draw$/i.test(p.marketTitle) ? '=' : '·'}</span>}
                <span style={{ display: 'grid', gap: 6, minWidth: 0 }}>
                  <b>{sideLabel(p)}</b>
                  <span>{betLine(p)}</span>
                  {own && (
                    <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 4 }}>
                      {p.claimable && !p.claimed ? (
                        <button type="button" className="gd-pill ink sm" disabled={busy === p.pubkey} onClick={() => void doClaim(p)}>{busy === p.pubkey ? 'Collecting…' : `Collect ${money(p.payoutUsd)}`}</button>
                      ) : st.tone === 'live' ? (
                        <button type="button" className="gd-pill glass sm" disabled={!!why} title={why ?? undefined} onClick={() => onSell(p)}>{cashOutUsd(p) != null ? `Cash out ${money(cashOutUsd(p))}` : 'Cash out'}</button>
                      ) : null}
                      {why && st.tone === 'live' && <span style={{ fontSize: 12.5, color: 'var(--ink3)' }}>{why}</span>}
                      {m && <span style={{ fontSize: 12.5, fontWeight: 600, color: m.err ? 'var(--dn)' : 'var(--up)' }}>{m.t} {m.sig && <a href={txUrl(m.sig)} target="_blank" rel="noreferrer" style={{ textDecoration: 'underline' }}>Receipt</a>}</span>}
                    </span>
                  )}
                </span>
              </div>
              <div style={{ textAlign: 'right', display: 'grid', gap: 4 }}>
                <b className="d" style={{ fontSize: 22, letterSpacing: '-.03em' }}>{st.tone === 'live' ? money(p.valueUsd) : p.claimable ? money(p.payoutUsd) : p.claimed ? money(p.claimedUsd) : money(0)}</b>
                <span style={{ fontSize: 12.5, fontWeight: 700 }} className={st.tone === 'live' ? (p.pnlUsd != null && p.pnlUsd > 0 ? 'up' : p.pnlUsd != null && p.pnlUsd < 0 ? 'dn' : '') : st.tone === 'won' ? 'up' : ''}>{st.tone === 'live' ? signed(p.pnlUsd) : st.word}</span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function MarketMark({ m, g }: { m: Mkt; g: Game }) {
  const team = m.team ?? (m.title === g.left.name ? g.left : m.title === g.right.name ? g.right : null);
  if (team) return <Logo t={team} size={36} />;
  const sym = /^draw$/i.test(m.title) ? '=' : m.type === 'spreads' ? '±' : /total/.test(m.type ?? '') ? 'O/U' : '·';
  return <span className="gd-logo mono" style={{ width: 36, height: 36, background: 'var(--bg)', color: 'var(--ink3)', fontSize: sym.length > 1 ? 10 : 15 }}>{sym}</span>;
}

function Markets({ v, held, pick, onPick, over }: { v: EventView; held: Set<string>; pick: Pick | null; onPick: (p: Pick) => void; over: boolean }) {
  const { watching, own } = useGD();
  const theirs = !!watching && !own;
  const groups = useMemo(() => {
    const m = new Map<string, Mkt[]>();
    for (const x of v.markets) { const k = x.type ?? 'other'; if (!m.has(k)) m.set(k, []); m.get(k)!.push(x); }
    return [...m.entries()].sort((a, b) => typeRank(a[0]) - typeRank(b[0]));
  }, [v.markets]);
  const [tab, setTab] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  // A ticket opened from elsewhere (a link from "On your games") shows its market's group. Adjusted
  // while rendering, when the picked market's kind changes, so a tab tapped afterwards still wins.
  const pickedType = pick?.kind === 'buy' ? (pick.m.type ?? 'other') : null;
  const [seenType, setSeenType] = useState(pickedType);
  if (pickedType !== seenType) { setSeenType(pickedType); if (pickedType) setTab(pickedType); }
  const active = tab && groups.some(([k]) => k === tab) ? tab : groups[0]?.[0];
  const list = (groups.find(([k]) => k === active)?.[1] ?? []).slice().sort((a, b) => Number(b.status === 'open') - Number(a.status === 'open') || (a.line ?? 0) - (b.line ?? 0));
  const shown = all ? list : list.slice(0, 10);
  if (!groups.length) return <p className="gd-empty">No markets are listed on this game right now.</p>;
  const winName = (m: Mkt) => (m.type === 'moneyline' && !/^draw$/i.test(m.title) ? `${shortName(marketName(m))} win` : marketName(m));
  // Who wins, laid out the way sportsbooks do: one row of odds, plus double chance when a draw exists.
  const result = active === 'moneyline' && !over && list.length >= 2 && list.length <= 3 && list.every((m) => m.status === 'open')
    ? orderAsGame(list, v.game) : null;
  return (
    <section className="gd-sec" aria-labelledby="mk-h">
      <div className="gd-sh"><div><h2 id="mk-h">{over ? 'Results' : 'Pick a side'}</h2></div></div>
      {groups.length > 1 && (
        <div className="gd-seg" role="group" aria-label="Market type" style={{ justifySelf: 'start' }}>
          {groups.slice(0, 8).map(([k, ms]) => <button key={k} type="button" aria-pressed={k === active} title={typeHint(k) ?? undefined} onClick={() => { setTab(k); setAll(false); }}>{typeLabel(k)}{k !== active && <em>{ms.length}</em>}</button>)}
        </div>
      )}
      {result ? <ResultCard ms={result} g={v.game} pick={pick} onPick={onPick} held={held} theirs={theirs} /> : (
      <div className="gd-card gd-list" style={{ padding: 0 }}>
        {shown.map((m) => {
          // A finished game's markets can stay open at the venue until they resolve: no buying there.
          const open = m.status === 'open' && !over;
          const won = !open ? settledSide(m) : null;
          // A book too thin to trust shows no odds, only that offers are few.
          const thin = open && isThin(m.price);
          const picked = (yes: boolean) => pick?.kind === 'buy' && pick.m.id === m.id && pick.isYes === yes;
          const note = held.has(m.id) ? (theirs ? 'They have a bet here' : 'You have a bet here') : null;
          const status = !open ? (won ? 'Settled' : over ? 'Game over · waiting for the result' : 'Closed while it waits for a result') : thin ? 'Few offers right now' : null;
          return (
            <div key={m.id} className="gd-mk">
              <div className="t">
                <MarketMark m={m} g={v.game} />
                <span style={{ minWidth: 0 }}>
                  <b>{winName(m)}</b>
                  {(note || status) && <span>{note && <span className="held">{note}{status ? ' · ' : ''}</span>}{status}</span>}
                </span>
              </div>
              {!open ? (won && <span className={`gd-yes${won === 'yes' ? '' : ' no'}`} style={{ alignSelf: 'center' }}>{won === 'yes' ? 'WON' : 'LOST'}</span>) : (
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="gd-px" aria-pressed={picked(true)} disabled={!open || thin || m.price.buyYes == null} onClick={() => onPick({ kind: 'buy', m, isYes: true })}>
                  <small>{yesWord(m)}</small><b><Roll text={thin ? '-' : oddsText(m.price.buyYes)} /></b>
                </button>
                {m.noLabel && (
                  <button type="button" className="gd-px" aria-pressed={picked(false)} disabled={!open || thin || m.price.buyNo == null} onClick={() => onPick({ kind: 'buy', m, isYes: false })}>
                    <small>{m.noLabel}</small><b><Roll text={thin ? '-' : oddsText(m.price.buyNo)} /></b>
                  </button>
                )}
              </div>
              )}
            </div>
          );
        })}
        {list.length > 10 && <button type="button" className="gd-showall" onClick={() => setAll((a) => !a)}>{all ? 'Show fewer' : `Show all ${list.length}`}</button>}
      </div>
      )}
    </section>
  );
}

/** The word over a market's first button: "Yes", the outcome's own short label ("O 2.5"), or "Back". */
function yesWord(m: Mkt): string {
  if (/^yes$/i.test(m.yesLabel)) return 'Yes';
  return m.yesLabel && m.yesLabel !== m.title && m.yesLabel.length <= 14 ? m.yesLabel : 'Back';
}

/** Winner markets in the game's own order: left side, draw, right side. */
function orderAsGame(list: Mkt[], g: Game): Mkt[] {
  const at = (m: Mkt) => { const i = g.winner.findIndex((w) => w.id === m.id); return i < 0 ? 99 : i; };
  return list.slice().sort((a, b) => at(a) - at(b));
}

/** Match result (and double chance) as rows of odds. Double chance is the same markets' other sides:
 *  "Not Angers" is Monaco or draw, "No draw" is either team, "Not Monaco" is draw or Angers. */
function ResultCard({ ms, g, pick, onPick, held, theirs }: { ms: Mkt[]; g: Game; pick: Pick | null; onPick: (p: Pick) => void; held: Set<string>; theirs: boolean }) {
  const name = (m: Mkt) => (/^draw$/i.test(m.title) ? 'Draw' : shortName(marketName(m)));
  const draw = ms.length === 3 ? ms.find((m) => /^draw$/i.test(m.title)) ?? null : null;
  const teams = ms.filter((m) => m !== draw);
  const double = draw && teams.length === 2 && ms.every((m) => m.noLabel && m.price.buyNo != null)
    ? [
        { m: teams[1], label: `${name(teams[0])} or draw` },
        { m: draw, label: 'No draw' },
        { m: teams[0], label: `${name(teams[1])} or draw` },
      ]
    : null;
  const mine = ms.filter((m) => held.has(m.id)).map(name);
  const btn = (m: Mkt, isYes: boolean, label: string) => {
    const thin = isThin(m.price);
    const p = isYes ? m.price.buyYes : m.price.buyNo;
    const on = pick?.kind === 'buy' && pick.m.id === m.id && pick.isYes === isYes;
    return (
      <button key={`${m.id}:${isYes}`} type="button" className="gd-px" aria-pressed={on} disabled={thin || p == null} onClick={() => onPick({ kind: 'buy', m, isYes })}>
        <small>{label}</small><b><Roll text={thin ? '-' : oddsText(p)} /></b>
      </button>
    );
  };
  return (
    <div className="gd-card gd-result">
      <div className="h">{draw ? <>Match result<em>90 minutes</em></> : 'Who wins'}</div>
      <div className="row" style={{ gridTemplateColumns: `repeat(${ms.length}, minmax(0, 1fr))` }}>{ms.map((m) => btn(m, true, name(m)))}</div>
      {double && <>
        <div className="h">Double chance</div>
        <div className="row two" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>{double.map((d) => btn(d.m, false, d.label))}</div>
      </>}
      {mine.length > 0 && <div className="held">{theirs ? 'They have a bet here' : 'You have a bet here'}: {mine.join(', ')}</div>}
      {ms.some((m) => isThin(m.price)) && <div className="few">Few offers right now on some sides</div>}
    </div>
  );
}

/** A phone-width screen, where the ticket is a bottom sheet rather than a panel. */
const PHONE = '(max-width: 760px)';
function useIsPhone() {
  return useSyncExternalStore(
    (cb) => { const mq = window.matchMedia(PHONE); mq.addEventListener('change', cb); return () => mq.removeEventListener('change', cb); },
    () => window.matchMedia(PHONE).matches,
    () => false,
  );
}

export default function MatchScreen({ id, initial }: { id: string; initial?: EventView | null }) {
  const { data: v, err } = useEventView(id, initial);
  const { book, board } = useGD();
  // The board already knows this game (photo, sides, score): draw its scoreboard at once from that,
  // so a card tapped on the board lands on the real thing; only the market list waits for the venue.
  const known = board?.games.find((g) => g.id === id);
  const top: EventView | null = v ?? (known ? { game: known, markets: [], score: board?.scores[id] ?? null, now: board?.now ?? 0 } : null);
  const params = useSearchParams();
  const [pick, setPick] = useState<Pick | null>(null);
  // Watching plays the match's broadcast in place of the scoreboard (?watch=1 starts it, as the
  // board's Watch tiles do). Full screen hides the side ticket: the player shows its own.
  const [watch, setWatch] = useState(() => params.get('watch') === '1');
  const [full, setFull] = useState(false);
  const phone = useIsPhone();
  // While watching, the ticket opens over the video (in full screen everywhere, and beside it on a
  // computer); on a phone outside full screen it stays the usual bottom sheet.
  const watching = watch && !!top?.game.stream && !!top?.game.live;
  // A card tapped on the board morphs into this scoreboard: release the transition once it is drawn.
  const ready = !!top;
  useLayoutEffect(() => { if (ready) finishViewNav(); }, [ready]);
  const overVideo = watching && (full || !phone);
  // The score feed says the game is over: no new bets anywhere on this page (cashing out still works).
  const over = isOver(v?.score ?? top?.score);
  const pickBuy = (p: Pick | null) => setPick(p && p.kind === 'buy' && over ? null : p);
  const positions = (book?.positions ?? []).filter((p) => p.eventId === id);
  const held = new Set(positions.map((p) => p.marketId));
  const sellKey = params.get('sell');
  useEffect(() => {
    if (!sellKey || pick) return;
    const p = positions.find((x) => x.pubkey === sellKey);
    if (p) setPick({ kind: 'sell', p });
  }, [sellKey, positions, pick]);
  // A side tapped on "On your games" arrives as ?m=<market>&side=yes|no: open the ticket on it once,
  // with the market's live price (the ticket requotes before anything can be signed).
  const buyKey = params.get('m');
  const buySide = params.get('side');
  const [usedBuyKey, setUsedBuyKey] = useState<string | null>(null);
  if (buyKey && v && usedBuyKey !== buyKey) {
    setUsedBuyKey(buyKey);
    const m = v.markets.find((x) => x.id === buyKey);
    if (m && m.status === 'open' && !isOver(v.score)) setPick({ kind: 'buy', m, isYes: buySide !== 'no' });
  }
  // From "Same bet": whose bet this copies, shown on the ticket while that side is picked.
  const tailed = tailFrom(params.get('from'), params.get('px'));
  useLockScroll(!!pick && !overVideo);
  const tail = tailed && pick?.kind === 'buy' && pick.m.id === buyKey && pick.isYes === (buySide !== 'no') ? tailed : null;
  return (
    <main className="gd-main" style={{ gap: 28, paddingTop: 24 }}>
      {err && !top && isGone(err) ? <p className="gd-err">{err}</p> : !top ? <><SkHero board /><SkRows n={3} /></> : !v ? (
        <>
          {watching && top.game.stream
            ? <LivePlayer g={top.game} s={top.score} pick={pick} onPick={pickBuy} showTicket={overVideo} full={full} setFull={setFull} onClose={() => { setFull(false); setWatch(false); }} />
            : phone ? <FilmHero v={top} /> : <Scoreboard v={top} onWatch={top.game.stream && top.game.live ? () => setWatch(true) : undefined} />}
          <SkRows n={3} />
        </>
      ) : (
        <>
          {watching && v.game.stream
            ? <LivePlayer g={v.game} s={v.score} pick={pick} onPick={pickBuy} showTicket={overVideo} full={full} setFull={setFull} onClose={() => { setFull(false); setWatch(false); }} />
            : phone ? <><FilmHero v={v} onWatch={v.game.stream && v.game.live ? () => setWatch(true) : undefined} /><ChanceCard v={v} marketId={pick?.kind === 'buy' ? pick.m.id : positions[0]?.marketId ?? null} /></>
              : <Scoreboard v={v} onWatch={v.game.stream && v.game.live ? () => setWatch(true) : undefined} />}
          <div className="gd-mcols">
            <div className="gd-mleft">
              <Mine g={v.game} positions={positions} onSell={(p) => setPick({ kind: 'sell', p })} />
              <Markets v={v} held={held} pick={pick} onPick={pickBuy} over={over} />
              <GameCrowd g={v.game} />
            </div>
            <aside className="gd-rail">
              <AskAgent game={v.game} />
              <XCard game={v.game} />
              {pick && !overVideo && <button type="button" className="gd-tk-scrim" aria-label="Close ticket" onClick={() => setPick(null)} />}
              <div className={`gd-tkwrap${pick && !overVideo ? '' : ' idle'}`}>
                {pick && !overVideo ? <Ticket pick={pick} g={v.game} tail={tail} over={over} onClose={() => setPick(null)} /> : (
                  <section className="gd-card gd-ticket">
                    <div className="k">Bet slip</div>
                    <h3 style={{ margin: 0 }}>Pick a side to see the payout.</h3>
                  </section>
                )}
              </div>
            </aside>
          </div>
        </>
      )}
    </main>
  );
}
