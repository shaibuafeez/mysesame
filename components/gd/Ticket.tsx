'use client';

// One order, start to finish: amount, the person's own limits, a venue quote simulated on Solana,
// an explicit wallet signature, then the fill.
//
// Quotes go stale fast. Jupiter builds each order on a recent blockhash, and with 200 ms slots
// Solana drops it about 30 seconds later. So a quote older than 15 seconds is replaced on its own
// (a few times, then it waits for a tap), and if the wallet popup stays open so long that the
// transaction expires, a fresh quote takes its place and the person signs again. Nothing is ever
// signed or retried for them: every order still needs their own tap and their wallet's signature.

import { useEffect, useRef, useState } from 'react';
import { useSolWallet } from '@/components/sol/Wallet';
import { dollarsOf, readiness, refreshBalances, SOL_PER_BET, useBalances } from '@/lib/sol/balance';
import { feesCovered } from '@/lib/sol/feeKeeper';
import { txUrl } from '@/lib/sol/config';
import {
  cashOutUsd, duration, eligibilityBlock, isExpired, limitBlock, money, orderStatus, quoteBuy, quoteSell, sellBlock, sideLabel,
  signAndExecute, timeToFinal, useNow,
} from '@/lib/gd/client';
import { isThin, oddsText } from '@/lib/gd/odds';
import { upDownSide } from '@/lib/gd/rounds';
import type { Game, Mkt, Position, Quote } from '@/lib/gd/types';
import { useGD } from './GD';
import { Logo } from './parts';
import Character from './Character';
import { openAddMoney, SignInButton } from './Account';
import { Slide } from './Slide';
import { DemoTicket, TryDemo } from './Demo';
import { useDemo } from '@/lib/gd/demo';
import { nameOf } from '@/lib/gd/people';

/** `label` names the side when the screen knows it better than the market does ("Bitcoin up at 21:40"). */
export type Pick = { kind: 'buy'; m: Mkt; isYes: boolean; label?: string } | { kind: 'sell'; p: Position };
/** TypeScript's Pick, renamed here because this file's `Pick` is the ticket's choice. */
type Pick2<T, K extends keyof T> = { [P in K]: T[P] };

/** Leaves about half of the transaction's ~30 second life for the wallet popup. */
const FRESH_MS = 15_000;
/** Fresh quotes fetched without a tap before the ticket waits for one. Each costs a venue call. */
const AUTO_REFRESH = 4;
type Phase = 'edit' | 'quoting' | 'quoted' | 'signing' | 'filling' | 'done';
type Why = 'tap' | 'auto' | 'expired';

const plain = (e: unknown) => {
  const m = e instanceof Error ? e.message : String(e);
  if (/insufficient|0x1\b|not enough/i.test(m)) return 'There is not enough money in your account for this bet, or not enough SOL for the network fee. Nothing was sent.';
  return m;
};

export function marketName(m: Mkt): string {
  const n = m.yesLabel && !/^yes$/i.test(m.yesLabel) ? m.yesLabel : m.title;
  // The venue writes totals as "O 221.5" and "U 221.5".
  return n.replace(/^O\s+(?=\d)/, 'Over ').replace(/^U\s+(?=\d)/, 'Under ');
}

/** `g` is the game, or for a question outside sports just its id (limits count per event). */
/** A bet copied from someone you follow: whose, and the price they got. */
export type Tail = { owner: string; price: number };

/** A filled buy, for announcing it (a live room tells the people watching). */
export type Placed = { marketId: string; eventId: string; isYes: boolean; pick: string; usd: number; price: number; signature: string };

type TicketProps = { pick: Pick; g: Pick2<Game, 'id'> & Partial<Pick2<Game, 'left' | 'right'>>; onClose: () => void; tail?: Tail | null; onPlaced?: (b: Placed) => void; over?: boolean };

/** In demo mode a buy opens the practice ticket, which never reaches a venue or a wallet. */
export default function Ticket(props: TicketProps) {
  const demo = useDemo();
  if (demo.on && props.pick.kind === 'buy') return <DemoTicket m={props.pick.m} isYes={props.pick.isYes} label={props.pick.label} g={props.g} onClose={props.onClose} over={props.over} />;
  return <RealTicket {...props} />;
}

function RealTicket({ pick, g, onClose, tail, onPlaced, over = false }: TicketProps) {
  const { address, signTransaction, kind, wallet } = useSolWallet();
  const { own, owner, elig, limits, spent, inGames, record, reloadBook, watching } = useGD();
  const now = useNow(1000);
  const [amt, setAmt] = useState('5');
  const [phase, setPhase] = useState<Phase>('edit');
  const [q, setQ] = useState<Quote | null>(null);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState<{ text: string; warn: boolean } | null>(null);
  const [autos, setAutos] = useState(0);
  const [sig, setSig] = useState<string | null>(null);
  const [final, setFinal] = useState<{ sig: string; ms: number | null | 'wait' } | null>(null);
  const [status, setStatus] = useState('sent');

  // A different market or position starts a clean ticket.
  const key = pick.kind === 'buy' ? `${pick.m.id}:${pick.isYes}` : pick.p.pubkey;
  const [shownKey, setShownKey] = useState(key);
  if (key !== shownKey) {
    setShownKey(key); setPhase('edit'); setQ(null); setErr(''); setNotice(null); setAutos(0); setSig(null); setFinal(null);
  }

  const amount = Number(amt);
  const isBuy = pick.kind === 'buy';
  const { data: bal } = useBalances(own ? address : null);
  const price = isBuy ? (pick.isYes ? pick.m.price.buyYes : pick.m.price.buyNo) : pick.p.sellPrice;
  // The odds shown are the buy price's, the same number as the button that opened this ticket.
  const shownOdds = isBuy && price != null && !isThin(pick.m.price) ? oddsText(price) : null;
  // A finished game takes no new bets, even while its markets wait to resolve at the venue.
  const closed = isBuy && over;
  const base = isBuy ? marketName(pick.m) : '';
  const isWin = isBuy && pick.m.type === 'moneyline' && !/^draw$/i.test(pick.m.title);
  const title = !isBuy ? sideLabel(pick.p)
    : pick.label ?? upDownSide(pick.m.title, pick.isYes) ?? (pick.isYes ? (isWin ? `${base} win` : base)
      : isWin ? `${base} not to win` : /^draw$/i.test(base) ? 'No draw' : `Not ${base}`);

  // Why the order cannot go ahead, checked in the order a person would want to hear it.
  const block = (() => {
    if (closed) return 'This game is over. Bets on it are closed.';
    if (watching && !own) return 'You are looking at someone else\'s bets. Sign in to place your own.';
    if (!address) return null; // the connect button stands in
    const e = eligibilityBlock(elig);
    if (e) return e;
    if (isBuy) {
      if (pick.m.status !== 'open') return 'This market is closed for now.';
      if (price == null) return 'Nobody is offering this side right now.';
      if (!(amount >= 5)) return 'The smallest bet is $5.';
      return limitBlock(amount, g.id, limits, spent, inGames);
    }
    return sellBlock(pick.p);
  })();

  const age = q ? Math.max(0, now - q.builtAt) : 0;
  const stale = q != null && age > FRESH_MS;
  const simBad = q?.simulation && !q.simulation.ok;

  // Money in the account, checked before a quote is even asked for: dollars for the bet, and a
  // little SOL for the network fee and deposit (lib/sol/balance.ts). Unknown balances never block.
  const ready = !own || !address || block ? 'ready' : readiness(bal, isBuy ? amount : 0);
  const fundNote = ready === 'needs-dollars' && bal
    ? `Your balance is ${money(dollarsOf(bal))}. Add money to bet ${money(amount)}.`
    : ready === 'needs-fees'
      // Signed-in accounts top up their own fee money from their dollars (lib/sol/feeKeeper.ts).
      ? kind === 'wallet'
        ? `Add a little SOL to ${wallet?.name ?? 'your wallet'} for network fees. Each bet needs about ${bal?.solUsd ? money(SOL_PER_BET * bal.solUsd) : '$1'}.`
        : feesCovered(bal) ? 'Getting your account ready. This takes a few seconds.' : 'Add money to place your first bet.'
      : null;

  const settingUp = ready === 'needs-fees' && kind !== 'wallet' && feesCovered(bal);
  /** What a fresh quote changed, said once, so a price never moves without the person seeing it. */
  const moved = (prev: Quote, next: Quote, why: Why) => {
    const lead = why === 'expired'
      ? `That quote ran out of time${kind === 'wallet' ? ' while your wallet app was open' : ''}, so nothing was sent. Here is a fresh one.`
      : isBuy ? 'Odds updated.' : 'Cash out updated.';
    // A buy is held to its lowest odds (its highest price); a cash out to its lowest amount.
    const words = (x: Quote) => isBuy ? oddsText(x.maxPrice) : money(x.minPrice != null ? (pick.p.contracts || 0) * x.minPrice : null);
    const a = words(prev), b = words(next);
    const line = a === '-' || b === '-' || a === b ? (isBuy ? 'Same odds.' : 'Same amount.')
      : isBuy ? `Now at least ${b}, were ${a}.` : `Now at least ${b}, was ${a}.`;
    return { text: `${lead} ${line}`, warn: why === 'expired' };
  };

  const getQuote = async (why: Why = 'tap') => {
    if (!owner || block || fundNote) return;
    const prev = q;
    setPhase('quoting'); setErr('');
    if (why === 'tap') { setQ(null); setNotice(null); setAutos(0); }
    // Age is counted on this device's clock from the moment the request left, never from the
    // server's clock: a phone set a minute wrong would otherwise see every quote as stale, or none.
    const askedAt = Date.now();
    try {
      const r = { ...(isBuy ? await quoteBuy(owner, pick.m, pick.isYes, amount) : await quoteSell(owner, pick.p)), builtAt: askedAt };
      setQ(r); setPhase('quoted');
      if (why !== 'tap' && prev) setNotice(moved(prev, r, why));
    } catch (e) {
      setErr(plain(e));
      setPhase(why !== 'tap' && prev ? 'quoted' : 'edit'); // the old quote stays, marked stale, with a refresh button
    }
  };

  // Replace a stale quote on its own while the ticket sits open and visible.
  const latest = useRef(getQuote);
  useEffect(() => { latest.current = getQuote; });
  useEffect(() => {
    if (phase !== 'quoted' || !q || simBad || autos >= AUTO_REFRESH) return;
    const t = setTimeout(() => {
      if (document.visibilityState !== 'visible') return;
      setAutos((n) => n + 1);
      void latest.current('auto');
    }, Math.max(0, FRESH_MS - (Date.now() - q.builtAt)));
    return () => clearTimeout(t);
  }, [phase, q, simBad, autos]);

  const sign = async () => {
    if (!q || stale || simBad || block) return;
    setPhase('signing'); setErr(''); setNotice(null);
    let sent: { signature: string; sentAt: number };
    try {
      sent = await signAndExecute(q, signTransaction);
    } catch (e) {
      if (isExpired(e)) { setAutos(0); void getQuote('expired'); return; }
      setErr(plain(e)); setPhase('quoted'); return;
    }
    if (isBuy) record(q.costUsd ?? amount);
    const s = sent.signature;
    setSig(s); setFinal({ sig: s, ms: 'wait' }); setStatus('sent'); setPhase('filling');
    void timeToFinal(s, sent.sentAt).then((ms) => setFinal((f) => (f?.sig === s ? { sig: s, ms } : f)));
    let st = 'sent';
    if (q.orderPubkey) {
      for (let i = 0; i < 10; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const o = await orderStatus(q.orderPubkey).catch(() => null);
        if (o?.status) { st = o.status; setStatus(st); }
        if (o?.status && /fill|success|complete|fail|cancel/i.test(o.status)) break;
      }
    }
    setStatus(st); setPhase('done');
    setTimeout(reloadBook, 1500);
    void refreshBalances(address);
    // A filled buy is announced (in a live room, to the people watching).
    if (isBuy && onPlaced && !/fail|cancel/i.test(st)) {
      const paid = q.costUsd ?? amount;
      onPlaced({ marketId: pick.m.id, eventId: pick.m.eventId, isYes: pick.isYes, pick: sideLabel({ marketTitle: pick.m.title, isYes: pick.isYes }), usd: paid, price: q.contracts ? paid / q.contracts : (price ?? 0), signature: s });
    }
  };

  const add = (n: number) => setAmt(String(Math.max(0, Math.round((Number(amt) || 0) + n))));

  const finalLine = final && final.sig === sig ? (
    <div className={`gd-final${final.ms === 'wait' ? ' wait' : final.ms == null ? ' off' : ''}`} aria-live="polite">
      <span className="dot" aria-hidden />
      <span className="t">
        {final.ms === 'wait' ? 'Confirming on Solana…'
          : final.ms == null ? 'Sent. Confirmation time was not measured this time.'
            : <>Final on Solana in <b>{duration(final.ms)}</b></>}
      </span>
      {typeof final.ms === 'number' && <span className="m">timed on this order</span>}
    </div>
  ) : null;

  const logoTeam = isBuy ? (pick.m.team ?? (g.left && pick.m.title === g.left.name ? g.left : g.right && pick.m.title === g.right.name ? g.right : null)) : null;
  const estimate = isBuy && price && amount >= 5 ? amount / price : null;
  return (
    <section className="gd-card gd-ticket" aria-label="Your bet">
      <span className="gd-handle" aria-hidden />
      <div className="gd-tk-head">
        {logoTeam && <Logo t={logoTeam} size={34} />}
        <div style={{ minWidth: 0 }}>
          <div className="k">{closed ? 'Settled' : isBuy ? `Your bet${shownOdds ? ` · odds ${shownOdds}` : ''}` : 'Cash out'}</div>
          <h3>{title}</h3>
          {!isBuy && <p className="sub">Cash out now for about {money(cashOutUsd(pick.p))}.</p>}
        </div>
        <button type="button" className="gd-x" aria-label="Close ticket" onClick={onClose}>×</button>
      </div>
      {isBuy && tail && (
        <div className="gd-tail">
          <span className="who"><Character owner={tail.owner} size={22} />Same as {nameOf(tail.owner)}</span>
          <span className="px">Their odds <b className="d">{oddsText(tail.price)}</b></span>
        </div>
      )}

      {closed ? (
        <>
          <p className="gd-note err">{block}</p>
          <button type="button" className="gd-pill ink" onClick={onClose}>Done</button>
        </>
      ) : phase === 'done' && sig ? (
        <>
          <div className="gd-payout">
            <span>{/fail|cancel|reject/i.test(status) ? (isBuy ? 'Bet not filled' : 'Cash out not filled') : /fill|success|complete/i.test(status) ? (isBuy ? 'Bet placed' : 'Cashed out') : (isBuy ? 'Bet sent · finishing up' : 'Cash out sent · finishing up')}</span>
            <b>{isBuy ? money(q?.payoutUsd ?? q?.contracts ?? null) : money(cashOutUsd(pick.p))}</b>
            <span>{isBuy ? 'returns if right' : 'about what you get back'}</span>
          </div>
          {finalLine}
          <p className="gd-note">It shows on your board in a few seconds. <a href={txUrl(sig)} target="_blank" rel="noreferrer">Receipt</a></p>
          <button type="button" className="gd-pill ink" onClick={onClose}>Done</button>
        </>
      ) : (
        <>
          {isBuy && (
            <>
              <div className="gd-amt">
                <button type="button" className="nb-step" aria-label="Five dollars less" disabled={(phase !== 'edit' && phase !== 'quoted') || amount <= 5} onClick={() => { setAmt(String(Math.max(5, Math.round(amount) - 5))); if (q) { setQ(null); setNotice(null); setPhase('edit'); } }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M5 12h14" /></svg>
                </button>
                <span>$</span>
                <input aria-label="Amount in US dollars" inputMode="decimal" value={amt} disabled={phase !== 'edit' && phase !== 'quoted'} style={{ ['--w' as string]: `${Math.max(1, amt.length)}ch` }}
                  onChange={(e) => { setAmt(e.target.value.replace(/[^\d.]/g, '')); if (q) { setQ(null); setNotice(null); setPhase('edit'); } }} />
                <button type="button" className="nb-step" aria-label="Five dollars more" disabled={phase !== 'edit' && phase !== 'quoted'} onClick={() => { add(5); if (q) { setQ(null); setNotice(null); setPhase('edit'); } }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
                </button>
              </div>
              <div className="gd-adds" aria-label="Add to amount">
                {[5, 10, 25].map((n) => <button key={n} type="button" className="gd-pill glass sm" disabled={phase !== 'edit' && phase !== 'quoted'} onClick={() => { add(n); if (q) { setQ(null); setNotice(null); setPhase('edit'); } }}>+${n}</button>)}
                <span className="lim">Max {money(limits.perOrder, 0)} per bet</span>
              </div>
              {!q && estimate != null && (
                <div className="gd-payout">
                  <span>Payout if right, about</span>
                  <b>{money(estimate)}</b>
                </div>
              )}
              {price != null && <p className="gd-px-why">Fees show before you confirm. Cash out any time before the result.</p>}
            </>
          )}

          {!isBuy && !q && <p className="gd-px-why">Cash out takes the live value now, before the result.</p>}
          {q && (
            <div className={`gd-q${phase === 'quoting' ? ' busy' : ''}`} aria-live="polite" aria-busy={phase === 'quoting'}>
              {isBuy ? (
                <>
                  <div><span>You pay</span><b>{money(q.costUsd ?? amount)}</b></div>
                  <div><span>Odds</span><b>{q.costUsd && q.payoutUsd ? (q.payoutUsd / q.costUsd).toFixed(2) : oddsText(q.maxPrice)}{q.maxPrice != null && q.costUsd && q.payoutUsd ? <small> at least {oddsText(q.maxPrice)}</small> : null}</b></div>
                  <div><span>Fees</span><b>{money(q.feeUsd)}</b></div>
                  <div><span>Payout if right</span><b>{money(q.payoutUsd ?? q.contracts)}</b></div>
                </>
              ) : (
                <>
                  <div><span>You get about</span><b>{money(cashOutUsd(pick.p))}</b></div>
                  <div><span>At least</span><b>{money(q.minPrice != null ? (pick.p.contracts || 0) * q.minPrice : null)}</b></div>
                  <div><span>Fees</span><b>{money(q.feeUsd)}</b></div>
                </>
              )}
              <div><span>Checked</span><b className={q.simulation ? (q.simulation.ok ? 'ok' : 'bad') : ''}>{q.simulation ? (q.simulation.ok ? 'Will go through' : 'Would fail') : 'Not checked'}</b></div>
            </div>
          )}
          {simBad && phase !== 'quoting' && <p className="gd-note err">{plain(q!.simulation!.error ?? 'This bet would not go through right now.')} Nothing was sent.</p>}
          {notice && phase !== 'quoting' && <p className={`gd-note ${notice.warn ? 'warn' : 'news'}`} role="status">{notice.text}</p>}
          {q && !simBad && (phase === 'quoting'
            ? <p className="gd-note">{isBuy ? 'Getting fresh odds…' : 'Getting a fresh cash out…'}</p>
            : phase === 'quoted' && stale && <p className="gd-note warn">{isBuy ? 'These odds are out of date.' : 'This cash out is out of date.'}</p>)}
          {fundNote && !block && (
            <div className="gd-ready" role="status">
              <p>{fundNote}</p>
              {!settingUp && <button type="button" className="gd-pill ink sm" onClick={openAddMoney}>Add money</button>}
            </div>
          )}
          {block ? <p className="gd-note err">{block}</p> : address && isBuy && !q && !fundNote && phase !== 'quoting' && (
            <span className="gd-ok-line"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>Inside your limits · {money(Math.max(0, limits.perDay - spent))} left today</span>
          )}
          {err && <p className="gd-note err" role="alert">{err}</p>}
          {phase === 'filling' && finalLine}

          {!address && !watching ? <><SignInButton label="Sign in to bet" /><TryDemo className="gd-tk-try" /><p className="gd-geo">Not available in the US, South Korea and a few other countries.</p></>
            : phase === 'quoting' ? (
              <button type="button" className="gd-pill ink" disabled>{isBuy ? (q ? 'Getting fresh odds…' : 'Getting your odds…') : 'Getting your cash out…'}</button>
            ) : !q || stale || simBad ? (
              <button type="button" className="gd-pill ink" disabled={!!block || !!fundNote || !own} onClick={() => void getQuote('tap')}>
                {stale || simBad ? (isBuy ? 'Get fresh odds' : 'Get a fresh cash out') : isBuy ? 'Review bet' : 'Review cash out'}
              </button>
            ) : phase === 'signing' || phase === 'filling' ? (
              <button type="button" className="gd-pill ink" disabled>
                {phase === 'signing' && kind === 'wallet' ? `Approve in ${wallet?.name ?? 'your wallet app'}…` : isBuy ? 'Placing your bet…' : 'Cashing out…'}
              </button>
            ) : (
              <Slide label={isBuy ? `Slide to bet ${money(q.costUsd ?? amount)}` : 'Slide to cash out'} a11y={isBuy ? `Place bet, ${money(q.costUsd ?? amount)}` : 'Cash out now'}
                disabled={!!block} onConfirm={() => void sign()} />
            )}
        </>
      )}
    </section>
  );
}
