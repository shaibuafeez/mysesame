'use client';

// Browser side of game day: polling hooks, the person's own limits, follows and game alerts, and
// the order path (quote, wallet signature, execute). The wallet signs every order; this file never
// sees a key, and an alert is information about a game, never a suggestion to trade.

import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type {
  Board, Book, CashOut, CashOutLeg, Chance, Crowd, Depth, EventView, ForYou, Game, LeaderMetric, LeaderPeriod, Leaders, Level, Mkt, PnlSeries, Position, Quote, Score, SearchHit, Suggested, Topics, TopicView, WalletRecord,
} from './types';
import { RPC_URL } from '@/lib/sol/config';
import { NO_TRADE } from './geo';

// ── fetching ────────────────────────────────────────────────────────────────────────────────────

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { cache: 'no-store' });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.error || `The board could not load (${r.status}).`);
  return j as T;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.error || `Request failed (${r.status}).`);
  return j as T;
}

/** Polls while the tab is visible; pauses when it is hidden so a background tab costs nothing. */
/** `initial`: data the server already fetched with the page, shown at once (the first refresh then
 *  waits one interval instead of asking again straight away). */
export function usePoll<T>(url: string | null, everyMs: number, initial?: T | null) {
  const [data, setData] = useState<T | null>(initial ?? null);
  const [err, setErr] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const seeded = useRef(initial != null);
  const live = useRef(url);
  live.current = url;
  // While a screen has nothing to show yet, a failed load retries soon (2s, 4s, 8s…) instead of
  // waiting a whole polling interval; once it has data, a failed refresh just keeps the data.
  const hasData = useRef(initial != null);
  const fails = useRef(0);
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadRef = useRef<() => Promise<void>>(async () => {});
  const load = useCallback(async () => {
    const u = live.current;
    if (!u) return;
    try {
      const d = await getJson<T>(u);
      if (live.current !== u) return;
      hasData.current = true; fails.current = 0;
      setData(d); setErr(null); setAt(Date.now());
    } catch (e) {
      if (live.current !== u) return;
      setErr(e instanceof Error ? e.message : String(e));
      if (!hasData.current && fails.current < 5) {
        const wait = 2000 * 2 ** fails.current++;
        if (retry.current) clearTimeout(retry.current);
        retry.current = setTimeout(() => { retry.current = null; void loadRef.current(); }, wait);
      }
    }
  }, []);
  useEffect(() => { loadRef.current = load; }, [load]);
  // A new URL starts from nothing: cleared while rendering, so no frame shows the old URL's data.
  const [shownUrl, setShownUrl] = useState(url);
  if (url !== shownUrl) { setShownUrl(url); setData(null); setErr(null); }
  useEffect(() => {
    if (!url) return;
    fails.current = 0;
    if (seeded.current) { seeded.current = false; hasData.current = true; } else { hasData.current = false; void load(); }
    const t = setInterval(() => { if (!document.hidden) void load(); }, everyMs);
    const vis = () => { if (!document.hidden) void load(); };
    document.addEventListener('visibilitychange', vis);
    return () => {
      clearInterval(t); document.removeEventListener('visibilitychange', vis);
      if (retry.current) { clearTimeout(retry.current); retry.current = null; }
    };
  }, [url, everyMs, load]);
  return { data, err, at, reload: load };
}

export const useBoard = () => usePoll<Board>('/api/gd/board', 10_000);
export const useBook = (owner: string | null) => usePoll<Book>(owner ? `/api/gd/book?owner=${owner}` : null, 10_000);
export const useEventView = (id: string, initial?: EventView | null) => usePoll<EventView>(`/api/gd/event/${encodeURIComponent(id)}`, 6_000, initial);

/** Markets on the games a person holds or follows. The URL is built from sorted ids so a re-render
 *  with the same games keeps the same poll. */
export function useForYou(heldGames: string[], followed: string[], ownMarkets: string[]) {
  const url = useMemo(() => {
    const h = [...new Set(heldGames)].sort();
    const f = [...new Set(followed)].filter((x) => !h.includes(x)).sort();
    if (!h.length && !f.length) return null;
    const own = [...new Set(ownMarkets)].sort().slice(0, 120);
    return `/api/gd/foryou?held=${h.join(',')}&followed=${f.join(',')}&own=${own.join(',')}`;
  }, [heldGames, followed, ownMarkets]);
  return usePoll<ForYou>(url, 30_000);
}

// The crowd, records, leaders and depth. Each polls only while its screen is open.
export const useChance = (eventId: string | null) => usePoll<Chance>(eventId ? `/api/gd/chance?event=${encodeURIComponent(eventId)}` : null, 60_000);
export const useCrowd = (eventId?: string | null) => usePoll<Crowd>(eventId === undefined ? '/api/gd/crowd' : eventId ? `/api/gd/crowd?event=${encodeURIComponent(eventId)}` : null, 10_000);
export const useRecord = (owner: string | null) => usePoll<WalletRecord>(owner ? `/api/gd/record?owner=${owner}` : null, 60_000);
export const usePnl = (owner: string | null) => usePoll<PnlSeries>(owner ? `/api/gd/pnl?owner=${owner}` : null, 120_000);
export const useTopics = (cat: string) => usePoll<Topics>(`/api/gd/topics?cat=${encodeURIComponent(cat)}`, 60_000);
export const useTrending = () => usePoll<{ topics: Topics['topics']; now: number }>('/api/gd/trending', 120_000);
export const useTopic = (id: string) => usePoll<TopicView>(`/api/gd/topic/${encodeURIComponent(id)}`, 8_000);
export const useLeaders = (period: LeaderPeriod, metric: LeaderMetric) => usePoll<Leaders>(`/api/gd/leaders?period=${period}&metric=${metric}`, 120_000);
export const useDepth = (marketId: string | null) => usePoll<Depth>(marketId ? `/api/gd/depth?market=${encodeURIComponent(marketId)}` : null, 5_000);
export const useSuggested = (owner: string | null) => usePoll<Suggested>(owner ? `/api/gd/suggested?owner=${owner}` : null, 120_000);
export const searchGames = (q: string) => getJson<{ hits: SearchHit[] }>(`/api/gd/search?q=${encodeURIComponent(q)}`).then((r) => r.hits);
export const moreActivity = (owner: string, start: number) => getJson<WalletRecord>(`/api/gd/record?owner=${owner}&start=${start}`);

/** What `amountUsd` would buy walking up the offers from the best price: shares, average and last
 *  price, and whether the book ran out. The quote from Jupiter is what counts; this is the picture. */
export function walk(levels: Level[], amountUsd: number): { shares: number; avg: number | null; last: number | null; spent: number; short: boolean; used: number } {
  let left = amountUsd, shares = 0, last: number | null = null, used = 0;
  for (const l of levels) {
    if (left <= 1e-9) break;
    const cost = l.price * l.size;
    const take = Math.min(cost, left);
    shares += take / l.price; left -= take; last = l.price; used++;
  }
  const spent = amountUsd - left;
  return { shares, avg: shares > 0 ? spent / shares : null, last, spent, short: left > 0.01, used };
}

/** Dollars on offer within `cents` of the best price. */
export function nearBest(levels: Level[], cents = 0.02): number {
  if (!levels.length) return 0;
  const top = levels[0].price + cents + 1e-9;
  return levels.filter((l) => l.price <= top).reduce((a, l) => a + l.price * l.size, 0);
}

/** Builds one unsigned transaction per open bet: sales for bets in play, claims for wins. */
export const buildCashOut = (owner: string) => postJson<CashOut>('/api/gd/cashout', { owner });

/** Signs one leg and submits it: sales through Jupiter, claims straight to Solana. */
export async function runLeg(leg: CashOutLeg, sign: (tx: Uint8Array) => Promise<Uint8Array>): Promise<string> {
  let signed: Uint8Array;
  try { signed = await sign(toBytes(leg.quote.transaction)); } catch (e) { throw walletError(e); }
  const body = toB64(signed);
  const r = leg.kind === 'claim'
    ? await postJson<{ signature: string }>('/api/gd/send', { signedTransaction: body })
    : await postJson<{ signature: string }>('/api/gd/execute', { signedTransaction: body, context: leg.quote.context });
  return r.signature;
}

/** "3j7v…iXK". */
export const shortAddr = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

/** "12s", "4m", "2h", "3d". */
export function since(unix: number, now: number): string {
  const s = Math.max(0, Math.round(now / 1000 - unix));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

/** +$1.2k, −$34k: a signed amount in a small space. */
export const signedCompact = (n: number) => `${n > 0 ? '+' : ''}${compact(n)}`;

/** $1.2k, $34k, $1.4M: big money in a small space. */
export function compact(n: number): string {
  const a = Math.abs(n), sgn = n < 0 ? '−' : '';
  if (a >= 1e9) return `${sgn}$${(a / 1e9).toFixed(a >= 1e10 ? 0 : 1)}B`;
  if (a >= 1e6) return `${sgn}$${(a / 1e6).toFixed(a >= 1e7 ? 0 : 1)}M`;
  if (a >= 1e3) return `${sgn}$${(a / 1e3).toFixed(a >= 1e4 ? 0 : 1)}k`;
  return `${sgn}$${a.toFixed(a >= 100 ? 0 : 2)}`;
}

// The server's clock at the moment it rendered the page. Pages are now drawn on the server with
// their data, so any "39s ago" or countdown must start from the same instant on both sides, or the
// browser's first render would not match the server's HTML. After that, the browser's clock ticks.
const NowCtx = createContext<number | null>(null);
export function NowProvider({ now, children }: { now: number; children: ReactNode }) {
  return createElement(NowCtx.Provider, { value: now }, children);
}
const noSub = () => () => {};

// Clock times are written in UTC while the server renders and the page hydrates (the server runs on
// UTC, so the HTML and the first browser render agree), and in the device's own timezone once the
// page is live: every useNow reader re-renders right after hydration, which switches them over.
let tzReady = false;
/** The timezone to format a clock time in: undefined means the device's own. */
export const displayTz = (): string | undefined => (tzReady ? undefined : 'UTC');

export function useNow(everyMs = 1000) {
  const serverNow = useContext(NowCtx);
  const hydrated = useSyncExternalStore(noSub, () => true, () => false);
  const [n, setN] = useState(() => (!hydrated && serverNow != null ? serverNow : Date.now()));
  useEffect(() => {
    tzReady = true;
    const first = setTimeout(() => setN(Date.now()), 0);
    const t = setInterval(() => setN(Date.now()), everyMs);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [everyMs]);
  return n;
}

// ── local storage ───────────────────────────────────────────────────────────────────────────────

function readLS<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
}
function writeLS(key: string, v: unknown) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private window */ } }

function useStored<T>(key: string | null, fallback: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(fallback);
  useEffect(() => { setV(key ? readLS(key, fallback) : fallback); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = useCallback((n: T) => { setV(n); if (key) writeLS(key, n); }, [key]);
  return [v, set];
}

export function useFollows(): [Set<string>, (id: string) => void] {
  const [list, setList] = useStored<string[]>('gd-follow', []);
  const set = useMemo(() => new Set(list), [list]);
  const toggle = useCallback((id: string) => setList(set.has(id) ? list.filter((x) => x !== id) : [...list, id].slice(-60)), [list, set, setList]);
  return [set, toggle];
}

// ── limits ──────────────────────────────────────────────────────────────────────────────────────

export interface Limits { perOrder: number; perDay: number; maxGames: number }
export const DEFAULT_LIMITS: Limits = { perOrder: 25, perDay: 100, maxGames: 6 };

const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const midnight = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime() / 1000; };

export function useLimits(owner: string | null) {
  const [limits, setLimits] = useStored<Limits>(owner ? `gd-limits:${owner}` : null, DEFAULT_LIMITS);
  const [ledger, setLedger] = useStored<number>(owner ? `gd-spent:${owner}:${today()}` : null, 0);
  const record = useCallback((usd: number) => setLedger(Math.round((ledger + usd) * 100) / 100), [ledger, setLedger]);
  return { limits, setLimits, ledger, record };
}

/** What has gone into new positions today: the larger of this device's own record and what the
 *  venue shows opened since midnight, so a second device cannot slip past the daily limit unseen. */
export function spentToday(ledger: number, positions: Position[]): number {
  const m = midnight();
  const venue = positions.filter((p) => p.openedAt >= m).reduce((s, p) => s + p.costUsd, 0);
  return Math.max(ledger, venue);
}

export function openGames(positions: Position[]): Set<string> {
  return new Set(positions.filter((p) => isOpen(p) && p.eventId).map((p) => p.eventId!));
}

/** The person's own rules, checked before any order is built. Returns the reason it is blocked. */
export function limitBlock(amount: number, gameId: string, limits: Limits, spent: number, games: Set<string>): string | null {
  if (amount > limits.perOrder) return `Over your ${money(limits.perOrder, 0)} per-bet limit.`;
  if (spent + amount > limits.perDay) return `That passes your ${money(limits.perDay, 0)} daily limit (${money(spent)} used today).`;
  if (!games.has(gameId) && games.size >= limits.maxGames) return `You have bets on ${games.size} games, your limit. Raise it in Limits to add another.`;
  return null;
}

// ── eligibility ─────────────────────────────────────────────────────────────────────────────────

export const countryName = (c: string) => { try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(c) ?? c; } catch { return c; } };

export type Eligibility =
  | { state: 'checking' }
  | { state: 'ok'; country: string }
  | { state: 'blocked'; country: string; region?: boolean }
  | { state: 'paused' }
  | { state: 'unknown' };

/** Checked before any trade control turns on: where the person is (the deploy's edge header, else
 *  Polymarket's public geoblock lookup from this browser) and whether the exchange is open. */
export function useEligibility(): { e: Eligibility; retry: () => void } {
  const [e, setE] = useState<Eligibility>({ state: 'checking' });
  const [n, setN] = useState(0);
  useEffect(() => {
    let dead = false;
    setE({ state: 'checking' });
    (async () => {
      // Our own server knows the country from the edge; Polymarket's public lookup is asked only
      // when it does not (local development), so no third-party call slows a normal page.
      const srv = await getJson<{ country: string | null; blocked: boolean | null; region?: boolean; tradingActive: boolean | null }>('/api/gd/eligibility').catch(() => null);
      const geo = srv?.country ? null : await (fetch('https://polymarket.com/api/geoblock', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null) as Promise<{ country?: string } | null>);
      if (dead) return;
      const country = (srv?.country || geo?.country || '').toUpperCase();
      if (!country) return setE({ state: 'unknown' });
      if (srv?.blocked || NO_TRADE.has(country)) return setE({ state: 'blocked', country, region: !!srv?.region });
      if (srv?.tradingActive === false) return setE({ state: 'paused' });
      setE({ state: 'ok', country });
    })();
    return () => { dead = true; };
  }, [n]);
  return { e, retry: () => setN((x) => x + 1) };
}

/** Why trading is off here, or null. `blocked` is the venue's own list: bets use World's (the default);
 *  perps pass theirs, so a place only World bars still trades perps. */
export function eligibilityBlock(e: Eligibility, blocked: Set<string> = NO_TRADE): string | null {
  if (e.state === 'blocked' && !e.region && !blocked.has(e.country)) return null;
  switch (e.state) {
    case 'ok': return null;
    case 'checking': return 'Checking where you are before betting turns on.';
    case 'blocked': return `Betting is not available in ${countryName(e.country)}. You can still follow games.`;
    case 'paused': return 'Betting is paused right now. Try again later.';
    default: return 'Could not check your location, so betting stays off. Try again.';
  }
}

// ── alerts (information only) ───────────────────────────────────────────────────────────────────

export interface Alert { id: string; at: number; gameId: string; text: string; kind: 'score' | 'period' | 'final' | 'claim' | 'limit' }

export function useAlerts(games: Game[], scores: Record<string, Score>, positions: Position[], watched: Set<string>, owner: string | null, bookReady: boolean) {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const prev = useRef<Record<string, Score>>({});
  const prevClaim = useRef<Set<string> | null>(null);
  const claimOwner = useRef<string | null>(null);
  const seeded = useRef(false);
  useEffect(() => { setAlerts(readLS<Alert[]>('gd-alerts', []).filter((a) => Date.now() - a.at < 6 * 3600_000)); }, []);
  useEffect(() => {
    const byId = new Map(games.map((g) => [g.id, g]));
    const fresh: Alert[] = [];
    for (const [id, s] of Object.entries(scores)) {
      const g = byId.get(id);
      const p = prev.current[id];
      if (!g || !watched.has(id) || !p || !seeded.current) continue;
      const line = `${g.left.name} ${s.left ?? ''}, ${g.right.name} ${s.right ?? ''}`.replace(/ ,/g, ',').trim();
      if (s.ended && !p.ended) fresh.push({ id: `${id}:end`, at: Date.now(), gameId: id, kind: 'final', text: `Final. ${line}` });
      else if ((s.left !== p.left || s.right !== p.right) && s.left != null) fresh.push({ id: `${id}:${s.left}-${s.right}`, at: Date.now(), gameId: id, kind: 'score', text: `Score change. ${line}${s.elapsed ? ` (${s.elapsed}')` : ''}` });
      else if (s.period && s.period !== p.period) fresh.push({ id: `${id}:${s.period}`, at: Date.now(), gameId: id, kind: 'period', text: `${periodLabel(s)}. ${line}` });
    }
    // Claimable positions: the first read of a wallet only sets the baseline; later reads alert.
    if (claimOwner.current !== owner) { claimOwner.current = owner; prevClaim.current = null; }
    if (bookReady) {
      const claimNow = new Set(positions.filter((p) => p.claimable && !p.claimed).map((p) => p.pubkey));
      if (prevClaim.current) for (const pk of claimNow) if (!prevClaim.current.has(pk)) {
        const p = positions.find((x) => x.pubkey === pk)!;
        fresh.push({ id: `${pk}:claim`, at: Date.now(), gameId: p.eventId ?? '', kind: 'claim', text: `${sideLabel(p)} won. ${money(p.payoutUsd)} is ready to collect.` });
      }
      prevClaim.current = claimNow;
    }
    prev.current = { ...prev.current, ...scores };
    if (Object.keys(scores).length) seeded.current = true;
    if (fresh.length) setAlerts((a) => { const seen = new Set(a.map((x) => x.id)); const next = [...fresh.filter((x) => !seen.has(x.id)), ...a].slice(0, 40); writeLS('gd-alerts', next); return next; });
  }, [games, scores, positions, watched, owner, bookReady]);
  const clear = useCallback(() => { setAlerts([]); writeLS('gd-alerts', []); }, []);
  return { alerts, clear };
}

// ── orders ──────────────────────────────────────────────────────────────────────────────────────

const toBytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const toB64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };

export const quoteBuy = (owner: string, m: Mkt, isYes: boolean, amount: number) =>
  postJson<Quote>('/api/gd/quote', { kind: 'buy', owner, marketId: m.id, isYes, amount });
export const quoteSell = (owner: string, p: Position) =>
  postJson<Quote>('/api/gd/quote', { kind: 'sell', owner, positionPubkey: p.pubkey });

function walletError(e: unknown): Error {
  const m = String(e instanceof Error ? e.message : e);
  if (/reject|cancel|denied|declined|closed/i.test(m)) return new Error('You cancelled. Nothing changed.');
  return e instanceof Error ? e : new Error(m);
}

/** Jupiter builds every order on a recent blockhash, and Solana drops the transaction about 150
 *  slots later. With 200 ms slots (SIMD-0525, live on mainnet) that is about 30 seconds after the
 *  build, so a person who lingers in the wallet popup can sign a transaction that can no longer land. */
export function isExpired(e: unknown): boolean {
  const m = String(e instanceof Error ? e.message : e);
  return /blockhash|block ?height|expired|too old/i.test(m);
}

/** Signs and sends. `sentAt` is when the signed transaction left the browser, for timing finality. */
export async function signAndExecute(q: Quote, sign: (tx: Uint8Array) => Promise<Uint8Array>): Promise<{ signature: string; sentAt: number }> {
  let signed: Uint8Array;
  try { signed = await sign(toBytes(q.transaction)); } catch (e) { throw walletError(e); }
  const sentAt = performance.now();
  const r = await postJson<{ signature: string }>('/api/gd/execute', { signedTransaction: toB64(signed), context: q.context });
  return { signature: r.signature, sentAt };
}

/** How long one transaction took to become final: from `sentAt` until the cluster reports it
 *  finalized. Measured here, on this order, not quoted from a spec. Null if it failed or the RPC
 *  stopped answering. Polls fast at first, so the figure is accurate to about a tenth of a second. */
export async function timeToFinal(signature: string, sentAt: number, timeoutMs = 30_000): Promise<number | null> {
  let gap = 100;
  while (performance.now() - sentAt < timeoutMs) {
    const j = await fetch(RPC_URL, {
      method: 'POST', headers: { 'content-type': 'application/json' }, cache: 'no-store',
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getSignatureStatuses', params: [[signature], { searchTransactionHistory: false }] }),
    }).then((r) => r.json()).catch(() => null);
    const s = j?.result?.value?.[0];
    if (s?.err) return null;
    if (s?.confirmationStatus === 'finalized') return Math.round(performance.now() - sentAt);
    await new Promise((r) => setTimeout(r, gap));
    gap = Math.min(Math.round(gap * 1.4), 1000);
  }
  return null;
}

export const duration = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`);

export async function claim(owner: string, p: Position, sign: (tx: Uint8Array) => Promise<Uint8Array>): Promise<string> {
  const c = await postJson<{ transaction: string }>('/api/gd/claim', { owner, positionPubkey: p.pubkey });
  let signed: Uint8Array;
  try { signed = await sign(toBytes(c.transaction)); } catch (e) { throw walletError(e); }
  const r = await postJson<{ signature: string }>('/api/gd/send', { signedTransaction: toB64(signed) });
  return r.signature;
}

export async function orderStatus(orderPubkey: string) {
  return getJson<{ status: string | null; event: string | null }>(`/api/gd/status?order=${orderPubkey}`);
}

// ── words and numbers ───────────────────────────────────────────────────────────────────────────

export const money = (n: number | null | undefined, dp = 2) => (n == null ? '-' : `${n < 0 ? '−' : ''}$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp })}`);
export const signed = (n: number | null | undefined) => (n == null ? '-' : `${n > 0 ? '+' : n < 0 ? '−' : ''}$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
export { oddsText as odds } from './odds';
import { oddsText } from './odds';
import { upDownSide } from './rounds';

export function ago(iso: string | null, now: number): string {
  if (!iso) return 'never';
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

/** A live score that has not moved in a while. Breaks are expected to sit still. */
export function isStale(s: Score | null | undefined, now: number): boolean {
  if (!s || !s.live || s.ended || !s.updatedAt) return false;
  if (/break|half|HT|suspend|delay|interrupt/i.test(`${s.status} ${s.period}`)) return now - Date.parse(s.updatedAt) > 3 * 3600_000;
  return now - Date.parse(s.updatedAt) > 5 * 60_000;
}

/** The score feed says the game is over. Its markets can stay open at the venue until they
 *  resolve, but nothing should be bought on them once the result is known. */
export function isOver(s: Score | null | undefined): boolean {
  return !!s && (s.ended || (s.period || '').toUpperCase() === 'FT' || /final|ended|finished/i.test(s.status || ''));
}

/** The side a market settled on: its posted result, or, on a finished game whose result is not
 *  posted yet, a price pinned at either end (99¢ or more means YES won). Null while unclear. */
export function settledSide(m: Mkt): 'yes' | 'no' | null {
  if (m.result) return /^(yes|y|true|1)$/i.test(m.result) ? 'yes' : /^(no|n|false|0)$/i.test(m.result) ? 'no' : null;
  const { buyYes, buyNo } = m.price;
  if (buyYes == null && buyNo == null) return null;
  const mid = buyYes != null && buyNo != null ? (buyYes + 1 - buyNo) / 2 : buyYes ?? 1 - buyNo!;
  return mid >= 0.97 ? 'yes' : mid <= 0.03 ? 'no' : null;
}

/** The hour on this device's clock, or null while the server renders and the page hydrates: the
 *  server runs on UTC, so a "tonight" worked out there can disagree with the browser's. */
export function useLocalHour(): number | null {
  return useSyncExternalStore(noSub, () => new Date().getHours(), () => null);
}

export function periodLabel(s: Score): string {
  const p = (s.period || '').toUpperCase();
  if (s.ended || p === 'FT' || /final/i.test(s.status || '')) return 'Final';
  if (p === 'HT') return 'Half-time';
  if (p === 'SUS' || /suspend/i.test(s.status || '')) return 'Suspended';
  if (/^S\d$/.test(p)) return `Set ${p.slice(1)}`;
  if (/^Q\d$/.test(p)) return `Q${p.slice(1)}${s.elapsed ? ` ${s.elapsed}` : ''}`;
  if (/^P\d$/.test(p)) return `Period ${p.slice(1)}${s.elapsed ? ` ${s.elapsed}` : ''}`;
  if (/^[12]H$/.test(p)) return s.elapsed ? `${s.elapsed}'` : p === '1H' ? 'First half' : 'Second half';
  if (/OT/.test(p)) return s.period!.replace(/^End /, 'End of ');
  return [s.period, s.elapsed].filter(Boolean).join(' ') || 'Live';
}

export function kickoff(unix: number | null, now: number): string {
  if (!unix) return '';
  const d = new Date(unix * 1000);
  const timeZone = displayTz();
  const t = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone });
  // Days counted in the same timezone the time is written in.
  const day = new Date(now);
  if (timeZone === 'UTC') day.setUTCHours(0, 0, 0, 0); else day.setHours(0, 0, 0, 0);
  const diff = Math.floor((d.getTime() - day.getTime()) / 86400_000);
  if (diff === 0) return t;
  if (diff === 1) return `Tomorrow ${t}`;
  return `${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone })} ${t}`;
}

const TYPE: Record<string, string> = {
  moneyline: 'Winner', spreads: 'Spread', totals: 'Total', both_teams_to_score: 'Both teams score',
  soccer_halftime_result: 'Half-time result', soccer_second_half_result: 'Second-half result', soccer_first_to_score: 'First to score',
  soccer_team_totals: 'Team totals', first_half_totals: 'First-half total', both_teams_to_score_first_half: 'Both score, first half',
  soccer_first_half_team_totals: 'First-half team totals', total_corners: 'Corners', soccer_exact_score: 'Exact score',
  tennis_set_totals: 'Sets', tennis_set_winner: 'Set winner', tennis_completed_match: 'Match completed',
  // Esports: a match is several maps; each map has its own winner.
  child_moneyline: 'Map winner', map_handicap: 'Map spread',
};
const ORDER = ['moneyline', 'child_moneyline', 'map_handicap', 'spreads', 'totals', 'both_teams_to_score', 'soccer_halftime_result', 'soccer_first_to_score', 'soccer_team_totals', 'first_half_totals', 'total_corners', 'tennis_set_winner', 'tennis_set_totals', 'soccer_exact_score'];
/** One line on what a market type means, for the few that need it (shown as a tooltip). */
export const typeHint = (t: string | null): string | null => (
  t === 'map_handicap' ? 'A team must win by more maps than the line (or lose by fewer) for this to pay.'
    : t === 'spreads' ? 'A team must win by more than the line (or lose by less) for this to pay.'
      : t === 'totals' ? 'Pays on the combined score being over or under the line.' : null);
export const typeLabel = (t: string | null) => (t ? TYPE[t] ?? t.replace(/^(soccer|tennis)_/, '').replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : 'Other');
export const typeRank = (t: string | null) => { const i = ORDER.indexOf(t ?? ''); return i < 0 ? 99 : i; };

export const isOpen = (p: Position) => !p.claimed && p.contracts > 0 && !(p.marketResult && !p.claimable);

/** "Raptors", "Not Raptors", "Draw", "No draw". */
export function sideLabel(p: Pick<Position, 'isYes' | 'marketTitle'>): string {
  const t = p.marketTitle || 'This market';
  const round = upDownSide(t, p.isYes);
  if (round) return round;
  if (/^draw$/i.test(t)) return p.isYes ? 'Draw' : 'No draw';
  return p.isYes ? t : `Not ${t}`;
}

/** Where a position stands, in words a fan would use. */
export function positionState(p: Position): { word: string; tone: 'live' | 'won' | 'lost' | 'done' } {
  if (p.claimed) return { word: `Collected ${money(p.claimedUsd)}`, tone: 'done' };
  if (p.claimable) return { word: 'Won, ready to collect', tone: 'won' };
  if (p.marketResult === 'won') return { word: 'Won, paying out', tone: 'won' };
  if (p.marketResult) return { word: 'Did not win', tone: 'lost' };
  if (p.marketStatus && p.marketStatus !== 'open') return { word: 'Awaiting result', tone: 'live' };
  return { word: 'Open', tone: 'live' };
}

/** Can this position be sold right now, and if not, why. */
/** What cashing out pays right now: every share at the best offer this second (fees come off in the
 *  ticket's quote). Null when nobody is buying. */
export const cashOutUsd = (p: Pick<Position, 'contracts' | 'sellPrice'>) => (p.sellPrice != null && p.contracts > 0 ? p.contracts * p.sellPrice : null);

/** A held bet in a sportsbook's words: "Staked $10.00 at 2.44 · returns $24.39 if right". */
export const betLine = (p: Pick<Position, 'costUsd' | 'avgPrice' | 'payoutUsd'>) =>
  `Staked ${money(p.costUsd)}${p.avgPrice ? ` at ${oddsText(p.avgPrice)}` : ''} · returns ${money(p.payoutUsd)} if right`;

export function sellBlock(p: Position): string | null {
  if (p.claimable) return 'This bet won. Collect it instead.';
  if (p.marketResult === 'won') return 'This bet won. It pays out to your balance by itself.';
  if (p.marketResult) return 'This bet is settled.';
  if (p.marketStatus && p.marketStatus !== 'open') return 'Selling is closed while this waits for a result.';
  if (p.sellPrice == null) return 'Nobody is buying this side right now, so it cannot be cashed out this second.';
  return null;
}
