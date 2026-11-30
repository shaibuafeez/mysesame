'use client';

// Trade: long or short SOL, BTC and ETH on Jupiter Perps, paid from the same dollar balance as bets.
// The person signs a request with their own wallet; Jupiter's keepers fill it at the oracle price
// within seconds (lib/perps/perps.ts). Plain words on screen: a boost instead of leverage, "ends
// at" instead of liquidation price, "cash out" instead of close.

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createLiveChart, type LiveChartHandle } from '@/lib/charts/liveChart';
import { useSolWallet } from '@/components/sol/Wallet';
import { useBalances, refreshBalances } from '@/lib/sol/balance';
import { eligibilityBlock, money, signed, usePoll } from '@/lib/gd/client';
import { useLockScroll } from '@/lib/gd/lockScroll';
import type { PerpMarket, PerpPosition, Range, Side, Sym } from '@/lib/perps/perps';
import { useGD } from './GD';
import { SignInButton } from './Account';

const LEVS = [2, 5, 10, 20] as const;
const RANGES: Range[] = ['15M', '1H', '1D', '1W', '1M'];
const FEE = 0.0006;
const MIN = 10;

// ── marks ───────────────────────────────────────────────────────────────────────────────────────

export function CoinMark({ sym, size = 24 }: { sym: Sym; size?: number }) {
  if (sym === 'BTC') return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden><circle cx="16" cy="16" r="16" fill="#F7931A" /><text x="16" y="22.5" textAnchor="middle" fontFamily="-apple-system, system-ui, sans-serif" fontSize="19" fontWeight="800" fill="#FFFFFF" transform="rotate(14 16 16)">₿</text></svg>
  );
  if (sym === 'ETH') return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden><circle cx="16" cy="16" r="16" fill="#627EEA" /><path d="M16.5 5v8.1l6.8 3.1z" fill="#FFF" fillOpacity=".6" /><path d="M16.5 5L9.7 16.2l6.8-3.1z" fill="#FFF" /><path d="M16.5 21.4V27l6.8-9.4z" fill="#FFF" fillOpacity=".6" /><path d="M16.5 27v-5.6l-6.8-3.8z" fill="#FFF" /><path d="M16.5 20.1l6.8-3.9-6.8-3.1z" fill="#FFF" fillOpacity=".2" /><path d="M9.7 16.2l6.8 3.9v-7z" fill="#FFF" fillOpacity=".6" /></svg>
  );
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <defs><linearGradient id="gd-sol-g" x1="4" y1="27" x2="28" y2="5" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#9945FF" /><stop offset="1" stopColor="#14F195" /></linearGradient></defs>
      <circle cx="16" cy="16" r="15.5" fill="#000000" stroke="#FFFFFF" strokeOpacity=".16" />
      <g fill="url(#gd-sol-g)" transform="translate(5.5 6.5) scale(.66)"><path d="M8 6h21l-4.5 4.5H3.5z" /><path d="M3.5 13.75h21L29 18.25H8z" /><path d="M8 21.5h21L24.5 26H3.5z" /></g>
    </svg>
  );
}
const Arrow = ({ up }: { up: boolean }) => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{up ? <path d="M7 17L17 7M9 7h8v8" /> : <path d="M7 7l10 10M17 9v8H9" />}</svg>
);

const usd = (n: number) => (n >= 1000 ? `$${n.toLocaleString('en-US', { maximumFractionDigits: 0 })}` : `$${n.toFixed(2)}`);
const pct = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(2)}%`;
const toBytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const toB64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };

async function post<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.error || 'Trading is busy right now. Nothing was sent.');
  return j as T;
}

/** About where a fresh position ends: collateral after the fees, down to Jupiter's 500× limit. */
function endsAt(side: Side, price: number, usdIn: number, lev: number) {
  const size = usdIn * lev;
  const room = (usdIn - size * FEE - size * FEE - size / 500) / size;
  return Math.max(0, side === 'long' ? price * (1 - room) : price * (1 + room));
}

// ── chart ───────────────────────────────────────────────────────────────────────────────────────

const SPAN: Record<Range, number> = { '15M': 15 * 60_000, '1H': 3_600_000, '1D': 86_400_000, '1W': 7 * 86_400_000, '1M': 30 * 86_400_000 };

/** The gliding live chart (lib/charts/liveChart.ts): history for the range, then a live tick every
 *  ~1.5 s that the chart eases toward on every frame. A position draws its entry across it. */
function LiveChart({ sym, range, history, entry, side, onPrice }: { sym: Sym; range: Range; history: [number, number][] | null; entry: number | null; side: Side | null; onPrice: (sym: Sym, v: number) => void }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const chart = useRef<LiveChartHandle | null>(null);
  const [ready, setReady] = useState(false);
  // A new market or range starts a fresh chart (its window and history are different).
  useEffect(() => {
    if (!ref.current) return;
    const compact = window.matchMedia('(max-width: 760px)').matches;
    chart.current = createLiveChart(ref.current, { spanMs: SPAN[range], axisRight: compact ? 58 : 72, compact });
    setReady(false);
    return () => { chart.current?.destroy(); chart.current = null; };
  }, [sym, range]);
  useEffect(() => {
    if (!chart.current || !history?.length) return;
    chart.current.push(history.map(([t, v]) => ({ t, v })));
    setReady(true);
  }, [history, sym, range]);
  useEffect(() => { chart.current?.setTarget(entry, entry != null ? 'Entry' : ''); chart.current?.setWinning(side === 'short' ? 'down' : side === 'long' ? 'up' : null); }, [entry, side, sym, range]);
  // Live ticks.
  useEffect(() => {
    let dead = false;
    const tick = async () => {
      if (document.hidden) return;
      try {
        const j = await (await fetch('/api/perps/price', { cache: 'no-store' })).json();
        const v = Number(j?.prices?.[sym]);
        if (!dead && v > 0) { chart.current?.push([{ t: Date.now(), v }]); onPrice(sym, v); }
      } catch { /* the next tick tries again */ }
    };
    void tick();
    const t = setInterval(tick, 1500);
    return () => { dead = true; clearInterval(t); };
  }, [sym, onPrice]);
  return (
    <div className="gd-tr-chart">
      <canvas ref={ref} aria-label={`${sym} price chart`} role="img" />
      {!ready && <span className="gd-sk" style={{ position: 'absolute', inset: '20px 0', borderRadius: 18 }} />}
    </div>
  );
}

// ── the order sheet ─────────────────────────────────────────────────────────────────────────────

function Ticket({ m, side, onClose, onSent }: { m: PerpMarket; side: Side; onClose: () => void; onSent: (side: Side) => void }) {
  const { address, signTransaction, kind, wallet } = useSolWallet();
  const { own, elig } = useGD();
  const { data: bal } = useBalances(own ? address : null);
  const [amt, setAmt] = useState('25');
  const [lev, setLev] = useState<number>(5);
  const [busy, setBusy] = useState<'' | 'building' | 'signing' | 'sending'>('');
  const [err, setErr] = useState('');
  useLockScroll(true, null);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);
  const n = Number(amt) || 0;
  const size = n * lev;
  const long = side === 'long';
  const word = `${long ? 'Long' : 'Short'} ${m.sym}`;
  const block = !address ? null
    : eligibilityBlock(elig)
      ?? (n < MIN ? `The smallest trade is $${MIN}.` : bal && bal.usdc < n ? `Your balance is ${money(bal.usdc)}.` : null);

  const go = async () => {
    if (!address || block) return;
    setErr(''); setBusy('building');
    try {
      const b = await post<{ transaction: string; simulation: { ok: boolean; error: string | null } }>('/api/perps/open', { owner: address, sym: m.sym, side, usd: n, leverage: lev });
      if (!b.simulation.ok) throw new Error(b.simulation.error ?? 'This trade would not go through right now. Nothing was sent.');
      setBusy('signing');
      let signedTx: Uint8Array;
      try { signedTx = await signTransaction(toBytes(b.transaction)); } catch (e) { throw new Error(/reject|cancel|denied|declined|closed/i.test(String(e)) ? 'You cancelled. Nothing changed.' : String(e instanceof Error ? e.message : e)); }
      setBusy('sending');
      await post('/api/gd/send', { signedTransaction: toB64(signedTx) });
      void refreshBalances(address);
      onSent(side);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e)); setBusy('');
    }
  };

  return (
    <div className="gd-tr-scrim" onClick={onClose}>
      <section className="gd-card gd-ticket gd-tr-sheet" role="dialog" aria-modal="true" aria-label={word} onClick={(e) => e.stopPropagation()}>
        <span className="gd-handle" aria-hidden />
        <div className="gd-tk-head" style={{ alignItems: 'center' }}>
          <CoinMark sym={m.sym} size={30} />
          <h3 style={{ margin: 0 }}>{word}</h3>
          <button type="button" className="gd-x" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <div className="gd-amt">
          <span>$</span>
          <input aria-label="Amount in US dollars" inputMode="decimal" value={amt} disabled={!!busy} onChange={(e) => setAmt(e.target.value.replace(/[^\d.]/g, ''))} />
        </div>
        <div className="gd-adds">
          {[10, 25, 100].map((v) => <button key={v} type="button" className="gd-pill glass sm" disabled={!!busy} onClick={() => setAmt(String(v))}>${v}</button>)}
          {bal && bal.usdc >= MIN && <button type="button" className="gd-pill glass sm" disabled={!!busy} onClick={() => setAmt(String(Math.floor(bal.usdc * 100) / 100))}>Max</button>}
        </div>
        <div className="gd-seg gd-tr-lev" role="radiogroup" aria-label="Boost">
          {LEVS.map((l) => <button key={l} type="button" role="radio" aria-checked={lev === l} disabled={!!busy} onClick={() => setLev(l)}>{l}×</button>)}
        </div>
        <div className="gd-q">
          <div><span>In play</span><b>{usd(size)}</b></div>
          <div><span>Ends at</span><b>{n >= MIN ? usd(endsAt(side, m.price, n, lev)) : '–'}</b></div>
        </div>
        {(block || err) && <p className="gd-note err" role="alert">{err || block}</p>}
        {!address ? <SignInButton label="Sign in to trade" /> : (
          <button type="button" className="gd-pill ink" style={{ width: '100%', height: 54 }} disabled={!!block || !!busy || !own} onClick={() => void go()}>
            {busy === 'building' ? 'Getting your price…' : busy === 'signing' ? (kind === 'wallet' ? `Approve in ${wallet?.name ?? 'your wallet'}…` : 'Opening…') : busy === 'sending' ? 'Opening…' : `${word} · $${n || 0}`}
          </button>
        )}
      </section>
    </div>
  );
}

// ── the screen ──────────────────────────────────────────────────────────────────────────────────

type Pending = { sym: Sym; side: Side; kind: 'open' | 'close'; since: number; size: number };
/** Wall-clock time, read only in event handlers and timers. */
const clock = () => Date.now();

export default function TradeScreen() {
  const { address, signTransaction } = useSolWallet();
  const { own } = useGD();
  const [sym, setSym] = useState<Sym>('SOL');
  const [range, setRange] = useState<Range>('15M');
  const [ticket, setTicket] = useState<Side | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [note, setNote] = useState<{ t: string; err?: boolean } | null>(null);
  const [closing, setClosing] = useState<string | null>(null);
  const { data: mk } = usePoll<{ markets: PerpMarket[] }>('/api/perps/markets', 5_000);
  const { data: ch } = usePoll<{ points: [number, number][] }>(`/api/perps/chart?sym=${sym}&range=${range}`, range === '15M' || range === '1H' ? 30_000 : 60_000);
  const { data: ps, reload } = usePoll<{ positions: PerpPosition[] }>(own && address ? `/api/perps/positions?owner=${address}` : null, pending ? 2_500 : 8_000);
  // The live tick (every ~1.5 s) is the price everywhere on this screen once it arrives.
  const [live, setLive] = useState<{ sym: Sym; v: number } | null>(null);
  const onPrice = useCallback((s: Sym, v: number) => setLive({ sym: s, v }), []);
  const base = mk?.markets.find((x) => x.sym === sym) ?? null;
  const m = base && live?.sym === sym ? { ...base, price: live.v } : base;
  const mine = (ps?.positions ?? []).filter((p) => p.sym === sym);

  // A request is filled by Jupiter's keepers within seconds: the position changing ends the wait
  // (adjusted while rendering); a minute without a change ends it too, with the honest reason.
  const target = pending ? (ps?.positions ?? []).find((x) => x.sym === pending.sym && x.side === pending.side) : undefined;
  const filled = !!pending && (pending.kind === 'open' ? !!target && target.sizeUsd > pending.size + 0.5 : !target);
  if (pending && filled) {
    setPending(null);
    setNote({ t: pending.kind === 'open' ? `${pending.side === 'long' ? 'Long' : 'Short'} ${pending.sym} opened` : 'Cashed out' });
  }
  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => { setPending(null); setNote({ t: 'Not filled yet. If the price moved past the limit, your money comes back automatically.', err: true }); }, Math.max(0, 60_000 - (clock() - pending.since)));
    return () => clearTimeout(t);
  }, [pending]);
  useEffect(() => { if (note && !note.err && address) void refreshBalances(address); }, [note, address]);
  useEffect(() => { if (!note || note.err) return; const t = setTimeout(() => setNote(null), 5000); return () => clearTimeout(t); }, [note]);

  const first = ch?.points?.[0]?.[1];
  const change = range === '1D' && m?.change24h != null ? m.change24h : first && m ? ((m.price - first) / first) * 100 : null;
  const pos = mine[0];
  const longShare = m && m.longUsd + m.shortUsd > 0 ? Math.round((m.longUsd / (m.longUsd + m.shortUsd)) * 100) : null;

  const cashOut = async (p: PerpPosition) => {
    if (!address) return;
    setClosing(p.address); setNote(null);
    try {
      const b = await post<{ transaction: string; simulation: { ok: boolean; error: string | null } }>('/api/perps/close', { owner: address, sym: p.sym, side: p.side });
      if (!b.simulation.ok) throw new Error(b.simulation.error ?? 'This would not go through right now. Nothing was sent.');
      let signedTx: Uint8Array;
      try { signedTx = await signTransaction(toBytes(b.transaction)); } catch (e) { throw new Error(/reject|cancel|denied|declined|closed/i.test(String(e)) ? 'You cancelled. Nothing changed.' : String(e instanceof Error ? e.message : e)); }
      await post('/api/gd/send', { signedTransaction: toB64(signedTx) });
      setPending({ sym: p.sym, side: p.side, kind: 'close', since: clock(), size: p.sizeUsd });
      void reload();
    } catch (e) { setNote({ t: e instanceof Error ? e.message : String(e), err: true }); }
    finally { setClosing(null); }
  };

  return (
    <main className="gd-main gd-trade">
      <div className="gd-tr-top">
        <Link href="/gameday" className="gd-tr-round" aria-label="Back to the board">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 5l-7 7 7 7" /></svg>
        </Link>
        <div className="gd-seg gd-tr-syms" role="group" aria-label="Market">
          {(['SOL', 'BTC', 'ETH'] as Sym[]).map((s) => (
            <button key={s} type="button" aria-pressed={s === sym} onClick={() => setSym(s)}><CoinMark sym={s} size={20} />{s}</button>
          ))}
        </div>
        <span className="gd-tr-round ghost" aria-hidden />
      </div>

      <div className="gd-tr-grid">
        <section className="gd-tr-main" aria-label={m?.name ?? 'Market'}>
          <div className="gd-tr-price">
            <b className="d">{m ? usd(m.price) : '–'}</b>
            {change != null && <span className={change < 0 ? 'dn' : 'up'}>{pct(change)}</span>}
          </div>
          <LiveChart sym={sym} range={range} history={ch?.points ?? null} entry={pos?.entry ?? null} side={pos?.side ?? null} onPrice={onPrice} />
          <div className="gd-seg gd-tr-ranges" role="group" aria-label="Time range">
            {RANGES.map((r) => <button key={r} type="button" aria-pressed={r === range} onClick={() => setRange(r)}>{r}</button>)}
          </div>
        </section>

        <aside className="gd-tr-side">
          {note && <p className={`gd-tr-note${note.err ? ' err' : ''}`} role="status">{note.t}</p>}
          {mine.map((p) => (
            <article key={p.address} className="gd-card gd-tr-pos" aria-label="Your position">
              <div className="row">
                <CoinMark sym={p.sym} size={28} />
                <b>{p.sym}</b>
                <span className="tag">{p.side === 'long' ? 'LONG' : 'SHORT'} {Math.round(p.leverage)}×</span>
                <span className="pnl"><b className={`d ${p.pnlUsd >= 0 ? 'up' : 'dn'}`}>{signed(p.pnlUsd)}</b><em className={p.pnlUsd >= 0 ? 'up' : 'dn'}>{pct((p.pnlUsd / p.collateralUsd) * 100)}</em></span>
              </div>
              <button type="button" className="gd-pill ink" disabled={closing === p.address || (pending?.kind === 'close' && pending.sym === p.sym && pending.side === p.side)} onClick={() => void cashOut(p)}>
                {closing === p.address || (pending?.kind === 'close' && pending.sym === p.sym && pending.side === p.side) ? 'Cashing out…' : `Cash out ${money(p.valueUsd)}`}
              </button>
            </article>
          ))}
          {pending?.kind === 'open' && pending.sym === sym && (
            <div className="gd-card gd-tr-pos wait" role="status"><CoinMark sym={sym} size={28} /><span>{pending.side === 'long' ? 'Long' : 'Short'} {sym} · opening</span><i className="gd-tr-spin" aria-hidden /></div>
          )}
          {!pos && longShare != null && (
            <div className="gd-tr-split">
              <div className="lb"><span><b>{longShare}%</b> Long</span><span>Short <b>{100 - longShare}%</b></span></div>
              <div className="bar"><span style={{ width: `${longShare}%` }} /><span /></div>
            </div>
          )}
          {!pos && (
            <div className="gd-tr-go">
              <button type="button" className="gd-pill glass" disabled={!m} onClick={() => setTicket('short')}><Arrow up={false} />Short</button>
              <button type="button" className="gd-pill ink" disabled={!m} onClick={() => setTicket('long')}><Arrow up />Long</button>
            </div>
          )}
        </aside>
      </div>

      {ticket && m && (
        <Ticket m={m} side={ticket} onClose={() => setTicket(null)}
          onSent={(side) => {
            setTicket(null);
            setPending({ sym: m.sym, side, kind: 'open', since: clock(), size: mine.find((p) => p.side === side)?.sizeUsd ?? 0 });
            void reload();
          }} />
      )}
    </main>
  );
}
