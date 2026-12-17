'use client';

// Demo mode on the website: the banner on every screen, the practice ticket (opened in place of
// the real one while demo mode is on; it never calls a venue or a wallet), the practice book with
// each bet next to its live score, and the one-tap way in. State: lib/gd/demo.ts.

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { odds, isOver, money, periodLabel, signed, useNow, usePoll } from '@/lib/gd/client';
import { upDownSide } from '@/lib/gd/rounds';
import { isThin } from '@/lib/gd/odds';
import { cashOutDemo, DEMO_CASH, demoSellPrice, placeDemo, resetDemo, startDemo, stopDemo, useDemo, type DemoBet } from '@/lib/gd/demo';
import type { EventMarkets, EventView, Game, Mkt } from '@/lib/gd/types';
import { Logo } from './parts';
import { Slide } from './Slide';

const tidy = (t: string) => t.replace(/^[^:]{2,60}:\s+/, '').replace(/\s+vs\.?\s+/i, ' v ');
export const sideLabelOf = (m: Mkt, isYes: boolean) => upDownSide(m.title, isYes) ?? (isYes ? m.yesLabel || m.title : m.noLabel || `Not ${m.title}`);

/** The banner on every screen while demo mode is on. `?demo=1` in any link turns it on. */
export function DemoBanner() {
  const d = useDemo();
  const params = useSearchParams();
  useEffect(() => { if (params.get('demo') === '1') startDemo(); }, [params]);
  useEffect(() => {
    document.documentElement.classList.toggle('gd-demo-on', d.on);
    return () => document.documentElement.classList.remove('gd-demo-on');
  }, [d.on]);
  if (!d.on) return null;
  return (
    <div className="gd-demo-bar" role="status">
      <Link href="/gameday/book" className="bal" aria-label={`Practice balance ${money(d.cash)}, see your practice bets`}><span className="gd-demo-badge">Practice</span><b>{money(d.cash)}</b></Link>
      <span className="lbl">Demo mode, no real money</span>
      <button type="button" onClick={stopDemo}>End</button>
    </div>
  );
}

/** The way in: one tap, no sign-in. */
export function TryDemo({ className = '' }: { className?: string }) {
  const d = useDemo();
  if (d.on) return null;
  return (
    <button type="button" className={`gd-demo-try ${className}`} onClick={startDemo}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M8 5.5v13l10-6.5z" /></svg>
      Try with practice money
    </button>
  );
}

/** The ticket while demo mode is on: the live buy price, what it pays, and a practice bet. */
export function DemoTicket({ m, isYes, label: named, g, onClose, over = false }: { m: Mkt; isYes: boolean; label?: string; g?: Pick<Game, 'id'> & Partial<Pick<Game, 'left'>>; onClose: () => void; over?: boolean }) {
  const d = useDemo();
  const [amt, setAmt] = useState('5');
  const [err, setErr] = useState('');
  const [placed, setPlaced] = useState(false);
  const amount = Number(amt) || 0;
  const price = isYes ? m.price.buyYes : m.price.buyNo;
  const label = named ?? sideLabelOf(m, isYes);
  const pays = price && amount >= 1 ? amount / price : null;
  // A thin book (buy far above sell) would show a big loss the moment the bet is placed: the real
  // ticket refuses those prices, and so does practice.
  const thin = isThin(m.price);
  const block = over ? 'This game is over.' : m.status !== 'open' ? 'This market is closed.' : price == null || thin ? 'Few offers right now.' : amount > d.cash ? `You have ${money(d.cash)} of practice money.` : null;
  // A bet on a game follows the game's score in the practice book; anything else follows its market.
  const go = () => { const e = placeDemo(m, isYes, label, amount, price ?? 0, g?.left ? 'game' : 'market'); if (e) setErr(e); else setPlaced(true); };
  return (
    <section className="gd-card gd-ticket gd-demo-tk" role="dialog" aria-label={`Practice bet on ${label}`}>
      <span className="gd-handle" aria-hidden />
      <div className="gd-tk-head" style={{ alignItems: 'center' }}>
        <span className="gd-demo-chip">Practice</span>
        <h3 style={{ margin: 0, flex: 1 }}>{label}</h3>
        <button type="button" className="gd-x" aria-label="Close" onClick={onClose}>×</button>
      </div>
      {placed ? (
        <div className="gd-demo-done">
          <b>Practice bet placed</b>
          <span>{money(amount)} on {label} at {odds(price)}. Follow it next to the live score.</span>
          <div className="row"><Link href="/gameday/book" className="gd-pill ink" onClick={onClose}>See your practice bets</Link><button type="button" className="gd-pill glass" onClick={onClose}>Done</button></div>
        </div>
      ) : (
        <>
          <div className="gd-amt"><span>$</span><input aria-label="Practice amount in dollars" inputMode="decimal" value={amt} onChange={(e) => { setErr(''); setAmt(e.target.value.replace(/[^\d.]/g, '')); }} /></div>
          <div className="gd-adds">{[5, 10, 25].map((v) => <button key={v} type="button" className="gd-pill glass sm" onClick={() => setAmt(String(v))}>${v}</button>)}</div>
          <div className="gd-q">
            <div><span>Odds</span><b>{price != null && !thin ? odds(price) : 'Few offers'}</b></div>
            <div><span>Payout if right</span><b>{pays != null && !thin ? money(pays) : ''}</b></div>
          </div>
          {(block || err) && <p className="gd-note err" role="alert">{err || block}</p>}
          <Slide label={`Slide to bet ${money(amount, amount % 1 ? 2 : 0)} for practice`} a11y={`Practice bet, ${money(amount, amount % 1 ? 2 : 0)} on ${label}`} disabled={!!block || amount < 1} onConfirm={go} />
          <p className="gd-geo">Demo mode, no real money. Live odds. Cash out any time.</p>
        </>
      )}
    </section>
  );
}

function Row({ b, onValue }: { b: DemoBet; onValue: (id: string, v: number | null) => void }) {
  const market = b.kind === 'market';
  const { data: ev } = usePoll<EventView>(market ? null : `/api/gd/event/${encodeURIComponent(b.eventId)}`, 6_000);
  const { data: em } = usePoll<EventMarkets>(market ? `/api/gd/markets/${encodeURIComponent(b.eventId)}` : null, 5_000);
  const m = ev ? ev.markets.find((x) => x.id === b.marketId) ?? ev.game.winner.find((x) => x.id === b.marketId) : em?.markets.find((x) => x.id === b.marketId);
  const px = m ? demoSellPrice(m, b.isYes) : null;
  const value = px != null ? b.shares * px : null;
  const settled = !!m?.result;
  useEffect(() => { onValue(b.id, value); }, [b.id, value, onValue]);
  const g = ev?.game, s = ev?.score;
  const score = s?.left != null && s.right != null && !/\s/.test(s.left) ? `${s.left} : ${s.right}` : null;
  const pnl = value != null ? value - b.amount : null;
  // Selling now gets the best offer to buy, a little under the price paid: a fresh bet is worth less
  // than its stake by about the spread, not because anything went wrong.
  const spread = !settled && px != null && px < b.price - 0.0005;
  return (
    <article className="gd-card gd-demo-row">
      <span className="gd-demo-chip">Practice</span>
      <div className="game">
        {s && !isOver(s) && s.live && <span className="gd-dot" aria-hidden />}
        <span className="t">{g ? tidy(g.title) : em ? em.title : market ? 'Loading…' : 'Loading the game…'}{s ? ` · ${periodLabel(s)}` : ''}</span>
        {g && score && <span className="sc"><Logo t={g.left} size={18} /><b>{score}</b><Logo t={g.right} size={18} /></span>}
      </div>
      <div className="pick"><b>{b.label}</b><small>Staked {money(b.amount)}, bought at {odds(b.price)}</small></div>
      <div className="val">
        <span><small>{settled ? (px === 1 ? 'Won' : 'Lost') : 'Cash-out value'}</small><b className="d">{value != null ? money(value) : '…'}</b>{pnl != null && <em className={pnl >= 0 ? 'up' : 'dn'}>{signed(pnl)}</em>}</span>
      </div>
      {spread && <small className="why">Cash-out value includes the spread, so a new bet starts a little under its stake.</small>}
      <Slide label={`${settled ? 'Slide to collect' : 'Slide to cash out'}${value != null ? ` ${money(value)}` : ''}`} a11y={`${settled ? 'Collect' : `Cash out ${b.label}`}${value != null ? `, ${money(value)} of practice money` : ''}`}
        disabled={value == null} onConfirm={() => { if (value != null) cashOutDemo(b.id, value); }} />
      {!settled && <small className="live">Live value, updates with prices</small>}
    </article>
  );
}

/** The practice book: practice money, then each practice bet next to its game's live score. */
export function DemoBook() {
  const d = useDemo();
  useNow(30_000);
  const [vals, setVals] = useState<Record<string, number | null>>({});
  const onValue = (id: string, v: number | null) => setVals((x) => (x[id] === v ? x : { ...x, [id]: v }));
  if (!d.on) return null;
  const open = d.bets.filter((b) => b.status === 'open');
  const done = d.bets.filter((b) => b.status === 'cashed').slice(0, 6);
  const inPlay = open.reduce((a, b) => a + b.amount, 0);
  const worth = open.reduce((a, b) => a + (vals[b.id] ?? b.amount), 0);
  const total = d.cash + worth;
  return (
    <section className="gd-demo-book" aria-labelledby="dm-h">
      <div className="gd-sh"><div><h2 id="dm-h" className="gd-demo-h">Practice bets <span className="gd-demo-chip">Practice</span></h2></div></div>
      <div className="gd-demo-head">
        <div className="top"><b>Demo mode, no real money</b><button type="button" className="gd-pill glass sm" onClick={stopDemo}>End demo</button></div>
        <small>Practice money</small>
        <b className="d big">{money(total)}</b>
        <span className="chg">{signed(total - DEMO_CASH)} since you started</span>
        <div className="nums"><span><small>Cash</small><b>{money(d.cash)}</b></span><span><small>In play</small><b>{money(inPlay)}</b></span><span><small>Worth now</small><b>{money(worth)}</b></span></div>
      </div>
      {open.length === 0 ? (
        <div className="gd-card gd-demo-empty"><b>Tap any price on a live game to place a practice bet.</b><Link href="/gameday/live" className="gd-pill ink sm">Go to live games</Link></div>
      ) : open.map((b) => <Row key={b.id} b={b} onValue={onValue} />)}
      {done.length > 0 && (
        <ul className="gd-demo-done-list">
          {done.map((b) => { const x = (b.cashedValue ?? 0) - b.amount; return <li key={b.id}><span>{b.label}, cashed out {money(b.cashedValue ?? 0)}</span><b className={x >= 0 ? 'up' : 'dn'}>{signed(x)}</b></li>; })}
        </ul>
      )}
      {d.bets.length > 0 && <button type="button" className="gd-pill glass sm" style={{ justifySelf: 'start' }} onClick={resetDemo}>Start over with $100</button>}
    </section>
  );
}
