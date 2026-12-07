'use client';

// Trade: long or short on Phoenix, a fully on-chain order book (every market it lists: crypto,
// stocks, commodities, currencies), or SOL, BTC and ETH on Jupiter Perps. Paid from the same dollar
// balance as bets, signed by the person's own wallet. On Phoenix a trade opens now or at a price
// (tap a level in the book), with a take profit and a stop loss attached in the same transaction.
// Plain words on screen: a boost instead of leverage, "ends at" instead of liquidation price,
// "cash out" instead of close.

import Link from 'next/link';
import { PerpsRow } from './Social';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createLiveChart, type LiveChartHandle } from '@/lib/charts/liveChart';
import { useSolWallet } from '@/components/sol/Wallet';
import { useBalances, refreshBalances } from '@/lib/sol/balance';
import { eligibilityBlock, money, signed, usePoll } from '@/lib/gd/client';
import { NO_PERPS, NO_PHOENIX } from '@/lib/gd/geo';
import { useLockScroll } from '@/lib/gd/lockScroll';
import type { PerpMarket, PerpPosition, Range, Side, Sym } from '@/lib/perps/perps';
import type { PClass, PhxBook, PhxMarket, PhxOrder, PhxPosition, PhxTrader } from '@/lib/perps/phoenix';
import { phxListen } from '@/lib/perps/phxLive';
import { useGD } from './GD';
import { SignInButton } from './Account';
import { Slide } from './Slide';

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
function LiveChart({ sym, range, history, entry, side, onPrice, priceUrl = '/api/perps/price', stream = false }: { sym: string; range: Range; history: [number, number][] | null; entry: number | null; side: Side | null; onPrice: (sym: string, v: number) => void; priceUrl?: string; stream?: boolean }) {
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
  }, [sym, range, priceUrl]);
  useEffect(() => {
    if (!chart.current || !history?.length) return;
    chart.current.push(history.map(([t, v]) => ({ t, v })));
    setReady(true);
  }, [history, sym, range]);
  useEffect(() => { chart.current?.setTarget(entry, entry != null ? 'Entry' : ''); chart.current?.setWinning(side === 'short' ? 'down' : side === 'long' ? 'up' : null); }, [entry, side, sym, range]);
  // Live ticks. On Phoenix they stream (about 17 a second, drawn at most 4 times a second and
  // reported to the screen once a second); polling covers any moment the stream is quiet.
  const streamedAt = useRef(0);
  useEffect(() => {
    if (!stream) return;
    let drawn = 0, told = 0;
    return phxListen('markPrice', sym, (m) => {
      const v = Number(m.markPrice), now = Date.now();
      if (!(v > 0)) return;
      streamedAt.current = now;
      if (now - drawn >= 250) { drawn = now; chart.current?.push([{ t: now, v }]); }
      if (now - told >= 1000) { told = now; onPrice(sym, v); }
    });
  }, [sym, onPrice, stream]);
  useEffect(() => {
    let dead = false;
    const tick = async () => {
      if (document.hidden || Date.now() - streamedAt.current < 4000) return;
      try {
        const j = await (await fetch(priceUrl, { cache: 'no-store' })).json();
        const v = Number(j?.prices?.[sym]);
        if (!dead && v > 0) { chart.current?.push([{ t: Date.now(), v }]); onPrice(sym, v); }
      } catch { /* the next tick tries again */ }
    };
    void tick();
    const t = setInterval(tick, 1500);
    return () => { dead = true; clearInterval(t); };
  }, [sym, onPrice, priceUrl]);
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
    : eligibilityBlock(elig, NO_PERPS)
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
          <div><span>Ends at</span><b>{n >= MIN ? usd(endsAt(side, m.price, n, lev)) : '-'}</b></div>
        </div>
        {(block || err) && <p className="gd-note err" role="alert">{err || block}</p>}
        {!address ? <SignInButton label="Sign in to trade" /> : busy ? (
          <button type="button" className="gd-pill ink" style={{ width: '100%', height: 54 }} disabled>
            {busy === 'building' ? 'Getting your price…' : busy === 'signing' && kind === 'wallet' ? `Approve in ${wallet?.name ?? 'your wallet'}…` : 'Opening…'}
          </button>
        ) : (
          <Slide label={`Slide to go ${long ? 'long' : 'short'} $${n || 0}`} a11y={`${word}, $${n || 0} at ${lev} times`} tone={long ? 'up' : 'dn'} disabled={!!block || !own} onConfirm={() => void go()} />
        )}
      </section>
    </div>
  );
}

// ── Phoenix: markets, order book, ticket ────────────────────────────────────────────────────────

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const signWords = (e: unknown) => (/reject|cancel|denied|declined|closed/i.test(String(e)) ? 'You cancelled. Nothing changed.' : String(e instanceof Error ? e.message : e));
const compactNum = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : n >= 10 ? n.toFixed(0) : n.toFixed(2));
/** Decimals a price needs: the market's own tick when known. */
const decs = (n: number, tick?: number) => (tick ? Math.max(0, Math.round(-Math.log10(tick) + 0.49)) : n >= 1000 ? 0 : n >= 100 ? 2 : n >= 1 ? 3 : 5);
const priceText = (n: number, tick?: number) => n.toLocaleString('en-US', { minimumFractionDigits: decs(n, tick), maximumFractionDigits: decs(n, tick) });
const dollars = (n: number, tick?: number) => `$${priceText(n, tick)}`;
const LEAD: readonly string[] = ['SOL', 'BTC', 'ETH'];
const isLead = (s: string): s is Sym => LEAD.includes(s);
const CLASS_WORD: Record<PClass, string> = { crypto: 'Crypto', stocks: 'Stocks', commodities: 'Commodities', fx: 'Currencies' };
const hoursWord = (h: string | null | undefined) => (h === 'afterHours' ? 'After hours' : h === 'closed' ? 'Closed' : null);

/** A market's own logo (Phoenix publishes one for every market); the three coins drawn here; else its letters. */
export function MarketMark({ m, sym, size = 24 }: { m?: Pick<PhxMarket, 'logo' | 'color'> | null; sym: string; size?: number }) {
  const [bad, setBad] = useState<string | null>(null);
  if (m?.logo && bad !== m.logo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="gd-lg" src={m.logo} alt="" width={size} height={size} style={{ width: size, height: size }} onError={() => setBad(m.logo)} />;
  }
  if (isLead(sym)) return <CoinMark sym={sym} size={size} />;
  return <span className="gd-lg mono" style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }} aria-hidden>{sym.replace(/^k(?=[A-Z])/, '').slice(0, 4)}</span>;
}

const Chevron = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M6 9l6 6 6-6" /></svg>;

/** Every Phoenix market: search by symbol, name or alias, or browse a group. */
function MarketPicker({ markets, current, onPick, onClose }: { markets: PhxMarket[]; current: string; onPick: (sym: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [cls, setCls] = useState<PClass | 'all'>('all');
  const input = useRef<HTMLInputElement | null>(null);
  useLockScroll(true, null);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', esc);
    if (!window.matchMedia('(pointer: coarse)').matches) input.current?.focus();
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);
  const ql = q.trim().toLowerCase();
  const groups = (['crypto', 'stocks', 'commodities', 'fx'] as PClass[]).filter((c) => markets.some((m) => m.cls === c));
  const rank = (m: PhxMarket) => (!ql ? 0 : m.sym.toLowerCase() === ql ? 0 : m.sym.toLowerCase().startsWith(ql) ? 1 : m.name.toLowerCase().startsWith(ql) ? 2 : 3);
  const rows = markets
    .filter((m) => (cls === 'all' || m.cls === cls) && (!ql || m.sym.toLowerCase().includes(ql) || m.name.toLowerCase().includes(ql) || m.aliases.some((a) => a.toLowerCase().includes(ql))))
    .map((m, i) => ({ m, i })).sort((a, b) => rank(a.m) - rank(b.m) || a.i - b.i).map((x) => x.m);
  return (
    <div className="gd-tr-scrim" onClick={onClose}>
      <section className="gd-card gd-mkp" role="dialog" aria-modal="true" aria-label="Choose a market" onClick={(e) => e.stopPropagation()}>
        <span className="gd-handle" aria-hidden />
        <div className="gd-mkp-head">
          <input ref={input} className="gd-in" type="search" inputMode="search" placeholder={`Search ${markets.length} markets`} aria-label="Search markets" value={q} onChange={(e) => setQ(e.target.value)} />
          <button type="button" className="gd-x" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <div className="gd-seg gd-mkp-cls" role="group" aria-label="Group">
          <button type="button" aria-pressed={cls === 'all'} onClick={() => setCls('all')}>All</button>
          {groups.map((c) => <button key={c} type="button" aria-pressed={cls === c} onClick={() => setCls(c)}>{CLASS_WORD[c]}</button>)}
        </div>
        <div className="gd-mkp-list">
          {rows.map((m) => {
            const h = hoursWord(m.hours);
            return (
              <button key={m.sym} type="button" className="gd-mkp-row" aria-current={m.sym === current ? 'true' : undefined} onClick={() => onPick(m.sym)}>
                <MarketMark m={m} sym={m.sym} size={34} />
                <span className="nm"><b>{m.sym}</b><small>{m.name}{h ? <em> · {h}</em> : null}</small></span>
                <span className="px"><b>{dollars(m.price, m.tick)}</b>{m.change24h != null && <small className={m.change24h < 0 ? 'dn' : 'up'}>{pct(m.change24h)}</small>}</span>
              </button>
            );
          })}
          {!rows.length && <p className="gd-mkp-none">Nothing matches “{q.trim()}”.</p>}
        </div>
      </section>
    </div>
  );
}

/** Phoenix's live order book: every bid and ask resting on Solana, refreshed every second. Tap a
 *  price to wait there: under the market to go long, over it to go short. Your own orders are marked. */
/** The book, streamed live from Phoenix to this browser (every change, a few times a second). If
 *  the stream goes quiet, it is read over HTTP every two seconds, from Phoenix directly (this
 *  person's own allowance) or, if Phoenix refuses this browser, from the server's shared copy. */
function usePhxBook(sym: string) {
  const [b, setB] = useState<PhxBook | null>(null);
  useEffect(() => {
    type Raw = { bids?: [number, number][]; asks?: [number, number][]; mid?: number | null };
    let stop = false, streamed = 0, misses = 0, t: ReturnType<typeof setTimeout> | null = null;
    const show = (j: Raw) => { if (!stop) setB({ sym, bids: (j.bids ?? []).slice(0, 14), asks: (j.asks ?? []).slice(0, 14), mid: j.mid ?? null, at: clock() }); };
    const quit = phxListen('orderbook', sym, (m) => { streamed = clock(); show((m.orderbook ?? {}) as Raw); });
    const poll = async () => {
      let wait = 2_000;
      if (!document.hidden && clock() - streamed > 4_000) {
        try {
          let j: Raw | null = null;
          if (misses < 3) {
            const r = await fetch(`https://perp-api.phoenix.trade/v1/view/orderbook/${encodeURIComponent(sym)}`, { cache: 'no-store' }).catch(() => null);
            if (r?.ok) { j = (await r.json()) as Raw; misses = 0; }
            else if (r?.status === 429) wait = 1000 * Math.min(30, Number(r.headers.get('retry-after')) || 2);
            else misses++;
          }
          if (!j && misses >= 3) {
            const r = await fetch(`/api/phoenix/book?sym=${encodeURIComponent(sym)}`, { cache: 'no-store' });
            if (r.ok) j = (await r.json()) as Raw; else wait = 4_000;
          }
          if (j && clock() - streamed > 4_000) show(j);
        } catch { wait = 4_000; }
      }
      if (!stop) t = setTimeout(() => void poll(), wait);
    };
    // The first HTTP read waits a moment: usually the stream has answered by then.
    t = setTimeout(() => void poll(), 1_500);
    return () => { stop = true; quit(); if (t) clearTimeout(t); };
  }, [sym]);
  return b?.sym === sym ? b : null;
}

function OrderBook({ sym, tick, mine, onPick }: { sym: string; tick?: number; mine: PhxOrder[]; onPick?: (price: number, side: Side) => void }) {
  const b = usePhxBook(sym);
  const rows = 7;
  if (!b || b.sym !== sym) return <div className="gd-card gd-ob"><span className="gd-sk" style={{ height: 260 }} /></div>;
  const asks = b.asks.slice(0, rows), bids = b.bids.slice(0, rows);
  const cum = (l: [number, number][]) => l.reduce<number[]>((a, [, q]) => [...a, (a[a.length - 1] ?? 0) + q], []);
  const ca = cum(asks), cb = cum(bids);
  const max = Math.max(ca[ca.length - 1] ?? 0, cb[cb.length - 1] ?? 0) || 1;
  const spread = asks[0] && bids[0] ? asks[0][0] - bids[0][0] : null;
  const near = (p: number) => mine.some((o) => Math.abs(o.price - p) <= (tick ?? p * 1e-6) / 2);
  const level = (p: number, q: number, c: number, side: Side) => (
    <button key={`${side}${p}`} type="button" className="lv" disabled={!onPick} onClick={() => onPick?.(p, side)}
      aria-label={`${side === 'long' ? 'Long' : 'Short'} ${sym} at ${priceText(p, tick)}`} title={`${side === 'long' ? 'Long' : 'Short'} at ${priceText(p, tick)}`}>
      <i style={{ width: `${(c / max) * 100}%` }} /><b>{priceText(p, tick)}{near(p) && <em className="mine" aria-label="Your order" />}</b><span>{compactNum(q)}</span>
    </button>
  );
  return (
    <section className="gd-card gd-ob" aria-label={`${sym} order book on Phoenix`}>
      <div className="hd"><span>Price</span><span>Size ({sym})</span></div>
      <div className="side asks">{asks.map(([p, q], i) => ({ p, q, c: ca[i] })).reverse().map((r) => level(r.p, r.q, r.c, 'short'))}</div>
      <div className="mid"><b className="d">{b.mid != null ? priceText(b.mid, tick) : '-'}</b>{spread != null && <small>Spread {priceText(spread, tick)}</small>}</div>
      <div className="side bids">{bids.map(([p, q], i) => level(p, q, cb[i], 'long'))}</div>
    </section>
  );
}

type Mode = 'now' | 'price';
const numIn = (v: string) => v.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1');

/** The Phoenix order sheet: now or at a price, how much, the boost, and how it can end on its own
 *  (a take profit and a stop loss, sent in the same transaction as the order). */
function PhoenixTicket({ m, start, trader, onClose, onSent }: { m: PhxMarket; start: { side: Side; price?: number; lev?: number }; trader: PhxTrader | null; onClose: () => void; onSent: (side: Side, kind: 'open' | 'order') => void }) {
  const { address, signTransaction, kind, wallet } = useSolWallet();
  const { own, elig } = useGD();
  const { data: bal } = useBalances(own ? address : null);
  const [side, setSide] = useState<Side>(start.side);
  const [mode, setMode] = useState<Mode>(start.price ? 'price' : 'now');
  const [at, setAt] = useState(start.price ? priceText(start.price, m.tick).replace(/,/g, '') : '');
  const [amt, setAmt] = useState('25');
  const levs = [...new Set([2, 5, 10, 20, m.maxLeverage])].filter((l) => l <= m.maxLeverage).sort((a, b) => a - b);
  // "Same trade" arrives with the other person's boost: the nearest one this market allows, never above it.
  const [lev, setLev] = useState<number>(() => { const want = Math.min(start.lev ?? 5, m.maxLeverage); return [...levs].reverse().find((l) => l <= want) ?? levs[0]; });
  const [tp, setTp] = useState<string | null>(null);
  const [sl, setSl] = useState<string | null>(null);
  const [busy, setBusy] = useState<'' | 'activating' | 'depositing' | 'building' | 'signing' | 'sending'>('');
  const [err, setErr] = useState('');
  useLockScroll(true, null);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);

  const n = Number(amt) || 0;
  const long = side === 'long';
  const dir = long ? 1 : -1;
  const word = `${long ? 'Long' : 'Short'} ${m.sym}`;
  const entry = mode === 'price' ? Number(at) || 0 : m.price;
  const cash = trader?.cashUsd ?? 0;
  // About where it ends: the margin gone, less Phoenix's maintenance cushion.
  const ends = entry > 0 ? entry * (1 - dir * (1 / lev - 1 / (2 * m.maxLeverage))) : null;
  const pnlAt = (p: number) => (entry > 0 ? n * lev * dir * ((p - entry) / entry) : 0);
  // Defaults when an exit is switched on: halfway to where the trade would end, either way.
  const step = 0.5 / lev;
  const tpN = tp != null ? Number(tp) : null, slN = sl != null ? Number(sl) : null;
  const fix = (v: number) => priceText(v, m.tick).replace(/,/g, '');
  const exitErr = tpN != null && entry > 0 && (tpN <= 0 || (long ? tpN <= entry : tpN >= entry)) ? `Take profit has to be ${long ? 'above' : 'below'} ${mode === 'price' ? 'your price' : 'the market price'}.`
    : slN != null && entry > 0 && (slN <= 0 || (long ? slN >= entry : slN <= entry)) ? `Stop loss has to be ${long ? 'below' : 'above'} ${mode === 'price' ? 'your price' : 'the market price'}.`
      : slN != null && ends != null && (long ? slN <= ends : slN >= ends) ? `Stop loss has to be before where this trade ends (${dollars(ends, m.tick)}).`
        : null;
  const priceErr = mode !== 'price' ? null : !(entry > 0) ? 'Type your price.'
    : long && entry >= m.price ? `To go long at a price, pick one under the market (${dollars(m.price, m.tick)}).`
      : !long && entry <= m.price ? `To go short at a price, pick one over the market (${dollars(m.price, m.tick)}).` : null;
  const block = !address ? null
    : eligibilityBlock(elig, NO_PHOENIX)
      ?? (m.hours === 'closed' ? `${m.name} is closed right now.` : null)
      ?? (n < 5 ? 'The smallest trade is $5.' : bal && bal.usdc + cash < n ? `Your balance is ${money(bal.usdc + cash)}.` : null)
      ?? priceErr ?? exitErr;

  const signSend = async (b64: string) => {
    setBusy('signing');
    let signedTx: Uint8Array;
    try { signedTx = await signTransaction(toBytes(b64)); } catch (e) { throw new Error(signWords(e)); }
    setBusy('sending');
    await post('/api/gd/send', { signedTransaction: toB64(signedTx) });
  };

  const go = async () => {
    if (!address || block) return;
    setErr('');
    try {
      // Once per wallet: activate a Phoenix account (Phoenix co-signs; it costs a little SOL for the account).
      if (!trader?.active) {
        setBusy('activating');
        const r = await post<{ transaction: string }>('/api/phoenix/register', { owner: address });
        let signedTx: Uint8Array;
        try { signedTx = await signTransaction(toBytes(r.transaction)); } catch (e) { throw new Error(signWords(e)); }
        await post('/api/phoenix/register-send', { owner: address, signedTransaction: toB64(signedTx) });
        for (let i = 0; i < 15; i++) {
          await sleep(1500);
          const t = await fetch(`/api/phoenix/trader?owner=${address}`, { cache: 'no-store' }).then((x) => x.json()).catch(() => null);
          if (t?.active) break;
        }
      }
      setBusy('building');
      const body = { owner: address, sym: m.sym, side, usd: n, leverage: lev, price: mode === 'price' ? entry : null, tp: tpN, sl: slN };
      let b = await post<{ transaction: string; simulation: { ok: boolean; error: string | null }; note?: string }>('/api/phoenix/open', body);
      if (b.note === 'deposit-first') {
        if (!b.simulation.ok) throw new Error(b.simulation.error ?? 'The deposit would not go through right now. Nothing was sent.');
        setBusy('depositing');
        await signSend(b.transaction);
        // The order is built once the deposit shows in the Phoenix account (a few seconds).
        setBusy('building');
        for (let i = 0; ; i++) {
          await sleep(2000);
          try { b = await post('/api/phoenix/open', body); if (b.note !== 'deposit-first') break; }
          catch (e) { if (i >= 7 || !/insufficient/i.test(String(e))) throw e; }
          if (i >= 7) throw new Error('Your margin is in your Phoenix account. Tap again to place the trade.');
        }
      }
      if (!b.simulation.ok) throw new Error(b.simulation.error ?? 'Phoenix would not take this trade right now. Nothing was sent.');
      await signSend(b.transaction);
      void refreshBalances(address);
      onSent(side, mode === 'price' ? 'order' : 'open');
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); setBusy(''); }
  };

  const atText = mode === 'price' && entry > 0 ? ` at ${dollars(entry, m.tick)}` : '';
  const label = busy === 'activating' ? 'Activating Phoenix…' : busy === 'depositing' ? 'Moving your margin…' : busy === 'building' ? (mode === 'price' ? 'Building your order…' : 'Getting your price…')
    : busy === 'signing' ? (kind === 'wallet' ? `Approve in ${wallet?.name ?? 'your wallet'}…` : 'Sending…') : 'Sending…';
  const exitRow = (what: 'tp' | 'sl') => {
    const v = what === 'tp' ? tp : sl;
    const set = what === 'tp' ? setTp : setSl;
    const name = what === 'tp' ? 'Take profit' : 'Stop loss';
    const p = v != null ? Number(v) : null;
    const gain = p != null && p > 0 ? pnlAt(p) : null;
    return (
      <div className={`gd-exit${v != null ? ' on' : ''}`}>
        <button type="button" role="switch" aria-checked={v != null} disabled={!!busy || !(entry > 0)} onClick={() => set(v != null ? null : fix(entry * (1 + dir * (what === 'tp' ? step : -step))))}>
          <i aria-hidden />{name}
        </button>
        {v != null && (
          <>
            <label className="px"><span>$</span><input aria-label={`${name} price`} inputMode="decimal" value={v} disabled={!!busy} onChange={(e) => set(numIn(e.target.value))} /></label>
            <b className={gain != null && gain < 0 ? 'dn' : 'up'}>{gain != null ? signed(gain) : '-'}</b>
          </>
        )}
      </div>
    );
  };

  return (
    <div className="gd-tr-scrim" onClick={onClose}>
      <section className="gd-card gd-ticket gd-tr-sheet" role="dialog" aria-modal="true" aria-label={`${word} on Phoenix`} onClick={(e) => e.stopPropagation()}>
        <span className="gd-handle" aria-hidden />
        <div className="gd-tk-head" style={{ alignItems: 'center' }}>
          <MarketMark m={m} sym={m.sym} size={30} />
          <h3 style={{ margin: 0 }}>{m.sym}</h3>
          <span className="gd-tr-venue">Phoenix</span>
          <button type="button" className="gd-x" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <div className="gd-seg gd-tr-lev gd-tk-side" role="radiogroup" aria-label="Side" style={{ '--n': 2 } as React.CSSProperties}>
          <button type="button" role="radio" aria-checked={long} className="l" disabled={!!busy} onClick={() => setSide('long')}><Arrow up />Long</button>
          <button type="button" role="radio" aria-checked={!long} className="s" disabled={!!busy} onClick={() => setSide('short')}><Arrow up={false} />Short</button>
        </div>
        <div className="gd-seg gd-tr-lev" role="radiogroup" aria-label="When" style={{ '--n': 2 } as React.CSSProperties}>
          <button type="button" role="radio" aria-checked={mode === 'now'} disabled={!!busy} onClick={() => setMode('now')}>Now</button>
          <button type="button" role="radio" aria-checked={mode === 'price'} disabled={!!busy} onClick={() => { setMode('price'); if (!at) setAt(fix(m.price * (1 - dir * 0.01))); }}>At a price</button>
        </div>
        {mode === 'price' && (
          <label className="gd-tk-at"><span>{long ? 'Long when it falls to' : 'Short when it rises to'}</span><em>$</em><input aria-label="Your price" inputMode="decimal" value={at} disabled={!!busy} onChange={(e) => setAt(numIn(e.target.value))} /></label>
        )}
        <div className="gd-amt">
          <span>$</span>
          <input aria-label="Amount in US dollars" inputMode="decimal" value={amt} disabled={!!busy} onChange={(e) => setAmt(numIn(e.target.value))} />
        </div>
        <div className="gd-adds">
          {[10, 25, 100].map((v) => <button key={v} type="button" className="gd-pill glass sm" disabled={!!busy} onClick={() => setAmt(String(v))}>${v}</button>)}
        </div>
        <div className="gd-seg gd-tr-lev" role="radiogroup" aria-label="Boost" style={{ '--n': levs.length } as React.CSSProperties}>
          {levs.map((l) => <button key={l} type="button" role="radio" aria-checked={lev === l} disabled={!!busy} onClick={() => setLev(l)}>{l}×</button>)}
        </div>
        <div className="gd-exits">{exitRow('tp')}{exitRow('sl')}</div>
        <div className="gd-q">
          <div><span>In play</span><b>{usd(n * lev)}</b></div>
          <div><span>Ends at about</span><b>{ends != null && n >= 5 ? dollars(ends, m.tick) : '-'}</b></div>
        </div>
        {!trader?.active && address && <p className="gd-note">First trade on Phoenix: one extra approval opens your Phoenix account.</p>}
        {(block || err) && <p className="gd-note err" role="alert">{err || block}</p>}
        {!address ? <SignInButton label="Sign in to trade" /> : busy ? (
          <button type="button" className="gd-pill ink" style={{ width: '100%', height: 54 }} disabled>{label}</button>
        ) : (
          <Slide label={`Slide to ${trader?.active ? '' : 'activate and '}${long ? 'long' : 'short'} $${n || 0}${atText}`} a11y={`${trader?.active ? '' : 'Activate Phoenix and '}${word}, $${n || 0} at ${lev} times${atText}`}
            tone={long ? 'up' : 'dn'} disabled={!!block || !own} onConfirm={() => void go()} />
        )}
      </section>
    </div>
  );
}

// ── the screen ──────────────────────────────────────────────────────────────────────────────────

type Pending = { sym: string; side: Side; kind: 'open' | 'close' | 'order'; since: number; size: number; count?: number; venue?: Venue };
type Venue = 'jupiter' | 'phoenix';
type TicketFor = { side: Side; price?: number; lev?: number };
/** Wall-clock time, read only in event handlers and timers. */
const clock = () => Date.now();

export default function TradeScreen() {
  const { address, signTransaction } = useSolWallet();
  const { own } = useGD();
  const params = useSearchParams();
  const first = params.get('sym');
  // Phoenix first (its live order book, every market); Jupiter Perps one tap away, or with ?venue=jupiter.
  const [venue, setVenue] = useState<Venue>(() => (params.get('venue') === 'jupiter' && (!first || isLead(first)) ? 'jupiter' : 'phoenix'));
  const px = venue === 'phoenix';
  const [moving, setMoving] = useState(false);
  const [sym, setSym] = useState<string>(() => (first && /^[A-Za-z0-9]{1,16}$/.test(first) ? first : 'SOL'));
  const [range, setRange] = useState<Range>('15M');
  const [ticket, setTicket] = useState<TicketFor | null>(null);
  const [picking, setPicking] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [note, setNote] = useState<{ t: string; err?: boolean } | null>(null);
  const [closing, setClosing] = useState<string | null>(null);
  const { data: mk } = usePoll<{ markets: PerpMarket[] }>(px ? null : '/api/perps/markets', 5_000);
  const { data: pmk } = usePoll<{ markets: PhxMarket[] }>(px ? '/api/phoenix/markets' : null, 10_000);
  const { data: ch } = usePoll<{ points: [number, number][] }>(`/api/${px ? 'phoenix' : 'perps'}/chart?sym=${encodeURIComponent(sym)}&range=${range}`, range === '15M' || range === '1H' ? 30_000 : 60_000);
  const { data: ps, reload } = usePoll<{ positions: PerpPosition[] }>(!px && own && address ? `/api/perps/positions?owner=${address}` : null, pending ? 2_500 : 8_000);
  const { data: pt, reload: reloadPt } = usePoll<PhxTrader>(px && own && address ? `/api/phoenix/trader?owner=${address}` : null, pending ? 2_500 : 6_000);
  // The live tick (every ~1.5 s) is the price everywhere on this screen once it arrives.
  const [live, setLive] = useState<{ sym: string; v: number } | null>(null);
  const onPrice = useCallback((s: string, v: number) => setLive({ sym: s, v }), []);
  const base = mk?.markets.find((x) => x.sym === sym) ?? null;
  const m = base && live?.sym === sym ? { ...base, price: live.v } : base;
  const mine = (ps?.positions ?? []).filter((p) => p.sym === sym);
  const pbase = pmk?.markets.find((x) => x.sym === sym) ?? null;
  const pm = pbase && live?.sym === sym ? { ...pbase, price: live.v } : pbase;
  const pmine = (pt?.positions ?? []).filter((p) => p.sym === sym);
  // "Same trade" (or any link) arrives as ?sym=SOL&side=long&lev=5: open the ticket on it once, at
  // the live price. Nothing is sent until the person slides to confirm.
  const wantSide = params.get('side');
  const [usedSide, setUsedSide] = useState(false);
  if (!usedSide && px && pm && pm.hours !== 'closed' && (wantSide === 'long' || wantSide === 'short')) {
    setUsedSide(true);
    const l = Number(params.get('lev'));
    setTicket({ side: wantSide, lev: l >= 1 && l <= 100 ? l : undefined });
  }
  const pothers = (pt?.positions ?? []).filter((p) => p.sym !== sym);
  const orders = pt?.orders ?? [];
  const tickOf = (s: string) => pmk?.markets.find((x) => x.sym === s)?.tick;
  const markOf = (s: string) => pmk?.markets.find((x) => x.sym === s) ?? null;

  // A request is filled by Jupiter's keepers within seconds: the position changing ends the wait
  // (adjusted while rendering); a minute without a change ends it too, with the honest reason. On
  // Phoenix an open fills in the same transaction, and an order at a price shows once it rests.
  const target = pending && pending.venue !== 'phoenix' ? (ps?.positions ?? []).find((x) => x.sym === pending.sym && x.side === pending.side) : undefined;
  const ptarget = pending?.venue === 'phoenix' ? (pt?.positions ?? []).find((x) => x.sym === pending.sym && x.side === pending.side) : undefined;
  const filled = !!pending && (pending.venue === 'phoenix'
    ? (pending.kind === 'order' ? orders.filter((o) => o.sym === pending.sym).length > (pending.count ?? 0)
      : pending.kind === 'open' ? !!ptarget && ptarget.size * ptarget.mark > pending.size + 0.5 : !ptarget)
    : (pending.kind === 'open' ? !!target && target.sizeUsd > pending.size + 0.5 : !target));
  if (pending && filled) {
    setPending(null);
    setNote({ t: pending.kind === 'order' ? `Waiting to ${pending.side === 'long' ? 'long' : 'short'} ${pending.sym} at your price` : pending.kind === 'open' ? `${pending.side === 'long' ? 'Long' : 'Short'} ${pending.sym} opened` : 'Cashed out' });
  }
  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => {
      setPending(null);
      setNote(pending.kind === 'order' ? { t: 'Sent. Your order can take a moment to show here.' } : { t: 'Not filled yet. If the price moved past the limit, your money comes back automatically.', err: true });
    }, Math.max(0, 60_000 - (clock() - pending.since)));
    return () => clearTimeout(t);
  }, [pending]);
  useEffect(() => { if (note && !note.err && address) void refreshBalances(address); }, [note, address]);
  useEffect(() => { if (!note || note.err) return; const t = setTimeout(() => setNote(null), 5000); return () => clearTimeout(t); }, [note]);

  const firstPt = ch?.points?.[0]?.[1];
  // On Phoenix the streamed tick shows as soon as it arrives, even before the market list has.
  const shownPrice = px ? pm?.price ?? (live?.sym === sym ? live.v : null) : m?.price ?? null;
  const change = range === '1D' && (px ? pm?.change24h != null : m?.change24h != null) ? (px ? pm!.change24h! : m!.change24h!) : firstPt && shownPrice ? ((shownPrice - firstPt) / firstPt) * 100 : null;
  const ppos = pmine[0];
  const pos = mine[0];
  const longShare = m && m.longUsd + m.shortUsd > 0 ? Math.round((m.longUsd / (m.longUsd + m.shortUsd)) * 100) : null;
  const hours = px ? hoursWord(pm?.hours) : null;

  const sendSigned = async (b64: string) => {
    let signedTx: Uint8Array;
    try { signedTx = await signTransaction(toBytes(b64)); } catch (e) { throw new Error(signWords(e)); }
    await post('/api/gd/send', { signedTransaction: toB64(signedTx) });
  };
  const cashOut = async (p: PerpPosition) => {
    if (!address) return;
    setClosing(p.address); setNote(null);
    try {
      const b = await post<{ transaction: string; simulation: { ok: boolean; error: string | null } }>('/api/perps/close', { owner: address, sym: p.sym, side: p.side });
      if (!b.simulation.ok) throw new Error(b.simulation.error ?? 'This would not go through right now. Nothing was sent.');
      await sendSigned(b.transaction);
      setPending({ sym: p.sym, side: p.side, kind: 'close', since: clock(), size: p.sizeUsd });
      void reload();
    } catch (e) { setNote({ t: e instanceof Error ? e.message : String(e), err: true }); }
    finally { setClosing(null); }
  };
  const cashOutPhoenix = async (p: PhxPosition) => {
    if (!address) return;
    setClosing(p.id); setNote(null);
    try {
      const b = await post<{ transaction: string; simulation: { ok: boolean; error: string | null } }>('/api/phoenix/close', { owner: address, sym: p.sym });
      if (!b.simulation.ok) throw new Error(b.simulation.error ?? 'This would not go through right now. Nothing was sent.');
      await sendSigned(b.transaction);
      setPending({ sym: p.sym, side: p.side, kind: 'close', since: clock(), size: 0, venue: 'phoenix' });
      void reloadPt();
    } catch (e) { setNote({ t: e instanceof Error ? e.message : String(e), err: true }); }
    finally { setClosing(null); }
  };
  const cancelOrder = async (o: PhxOrder) => {
    if (!address) return;
    setClosing(`o${o.id}`); setNote(null);
    try {
      const b = await post<{ transaction: string; simulation: { ok: boolean; error: string | null } }>('/api/phoenix/cancel', { owner: address, sym: o.sym, id: o.id });
      if (!b.simulation.ok) throw new Error(b.simulation.error ?? 'This would not go through right now. Nothing was sent.');
      await sendSigned(b.transaction);
      setNote({ t: 'Order cancelled' });
      void reloadPt();
    } catch (e) { setNote({ t: e instanceof Error ? e.message : String(e), err: true }); }
    finally { setClosing(null); }
  };
  const moveHome = async () => {
    if (!address || !pt || pt.cashUsd < 0.5) return;
    setMoving(true); setNote(null);
    try {
      const b = await post<{ transaction: string; simulation: { ok: boolean; error: string | null } }>('/api/phoenix/withdraw', { owner: address, usd: Math.floor(pt.cashUsd * 100) / 100 });
      if (!b.simulation.ok) throw new Error(b.simulation.error ?? 'This would not go through right now. Nothing was sent.');
      await sendSigned(b.transaction);
      setNote({ t: 'Moved to your balance' });
      void reloadPt(); void refreshBalances(address);
    } catch (e) { setNote({ t: e instanceof Error ? e.message : String(e), err: true }); }
    finally { setMoving(false); }
  };
  const pickVenue = (v: Venue) => { setVenue(v); setLive(null); setTicket(null); if (v === 'jupiter' && !isLead(sym)) setSym('SOL'); };
  const pickSym = (s: string) => { setSym(s); setLive(null); setTicket(null); setPicking(false); };

  return (
    <main className="gd-main gd-trade">
      <div className="gd-tr-top">
        <Link href="/gameday" className="gd-tr-round" aria-label="Back to the board">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 5l-7 7 7 7" /></svg>
        </Link>
        {px ? (
          <button type="button" className="gd-tr-mkt" onClick={() => setPicking(true)} aria-haspopup="dialog" aria-label={`${pm?.name ?? sym}. Choose another market`}>
            <MarketMark m={pm} sym={sym} size={26} />
            <span><b>{sym}</b><small>{pm?.name ?? ' '}</small></span>
            <Chevron />
          </button>
        ) : (
          <div className="gd-seg gd-tr-syms" role="group" aria-label="Market">
            {(LEAD as Sym[]).map((s) => (
              <button key={s} type="button" aria-pressed={s === sym} onClick={() => pickSym(s)}><CoinMark sym={s} size={20} />{s}</button>
            ))}
          </div>
        )}
        <span className="gd-tr-round ghost" aria-hidden />
      </div>
      <div className="gd-seg gd-tr-venues" role="group" aria-label="Where to trade">
        <button type="button" aria-pressed={px} onClick={() => pickVenue('phoenix')}>Phoenix<small>order book</small></button>
        <button type="button" aria-pressed={!px} onClick={() => pickVenue('jupiter')}>Jupiter</button>
      </div>

      <div className="gd-tr-grid">
        <section className="gd-tr-main" aria-label={px ? pm?.name ?? sym : m?.name ?? 'Market'}>
          <div className="gd-tr-price">
            <b className="d">{shownPrice != null ? (px ? dollars(shownPrice, pm?.tick) : usd(shownPrice)) : '-'}</b>
            {change != null && <span className={change < 0 ? 'dn' : 'up'}>{pct(change)}</span>}
            {hours && <span className="gd-tr-hours">{hours}</span>}
          </div>
          {px && pm && (
            <div className="gd-tr-stats">
              {pm.fundingAnnual != null && <span>Funding <b className={pm.fundingAnnual >= 0 ? 'up' : 'dn'}>{pm.fundingAnnual.toFixed(1)}%</b> a year</span>}
              {pm.openInterest != null && <span>Open interest <b>{compactNum(pm.openInterest)} {sym}</b></span>}
              {pm.volume24h != null && <span>Traded today <b>${compactNum(pm.volume24h)}</b></span>}
              <span>Up to <b>{pm.maxLeverage}×</b></span>
            </div>
          )}
          <LiveChart key={`${venue}:${sym}`} sym={sym} range={range} history={ch?.points ?? null} entry={px ? ppos?.entry ?? null : pos?.entry ?? null} side={px ? ppos?.side ?? null : pos?.side ?? null} onPrice={onPrice}
            priceUrl={px ? `/api/phoenix/price?syms=${encodeURIComponent(sym)}` : '/api/perps/price'} stream={px} />
          <div className="gd-seg gd-tr-ranges" role="group" aria-label="Time range">
            {RANGES.map((r) => <button key={r} type="button" aria-pressed={r === range} onClick={() => setRange(r)}>{r}</button>)}
          </div>
        </section>

        <aside className="gd-tr-side">
          {note && <p className={`gd-tr-note${note.err ? ' err' : ''}`} role="status">{note.t}</p>}
          {px ? (
            <>
              {pmine.map((p) => {
                const shutting = closing === p.id || (pending?.venue === 'phoenix' && pending.kind === 'close' && pending.sym === p.sym);
                const t = tickOf(p.sym);
                return (
                  <article key={p.id} className="gd-card gd-tr-pos" aria-label="Your Phoenix position">
                    <div className="row">
                      <MarketMark m={pm} sym={p.sym} size={28} />
                      <b>{p.sym}</b>
                      <span className="tag">{p.side === 'long' ? 'LONG' : 'SHORT'} {Math.max(1, Math.round(p.leverage))}×</span>
                      <span className="pnl"><b className={`d ${p.pnlUsd >= 0 ? 'up' : 'dn'}`}>{signed(p.pnlUsd)}</b>{p.marginUsd > 0 && <em className={p.pnlUsd >= 0 ? 'up' : 'dn'}>{pct((p.pnlUsd / p.marginUsd) * 100)}</em>}</span>
                    </div>
                    {(p.tp != null || p.sl != null || p.liq != null) && (
                      <div className="exits">
                        {p.tp != null && <span>Take profit <b>{dollars(p.tp, t)}</b></span>}
                        {p.sl != null && <span>Stop loss <b>{dollars(p.sl, t)}</b></span>}
                        {p.liq != null && <span>Ends at <b>{dollars(p.liq, t)}</b></span>}
                      </div>
                    )}
                    {shutting ? <button type="button" className="gd-pill ink" disabled>Cashing out…</button>
                      : <Slide label={`Slide to cash out ${money(p.valueUsd)}`} a11y={`Cash out ${p.sym} ${p.side}, ${money(p.valueUsd)}`} onConfirm={() => void cashOutPhoenix(p)} />}
                  </article>
                );
              })}
              {pending?.venue === 'phoenix' && pending.kind !== 'close' && pending.sym === sym && (
                <div className="gd-card gd-tr-pos wait" role="status"><MarketMark m={pm} sym={sym} size={28} /><span>{pending.side === 'long' ? 'Long' : 'Short'} {sym} · {pending.kind === 'order' ? 'placing your order' : 'filling on Phoenix'}</span><i className="gd-tr-spin" aria-hidden /></div>
              )}
              {orders.length > 0 && (
                <section className="gd-card gd-tr-list" aria-label="Your orders waiting at a price">
                  <h3>Waiting at your price</h3>
                  {orders.map((o) => (
                    <div key={`${o.sub}:${o.id}`} className="it">
                      <button type="button" className="who" onClick={() => pickSym(o.sym)} aria-label={`Open ${o.sym}`}>
                        <MarketMark m={markOf(o.sym)} sym={o.sym} size={26} />
                        <span><b>{o.side === 'long' ? 'Long' : 'Short'} {o.sym}</b><small>at {dollars(o.price, tickOf(o.sym))}{o.marginUsd > 0 ? ` · ${money(o.marginUsd)}` : ''}</small></span>
                      </button>
                      <button type="button" className="gd-pill glass xs" disabled={closing === `o${o.id}`} onClick={() => void cancelOrder(o)}>{closing === `o${o.id}` ? 'Cancelling…' : 'Cancel'}</button>
                    </div>
                  ))}
                </section>
              )}
              {pothers.length > 0 && (
                <section className="gd-card gd-tr-list" aria-label="Your other trades">
                  <h3>Your other trades</h3>
                  {pothers.map((p) => (
                    <div key={p.id} className="it">
                      <button type="button" className="who" onClick={() => pickSym(p.sym)} aria-label={`Open ${p.sym}`}>
                        <MarketMark m={markOf(p.sym)} sym={p.sym} size={26} />
                        <span><b>{p.side === 'long' ? 'Long' : 'Short'} {p.sym} · {Math.max(1, Math.round(p.leverage))}×</b><small>{money(p.valueUsd)}</small></span>
                      </button>
                      <b className={`d ${p.pnlUsd >= 0 ? 'up' : 'dn'}`}>{signed(p.pnlUsd)}</b>
                    </div>
                  ))}
                </section>
              )}
              {pt && (pt.cashUsd >= 0.5 || pt.inOrdersUsd >= 0.5) && (
                <div className="gd-card gd-tr-cash">
                  <span><small>In your Phoenix account</small><b className="d">{money(pt.cashUsd)}</b>{pt.inOrdersUsd >= 0.5 && <small>{money(pt.inOrdersUsd)} more is held by your orders</small>}</span>
                  {pt.cashUsd >= 0.5 && <button type="button" className="gd-pill glass sm" disabled={moving} onClick={() => void moveHome()}>{moving ? 'Moving…' : 'Move to balance'}</button>}
                </div>
              )}
              <OrderBook sym={sym} tick={pm?.tick} mine={orders.filter((o) => o.sym === sym)} onPick={pm && pm.hours !== 'closed' ? (price, side) => setTicket({ side, price }) : undefined} />
              {!ppos && (
                <div className="gd-tr-go">
                  <button type="button" className="gd-pill glass" disabled={!pm || pm.hours === 'closed'} onClick={() => setTicket({ side: 'short' })}><Arrow up={false} />Short</button>
                  <button type="button" className="gd-pill ink" disabled={!pm || pm.hours === 'closed'} onClick={() => setTicket({ side: 'long' })}><Arrow up />Long</button>
                </div>
              )}
            </>
          ) : (<>
          {mine.map((p) => (
            <article key={p.address} className="gd-card gd-tr-pos" aria-label="Your position">
              <div className="row">
                <CoinMark sym={p.sym} size={28} />
                <b>{p.sym}</b>
                <span className="tag">{p.side === 'long' ? 'LONG' : 'SHORT'} {Math.round(p.leverage)}×</span>
                <span className="pnl"><b className={`d ${p.pnlUsd >= 0 ? 'up' : 'dn'}`}>{signed(p.pnlUsd)}</b><em className={p.pnlUsd >= 0 ? 'up' : 'dn'}>{pct((p.pnlUsd / p.collateralUsd) * 100)}</em></span>
              </div>
              {closing === p.address || (pending?.kind === 'close' && pending.sym === p.sym && pending.side === p.side)
                ? <button type="button" className="gd-pill ink" disabled>Cashing out…</button>
                : <Slide label={`Slide to cash out ${money(p.valueUsd)}`} a11y={`Cash out ${p.sym} ${p.side}, ${money(p.valueUsd)}`} onConfirm={() => void cashOut(p)} />}
            </article>
          ))}
          {pending?.kind === 'open' && pending.venue !== 'phoenix' && pending.sym === sym && (
            <div className="gd-card gd-tr-pos wait" role="status"><MarketMark sym={sym} size={28} /><span>{pending.side === 'long' ? 'Long' : 'Short'} {sym} · opening</span><i className="gd-tr-spin" aria-hidden /></div>
          )}
          {!pos && longShare != null && (
            <div className="gd-tr-split">
              <div className="lb"><span><b>{longShare}%</b> Long</span><span>Short <b>{100 - longShare}%</b></span></div>
              <div className="bar"><span style={{ width: `${longShare}%` }} /><span /></div>
            </div>
          )}
          {!pos && (
            <div className="gd-tr-go">
              <button type="button" className="gd-pill glass" disabled={!m} onClick={() => setTicket({ side: 'short' })}><Arrow up={false} />Short</button>
              <button type="button" className="gd-pill ink" disabled={!m} onClick={() => setTicket({ side: 'long' })}><Arrow up />Long</button>
            </div>
          )}
          </>)}
        </aside>
      </div>

      <PerpsRow title="Open trades from people on Sesame" />

      {picking && pmk && <MarketPicker markets={pmk.markets} current={sym} onPick={pickSym} onClose={() => setPicking(false)} />}
      {ticket && px && pm && (
        <PhoenixTicket key={`${sym}:${ticket.side}:${ticket.price ?? ''}`} m={pm} start={ticket} trader={pt ?? null} onClose={() => setTicket(null)}
          onSent={(side, kind) => {
            setTicket(null);
            const held = pmine.find((p) => p.side === side);
            setPending({ sym: pm.sym, side, kind, since: clock(), size: held ? held.size * pm.price : 0, count: orders.filter((o) => o.sym === pm.sym).length, venue: 'phoenix' });
            void reloadPt();
          }} />
      )}
      {ticket && !px && m && (
        <Ticket m={m} side={ticket.side} onClose={() => setTicket(null)}
          onSent={(side) => {
            setTicket(null);
            setPending({ sym: m.sym, side, kind: 'open', since: clock(), size: mine.find((p) => p.side === side)?.sizeUsd ?? 0 });
            void reload();
          }} />
      )}
    </main>
  );
}
