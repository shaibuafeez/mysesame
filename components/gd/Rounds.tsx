'use client';

// Bitcoin up or down: World's back-to-back rounds (5 minutes, 15 minutes, an hour) on one live card.
//
// The line is the round's own price to beat, from World. The live price is Phoenix's BTC stream,
// moved onto the round's scale (rounds() in lib/gd/worldVenue.ts explains the offset), so the chart
// starts on the line and shows how far Bitcoin has moved since the round opened. The result is
// Chainlink's 60-second average at the close, which is why bets stop for the last minute: that
// minute is the one being averaged.

import { useEffect, useRef, useState } from 'react';
import { createLiveChart, type LiveChartHandle } from '@/lib/charts/liveChart';
import { displayTz, money, odds, useNow, usePoll } from '@/lib/gd/client';
import { useLockScroll } from '@/lib/gd/lockScroll';
import { clock, PERIOD_WORD, PERIODS, ROUND_LOCK_MS } from '@/lib/gd/rounds';
import type { PastRound, Round, RoundPeriod, Rounds } from '@/lib/gd/types';
import { phxListen } from '@/lib/perps/phxLive';
import { SkPanel } from './Loading';
import { Roll } from './Roll';
import Ticket, { type Pick } from './Ticket';

const usd0 = (v: number) => `$${Math.round(v).toLocaleString('en-US')}`;
const hhmm = (sec: number) => new Date(sec * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: displayTz() });
/** Within this share of the price, Phoenix and Chainlink can disagree on the side (measured: up to $37). */
const EVEN = 0.0006;

function BtcMark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="gd-rd-mark">
      <circle cx="16" cy="16" r="16" fill="#F7931A" />
      <g transform="rotate(14 16 16)" fill="#FFFFFF">
        <path fillRule="evenodd" d="M11.6 9h6.4c2.6 0 4.3 1.4 4.3 3.6 0 1.5-.8 2.6-2.1 3.1 1.7.4 2.8 1.7 2.8 3.5 0 2.5-1.9 3.8-4.8 3.8h-6.6V9Zm3 2.5v3.5h3c1.2 0 1.9-.7 1.9-1.75s-.7-1.75-1.9-1.75h-3Zm0 5.8v3.9h3.4c1.4 0 2.2-.7 2.2-1.95s-.8-1.95-2.2-1.95h-3.4Z" />
        <rect x="13.7" y="6.6" width="1.7" height="2.8" rx=".4" /><rect x="16.7" y="6.6" width="1.7" height="2.8" rx=".4" />
        <rect x="13.7" y="22.6" width="1.7" height="2.8" rx=".4" /><rect x="16.7" y="22.6" width="1.7" height="2.8" rx=".4" />
      </g>
    </svg>
  );
}

function Chevron({ up, size = 12 }: { up: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d={up ? 'M2.5 7.5 6 4l3.5 3.5' : 'M2.5 4.5 6 8l3.5-3.5'} />
    </svg>
  );
}

/** Phoenix's BTC mark price: streamed (about 17 a second), polled only while the stream is quiet.
 *  `onTick` sees every price at most 4 times a second; the returned value re-renders as often. */
function useBtc(onTick: (v: number, t: number) => void): number | null {
  const [px, setPx] = useState<number | null>(null);
  const tick = useRef(onTick);
  useEffect(() => { tick.current = onTick; });
  useEffect(() => {
    let last = 0, streamed = 0;
    const take = (v: number) => { const t = Date.now(); if (t - last < 250) return; last = t; tick.current(v, t); setPx(v); };
    const quit = phxListen('markPrice', 'BTC', (m) => { const v = Number(m.markPrice); if (v > 0) { streamed = Date.now(); take(v); } });
    const poll = setInterval(async () => {
      if (document.hidden || Date.now() - streamed < 4000) return;
      try {
        const j = await (await fetch('/api/phoenix/price?syms=BTC', { cache: 'no-store' })).json();
        const v = Number(j?.prices?.BTC);
        if (v > 0) take(v);
      } catch { /* the next poll tries again */ }
    }, 1500);
    return () => { quit(); clearInterval(poll); };
  }, []);
  return px;
}

/** A side picked from the card when another screen (a live stream) holds the bet slip. */
export type RoundPick = { m: Round['m']; isYes: boolean; label: string; roundId: string };

/** The live Bitcoin round. On Crypto it carries its own slip; in a live stream (`onPick`) it is one
 *  round length with no tabs, and the stream's slip takes the pick (`onLock` when betting closes). */
export function RoundsCard({ fixed, onPick, onLock }: { fixed?: RoundPeriod; onPick?: (p: RoundPick) => void; onLock?: () => void } = {}) {
  const { data } = usePoll<Rounds>('/api/gd/rounds', 3000);
  const [chosen, setPeriod] = useState<RoundPeriod>('5m');
  const period = fixed ?? chosen;
  const [pick, setPick] = useState<Pick | null>(null);
  const now = useNow(500);
  const r: Round | null = data?.live[period] ?? null;
  const off = r?.offset ?? null;

  // The chart: one per round, so a new round starts from its own open with a clean scale.
  const canvas = useRef<HTMLCanvasElement>(null);
  const chart = useRef<LiveChartHandle | null>(null);
  const roundKey = r ? `${r.id}:${r.toBeat}` : '';
  const live = useRef<{ r: Round | null; off: number | null }>({ r: null, off: null });
  useEffect(() => { live.current = { r, off }; });
  useEffect(() => {
    const cur = live.current.r;
    if (!canvas.current || !cur) return;
    const c = createLiveChart(canvas.current, { spanMs: (cur.closeTime - cur.openTime) * 1000, axisRight: 76 });
    c.setWindow({ t0: cur.openTime * 1000, t1: cur.closeTime * 1000, lockMs: ROUND_LOCK_MS });
    c.setTarget(cur.toBeat, cur.toBeat != null ? `To beat ${money(cur.toBeat)}` : '');
    c.setWinning('up');
    chart.current = c;
    return () => { c.destroy(); chart.current = null; };
  }, [roundKey]);
  // The line starts where the round did, on its price to beat (that is what the line is), then
  // Phoenix's minutes since the open on the round's scale, then the live stream.
  useEffect(() => {
    const cur = live.current.r, o = live.current.off;
    if (!chart.current || !cur || o == null || cur.toBeat == null) return;
    const t0 = cur.openTime * 1000;
    chart.current.push([{ t: t0, v: cur.toBeat }, ...(data?.chart ?? []).filter(([t]) => t > t0).map(([t, v]) => ({ t, v: v + o }))]);
  }, [data?.chart, roundKey, off]);

  // The final minute's running average: the minute Chainlink averages for the result.
  const fin = useRef<{ id: string; sum: number; n: number; from: number; to: number; told: number } | null>(null);
  const [avg, setAvg] = useState<{ id: string; v: number } | null>(null);
  const px = useBtc((v, t) => {
    const { r: cur, off: o } = live.current;
    if (!cur || o == null) return;
    chart.current?.push([{ t, v: v + o }]);
    const end = cur.closeTime * 1000;
    if (t >= end - ROUND_LOCK_MS && t < end) {
      if (fin.current?.id !== cur.id) fin.current = { id: cur.id, sum: 0, n: 0, from: t, to: t, told: 0 };
      const a = fin.current;
      a.sum += v + o; a.n++; a.to = t;
      // Shown once ten seconds of the minute are in, and refreshed once a second.
      if (a.to - a.from >= 10_000 && t - a.told >= 1000) { a.told = t; setAvg({ id: a.id, v: a.sum / a.n }); }
    }
  });

  const word = PERIOD_WORD[period];
  const past: PastRound[] = (data?.past[period] ?? []).slice(0, 10);
  const last = past[0];
  const lastFresh = !!last && last.up != null && now / 1000 - last.closeTime < 120;
  const tabs = (
    <div className="gd-seg" role="group" aria-label="Round length">
      {PERIODS.map((p) => <button key={p} type="button" aria-pressed={p === period} onClick={() => { setPeriod(p); setPick(null); }}>{PERIOD_WORD[p]}</button>)}
    </div>
  );

  if (!data) return <SkPanel height={520} />;
  const end = r ? r.closeTime * 1000 : 0;
  const left = end - now;
  const over = !!r && left <= 0;
  const locked = !!r && left <= ROUND_LOCK_MS;
  const aligned = px != null && off != null ? px + off : null;
  const delta = aligned != null && r?.toBeat != null ? aligned - r.toBeat : null;
  const even = delta != null && Math.abs(delta) < (r?.toBeat ?? 0) * EVEN;
  const tone = delta == null || even ? 'even' : delta > 0 ? 'up' : 'dn';
  const f = avg && r && avg.id === r.id ? avg.v : null;
  const ends = r ? hhmm(r.closeTime) : '';
  // The ticket follows the live round: closed for the final minute and whenever the round moves on.
  const shown: Pick | null = pick?.kind === 'buy' && r && pick.m.id === r.m.id && !locked ? { ...pick, m: r.m } : null;

  const card = (
        <section className={`gd-card gd-rd${onPick ? ' bare' : ''}`} aria-label="Bitcoin up or down">
          <header className="gd-rd-top">
            <div className="who">
              <BtcMark />
              <div>
                <h2 className="d">Bitcoin</h2>
                <span>Up or down, a new round every {period === '1h' ? 'hour' : word}</span>
              </div>
            </div>
            {lastFresh && <span className={`gd-rd-last ${last.up ? 'up' : 'dn'}`}><Chevron up={!!last.up} />Last round: {last.up ? 'Up' : 'Down'}</span>}
            {!fixed && tabs}
          </header>

          {!r ? <p className="gd-rd-empty">No {word} round is open right now. The next one shows here as soon as it opens.</p> : (
            <>
              <div className={`gd-rd-now${locked ? ' lock' : ''}`}>
                <b className="d px"><Roll text={aligned != null ? usd0(aligned) : '-'} /></b>
                <b className="d clk">{clock(left)}</b>
                <span className={`gd-rd-dl ${tone}`}>
                  {delta != null && !even && <Chevron up={delta > 0} />}
                  <span>{delta == null ? 'Waiting for the live price' : even ? 'Right on the price to beat' : `${money(Math.abs(delta))} ${delta > 0 ? 'above' : 'below'} the price to beat`}</span>
                </span>
                <span className="sub">{over ? 'Round over' : locked ? 'Final minute' : `Ends ${ends}`}</span>
              </div>

              <div className="gd-rd-chart">
                <canvas ref={canvas} role="img" aria-label={`Bitcoin since ${hhmm(r.openTime)}, against the price to beat${r.toBeat != null ? ` of ${money(r.toBeat)}` : ''}`} />
              </div>

              {locked ? (
                <div className="gd-rd-final" role="status">
                  <span><b>Bets closed.</b> {over ? 'The next round is starting.' : 'The result is the average price over this minute.'}</span>
                  {f != null && !over && <span className="avg">Averaging about <b className="d">{usd0(f)}</b></span>}
                </div>
              ) : (
                <div className="gd-rd-bets">
                  {([true, false] as const).map((yes) => {
                    // A round's book is often wide, and each side's offer is the real price to pay,
                    // so a side is only off when nobody is offering it at all.
                    const p = yes ? r.m.price.buyYes : r.m.price.buyNo;
                    const off2 = p == null || p >= 0.99 || p <= 0.01;
                    const label = `Bitcoin ${yes ? 'up' : 'down'}, ends ${ends}`;
                    return (
                      <button key={String(yes)} type="button" className={`gd-rd-b ${yes ? 'up' : 'dn'}`} disabled={off2}
                        aria-pressed={shown?.kind === 'buy' && shown.isYes === yes} aria-label={`${label}, odds ${off2 ? 'not available' : odds(p)}`}
                        onClick={() => (onPick ? onPick({ m: r.m, isYes: yes, label, roundId: r.id }) : setPick({ kind: 'buy', m: r.m, isYes: yes, label }))}>
                        <span className="s"><Chevron up={yes} size={14} />{yes ? 'Up' : 'Down'}</span>
                        <b className="d">{off2 ? <small>Few offers</small> : <Roll text={odds(p)} />}</b>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}

          <footer className="gd-rd-foot">
            {past.length > 0 && (
              <div className="hist" aria-label={`Last ${past.length} ${word} rounds, newest last: ${[...past].reverse().map((x) => (x.up ? 'up' : x.up === false ? 'down' : 'open')).join(', ')}`}>
                {[...past].reverse().map((x) => (
                  <i key={x.id} className={x.up ? 'up' : x.up === false ? 'dn' : ''}
                    title={`${hhmm(x.openTime)} to ${hhmm(x.closeTime)}: ${x.up ? 'Up' : x.up === false ? 'Down' : 'Waiting'}${x.close != null ? `, ended ${money(x.close)}` : ''}`}>
                    {x.up != null && <Chevron up={x.up} size={10} />}
                  </i>
                ))}
                <span>Last {past.length}</span>
              </div>
            )}
            <span className="src">Live price from Phoenix. Result from Chainlink.</span>
          </footer>
        </section>
  );
  if (onPick) return <><LockWatch id={r?.id ?? ''} locked={locked} onLock={onLock} />{card}</>;
  return (
    <div className="gd-mcols gd-rd-wrap">
      <div className="gd-mleft">{card}</div>
      <aside className="gd-rail">
        {shown && <button type="button" className="gd-tk-scrim" aria-label="Close ticket" onClick={() => setPick(null)} />}
        <div className={`gd-tkwrap${shown ? '' : ' idle'}`}>
          {shown && r ? <Ticket pick={shown} g={{ id: r.id }} onClose={() => setPick(null)} /> : (
            <section className="gd-card gd-ticket">
              <div className="k">Bet slip</div>
              <h3 style={{ margin: 0 }}>Pick up or down to see what it returns.</h3>
            </section>
          )}
        </div>
      </aside>
      <ScrollLock on={!!shown} />
    </div>
  );
}

function ScrollLock({ on }: { on: boolean }) { useLockScroll(on); return null; }

/** Tells the screen holding the slip when betting on the round closes, or the round moves on. */
function LockWatch({ id, locked, onLock }: { id: string; locked: boolean; onLock?: () => void }) {
  const was = useRef({ id, locked });
  useEffect(() => {
    if ((locked && !was.current.locked) || id !== was.current.id) onLock?.();
    was.current = { id, locked };
  }, [id, locked, onLock]);
  return null;
}
