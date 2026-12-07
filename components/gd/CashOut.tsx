'use client';

// Cash out everything. Jupiter builds one transaction per open bet: a sale for each bet still in
// play (at most 3% under the current price) and a claim for each win waiting. The sheet lists every
// one with what it should bring back, then signs and sends them in turn after a single confirm, each
// row showing its own progress and receipt. A transaction that expired while waiting is rebuilt
// once and retried; anything else that fails stays listed with its reason.

import { useState } from 'react';
import { useSolWallet } from '@/components/sol/Wallet';
import { refreshBalances } from '@/lib/sol/balance';
import { txUrl } from '@/lib/sol/config';
import { buildCashOut, isExpired, money, runLeg } from '@/lib/gd/client';
import type { CashOutLeg, CashOutSkip, Position } from '@/lib/gd/types';
import { Sheet } from './Account';
import { Slide } from './Slide';
import { useGD } from './GD';

type Step = { state: 'wait' | 'signing' | 'sending' | 'done' | 'failed'; sig?: string; why?: string };

/** "Cash out all · $42.10": shown on your own book when there is something to sell or collect. */
export function CashOutButton({ positions }: { positions: Position[] }) {
  const [open, setOpen] = useState(false);
  const sellable = positions.filter((p) => !p.claimed && p.contracts > 0 && (p.claimable || (!p.marketResult && p.marketStatus === 'open' && p.sellPrice != null)));
  if (!sellable.length) return null;
  const value = sellable.reduce((a, p) => a + (p.claimable ? p.payoutUsd : (p.sellPrice ?? 0) * p.contracts), 0);
  return (
    <>
      <button type="button" className="gd-pill glass gd-cash-btn" onClick={() => setOpen(true)}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14" /></svg>
        Cash out all · {money(value)}
      </button>
      {open && <CashOutSheet count={sellable.length} onClose={() => setOpen(false)} />}
    </>
  );
}

function CashOutSheet({ count, onClose }: { count: number; onClose: () => void }) {
  const { address, signTransaction, kind, wallet } = useSolWallet();
  const { reloadBook } = useGD();
  const [legs, setLegs] = useState<CashOutLeg[] | null>(null);
  const [skipped, setSkipped] = useState<CashOutSkip[]>([]);
  const [steps, setSteps] = useState<Record<string, Step>>({});
  const [phase, setPhase] = useState<'idle' | 'building' | 'ready' | 'running' | 'done'>('idle');
  const [err, setErr] = useState('');
  const total = (legs ?? []).reduce((a, l) => a + (l.valueUsd ?? 0), 0);
  const failedSim = (legs ?? []).filter((l) => l.quote.simulation && !l.quote.simulation.ok);

  const build = async () => {
    if (!address) return;
    setPhase('building'); setErr('');
    try {
      const r = await buildCashOut(address);
      setSkipped(r.skipped);
      if (r.legs.length) { setLegs(r.legs); setSteps({}); setPhase('ready'); }
      else { setLegs(null); setPhase('idle'); setErr(r.skipped.length ? `None of your bets can be sold this second: ${r.skipped[0].why}` : 'There is nothing to sell or collect right now.'); }
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); setPhase('idle'); }
  };

  const run = async () => {
    if (!address || !legs) return;
    setPhase('running');
    let list = legs;
    let rebuilt = false;
    for (let i = 0; i < list.length; i++) {
      const leg = list[i];
      const key = leg.positionPubkey || String(i);
      if (steps[key]?.state === 'done') continue;
      setSteps((s) => ({ ...s, [key]: { state: 'signing' } }));
      try {
        const sig = await runLeg(leg, async (tx) => { const out = await signTransaction(tx); setSteps((s) => ({ ...s, [key]: { state: 'sending' } })); return out; });
        setSteps((s) => ({ ...s, [key]: { state: 'done', sig } }));
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (/cancelled/i.test(msg)) { setSteps((s) => ({ ...s, [key]: { state: 'failed', why: msg } })); break; }
        if (isExpired(e) && !rebuilt) {
          // Waiting on earlier rows let this one's blockhash run out: rebuild what is left, once.
          rebuilt = true;
          try {
            const fresh = (await buildCashOut(address)).legs;
            const byPk = new Map(fresh.map((f) => [f.positionPubkey, f]));
            list = list.map((l) => byPk.get(l.positionPubkey) ?? l);
            setLegs(list);
            i--; continue;
          } catch { /* fall through to marking it failed */ }
        }
        setSteps((s) => ({ ...s, [key]: { state: 'failed', why: msg } }));
      }
    }
    setPhase('done');
    setTimeout(() => { reloadBook(); void refreshBalances(address); }, 2500);
  };

  const done = Object.values(steps).filter((s) => s.state === 'done').length;
  const failed = Object.values(steps).filter((s) => s.state === 'failed').length;
  const backUsd = (legs ?? []).filter((l) => steps[l.positionPubkey]?.state === 'done').reduce((a, l) => a + (l.valueUsd ?? 0), 0);

  return (
    <Sheet label="Cash out everything" onClose={phase === 'running' ? () => {} : onClose}>
      <div className="gd-si">
        <h2 className="d">Cash out everything</h2>
        <p>Cashes out every open bet at no less than 3% under its live value, and collects every win. Each one is its own transaction{kind === 'wallet' ? `, so ${wallet?.name ?? 'your wallet app'} asks once per bet` : ''}.</p>
      </div>
      {!legs ? (
        <>
          <div className="gd-cash-sum"><b className="d">{count}</b><span>bet{count === 1 ? '' : 's'} to sell or collect</span></div>
          {err && <p className="gd-note err">{err}</p>}
          <button type="button" className="gd-pill ink" disabled={phase === 'building'} onClick={() => void build()}>{phase === 'building' ? 'Getting prices…' : 'See what I get back'}</button>
        </>
      ) : (
        <>
          <div className="gd-cash-list">
            {legs.map((l, i) => {
              const st = steps[l.positionPubkey || String(i)];
              return (
                <div key={l.positionPubkey || i} className={`gd-cash-row ${st?.state ?? 'wait'}`}>
                  <span className="mk" aria-hidden>{st?.state === 'done' ? '✓' : st?.state === 'failed' ? '!' : st?.state === 'signing' || st?.state === 'sending' ? <span className="gd-spin" /> : i + 1}</span>
                  <span className="t">
                    <b>{l.kind === 'claim' ? `Collect ${l.label}` : `Sell ${l.label}`}</b>
                    <span>{st?.state === 'failed' ? st.why : st?.state === 'done' && st.sig ? <a href={txUrl(st.sig)} target="_blank" rel="noreferrer">Receipt</a> : st?.state === 'signing' ? (kind === 'wallet' ? 'Approve in your wallet app…' : 'Confirming…') : st?.state === 'sending' ? 'Sending…' : l.eventTitle ?? ''}</span>
                  </span>
                  <b className="d">{l.valueUsd != null ? `${l.kind === 'claim' ? '' : '≈ '}${money(l.valueUsd)}` : '-'}</b>
                </div>
              );
            })}
          </div>
          {skipped.length > 0 && (
            <div className="gd-cash-list skip">
              {skipped.map((x) => (
                <div key={x.positionPubkey} className="gd-cash-row failed">
                  <span className="mk" aria-hidden>-</span>
                  <span className="t"><b>{x.label} stays open</b><span>{x.why}</span></span>
                  <b className="d" />
                </div>
              ))}
            </div>
          )}
          {failedSim.length > 0 && phase === 'ready' && <p className="gd-note warn">{failedSim.length} of these would not go through right now (the odds may have moved). They will be tried anyway; nothing is lost if one fails.</p>}
          {phase === 'done' ? (
            <>
              <p className={`gd-note ${failed ? 'warn' : 'news'}`} role="status">{done ? `Done: ${done} of ${legs.length}. About ${money(backUsd)} is on its way to your balance.` : 'Nothing went through.'}{failed ? ` ${failed} did not; you can try those again.` : ''}</p>
              <div className="gd-dialog-go">
                {failed > 0 && <button type="button" className="gd-pill glass" onClick={() => void build()}>Try the rest again</button>}
                <button type="button" className="gd-pill ink" onClick={onClose}>Done</button>
              </div>
            </>
          ) : phase === 'running' ? (
            <button type="button" className="gd-pill ink" disabled>{`Cashing out ${Math.min(done + failed + 1, legs.length)} of ${legs.length}…`}</button>
          ) : (
            <Slide label={`Slide to cash out about ${money(total)}`} a11y={`Cash out ${legs.length} bet${legs.length === 1 ? '' : 's'}, about ${money(total)}`} onConfirm={() => void run()} />
          )}
          <p className="gd-note" style={{ textAlign: 'center' }}>Prices move during play. Each sale is checked against its price when it is sent.</p>
        </>
      )}
    </Sheet>
  );
}
