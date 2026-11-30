'use client';

// A wallet's record. Jupiter's profile (right and wrong calls, realized profit, volume), realized
// profit and loss drawn over time, and every order, sale, win and loss as a timeline grouped by day,
// each with its receipt on Solana.

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { txUrl } from '@/lib/sol/config';
import { cents, compact, money, moreActivity, signed, usePnl, useRecord } from '@/lib/gd/client';
import type { Activity, PnlPoint } from '@/lib/gd/types';
import { Updating } from './Loading';

const tone = (n: number) => (n > 0.004 ? 'up' : n < -0.004 ? 'dn' : '');
const day = (unix: number) => new Date(unix * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

/** Realized P&L as a line over time, with a zero line and a finger-follow readout. */
/** `quiet` hides the running total until a finger is on the line, for places that already show
 *  Jupiter's own profit figure (the two are tallied differently and rarely match to the cent). */
export function PnlChart({ points, height = 180, caption, quiet }: { points: PnlPoint[]; height?: number; caption?: string; quiet?: boolean }) {
  const W = 600, H = height, pad = 8;
  const [hover, setHover] = useState<number | null>(null);
  const box = useRef<SVGSVGElement>(null);
  const { path, area, zeroY, xs, ys, up } = useMemo(() => {
    const t0 = points[0].at, t1 = points[points.length - 1].at || t0 + 1;
    const vals = points.map((p) => p.usd);
    const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
    const span = hi - lo || 1;
    const x = (t: number) => pad + ((t - t0) / (t1 - t0 || 1)) * (W - pad * 2);
    const y = (v: number) => pad + (1 - (v - lo) / span) * (H - pad * 2);
    const xs = points.map((p) => x(p.at)), ys = points.map((p) => y(p.usd));
    // Steps, not slopes: realized P&L changes at the moment a bet settles, not in between.
    let d = `M${xs[0]},${ys[0]}`;
    for (let i = 1; i < xs.length; i++) d += `H${xs[i]}V${ys[i]}`;
    const zeroY = y(0);
    return { path: d, area: `${d}V${zeroY}H${xs[0]}Z`, zeroY, xs, ys, up: vals[vals.length - 1] >= 0 };
  }, [points, H]);
  const onMove = (e: React.PointerEvent) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    for (let i = 1; i < xs.length; i++) if (Math.abs(xs[i] - px) < Math.abs(xs[best] - px)) best = i;
    setHover(best);
  };
  const h = hover ?? points.length - 1;
  const col = up ? 'var(--up)' : 'var(--dn)';
  return (
    <div className="gd-pnl">
      <div className="gd-pnl-read">
        {quiet && hover == null ? <b className="d" style={{ fontSize: 15, letterSpacing: 0 }}>Profit over time</b> : <b className={`d ${tone(points[h].usd)}`}>{signed(points[h].usd)}</b>}
        <span>{hover == null ? (caption ?? `realized, ${day(points[0].at)} to ${day(points[points.length - 1].at)}`) : `by ${day(points[h].at)}`}</span>
      </div>
      <div className="gd-pnl-plot">
      <svg ref={box} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ height: H }} onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img"
        aria-label={`Realized profit and loss, from ${day(points[0].at)} to ${day(points[points.length - 1].at)}, ending at ${signed(points[points.length - 1].usd)}`}>
        <defs>
          <linearGradient id="gd-pnl-g" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={up ? '#1F8A57' : '#B8442B'} stopOpacity=".22" />
            <stop offset="1" stopColor={up ? '#1F8A57' : '#B8442B'} stopOpacity="0" />
          </linearGradient>
        </defs>
        <line x1={0} x2={W} y1={zeroY} y2={zeroY} stroke="rgba(18,17,16,.14)" strokeDasharray="4 5" vectorEffect="non-scaling-stroke" />
        <path d={area} fill="url(#gd-pnl-g)" className="gd-pnl-area" />
        <path d={path} fill="none" stroke={col} strokeWidth="2.2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" className="gd-pnl-line" />
        {hover != null && <line x1={xs[h]} x2={xs[h]} y1={0} y2={H} stroke="rgba(18,17,16,.25)" vectorEffect="non-scaling-stroke" />}
      </svg>
      {/* The marker sits outside the stretched SVG so it stays a circle at any width. */}
      <i className="gd-pnl-dot" style={{ left: `${(xs[h] / W) * 100}%`, top: ys[h], borderColor: col }} aria-hidden />
      </div>
      <div className="gd-pnl-ax"><span>{day(points[0].at)}</span><span>{day(points[points.length - 1].at)}</span></div>
    </div>
  );
}

/** The record card: right and wrong calls as a ring, profit, volume, and the P&L line. */
export function RecordSection({ owner, mine }: { owner: string; mine: boolean }) {
  const { data, err } = useRecord(owner);
  const { data: line } = usePnl(owner);
  const p = data?.profile;
  const n = p ? p.correct + p.wrong : 0;
  const rate = p && n > 0 ? p.correct / n : null;
  const R = 46;
  // The arc draws itself in once the numbers arrive.
  const [drawn, setDrawn] = useState(0);
  useEffect(() => { if (rate == null) return; const t = requestAnimationFrame(() => setDrawn(rate)); return () => cancelAnimationFrame(t); }, [rate]);
  return (
    <section className="gd-sec" aria-labelledby="rec-h">
      <div className="gd-sh">
        <div><span className="sub">Every settled bet, across Jupiter Predict</span><h2 id="rec-h">{mine ? 'Your record' : 'Their record'}</h2></div>
        <span className="gd-tag r">A record is history, not a tip</span>
      </div>
      {err && !data ? <Updating /> : (
        <div className="gd-card gd-rec">
          <div className="gd-rec-l">
            <div className="gd-recring" role="img" aria-label={rate != null ? `${Math.round(rate * 100)}% of settled bets right` : 'No settled bets yet'}>
              <svg viewBox="0 0 110 110" width="128" height="128">
                <circle cx="55" cy="55" r={R} fill="none" stroke="var(--track)" strokeWidth="10" />
                {rate != null && <path d="M55 9a46 46 0 1 1 0 92a46 46 0 1 1 0-92" fill="none" stroke="var(--ink)" strokeWidth="10" strokeLinecap={rate > .04 ? 'round' : 'butt'} pathLength={100} strokeDasharray={`${drawn * 100} 100`} className="gd-ring-arc" />}
              </svg>
              <span className="mid"><b className="d">{rate != null ? `${Math.round(rate * 100)}%` : '–'}</b><small>right</small></span>
            </div>
            <div className="nums">
              <div><small>Record</small><b className="d">{!data ? <span className="gd-sk" style={{ width: 90, height: 30 }} /> : p ? <>{p.correct}<i>–</i>{p.wrong}</> : '–'}</b><span>right – wrong</span></div>
              <div><small>Profit</small><b className={`d ${p ? tone(p.realizedPnlUsd) : ''}`}>{p ? signed(p.realizedPnlUsd) : '–'}</b><span>realized</span></div>
              <div><small>Volume</small><b className="d">{p ? compact(p.volumeUsd) : '–'}</b><span>{p ? `${p.trades} trade${p.trades === 1 ? '' : 's'}` : ''}</span></div>
            </div>
          </div>
          <div className="gd-rec-r">
            {!line ? <span className="gd-sk" style={{ height: 200 }} />
              : line.pnl.length > 2 ? <PnlChart points={line.pnl} caption={line.source === 'jupiter' || line.total <= line.covered ? 'realized, since the first settled bet' : `realized over the latest entries, ${day(line.pnl[0].at)} to ${day(line.pnl[line.pnl.length - 1].at)}`} />
                : <p className="gd-empty">The profit line starts once a bet settles: a win collected, a loss, or a sale.</p>}
            {line && line.pnl.length > 2 && line.source === 'history' && line.total > line.covered && <p className="gd-note">The line covers the latest {line.covered} of {line.total.toLocaleString('en-US')} entries, so it starts at zero there. Profit on the left counts everything.</p>}
          </div>
        </div>
      )}
    </section>
  );
}

const WORD: Record<Activity['kind'], string> = { placed: 'Placed', filled: 'Bought', sold: 'Sold', refunded: 'Not filled', lost: 'Lost', collected: 'Collected' };

function pickOf(a: Activity) {
  const t = a.marketTitle || 'a market';
  if (/^draw$/i.test(t)) return a.isYes ? 'Draw' : 'No draw';
  return a.isYes ? t : `Not ${t}`;
}

function Icon({ k }: { k: Activity['kind'] }) {
  const p = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  if (k === 'collected') return <svg {...p}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
  if (k === 'lost') return <svg {...p}><path d="M6 12h12" /></svg>;
  if (k === 'sold') return <svg {...p}><path d="M7 7l10 10M17 9v8H9" /></svg>;
  if (k === 'refunded') return <svg {...p}><path d="M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4" /></svg>;
  if (k === 'placed') return <svg {...p}><circle cx="12" cy="12" r="1.2" /><circle cx="6" cy="12" r="1.2" /><circle cx="18" cy="12" r="1.2" /></svg>;
  return <svg {...p}><path d="M17 17L7 7M7 15V7h8" /></svg>;
}

function Row({ a }: { a: Activity & { run?: number } }) {
  const amount = a.kind === 'filled' ? `−${money(a.costUsd)}` : a.kind === 'sold' ? `+${money(a.proceedsUsd)}` : a.kind === 'collected' ? `+${money(a.payoutUsd)}` : a.kind === 'lost' ? (a.pnlUsd != null ? money(a.pnlUsd) : '$0.00') : a.kind === 'refunded' ? 'Returned' : money(a.costUsd || null);
  const detail = a.kind === 'filled' ? `${a.contracts.toLocaleString('en-US', { maximumFractionDigits: 2 })} shares at ${cents(a.price)}${a.feeUsd ? ` · fee ${money(a.feeUsd)}` : ''}`
    : a.kind === 'sold' ? `${a.contracts.toLocaleString('en-US', { maximumFractionDigits: 2 })} shares at ${cents(a.price)}${a.pnlUsd != null ? ` · ${signed(a.pnlUsd)}` : ''}`
      : a.kind === 'collected' ? `${a.contracts.toLocaleString('en-US', { maximumFractionDigits: 2 })} winning shares at $1${a.pnlUsd != null ? ` · ${signed(a.pnlUsd)}` : ''}`
        : a.kind === 'lost' ? 'This side did not win'
          : a.kind === 'refunded' ? (a.run && a.run > 1 ? 'The price moved before they filled. Nothing was spent.' : 'The price moved before it filled. Nothing was spent.')
            : 'Waiting to fill';
  return (
    <div className={`gd-act ${a.kind}`}>
      <span className="ic"><Icon k={a.kind} /></span>
      <span className="t">
        <b>{a.run && a.run > 1 ? `${a.run} orders not filled` : `${WORD[a.kind]} ${pickOf(a)}`}</b>
        <span>{a.eventId ? <Link href={`/gameday/${encodeURIComponent(a.eventId)}`}>{a.eventTitle || 'Open the game'}</Link> : a.eventTitle}</span>
        <span className="dt">{detail}</span>
      </span>
      <span className="r">
        <b className={`d ${a.kind === 'collected' || a.kind === 'sold' ? 'up' : a.kind === 'lost' ? 'dn' : ''}`}>{amount}</b>
        <span>{new Date(a.at * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}{a.signature && <> · <a href={txUrl(a.signature)} target="_blank" rel="noreferrer">Receipt</a></>}</span>
      </span>
    </div>
  );
}

function dayLabel(unix: number, now: number) {
  const d = new Date(unix * 1000); d.setHours(0, 0, 0, 0);
  const t = new Date(now); t.setHours(0, 0, 0, 0);
  const diff = Math.round((t.getTime() - d.getTime()) / 86400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== t.getFullYear() ? { year: 'numeric' } : {}) });
}

/** Every order, sale, win and loss, newest first, grouped by day, with receipts. */
export function ActivitySection({ owner, mine }: { owner: string; mine: boolean }) {
  const { data, err } = useRecord(owner);
  const [extra, setExtra] = useState<{ owner: string; rows: Activity[]; next: number; more: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<'all' | 'wins' | 'losses' | 'bets'>('all');
  const ex = extra?.owner === owner ? extra : null;
  const rows = useMemo(() => {
    const all = [...(data?.activity ?? []), ...(ex?.rows ?? [])];
    const seen = new Set<string>();
    return all.filter((a) => (seen.has(a.id) ? false : (seen.add(a.id), true)))
      .filter((a) => kind === 'all' || (kind === 'wins' ? a.kind === 'collected' || (a.kind === 'sold' && (a.pnlUsd ?? 0) > 0) : kind === 'losses' ? a.kind === 'lost' || (a.kind === 'sold' && (a.pnlUsd ?? 0) < 0) : a.kind === 'filled' || a.kind === 'placed'));
  }, [data, ex, kind]);
  const [shown, setShown] = useState(15);
  const [now] = useState(() => Date.now());
  // Orders that never filled come in runs (a price moved, the order was returned): one line per run.
  const folded = useMemo(() => {
    const out: (Activity & { run?: number })[] = [];
    for (const a of rows) {
      const last = out[out.length - 1];
      if (a.kind === 'refunded' && last?.kind === 'refunded' && dayLabel(last.at, now) === dayLabel(a.at, now)) { last.run = (last.run ?? 1) + 1; continue; }
      out.push({ ...a });
    }
    return out;
  }, [rows, now]);
  const groups = useMemo(() => {
    const m: { label: string; rows: (Activity & { run?: number })[] }[] = [];
    for (const a of folded.slice(0, shown)) {
      const l = dayLabel(a.at, now);
      if (m[m.length - 1]?.label === l) m[m.length - 1].rows.push(a); else m.push({ label: l, rows: [a] });
    }
    return m;
  }, [folded, shown, now]);
  const more = ex ? ex.more : !!data?.hasMore;
  const loadMore = async () => {
    setBusy(true);
    try {
      const next = ex?.next ?? 100;
      const r = await moreActivity(owner, next);
      setExtra({ owner, rows: [...(ex?.rows ?? []), ...r.activity], next: next + 100, more: r.hasMore });
    } catch { /* the button stays, the person can try again */ } finally { setBusy(false); }
  };
  return (
    <section className="gd-sec" aria-labelledby="act-h">
      <div className="gd-sh">
        <div><span className="sub">{data ? `${data.total.toLocaleString('en-US')} entries on Jupiter Predict` : 'Orders, sales, wins and losses'}</span><h2 id="act-h">{mine ? 'Your activity' : 'Their activity'}</h2></div>
        <div className="gd-seg r" role="group" aria-label="Show">
          {(['all', 'bets', 'wins', 'losses'] as const).map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{k === 'all' ? 'All' : k === 'bets' ? 'Bets' : k === 'wins' ? 'Wins' : 'Losses'}</button>)}
        </div>
      </div>
      <div className="gd-card gd-acts">
        {err && !data ? <div style={{ padding: 22 }}><Updating /></div>
          : !data ? <div style={{ padding: 22, display: 'grid', gap: 14 }}>{[0, 1, 2].map((i) => <span key={i} className="gd-sk" style={{ height: 52 }} />)}</div>
            : !groups.length ? <p className="gd-empty" style={{ padding: 22 }}>{kind === 'all' ? 'Nothing yet. Every bet, sale and win shows up here with its receipt.' : 'Nothing in this view yet.'}</p>
              : groups.map((g) => (
                <div key={g.label} className="gd-act-day">
                  <div className="k">{g.label}</div>
                  {g.rows.map((a) => <Row key={a.id} a={a} />)}
                </div>
              ))}
        {folded.length > shown ? <button type="button" className="gd-showall" onClick={() => setShown((n) => n + 25)}>Show more</button>
          : more && data && <button type="button" className="gd-showall" disabled={busy} onClick={() => void loadMore()}>{busy ? 'Loading…' : 'Show older'}</button>}
      </div>
    </section>
  );
}
