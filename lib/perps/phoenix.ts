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
import { createPhoenixClient } from '@ellipsis-labs/rise';
import { rpc } from './perps';

export const PHOENIX_API = 'https://perp-api.phoenix.trade';
export const PHOENIX_SYMS = ['SOL', 'BTC', 'ETH'] as const;
export type PSym = (typeof PHOENIX_SYMS)[number];
export const isPSym = (s: unknown): s is PSym => typeof s === 'string' && (PHOENIX_SYMS as readonly string[]).includes(s);
export type PRange = '15M' | '1H' | '1D' | '1W' | '1M';

export class PhoenixError extends Error {
  constructor(message: string, public status = 502) { super(message); }
}

async function call<T>(path: string, init?: { method?: string; body?: unknown }, ms = 10_000): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`${PHOENIX_API}${path}`, {
      method: init?.method ?? 'GET', cache: 'no-store', signal: AbortSignal.timeout(ms),
      headers: init?.body ? { 'content-type': 'application/json' } : undefined,
      body: init?.body ? JSON.stringify(init.body) : undefined,
    });
  } catch { throw new PhoenixError('Phoenix could not be reached. Nothing was sent.'); }
  const j = (await r.json().catch(() => null)) as T & { error?: string; message?: string };
  if (!r.ok) throw new PhoenixError(typeof j?.error === 'string' ? j.error : typeof j?.message === 'string' ? j.message : `Phoenix answered ${r.status}.`, r.status === 404 ? 404 : r.status >= 500 ? 502 : 400);
  return j;
}

// Short-lived shared answers so a room full of browsers costs Phoenix one call per window.
const memo = new Map<string, { at: number; p: Promise<unknown> }>();
function cached<T>(key: string, ms: number, load: () => Promise<T>): Promise<T> {
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < ms) return hit.p as Promise<T>;
  const p = load();
  memo.set(key, { at: Date.now(), p });
  p.catch(() => { if (memo.get(key)?.p === p) memo.delete(key); });
  return p;
}

// ── market data ─────────────────────────────────────────────────────────────────────────────────

type RawMarket = { symbol: string; tickSize?: number; baseLotsDecimals?: number; takerFee?: number; makerFee?: number; leverageTiers?: { maxLeverage: number }[]; fundingIntervalSeconds?: number };
const specs = () => cached('px:specs', 10 * 60_000, async () => {
  const j = await call<RawMarket[] | { markets?: RawMarket[]; data?: RawMarket[] }>('/v1/view/exchange/markets');
  const list = Array.isArray(j) ? j : j.markets ?? j.data ?? [];
  return new Map(list.map((m) => [m.symbol, m]));
});

export interface PhxMarket {
  sym: PSym; price: number; oracle: number | null; fundingHourly: number | null; fundingAnnual: number | null;
  openInterest: number | null; maxLeverage: number; takerFee: number; lotDecimals: number;
}

export function phxMarkets(): Promise<PhxMarket[]> {
  return cached('px:markets', 2_000, async () => {
    const sp = await specs().catch(() => new Map<string, RawMarket>());
    return Promise.all(PHOENIX_SYMS.map(async (sym) => {
      const s = await call<Record<string, number>>(`/v1/market/${sym}/stats/latest`);
      const m = sp.get(sym);
      return {
        sym, price: Number(s.mark_price), oracle: s.oracle_price != null ? Number(s.oracle_price) : null,
        fundingHourly: s.current_funding_rate != null ? Number(s.current_funding_rate) : null,
        fundingAnnual: s.annualized_funding_rate != null ? Number(s.annualized_funding_rate) : null,
        openInterest: s.open_interest != null ? Number(s.open_interest) : null,
        maxLeverage: m?.leverageTiers?.[0]?.maxLeverage ?? 20, takerFee: m?.takerFee ?? 0.00035, lotDecimals: m?.baseLotsDecimals ?? 2,
      };
    }));
  });
}

export const phxPrices = () => cached('px:prices', 1_000, async () => {
  const out: Partial<Record<PSym, number>> = {};
  await Promise.all(PHOENIX_SYMS.map(async (sym) => {
    const j = await call<{ markPrice?: { price?: number } }>(`/v1/market/${sym}/mark-price`).catch(() => null);
    const v = Number(j?.markPrice?.price);
    if (v > 0) out[sym] = v;
  }));
  return out;
});

export interface PhxBook { sym: PSym; bids: [number, number][]; asks: [number, number][]; mid: number | null; at: number }
export const phxBook = (sym: PSym) => cached(`px:book:${sym}`, 700, async (): Promise<PhxBook> => {
  const j = await call<{ bids?: [number, number][]; asks?: [number, number][]; mid?: number }>(`/v1/view/orderbook/${sym}`);
  return { sym, bids: (j.bids ?? []).slice(0, 14), asks: (j.asks ?? []).slice(0, 14), mid: j.mid ?? null, at: Date.now() };
});

const FRAME: Record<PRange, [string, number]> = { '15M': ['1m', 40], '1H': ['1m', 90], '1D': ['15m', 110], '1W': ['1h', 180], '1M': ['4h', 190] };
export const phxChart = (sym: PSym, range: PRange) => cached(`px:chart:${sym}:${range}`, range === '15M' || range === '1H' ? 20_000 : 60_000, async () => {
  const [tf, n] = FRAME[range];
  const j = await call<{ time: number; close: number; markClose?: number }[]>(`/v1/candles/${sym}?timeframe=${tf}&limit=${n}`);
  return (Array.isArray(j) ? j : []).map((c) => [Number(c.time), Number(c.markClose ?? c.close)] as [number, number]).filter(([t, v]) => t > 0 && v > 0).sort((a, b) => a[0] - b[0]);
});

// ── a trader ────────────────────────────────────────────────────────────────────────────────────

export interface PhxPosition { sym: PSym; side: 'long' | 'short'; size: number; entry: number; mark: number; marginUsd: number; pnlUsd: number; valueUsd: number; leverage: number; id: string }
export interface PhxTrader { owner: string; active: boolean; cashUsd: number; positions: PhxPosition[] }

type RawSub = { subaccountIndex: number; collateral?: string; positions?: { symbol: string }[] };
type RawState = { snapshot?: { capabilities?: { state?: string; capabilities?: Record<string, { immediate?: boolean }> }; subaccounts?: RawSub[] }; state?: string };
type RawPos = { positionId: string; subaccountIndex: number; marketSymbol: string; side: 'long' | 'short'; status: string; entrySize: string; exitSize?: string; avgEntryPrice: string };

const usdc = (v: unknown) => (Number(v) || 0) / 1e6;

export async function phxTrader(owner: string): Promise<PhxTrader> {
  const [st, ps, px] = await Promise.all([
    call<RawState>(`/v1/trader/state/${owner}?traderPdaIndex=0`),
    call<{ data?: RawPos[] }>(`/v1/users/${owner}/positions?traderPdaIndex=0&status=open`).catch(() => ({ data: [] as RawPos[] })),
    phxPrices(),
  ]);
  const caps = st.snapshot?.capabilities;
  const active = !!caps && caps.state !== 'uninitialized' && st.state !== 'uninitialized' && !!caps.capabilities?.placeMarketOrder?.immediate;
  const subs = new Map((st.snapshot?.subaccounts ?? []).map((s) => [s.subaccountIndex, s]));
  const positions: PhxPosition[] = (ps.data ?? [])
    .filter((p) => p.status === 'open' && isPSym(p.marketSymbol))
    .map((p) => {
      const sym = p.marketSymbol as PSym;
      const size = Math.max(0, Number(p.entrySize) - Number(p.exitSize ?? 0));
      const entry = Number(p.avgEntryPrice);
      const mark = px[sym] ?? entry;
      const dir = p.side === 'long' ? 1 : -1;
      const pnlUsd = (mark - entry) * size * dir;
      const marginUsd = usdc(subs.get(p.subaccountIndex)?.collateral);
      return { id: p.positionId, sym, side: p.side, size, entry, mark, marginUsd, pnlUsd, valueUsd: Math.max(0, marginUsd + pnlUsd), leverage: marginUsd > 0 ? (size * mark) / marginUsd : 0 };
    })
    .filter((p) => p.size > 0);
  return { owner, active, cashUsd: usdc(subs.get(0)?.collateral), positions };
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
  const plain = said && /insufficient balance/i.test(said) ? 'Not enough dollars in your balance for this. Nothing was sent.' : said ? `Phoenix: ${said.replace(/^\d+ - /, '')}. Nothing was sent.` : null;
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

/** Open. Phoenix checks the margin against what is already in the Phoenix account when it builds
 *  the order, so money still in the wallet goes in first: if the account is short, this returns the
 *  deposit (note "deposit-first"); once it lands, the same call returns the order itself. */
export async function phxBuildOpen(owner: string, sym: PSym, side: 'long' | 'short', usd: number, leverage: number): Promise<PhxBuilt & { quantity: number; liq: number | null }> {
  const mk = (await phxMarkets()).find((m) => m.sym === sym);
  if (!mk) throw new PhoenixError('That market is not open on Phoenix right now.', 400);
  const lev = Math.min(Math.max(1, leverage), mk.maxLeverage);
  const quantity = lots((usd * lev) / mk.price, mk.lotDecimals);
  if (quantity <= 0) throw new PhoenixError(`That is below the smallest ${sym} size on Phoenix. Add a little more.`, 400);
  const trader = await phxTrader(owner);
  if (!trader.active) throw new PhoenixError('Activate Phoenix first.', 409);
  const need = usd - trader.cashUsd;
  if (need > 0.005) {
    const deposit = (await sdk().ixs.buildDepositIxs({ authority: owner as never, amount: BigInt(Math.ceil(need * 1e6)) })).instructions.map((i) => fromKit(i as unknown as KitIx));
    return { ...(await finish(owner, deposit)), quantity, liq: null, note: 'deposit-first' };
  }
  const order = await call<{ instructions: RestIx[]; estimatedLiquidationPriceUsd?: number | null }>('/v1/ix/place-isolated-market-order-enhanced', {
    method: 'POST', body: { authority: owner, feePayer: owner, symbol: sym, side: side === 'long' ? 'bid' : 'ask', quantity, transferAmount: Math.round(usd * 1e6), targetLeverage: lev, allowCrossAndIsolatedForAsset: true },
  });
  return { ...(await finish(owner, order.instructions.map(fromRest))), quantity, liq: order.estimatedLiquidationPriceUsd ?? null };
}

/** Cash out: close the whole position at the market; its margin and profit return to the Phoenix account. */
export async function phxBuildClose(owner: string, sym: PSym): Promise<PhxBuilt> {
  const t = await phxTrader(owner);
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
