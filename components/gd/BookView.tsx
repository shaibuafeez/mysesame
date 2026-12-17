'use client';

// Your book. Everything you hold across tonight's games on one page: what is in play, what it is
// worth now, what it pays in the best and the worst result, where the money sits by game and by
// sport, and what has already settled (with the claims waiting). Numbers come from Jupiter Predict;
// the scenarios are worked out per game in lib/gd/book.ts.

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useSolWallet } from '@/components/sol/Wallet';
import { txUrl } from '@/lib/sol/config';
import { SignInButton } from '@/components/gd/Account';
import { summarise, settled, type GameExposure } from '@/lib/gd/book';
import { cashOutUsd, claim, money, sideLabel, signed, useBook, useNow } from '@/lib/gd/client';
import type { Game, Position, Score } from '@/lib/gd/types';
import { useGD } from './GD';
import { catLabel } from './Cats';
import { leadOf, Logo, shortName, statusOf } from './parts';
import { CashOutButton } from './CashOut';
import { SkBets, SkPanel } from './Loading';
import { ActivitySection, RecordSection } from './Record';
import { Glyph } from './Agent';
import { useAgent } from '@/lib/gd/agentClient';
import { DemoBook } from './Demo';
import { useDemo } from '@/lib/gd/demo';
import { clockSec, dayMonth, longDay } from '@/lib/gd/time';

const gameName = (g: Game) => g.title.replace(/^[^:]{2,40}:\s+/, '').replace(/\s*\(BO\d+\)(\s+-\s+.*)?$/i, '').replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+vs\.?\s+/i, ' v ');
const tone = (n: number) => (n > 0.004 ? 'up' : n < -0.004 ? 'dn' : '');

/** Sport colours for the split bar: ink first, then warm greys, so the biggest share reads first. */
const SHADES = ['var(--ink)', 'var(--ink2)', 'var(--ink4)', 'var(--ink5)', 'var(--track2)', 'var(--track)'];

/** One game you hold: its live state, each bet on it (bought at, now), and what it is worth and pays. */
function BetCard({ x, s, now, theirs = false }: { x: GameExposure; s?: Score; now: number; theirs?: boolean }) {
  const g = x.game;
  const st = statusOf(g, s, now);
  const [l, r] = leadOf(s);
  return (
    <Link href={`/gameday/${encodeURIComponent(g.id)}`} className={`gd-card gd-bet gd-lift${theirs ? ' theirs' : ''}`}>
      {theirs && <span className="gd-their">Their bet</span>}
      <span className="top">
        <span className="lg"><Logo t={g.left} size={30} /><Logo t={g.right} size={30} /></span>
        <span className="who">
          <b>{gameName(g)}</b>
          <span className="st">{st.live && <span className="gd-dot" />}{st.text} · {g.leagueName}</span>
        </span>
        {s?.left != null && <span className="sc d"><span className={r ? 'trail' : ''}>{s.left}</span><i>:</i><span className={l ? 'trail' : ''}>{s.right}</span></span>}
      </span>
      <span className="legs">{x.legs.map((p) => <LegRow key={p.pubkey} p={p} />)}</span>
      <span className="nums">
        <span><small>Staked</small><b className="d">{money(x.cost)}</b></span>
        <span><small>Worth now</small><b className="d">{money(x.worth)}</b><em className={tone(x.pnl)}>{signed(x.pnl)}</em></span>
        <span><small>Payout if right</small><b className="d up">{money(x.best)}</b></span>
      </span>
    </Link>
  );
}

/** One bet: which side, what went in, and what cashing out pays now. */
function LegRow({ p }: { p: Position }) {
  const nowPx = p.sellPrice ?? p.markPrice;
  const dir = nowPx != null && p.avgPrice != null ? (nowPx > p.avgPrice + 0.004 ? 'up' : nowPx < p.avgPrice - 0.004 ? 'dn' : '') : '';
  return (
    <span className="leg">
      <span className="nm">{sideLabel(p)}</span>
      <span className={`px ${dir}`}>{money(p.costUsd)}<i>→</i><b>{nowPx != null ? money(cashOutUsd(p) ?? p.contracts * nowPx) : '-'}</b></span>
    </span>
  );
}

/** A bet outside sports: the question, the answer held, and the same three numbers. */
function QuestionCard({ p }: { p: Position }) {
  const worth = p.valueUsd ?? (p.sellPrice ?? 0) * p.contracts;
  const pnl = worth - p.costUsd;
  return (
    <Link href={p.eventId ? `/gameday/q/${encodeURIComponent(p.eventId)}` : '/gameday'} className="gd-card gd-bet gd-lift">
      <span className="top">
        <span className="who"><b>{p.eventTitle ?? p.marketTitle}</b><span className="st">{p.category ? catLabel(p.category) : 'Question'}{p.closeTime ? ` · closes ${dayMonth(new Date(p.closeTime).getTime())}` : ''}</span></span>
      </span>
      <span className="legs"><LegRow p={p} /></span>
      <span className="nums">
        <span><small>Staked</small><b className="d">{money(p.costUsd)}</b></span>
        <span><small>Worth now</small><b className="d">{money(worth)}</b><em className={tone(pnl)}>{signed(pnl)}</em></span>
        <span><small>Payout if right</small><b className="d up">{money(p.payoutUsd)}</b></span>
      </span>
    </Link>
  );
}

/** The top of a book: worth now, what is in play, what it pays if every bet wins, and the split. */
function Summary({ worth, cost, best, worst, swing, bets, games, questions, claimable, bySport, own, at }: {
  worth: number; cost: number; best: number; worst: number; swing: { id: string; title: string; usd: number; live: boolean } | null; at: number;
  bets: number; games: number; questions: number; claimable: number;
  bySport: { sport: string; cost: number; share: number }[]; own: boolean;
}) {
  const pnl = worth - cost;
  const who = own ? 'you' : 'they';
  return (
    <section className="gd-card gd-bk-sum" aria-label="Summary">
      <div className="lead">
        <span className="k">Worth now</span>
        <b className="d">{money(worth)}</b>
        <span className={`chg ${tone(pnl)}`}>{signed(pnl)} since {who} bought</span>
        <span className="upd">Live value, updates with prices · {clockSec(at)}</span>
      </div>
      <div className="facts">
        <div><span>In play</span><b className="d">{money(cost)}</b><em>{bets} bet{bets === 1 ? '' : 's'}{games ? ` on ${games} game${games === 1 ? '' : 's'}` : ''}{questions ? `${games ? ',' : ' on'} ${questions} question${questions === 1 ? '' : 's'}` : ''}</em></div>
        <div><span>Payout if all are right</span><b className="d up">{money(best)}</b><em>{signed(best - cost)} on {money(cost)}</em></div>
        <div><span>If every bet loses</span><b className="d">{money(worst)}</b><em className={tone(worst - cost)}>{signed(worst - cost)}</em></div>
        {swing && <div><span>{swing.live ? 'Biggest swing now' : 'Biggest swing'}</span><Link href={`/gameday/${encodeURIComponent(swing.id)}`} className="d" style={{ font: 'inherit', fontWeight: 700 }}>{swing.title}</Link><em>{money(swing.usd)} between winning and losing</em></div>}
        {claimable > 0 && <div><span>Ready to collect</span><b className="d up">{money(claimable)}</b><em>wins waiting below</em></div>}
      </div>
      {bySport.length > 1 && (
        <div className="sum-split">
          <div className="gd-split-bar" role="img" aria-label={bySport.map((r) => `${r.sport} ${Math.round(r.share * 100)}%`).join(', ')}>
            {bySport.map((r, i) => <span key={r.sport} style={{ width: `${r.share * 100}%`, background: SHADES[i % SHADES.length] }} />)}
          </div>
          <div className="lg">{bySport.map((r, i) => <span key={r.sport}><i style={{ background: SHADES[i % SHADES.length] }} />{r.sport} <b>{Math.round(r.share * 100)}%</b></span>)}</div>
        </div>
      )}
    </section>
  );
}

function SettledCard({ positions, games }: { positions: Position[]; games: Map<string, Game> }) {
  const { own, reloadBook } = useGD();
  const { address, signTransaction } = useSolWallet();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Record<string, { t: string; sig?: string; err?: boolean }>>({});
  const s = settled(positions);
  const net = s.wonUsd - s.lostUsd;
  const doClaim = async (p: Position) => {
    if (!address) return;
    setBusy(p.pubkey);
    try {
      const sig = await claim(address, p, signTransaction);
      setMsg((m) => ({ ...m, [p.pubkey]: { t: `Collected ${money(p.payoutUsd)}.`, sig } }));
      setTimeout(reloadBook, 2000);
    } catch (e) { setMsg((m) => ({ ...m, [p.pubkey]: { t: e instanceof Error ? e.message : String(e), err: true } })); } finally { setBusy(null); }
  };
  const rows = [...s.won, ...s.lost].slice(0, 12);
  return (
    <div className="gd-card gd-bsec">
      <div className="hd"><h3>Settled</h3><span className="gd-tag">From your recent bets</span></div>
      <div className="gd-tot">
        <div><small>Won</small><b className="d up">{money(s.wonUsd)}</b></div>
        <div><small>Lost</small><b className="d dn">{money(s.lostUsd)}</b></div>
        <div><small>Net</small><b className={`d ${tone(net)}`}>{signed(net)}</b></div>
      </div>
      {!rows.length ? <p className="gd-empty">Bets land here once their game has a result: wins ready to collect, losses with what they cost.</p> : (
        <div className="gd-setl">
          {rows.map((p) => {
            const g = p.eventId ? games.get(p.eventId) : undefined;
            const win = p.claimable || p.claimed;
            const m = msg[p.pubkey];
            return (
              <div key={p.pubkey} className="row">
                <span className={`mk ${win ? 'w' : 'l'}`} aria-hidden>{win ? '✓' : '-'}</span>
                <span className="t">
                  <b>{sideLabel(p)}</b>
                  <span>{g ? gameName(g) : p.eventTitle ?? ''}{p.claimed ? ' · collected' : ''}</span>
                  {m && <span style={{ fontWeight: 600, color: m.err ? 'var(--dn)' : 'var(--up)' }}>{m.t} {m.sig && <a href={txUrl(m.sig)} target="_blank" rel="noreferrer" style={{ textDecoration: 'underline' }}>Receipt</a>}</span>}
                </span>
                {win && p.claimable && !p.claimed && own
                  ? <button type="button" className="gd-pill ink sm" disabled={busy === p.pubkey} onClick={() => void doClaim(p)}>{busy === p.pubkey ? 'Collecting…' : `Collect ${money(p.payoutUsd)}`}</button>
                  : <b className={`d ${win ? 'up' : 'dn'}`}>{win ? `+${money(p.claimed ? p.claimedUsd || p.payoutUsd : p.payoutUsd)}` : `−${money(p.costUsd)}`}</b>}
              </div>
            );
          })}
        </div>
      )}
      {s.claimableUsd > 0 && <p className="gd-note">{money(s.claimableUsd)} is ready to collect. A win you leave is collected for you automatically after 24 hours.</p>}
    </div>
  );
}

function useLiveBookOwner() {
  const [r, setR] = useState<{ owner: string | null; state: 'idle' | 'busy' | 'none' }>({ owner: null, state: 'busy' });
  useEffect(() => {
    let dead = false;
    fetch('/api/gd/livebook', { cache: 'no-store' }).then((x) => x.json())
      .then((j) => { if (!dead) setR(j?.owner ? { owner: String(j.owner), state: 'idle' } : { owner: null, state: 'none' }); })
      .catch(() => { if (!dead) setR({ owner: null, state: 'none' }); });
    return () => { dead = true; };
  }, []);
  return r;
}

/** Signed out: the title, sign-in, and a real book from the public feed in place of yours. */
function BookIntro() {
  const { watch } = useGD();
  const live = useLiveBookOwner();
  return (
    <>
      <section className="gd-mast">
        <div>
          <h1 className="d">My bets</h1>
          <p className="gd-lede">All your bets and their live scores, in one place.</p>
        </div>
        <div className="gd-mast-r">
          <SignInButton label="Sign in" />
          <Link href="/gameday#live" className="gd-pill glass">Browse games</Link>
          {live.owner && <button type="button" className="gd-pill glass" onClick={() => watch(live.owner)}>See their bets</button>}
        </div>
      </section>
      <DemoBook />
      <Preview owner={live.owner} state={live.state} />
    </>
  );
}

/** A real book, read only, so the page shows what it does before anyone signs in. */
function Preview({ owner, state }: { owner: string | null; state: 'idle' | 'busy' | 'none' }) {
  const { data } = useBook(owner);
  const now = useNow(30_000);
  const sum = useMemo(() => (data ? summarise(data.games, data.positions) : null), [data]);
  return (
    <div className="gd-bk-prev" aria-label="Someone’s live bets from the public feed">
      <h2 className="tag"><span className="gd-dot" />Someone else&rsquo;s live bets, read only. Not yours.</h2>
      {!sum ? <div className="sk">{state === 'none' ? <p className="gd-empty">No live bets to show right now.</p> : <SkBets n={2} />}</div>
        : !sum.games.length && !(data?.others?.length) ? <p className="gd-empty">All settled.</p> : (
        <>
          <div className="mini">
            <div><span>Worth now</span><b className="d">{money(sum.worth)}</b></div>
            <div><span>In play</span><b className="d">{money(sum.cost)}</b></div>
            <div><span>Payout if all are right</span><b className="d up">{money(sum.best)}</b></div>
          </div>
          {data && <p className="upd">Live value, updates with prices · {clockSec(data.now)}</p>}
          <div className="gd-bets">{sum.games.slice(0, 4).map((x) => <BetCard key={x.game.id} x={x} s={data?.scores[x.game.id]} now={now} theirs />)}</div>
        </>
      )}
    </div>
  );
}

/** The agent's own bets: what its pocket holds on Jupiter, read like any other book. */
function AgentBets() {
  const { view } = useAgent();
  const pocket = view && (view.status === 'on' || view.status === 'paused') ? view.swig?.pocket ?? null : null;
  const { data } = useBook(pocket);
  const now = useNow(30_000);
  const sum = useMemo(() => (data ? summarise(data.games, data.positions) : null), [data]);
  if (!pocket) return null;
  const pnl = sum ? sum.worth - sum.cost : 0;
  return (
    <section className="gd-sec" aria-labelledby="ab-h">
      <h2 id="ab-h" className="gd-sr">Agent&rsquo;s bets</h2>
      <Link href="/gameday/agent" className="gd-ag-strip">
        <Glyph size={34} />
        <span className="m"><span className="gd-ag-split"><b>Agent</b>{sum && sum.games.length > 0 ? <b className={tone(pnl)}>{signed(pnl)}</b> : <em>No open bets</em>}</span></span>
      </Link>
      {sum && sum.games.length > 0 && <div className="gd-bets">{sum.games.map((x) => <BetCard key={x.game.id} x={x} s={data?.scores[x.game.id]} now={now} />)}</div>}
    </section>
  );
}

export default function BookView() {
  const { board, book, owner, own, watching, watch } = useGD();
  const { address } = useSolWallet();
  const demoOn = useDemo().on;
  const now = useNow(30_000);
  const positions = useMemo(() => book?.positions ?? [], [book]);
  const others = useMemo(() => book?.others ?? [], [book]);
  const games = useMemo(() => book?.games ?? [], [book]);
  const scores = useMemo(() => ({ ...(board?.scores ?? {}), ...(book?.scores ?? {}) }), [board, book]);
  const sum = useMemo(() => summarise(games, positions), [games, positions]);
  const gameMap = useMemo(() => new Map(games.map((g) => [g.id, g])), [games]);
  const st = useMemo(() => settled(positions), [positions]);
  const oCost = others.reduce((a, p) => a + p.costUsd, 0);
  const oWorth = others.reduce((a, p) => a + (p.valueUsd ?? (p.sellPrice ?? 0) * p.contracts), 0);
  const oBest = others.reduce((a, p) => a + p.payoutUsd, 0);
  const bets = sum.games.reduce((a, x) => a + x.legs.length, 0) + others.length;
  const open = sum.games.length + others.length;
  // The game whose result moves the book most (the gap between its best and worst outcome), a live
  // one first: that is the game to watch right now.
  const swing = useMemo(() => {
    const gap = (x: GameExposure) => x.best - x.worst;
    const live = sum.games.filter((x) => x.game.live && !scores[x.game.id]?.ended);
    const top = [...(live.length ? live : sum.games)].sort((a, b) => gap(b) - gap(a))[0];
    return top ? { id: top.game.id, title: `${shortName(top.game.left.name)} v ${shortName(top.game.right.name)}`, usd: gap(top), live: live.includes(top) } : null;
  }, [sum, scores]);
  const day = longDay(now);
  return (
    <main className="gd-main" id="top">
      {!owner ? <BookIntro /> : (
        <>
          <section className="gd-mast">
            <div>
              <div className="k" style={{ marginBottom: 14 }}>{watching && !own ? `Viewing someone\u2019s bets · read only · ${day}` : day}</div>
              <h1 className="d">{own ? 'My bets' : 'Their bets'}</h1>
            </div>
            <div className="gd-mast-r">
              {own && <CashOutButton positions={positions} />}
              {watching && !own && <button type="button" className="gd-pill glass" style={{ height: 44, font: '600 14px var(--font-body)' }} onClick={() => watch(null)}>{address ? 'Back to your bets' : 'Stop watching'}</button>}
            </div>
          </section>

          {/* Your practice bets sit under your own title; while viewing someone else's book they stay out of it. */}
          {own && <DemoBook />}

          {!book ? <><SkPanel height={180} /><SkBets n={2} /></> : (
            <>
              {open > 0 ? (
                <Summary worth={sum.worth + oWorth} cost={sum.cost + oCost} best={sum.best + oBest} worst={sum.worst} swing={swing} bets={bets} games={sum.games.length} questions={others.length}
                  claimable={st.claimableUsd} bySport={sum.bySport} own={own} at={book.now} />
              ) : (
                <section className="gd-card gd-bk-empty">
                  <b className="d">No open bets.</b>
                  {own && <div className="go"><Link href="/gameday#live" className="gd-pill ink">See what&rsquo;s live</Link><Link href="/gameday/c/politics" className="gd-pill glass">Browse questions</Link></div>}
                </section>
              )}

              {sum.games.length > 0 && (
                <section className="gd-sec" aria-labelledby="bg-h">
                  <div className="gd-sh"><div><h2 id="bg-h">{own ? (demoOn ? 'Real bets' : 'Open bets') : 'Their open bets'}</h2></div></div>
                  <div className="gd-bets">{sum.games.map((x) => <BetCard key={x.game.id} x={x} s={scores[x.game.id]} now={now} />)}</div>
                </section>
              )}

              {own && <AgentBets />}

              {others.length > 0 && (
                <section className="gd-sec" aria-labelledby="bq-h">
                  <div className="gd-sh"><div><h2 id="bq-h">Questions</h2></div></div>
                  <div className="gd-bets">{others.slice(0, 12).map((p) => <QuestionCard key={p.pubkey} p={p} />)}</div>
                </section>
              )}

              {(st.won.length > 0 || st.lost.length > 0) && <SettledCard positions={positions} games={gameMap} />}
            </>
          )}

          <RecordSection owner={owner} mine={own} />
          <ActivitySection owner={owner} mine={own} />

        </>
      )}
    </main>
  );
}
