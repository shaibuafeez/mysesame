// Phoenix perpetuals (Ellipsis Labs): a fully on-chain order book on Solana, as a second venue on
// Trade. Market data comes from Phoenix's public API; orders are built by Phoenix's own transaction
// builders (REST) and its Rise SDK (collateral), compiled here into one Solana transaction that the
// person's wallet signs. Every transaction is simulated before it is handed to the wallet.
//
// A wallet trades on Phoenix once it is activated (one signature; Phoenix co-signs and pays
// nothing), and trades from collateral deposited into its Phoenix account. A trade here is an
// isolated position: its margin moves from the Phoenix account into the position and comes back
// when it closes, so one position can never touch another.

import 'server-only';
import { ComputeBudgetProgram, PublicKey, Transaction, TransactionInstruction } from '@solana/web3.js';
import { createPhoenixClient, ticksToUsdWithMarketParams } from '@ellipsis-labs/rise';
import { rpc } from './perps';

export const PHOENIX_API = 'https://perp-api.phoenix.trade';
/** Every market Phoenix lists can be traded here; these three lead when nothing else is chosen. */
export const PHOENIX_LEAD = ['SOL', 'BTC', 'ETH'] as const;
export type PSym = string;
export const isPSym = (s: unknown): s is PSym => typeof s === 'string' && /^[A-Za-z0-9]{1,16}$/.test(s);
export type PRange = '15M' | '1H' | '1D' | '1W' | '1M';
/** Plain groups for the market list. */
export type PClass = 'crypto' | 'stocks' | 'commodities' | 'fx';

export class PhoenixError extends Error {
  constructor(message: string, public status = 502) { super(message); }
}

// Phoenix limits how often one address may ask. When it says slow down, nothing here asks again
// until its Retry-After has passed, and reads keep serving their last good answer meanwhile.
let coolUntil = 0;
const BUSY = 'Phoenix is busy for a moment. Try again in a few seconds. Nothing was sent.';

async function call<T>(path: string, init?: { method?: string; body?: unknown }, ms = 10_000): Promise<T> {
  if (Date.now() < coolUntil) throw new PhoenixError(BUSY, 503);
  let r: Response;
  try {
    r = await fetch(`${PHOENIX_API}${path}`, {
      method: init?.method ?? 'GET', cache: 'no-store', signal: AbortSignal.timeout(ms),
      headers: init?.body ? { 'content-type': 'application/json' } : undefined,
      body: init?.body ? JSON.stringify(init.body) : undefined,
    });
  } catch { throw new PhoenixError('Phoenix could not be reached. Nothing was sent.'); }
  if (r.status === 429) {
    coolUntil = Date.now() + Math.min(30, Math.max(1, Number(r.headers.get('retry-after')) || 2)) * 1000;
    throw new PhoenixError(BUSY, 503);
  }
  const j = (await r.json().catch(() => null)) as T & { error?: string; message?: string };
  if (!r.ok) throw new PhoenixError(typeof j?.error === 'string' ? j.error : typeof j?.message === 'string' ? j.message : `Phoenix answered ${r.status}.`, r.status === 404 ? 404 : r.status >= 500 ? 502 : 400);
  return j;
}

// Short-lived shared answers so a room full of browsers costs Phoenix one call per window. When a
// refresh fails (Phoenix busy or down), the last good answer stands for up to `staleMs`.
const memo = new Map<string, { at: number; p: Promise<unknown> }>();
const good = new Map<string, { at: number; v: unknown }>();
function cached<T>(key: string, ms: number, load: () => Promise<T>, staleMs = 30_000): Promise<T> {
  const now = Date.now();
  const hit = memo.get(key);
  if (hit && now - hit.at < ms) return hit.p as Promise<T>;
  const last = good.get(key);
  const fresh = !!last && now - last.at < staleMs;
  if (now < coolUntil && fresh) return Promise.resolve(last!.v as T);
  const p = load().then(
    (v) => { good.set(key, { at: Date.now(), v }); return v; },
    (e) => { if (fresh) return last!.v as T; throw e; },
  );
  memo.set(key, { at: now, p });
  p.catch(() => { if (memo.get(key)?.p === p) memo.delete(key); });
  return p;
}

// ── market data ─────────────────────────────────────────────────────────────────────────────────

type RawMarket = {
  symbol: string; marketStatus?: string; tickSize?: number; baseLotsDecimals?: number; takerFee?: number; makerFee?: number; isolatedOnly?: boolean;
  leverageTiers?: { maxLeverage: number }[]; fundingIntervalSeconds?: number;
  metadata?: { name?: string; assetClass?: string | null; classifications?: string[]; logoUri?: string | null; displayColor?: string | null; searchAliases?: string[] };
  commodityMetadata?: { status?: string } | null;
};
const specs = () => cached('px:specs', 60_000, async () => {
  const j = await call<RawMarket[] | { markets?: RawMarket[]; data?: RawMarket[] }>('/v1/view/exchange/markets');
  const list = Array.isArray(j) ? j : j.markets ?? j.data ?? [];
  return new Map(list.map((m) => [m.symbol, m]));
}, 3_600_000);
type RawStats = { symbol: string; mark_price?: number; oracle_price?: number; prev_day_mark_price?: number; open_interest?: number; day_volume_usd?: number; current_funding_rate?: number; annualized_funding_rate?: number };
const stats = () => cached('px:stats', 1_500, async () => {
  const j = await call<{ markets?: RawStats[] } | RawStats[]>('/v1/markets/stats/latest');
  const list = Array.isArray(j) ? j : j.markets ?? [];
  return new Map(list.map((x) => [x.symbol, x]));
});

const classOf = (m: RawMarket): PClass => {
  const c = m.metadata?.assetClass;
  if (c === 'equities') return 'stocks';
  if (c === 'commodities') return 'commodities';
  if (m.metadata?.classifications?.includes('fx')) return 'fx';
  return 'crypto';
};

export interface PhxMarket {
  sym: PSym; name: string; cls: PClass; logo: string | null; color: string | null; aliases: string[];
  price: number; prev: number | null; change24h: number | null; oracle: number | null; volume24h: number | null;
  fundingHourly: number | null; fundingAnnual: number | null; openInterest: number | null;
  maxLeverage: number; takerFee: number; lotDecimals: number; tickSize: number; tick: number;
  /** Stocks, commodities and currencies follow their home market's hours: "afterHours" or "closed" outside them. */
  hours: string | null;
}

const toMarket = (m: RawMarket, st: RawStats | undefined): PhxMarket | null => {
  const price = Number(st?.mark_price);
  if (!(price > 0)) return null;
  const prev = Number(st?.prev_day_mark_price) > 0 ? Number(st!.prev_day_mark_price) : null;
  const lotDecimals = m.baseLotsDecimals ?? 2, tickSize = m.tickSize ?? 100;
  return {
    sym: m.symbol, name: m.metadata?.name || m.symbol, cls: classOf(m), logo: m.metadata?.logoUri ?? null, color: m.metadata?.displayColor ?? null,
    aliases: m.metadata?.searchAliases ?? [],
    price, prev, change24h: prev ? ((price - prev) / prev) * 100 : null,
    oracle: st?.oracle_price != null ? Number(st.oracle_price) : null, volume24h: st?.day_volume_usd != null ? Number(st.day_volume_usd) : null,
    fundingHourly: st?.current_funding_rate != null ? Number(st.current_funding_rate) : null,
    fundingAnnual: st?.annualized_funding_rate != null ? Number(st.annualized_funding_rate) : null,
    openInterest: st?.open_interest != null ? Number(st.open_interest) : null,
    maxLeverage: m.leverageTiers?.[0]?.maxLeverage ?? 10, takerFee: m.takerFee ?? 0.00035, lotDecimals, tickSize,
    tick: ticksToUsdWithMarketParams(1, { tickSize, baseLotsDecimals: lotDecimals }),
    hours: m.commodityMetadata?.status ?? null,
  };
};

/** Every active Phoenix market with its live numbers, busiest first. One call for the specs (a
 *  minute), one for the numbers of all markets (two seconds), shared by every browser. */
export function phxMarkets(): Promise<PhxMarket[]> {
  return cached('px:markets', 2_000, async () => {
    const [sp, st] = await Promise.all([specs(), stats()]);
    const out: PhxMarket[] = [];
    for (const m of sp.values()) {
      if (m.marketStatus && m.marketStatus !== 'active') continue;
      const x = toMarket(m, st.get(m.symbol));
      if (x) out.push(x);
    }
    return out.sort((a, b) => (b.volume24h ?? 0) - (a.volume24h ?? 0));
  });
}
export async function phxMarket(sym: PSym): Promise<PhxMarket> {
  const m = (await phxMarkets()).find((x) => x.sym === sym);
  if (!m) throw new PhoenixError('That market is not open on Phoenix right now.', 404);
  return m;
}

/** Live mark prices for a few markets (the chart's tick): read from the one shared stats call, so
 *  any number of screens on any markets costs Phoenix one request per window. */
export const phxPrices = async (syms: readonly PSym[] = PHOENIX_LEAD): Promise<Record<PSym, number>> => {
  const st = await stats();
  return Object.fromEntries(syms.slice(0, 6).map((sym) => [sym, Number(st.get(sym)?.mark_price)] as const).filter(([, v]) => v > 0));
};

export interface PhxBook { sym: PSym; bids: [number, number][]; asks: [number, number][]; mid: number | null; at: number }
export const phxBook = (sym: PSym) => cached(`px:book:${sym}`, 700, async (): Promise<PhxBook> => {
  const j = await call<{ bids?: [number, number][]; asks?: [number, number][]; mid?: number }>(`/v1/view/orderbook/${encodeURIComponent(sym)}`);
  return { sym, bids: (j.bids ?? []).slice(0, 14), asks: (j.asks ?? []).slice(0, 14), mid: j.mid ?? null, at: Date.now() };
}, 5_000);

/** The last 90 one-minute candles of mark price: start (ms), open, close. */
export const phxMinutes = (sym: PSym) => cached(`px:min:${sym}`, 15_000, async () => {
  const j = await call<{ time: number; markOpen?: number; markClose?: number; open: number; close: number }[]>(`/v1/candles/${encodeURIComponent(sym)}?timeframe=1m&limit=90`);
  return (Array.isArray(j) ? j : []).map((c) => ({ t: Number(c.time), o: Number(c.markOpen ?? c.open), c: Number(c.markClose ?? c.close) }))
    .filter((c) => c.t > 0 && c.o > 0 && c.c > 0).sort((a, b) => a.t - b.t);
}, 120_000);

const FRAME: Record<PRange, [string, number]> = { '15M': ['1m', 40], '1H': ['1m', 90], '1D': ['15m', 110], '1W': ['1h', 180], '1M': ['4h', 190] };
export const phxChart = (sym: PSym, range: PRange) => cached(`px:chart:${sym}:${range}`, range === '15M' || range === '1H' ? 20_000 : 60_000, async () => {
  const [tf, n] = FRAME[range];
  const j = await call<{ time: number; close: number; markClose?: number }[]>(`/v1/candles/${encodeURIComponent(sym)}?timeframe=${tf}&limit=${n}`);
  return (Array.isArray(j) ? j : []).map((c) => [Number(c.time), Number(c.markClose ?? c.close)] as [number, number]).filter(([t, v]) => t > 0 && v > 0).sort((a, b) => a[0] - b[0]);
}, 300_000);

// ── a trader ────────────────────────────────────────────────────────────────────────────────────

export interface PhxPosition {
  sym: PSym; side: 'long' | 'short'; size: number; entry: number; mark: number; marginUsd: number; pnlUsd: number; valueUsd: number; leverage: number; id: string;
  sub: number; tp: number | null; sl: number | null; liq: number | null;
}
/** An order waiting in Phoenix's book at a price the person chose. */
export interface PhxOrder { id: string; sym: PSym; side: 'long' | 'short'; price: number; size: number; sizeUsd: number; marginUsd: number; sub: number; ticks: string }
export interface PhxTrader { owner: string; active: boolean; cashUsd: number; inOrdersUsd: number; positions: PhxPosition[]; orders: PhxOrder[] }

type RawTrigger = { trigger?: { triggerPriceTicks?: string }; status?: string };
type RawTriggers = { takeProfitTriggers?: RawTrigger[]; stopLossTriggers?: RawTrigger[]; conditionalTakeProfitTriggers?: RawTrigger[]; conditionalStopLossTriggers?: RawTrigger[] };
type RawOrderRow = {
  orderSequenceNumber: string; side: 'bid' | 'ask'; priceTicks: string; priceUsd: string; sizeRemainingLots?: string; sizeRemainingUnits?: string;
  reduceOnly?: boolean; isStopLoss?: boolean; isConditionalOrder?: boolean; conditionalKind?: string | null; status?: string;
};
type RawSub = {
  subaccountIndex: number; collateral?: string;
  positions?: ({ symbol: string } & RawTriggers)[]; orders?: { symbol: string; orders?: RawOrderRow[] }[]; triggers?: ({ symbol: string } & RawTriggers)[];
  margin?: { positions?: Record<string, { liquidationPrice?: { ui?: string } }> };
};
type RawState = { snapshot?: { capabilities?: { state?: string; capabilities?: Record<string, { immediate?: boolean }> }; subaccounts?: RawSub[] }; state?: string };
type RawPos = { positionId: string; subaccountIndex: number; marketSymbol: string; side: 'long' | 'short'; status: string; entrySize: string; exitSize?: string; avgEntryPrice: string };

const usdc = (v: unknown) => (Number(v) || 0) / 1e6;
const live = (t: RawTrigger) => !!t.trigger?.triggerPriceTicks && !/cancel|execut|fill|expire|trigger/i.test(t.status ?? '');

export const phxTrader = (owner: string) => cached(`px:trader:${owner}`, 2_000, () => readTrader(owner), 15_000);
async function readTrader(owner: string): Promise<PhxTrader> {
  const [st, ps, mks] = await Promise.all([
    call<RawState>(`/v1/trader/state/${owner}?traderPdaIndex=0`),
    call<{ data?: RawPos[] }>(`/v1/users/${owner}/positions?traderPdaIndex=0&status=open`).catch(() => ({ data: [] as RawPos[] })),
    phxMarkets().catch(() => [] as PhxMarket[]),
  ]);
  const caps = st.snapshot?.capabilities;
  const active = !!caps && caps.state !== 'uninitialized' && st.state !== 'uninitialized' && !!caps.capabilities?.placeMarketOrder?.immediate;
  const subs = st.snapshot?.subaccounts ?? [];
  const bySub = new Map(subs.map((s) => [s.subaccountIndex, s]));
  const mk = new Map(mks.map((m) => [m.sym, m]));
  const usdOfTicks = (sym: string, ticks: string | undefined) => {
    const m = mk.get(sym);
    return m && ticks ? ticksToUsdWithMarketParams(ticks, { tickSize: m.tickSize, baseLotsDecimals: m.lotDecimals }) : null;
  };
  // Take profit and stop loss: wherever Phoenix keeps them for this market in this subaccount.
  const exits = (sub: RawSub | undefined, sym: string) => {
    const rows: RawTriggers[] = [...(sub?.positions ?? []).filter((p) => p.symbol === sym), ...(sub?.triggers ?? []).filter((t) => t.symbol === sym)];
    const first = (pick: (r: RawTriggers) => RawTrigger[] | undefined) => rows.flatMap((r) => pick(r) ?? []).find(live);
    const tp = first((r) => [...(r.conditionalTakeProfitTriggers ?? []), ...(r.takeProfitTriggers ?? [])]);
    const sl = first((r) => [...(r.conditionalStopLossTriggers ?? []), ...(r.stopLossTriggers ?? [])]);
    return { tp: usdOfTicks(sym, tp?.trigger?.triggerPriceTicks), sl: usdOfTicks(sym, sl?.trigger?.triggerPriceTicks) };
  };

  const positions: PhxPosition[] = (ps.data ?? [])
    .filter((p) => p.status === 'open' && isPSym(p.marketSymbol))
    .map((p) => {
      const sym = p.marketSymbol;
      const size = Math.max(0, Number(p.entrySize) - Number(p.exitSize ?? 0));
      const entry = Number(p.avgEntryPrice);
      const mark = mk.get(sym)?.price ?? entry;
      const dir = p.side === 'long' ? 1 : -1;
      const pnlUsd = (mark - entry) * size * dir;
      const sub = bySub.get(p.subaccountIndex);
      const marginUsd = usdc(sub?.collateral);
      const liq = Number(sub?.margin?.positions?.[sym]?.liquidationPrice?.ui);
      return {
        id: p.positionId, sym, side: p.side, size, entry, mark, marginUsd, pnlUsd, valueUsd: Math.max(0, marginUsd + pnlUsd),
        leverage: marginUsd > 0 ? (size * mark) / marginUsd : 0, sub: p.subaccountIndex, ...exits(sub, sym), liq: liq > 0 ? liq : null,
      };
    })
    .filter((p) => p.size > 0);

  // Orders at a price: plain ones only (a take profit or stop loss rests as a conditional, shown on its position).
  const orders: PhxOrder[] = [];
  for (const sub of subs) {
    const rows = (sub.orders ?? []).flatMap((g) => (g.orders ?? []).map((o) => ({ sym: g.symbol, o })))
      .filter(({ o }) => !o.reduceOnly && !o.isStopLoss && !o.isConditionalOrder && !o.conditionalKind && !/cancel|fill|expire|closed/i.test(o.status ?? ''));
    for (const { sym, o } of rows) {
      const m = mk.get(sym);
      const size = o.sizeRemainingUnits != null ? Number(o.sizeRemainingUnits) : Number(o.sizeRemainingLots ?? 0) / 10 ** (m?.lotDecimals ?? 0);
      const price = Number(o.priceUsd);
      orders.push({
        id: String(o.orderSequenceNumber), sym, side: o.side === 'bid' ? 'long' : 'short', price, size, sizeUsd: size * price,
        marginUsd: sub.subaccountIndex > 0 ? usdc(sub.collateral) / rows.length : 0, sub: sub.subaccountIndex, ticks: String(o.priceTicks),
      });
    }
  }
  const held = new Set(positions.map((p) => p.sub));
  const inOrdersUsd = subs.filter((s) => s.subaccountIndex > 0 && !held.has(s.subaccountIndex) && orders.some((o) => o.sub === s.subaccountIndex)).reduce((t, s) => t + usdc(s.collateral), 0);
  return { owner, active, cashUsd: usdc(bySub.get(0)?.collateral), inOrdersUsd, positions, orders };
}

// ── building transactions ───────────────────────────────────────────────────────────────────────

type RestIx = { programId: string; keys: { pubkey: string; isSigner: boolean; isWritable: boolean }[]; data: number[] | string };
type KitIx = { programAddress: string; accounts?: readonly { address: string; role: number }[]; data?: Uint8Array | ArrayLike<number> };

const fromRest = (i: RestIx) => new TransactionInstruction({
  programId: new PublicKey(i.programId),
  keys: i.keys.map((k) => ({ pubkey: new PublicKey(k.pubkey), isSigner: k.isSigner, isWritable: k.isWritable })),
  data: Buffer.from(typeof i.data === 'string' ? Buffer.from(i.data, 'base64') : Uint8Array.from(i.data)),
});
// Kit account roles: 0 read, 1 write, 2 read+sign, 3 write+sign.
const fromKit = (i: KitIx) => new TransactionInstruction({
  programId: new PublicKey(i.programAddress),
  keys: (i.accounts ?? []).map((a) => ({ pubkey: new PublicKey(a.address), isSigner: a.role >= 2, isWritable: (a.role & 1) === 1 })),
  data: Buffer.from(Uint8Array.from(i.data ?? [])),
});

let client: ReturnType<typeof createPhoenixClient> | null = null;
const sdk = () => (client ??= createPhoenixClient({ apiUrl: PHOENIX_API, rpcUrl: process.env.SOLANA_RPC_URL || process.env.NEXT_PUBLIC_SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com', ws: false, exchangeMetadata: { stream: false } }));

export interface PhxBuilt { transaction: string; simulation: { ok: boolean; error: string | null }; note?: string }

/** One legacy transaction, paid by the person, simulated before it is returned. */
async function finish(owner: string, ixs: TransactionInstruction[], units = 1_400_000): Promise<PhxBuilt> {
  const conn = rpc();
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
  const tx = new Transaction({ feePayer: new PublicKey(owner), blockhash, lastValidBlockHeight });
  tx.add(ComputeBudgetProgram.setComputeUnitLimit({ units }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 50_000 }), ...ixs);
  let bytes: Buffer;
  try { bytes = tx.serialize({ requireAllSignatures: false, verifySignatures: false }); }
  catch { throw new PhoenixError('This trade is too large for one transaction. Try a smaller amount.', 400); }
  const sim = await conn.simulateTransaction(tx).catch((e: unknown) => ({ value: { err: String(e), logs: [] as string[] } }));
  const err = sim.value.err;
  const logs = (sim.value.logs ?? []) as string[];
  // Phoenix explains a refusal in its log ("TraderMaxPositionsReached: Trader has reached…"): show its words.
  const said = [...logs].reverse().find((l) => /^Program log: [A-Za-z]+: /.test(l))?.replace(/^Program log: [A-Za-z]+: /, '');
  const plain = said && /insufficient balance/i.test(said) ? 'Not enough dollars in your balance for this. Nothing was sent.'
    : said && /post ?only.*cross/i.test(said) ? 'That price would fill right now. Choose Now, or a price further from the market. Nothing was sent.' : said ? `Phoenix: ${said.replace(/^\d+ - /, '')}. Nothing was sent.` : null;
  const why = err ? plain ?? 'Phoenix would not take this trade right now. Nothing was sent.' : null;
  if (err && process.env.NODE_ENV !== 'production') console.error('[phoenix] simulation failed', JSON.stringify(err), logs.slice(-8).join(' | '));
  return { transaction: bytes.toString('base64'), simulation: { ok: !err, error: why } };
}

/** Activation, once per wallet: Phoenix's onboarder co-signs when it is submitted (sendRegister). */
export async function phxBuildRegister(owner: string): Promise<PhxBuilt> {
  const j = await call<{ instructions: RestIx[] }>('/v1/exchange/build-register-ixs', { method: 'POST', body: { traderAuthority: owner, txFeePayer: owner } });
  const conn = rpc();
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
  const tx = new Transaction({ feePayer: new PublicKey(owner), blockhash, lastValidBlockHeight }).add(...j.instructions.map(fromRest));
  // Simulated by Phoenix on submit (it signs as the onboarder there); nothing to simulate here without its signature.
  return { transaction: tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64'), simulation: { ok: true, error: null } };
}

export async function phxSendRegister(owner: string, signedTransaction: string): Promise<{ signature: string }> {
  return call<{ signature: string }>('/v1/exchange/send-register-ixs', { method: 'POST', body: { traderAuthority: owner, txFeePayer: owner, transaction: signedTransaction } }, 30_000);
}

const lots = (n: number, dec: number) => Math.floor(n * 10 ** dec) / 10 ** dec;

/** A price on the market's own tick (what Phoenix accepts), without float dust. */
const onTick = (v: number, tick: number) => Number((Math.round(v / tick) * tick).toFixed(Math.max(0, Math.ceil(-Math.log10(tick)))));

/** Where a trade is opened and how it can end on its own: at a price (resting in Phoenix's book
 *  until the market comes to it) or now, with a take profit and a stop loss attached in the same
 *  transaction, so a position is never open without them. */
export interface OpenOpts { price?: number | null; tp?: number | null; sl?: number | null }

/** Open. Phoenix checks the margin against what is already in the Phoenix account when it builds
 *  the order, so money still in the wallet goes in first: if the account is short, this returns the
 *  deposit (note "deposit-first"); once it lands, the same call returns the order itself. */
export async function phxBuildOpen(owner: string, sym: PSym, side: 'long' | 'short', usd: number, leverage: number, o: OpenOpts = {}): Promise<PhxBuilt & { quantity: number; liq: number | null }> {
  const mk = await phxMarket(sym);
  if (mk.hours === 'closed') throw new PhoenixError(`${mk.name} is closed right now. It opens again with its home market.`, 400);
  const long = side === 'long';
  const lev = Math.min(Math.max(1, leverage), mk.maxLeverage);
  const limit = o.price != null && o.price > 0 ? onTick(o.price, mk.tick) : null;
  const ref = limit ?? mk.price;
  const quantity = lots((usd * lev) / ref, mk.lotDecimals);
  if (quantity <= 0) throw new PhoenixError(`That is below the smallest ${mk.name} size on Phoenix. Add a little more.`, 400);
  const tp = o.tp != null && o.tp > 0 ? onTick(o.tp, mk.tick) : null;
  const sl = o.sl != null && o.sl > 0 ? onTick(o.sl, mk.tick) : null;
  const at = limit != null ? 'your price' : 'the market price';
  if (tp != null && (long ? tp <= ref : tp >= ref)) throw new PhoenixError(`Take profit has to be ${long ? 'above' : 'below'} ${at}.`, 400);
  if (sl != null && (long ? sl >= ref : sl <= ref)) throw new PhoenixError(`Stop loss has to be ${long ? 'below' : 'above'} ${at}.`, 400);

  const trader = await readTrader(owner);
  if (!trader.active) throw new PhoenixError('Activate Phoenix first.', 409);
  const need = usd - trader.cashUsd;
  if (need > 0.005) {
    const deposit = (await sdk().ixs.buildDepositIxs({ authority: owner as never, amount: BigInt(Math.ceil(need * 1e6)) })).instructions.map((i) => fromKit(i as unknown as KitIx));
    return { ...(await finish(owner, deposit)), quantity, liq: null, note: 'deposit-first' };
  }

  // The exits close the position from the other side, at the market once their price is touched,
  // accepting up to 2% (take profit) or 5% (stop loss) of slippage so a fast market still fills.
  const exit = long ? 'ask' : 'bid';
  const trig = (price: number, slip: number) => ({ side: exit, orderKind: 'ioc', triggerPrice: price, executionPrice: onTick(long ? price * (1 - slip) : price * (1 + slip), mk.tick) });
  const greater = long ? (tp != null ? trig(tp, 0.02) : null) : (sl != null ? trig(sl, 0.05) : null);
  const less = long ? (sl != null ? trig(sl, 0.05) : null) : (tp != null ? trig(tp, 0.02) : null);
  const exits = { ...(greater ? { greaterTrigger: greater } : {}), ...(less ? { lessTrigger: less } : {}) };
  const withExits = !!(greater || less);
  const body = { authority: owner, feePayer: owner, symbol: sym, side: long ? 'bid' : 'ask', quantity, transferAmount: Math.round(usd * 1e6), targetLeverage: lev, allowCrossAndIsolatedForAsset: true };
  const [path, payload] = limit == null
    ? ['/v1/ix/place-isolated-market-order-enhanced', withExits ? { ...body, sizePercent: 100, ...exits } : body]
    // At a price: post-only, so it waits in the book as a maker order and never fills at a worse price.
    : withExits ? ['/v1/ix/place-isolated-limit-order-with-conditionals', { ...body, price: limit, isPostOnly: true, ...exits }]
      : ['/v1/ix/place-isolated-limit-order-enhanced', { ...body, price: limit, isPostOnly: true }];
  const res = await call<RestIx[] | { instructions: RestIx[]; estimatedLiquidationPriceUsd?: number | null }>(path, { method: 'POST', body: payload });
  const ixs = Array.isArray(res) ? res : res.instructions ?? [];
  const liq = Array.isArray(res) ? null : res.estimatedLiquidationPriceUsd ?? null;
  if (sl != null && liq != null && (long ? sl <= liq : sl >= liq)) {
    throw new PhoenixError(`Your stop loss is past where this trade would end (about $${liq.toFixed(Math.max(2, Math.ceil(-Math.log10(mk.tick))))}). Move it closer.`, 400);
  }
  return { ...(await finish(owner, ixs.map(fromRest))), quantity, liq };
}

/** Cancel an order that is waiting at a price. Its margin sits in its own subaccount, so when
 *  nothing else is there it comes back to the Phoenix account in the same transaction. */
export async function phxBuildCancel(owner: string, sym: PSym, id: string): Promise<PhxBuilt> {
  const t = await readTrader(owner);
  const o = t.orders.find((x) => x.sym === sym && x.id === id);
  if (!o) throw new PhoenixError('That order is not waiting any more.', 404);
  const list = (x: unknown): KitIx[] => (Array.isArray((x as { instructions?: unknown })?.instructions) ? (x as { instructions: KitIx[] }).instructions : [x as KitIx]);
  const ixs = list(await sdk().ixs.buildCancelOrdersById({ authority: owner as never, symbol: sym as never, traderPdaIndex: 0, traderSubaccountIndex: o.sub, orders: [{ priceInTicks: o.ticks, orderSequenceNumber: o.id }] })).map(fromKit);
  const alone = o.sub > 0 && !t.positions.some((p) => p.sub === o.sub) && t.orders.filter((x) => x.sub === o.sub).length === 1;
  if (alone) ixs.push(...list(await sdk().ixs.buildTransferCollateralChildToParent({ authority: owner as never, traderPdaIndex: 0, childSubaccountIndex: o.sub })).map(fromKit));
  return finish(owner, ixs);
}

/** Cash out: close the whole position at the market; its margin and profit return to the Phoenix account. */
export async function phxBuildClose(owner: string, sym: PSym): Promise<PhxBuilt> {
  const t = await readTrader(owner);
  const p = t.positions.find((x) => x.sym === sym);
  if (!p) throw new PhoenixError('No open position on that market.', 404);
  const order = await call<{ instructions: RestIx[] }>('/v1/ix/place-isolated-market-order-enhanced', {
    method: 'POST', body: { authority: owner, feePayer: owner, symbol: sym, side: p.side === 'long' ? 'ask' : 'bid', quantity: p.size, isReduceOnly: true, allowCrossAndIsolatedForAsset: true },
  });
  return finish(owner, order.instructions.map(fromRest));
}

/** Money in the Phoenix account back to the wallet's dollar balance. */
export async function phxBuildWithdraw(owner: string, usd: number): Promise<PhxBuilt> {
  const ixs = (await sdk().ixs.buildWithdrawIxs({ authority: owner as never, amount: BigInt(Math.floor(usd * 1e6)) })).instructions.map((i) => fromKit(i as unknown as KitIx));
  return finish(owner, ixs);
}
