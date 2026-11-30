// Jupiter Perps, read and traded straight through its Solana program (Jupiter publishes no trading
// API for perps). Every address rule here was checked against real mainnet requests
// (scripts/perps-verify.mjs, perps-pool.mjs, perps-long-usdc.mjs, perps-close-usdc.mjs).
//
// Opening or closing is a two-step Jupiter design: the person signs a *request* (with the dollars
// for an open moved into the request's own token account), and Jupiter's keepers fill it at the
// oracle price within seconds, or return the money if the price moved past the slippage limit.
// Server-only.

import { BN, BorshCoder, type Idl } from '@coral-xyz/anchor';
import { ComputeBudgetProgram, Connection, PublicKey, SystemProgram, Transaction, TransactionInstruction } from '@solana/web3.js';
import { ASSOCIATED_TOKEN_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from '@solana/spl-token';
import IDL from './idl.json';

export const PERPS_PROGRAM = new PublicKey('PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu');
/** The JLP pool: SOL, ETH and BTC are traded against it. */
export const POOL = new PublicKey('5BUwFW4nRbftYTDMbgxykoFWqWHPzahFSNAaaaJtVKsq');
const USDC_MINT = new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');
const USDC_CUSTODY = new PublicKey('G18jKKXQwBbrHeiK3C9MRXhkHsLHf7XgCSisykV46EZa');

export type Sym = 'SOL' | 'BTC' | 'ETH';
export type Side = 'long' | 'short';
export const SYMS: Sym[] = ['SOL', 'BTC', 'ETH'];
export const MARKETS: Record<Sym, { name: string; custody: PublicKey; mint: PublicKey; cg: string }> = {
  SOL: { name: 'Solana', custody: new PublicKey('7xS2gz2bTp3fwCC7knJvUWTEU9Tycczu6VhJYKgi1wdz'), mint: new PublicKey('So11111111111111111111111111111111111111112'), cg: 'solana' },
  ETH: { name: 'Ethereum', custody: new PublicKey('AQCGyheWPLeo6Qp9WpYS9m3Qj479t7R636N9ey1rEjEn'), mint: new PublicKey('7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs'), cg: 'ethereum' },
  BTC: { name: 'Bitcoin', custody: new PublicKey('5Pv3gM9JrFFH883SWAhvJC9RPYmo8UNxuFtv5bMMALkm'), mint: new PublicKey('3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh'), cg: 'bitcoin' },
};
/** Sesame offers 2× to 20×; Jupiter allows far more, which is how beginners get wiped out. */
export const LEVERAGES = [2, 5, 10, 20] as const;
export const MIN_USD = 10;
/** Jupiter's open and close fee on these custodies (increasePositionBps / decreasePositionBps). */
export const FEE_BPS = 6;
/** Jupiter liquidates once a position's leverage passes its 500× maximum. */
const MAX_LEVERAGE = 500;
/** How far the oracle may move between signing and the keeper's fill before the request is refused. */
const SLIPPAGE = 0.01;
/** The swap minimum Jupiter's own app sends when a long is paid in, or closed out to, USDC. */
const LONG_SWAP_MIN_OUT: BN | null = new BN(0);

export class PerpsError extends Error {}

const coder = new BorshCoder(IDL as unknown as Idl);
export const rpc = () => new Connection(process.env.SOLANA_RPC_URL || process.env.NEXT_PUBLIC_SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com', 'confirmed');
const pda = (seeds: Buffer[]) => PublicKey.findProgramAddressSync(seeds, PERPS_PROGRAM)[0];
const PERPETUALS = pda([Buffer.from('perpetuals')]);
const EVENT_AUTHORITY = pda([Buffer.from('__event_authority')]);
const usd6 = (n: number) => new BN(Math.round(n * 1e6).toString());
const num6 = (bn: { toString(): string }) => Number(bn.toString()) / 1e6;
const u64le = (n: bigint) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(n); return b; };

export function positionPda(owner: PublicKey, sym: Sym, side: Side): PublicKey {
  const m = MARKETS[sym];
  const collateral = side === 'long' ? m.custody : USDC_CUSTODY;
  return pda([Buffer.from('position'), owner.toBuffer(), POOL.toBuffer(), m.custody.toBuffer(), collateral.toBuffer(), Buffer.from([side === 'long' ? 1 : 2])]);
}
const requestPda = (position: PublicKey, counter: bigint, increase: boolean) =>
  pda([Buffer.from('position_request'), position.toBuffer(), u64le(counter), Buffer.from([increase ? 1 : 2])]);

// ── prices and markets ──────────────────────────────────────────────────────────────────────────

type Px = { price: number; change24h: number | null };
let pxCache: { at: number; v: Record<Sym, Px> } | null = null;
let jupCache: { at: number; v: Record<Sym, Px> } | null = null;
let pxInflight: Promise<Record<Sym, Px>> | null = null;
const lastLive: Partial<Record<Sym, { v: number; at: number }>> = {};

/** Coinbase's public ticker: the market price of real SOL, BTC and ETH, which is what Jupiter
 *  Perps' oracles track. (Jupiter's price API prices the bridged tokens on Solana, which can sit a
 *  few tenths of a percent away; it is the fallback, and the source of the 24-hour change.) */
async function coinbase(): Promise<Partial<Record<Sym, number>>> {
  const got = await Promise.allSettled(SYMS.map(async (s) => {
    const j = await (await fetch(`https://api.exchange.coinbase.com/products/${s}-USD/ticker`, { cache: 'no-store', signal: AbortSignal.timeout(3000) })).json();
    // The middle of the best bid and ask: steady, where the last trade flips between the two.
    const bid = Number(j?.bid), ask = Number(j?.ask);
    const v = bid > 0 && ask > 0 ? (bid + ask) / 2 : Number(j?.price);
    if (!(v > 0)) throw new Error('no price');
    return [s, v] as const;
  }));
  return Object.fromEntries(got.flatMap((g) => (g.status === 'fulfilled' ? [g.value] : [])));
}

async function jupiter(): Promise<Record<Sym, Px>> {
  if (jupCache && Date.now() - jupCache.at < 30_000) return jupCache.v;
  const ids = SYMS.map((s) => MARKETS[s].mint.toBase58()).join(',');
  const headers: Record<string, string> = process.env.JUPITER_API_KEY ? { 'x-api-key': process.env.JUPITER_API_KEY } : {};
  const base = process.env.JUPITER_API_KEY ? 'https://api.jup.ag' : 'https://lite-api.jup.ag';
  const j = await (await fetch(`${base}/price/v3?ids=${ids}`, { headers, cache: 'no-store', signal: AbortSignal.timeout(6000) })).json();
  const v = Object.fromEntries(SYMS.map((s) => {
    const r = j?.[MARKETS[s].mint.toBase58()];
    return [s, { price: Number(r?.usdPrice), change24h: r?.priceChange24h == null ? null : Number(r.priceChange24h) }];
  })) as Record<Sym, Px>;
  if (SYMS.some((s) => !(v[s].price > 0))) throw new PerpsError('Prices are not available right now.');
  jupCache = { at: Date.now(), v };
  return v;
}

/** Live prices for every screen and every order (kept 1.5 s; one fetch at a time). */
export async function prices(): Promise<Record<Sym, Px>> {
  if (pxCache && Date.now() - pxCache.at < 1_500) return pxCache.v;
  pxInflight ??= (async () => {
    const [cb, jp] = await Promise.allSettled([coinbase(), jupiter()]);
    const live = cb.status === 'fulfilled' ? cb.value : {};
    const jup = jp.status === 'fulfilled' ? jp.value : null;
    const now = Date.now();
    for (const s of SYMS) if (live[s]) lastLive[s] = { v: live[s]!, at: now };
    // Each coin on its own: Coinbase; if it missed this tick, its last price (a minute at most), so
    // the chart never flips between two sources; then Jupiter; then the last good price.
    const recent = (s: Sym) => (lastLive[s] && now - lastLive[s]!.at < 60_000 ? lastLive[s]!.v : undefined);
    const price = (s: Sym) => live[s] ?? recent(s) ?? jup?.[s].price ?? pxCache?.v[s].price;
    if (SYMS.some((s) => !price(s))) throw new PerpsError('Prices are not available right now.');
    const v = Object.fromEntries(SYMS.map((s) => [s, { price: price(s)!, change24h: jup?.[s].change24h ?? pxCache?.v[s].change24h ?? null }])) as Record<Sym, Px>;
    pxCache = { at: Date.now(), v };
    return v;
  })().finally(() => { pxInflight = null; });
  return pxInflight;
}

export interface PerpMarket { sym: Sym; name: string; price: number; change24h: number | null; longUsd: number; shortUsd: number }
let mkCache: { at: number; v: PerpMarket[] } | null = null;

/** The three markets with their live price and how the open positions split between long and
 *  short (the custody's guaranteed USD for longs and global short size for shorts). Kept 10 s. */
export async function markets(conn = rpc()): Promise<PerpMarket[]> {
  if (mkCache && Date.now() - mkCache.at < 5_000) return mkCache.v;
  const [px, infos] = await Promise.all([prices(), conn.getMultipleAccountsInfo(SYMS.map((s) => MARKETS[s].custody), 'confirmed')]);
  const v = SYMS.map((s, i) => {
    const c = infos[i] ? coder.accounts.decode('Custody', infos[i]!.data) : null;
    return {
      sym: s, name: MARKETS[s].name, price: px[s].price, change24h: px[s].change24h,
      longUsd: c ? num6(c.assets.guaranteedUsd) : 0, shortUsd: c ? num6(c.assets.globalShortSizes) : 0,
    };
  });
  mkCache = { at: Date.now(), v };
  return v;
}

export type Range = '15M' | '1H' | '1D' | '1W' | '1M';
const SPAN_MS: Record<Range, number> = { '15M': 15 * 60_000, '1H': 3_600_000, '1D': 86_400_000, '1W': 7 * 86_400_000, '1M': 30 * 86_400_000 };
/** Candle size per range: Coinbase returns up to 350 candles, which covers each window. */
const GRANULARITY: Record<Range, number> = { '15M': 60, '1H': 60, '1D': 300, '1W': 3600, '1M': 21600 };
const chartCache = new Map<string, { at: number; v: [number, number][] }>();

/** Price history for the chart: Coinbase candle closes, the same market the live ticks come from,
 *  so history and the live line meet. CoinGecko if Coinbase does not answer. Kept 20 s to 10 min. */
export async function chart(sym: Sym, range: Range): Promise<[number, number][]> {
  const g = GRANULARITY[range];
  const key = `${sym}:${g}`;
  const hit = chartCache.get(key);
  const ttl = g <= 60 ? 20_000 : g <= 300 ? 60_000 : 600_000;
  let pts = hit && Date.now() - hit.at < ttl ? hit.v : null;
  if (!pts) {
    try {
      const raw = await (await fetch(`https://api.exchange.coinbase.com/products/${sym}-USD/candles?granularity=${g}`, { cache: 'no-store', signal: AbortSignal.timeout(8000) })).json();
      if (!Array.isArray(raw) || !raw.length) throw new Error('no candles');
      // [time (s), low, high, open, close, volume], newest first; each close is stamped at its candle's end.
      // Only finished candles: the one still in progress has no settled close, and the live ticks
      // carry the line from the last finished one, so history and live meet without a seam.
      const now = Date.now();
      pts = raw.filter((c: number[]) => (c[0] + g) * 1000 <= now).map((c: number[]) => [(c[0] + g) * 1000, Number(c[4])] as [number, number]).filter((p) => p[1] > 0).sort((x, y) => x[0] - y[0]);
    } catch {
      try {
        const days = range === '1W' ? 7 : range === '1M' ? 30 : 1;
        const j = await (await fetch(`https://api.coingecko.com/api/v3/coins/${MARKETS[sym].cg}/market_chart?vs_currency=usd&days=${days}`, { cache: 'no-store', signal: AbortSignal.timeout(8000) })).json();
        pts = (Array.isArray(j?.prices) ? j.prices : []).filter((p: [number, number]) => Number.isFinite(p[0]) && p[1] > 0);
      } catch { pts = null; }
    }
    if (pts?.length) chartCache.set(key, { at: Date.now(), v: pts });
    else pts = hit?.v ?? [];
  }
  const from = Date.now() - SPAN_MS[range] - g * 1000;
  return pts.filter((p) => p[0] >= from);
}

// ── positions ───────────────────────────────────────────────────────────────────────────────────

export interface PerpPosition {
  address: string; sym: Sym; side: Side;
  sizeUsd: number; collateralUsd: number; entry: number; now: number;
  leverage: number; pnlUsd: number; valueUsd: number; liquidation: number; openedAt: number;
}

/** About where Jupiter would liquidate: where collateral, after the close fee and the move, falls to
 *  size / 500. Borrow fees (charged hourly) pull it a little closer over time. */
export function liquidationPrice(side: Side, entry: number, sizeUsd: number, collateralUsd: number): number {
  const room = (collateralUsd - (sizeUsd * FEE_BPS) / 10_000 - sizeUsd / MAX_LEVERAGE) / sizeUsd;
  return Math.max(0, side === 'long' ? entry * (1 - room) : entry * (1 + room));
}

/** Everything a wallet holds on Jupiter Perps in the three markets (six possible positions). */
export async function positionsOf(owner: string, conn = rpc()): Promise<PerpPosition[]> {
  const ownerPk = new PublicKey(owner);
  const slots = SYMS.flatMap((sym) => (['long', 'short'] as Side[]).map((side) => ({ sym, side, address: positionPda(ownerPk, sym, side) })));
  const [infos, px] = await Promise.all([conn.getMultipleAccountsInfo(slots.map((s) => s.address), 'confirmed'), prices()]);
  const out: PerpPosition[] = [];
  slots.forEach((s, i) => {
    const info = infos[i];
    if (!info || !info.owner.equals(PERPS_PROGRAM)) return;
    const p = coder.accounts.decode('Position', info.data);
    const sizeUsd = num6(p.sizeUsd);
    if (!(sizeUsd > 0)) return;
    const entry = num6(p.price);
    const collateralUsd = num6(p.collateralUsd);
    const now = px[s.sym].price;
    const move = (now - entry) / entry;
    const pnlUsd = sizeUsd * (s.side === 'long' ? move : -move);
    const closeFee = (sizeUsd * FEE_BPS) / 10_000;
    out.push({
      address: s.address.toBase58(), sym: s.sym, side: s.side, sizeUsd, collateralUsd, entry, now,
      leverage: sizeUsd / collateralUsd, pnlUsd, valueUsd: Math.max(0, collateralUsd + pnlUsd - closeFee),
      liquidation: liquidationPrice(s.side, entry, sizeUsd, collateralUsd), openedAt: Number(p.openTime.toString()) * 1000,
    });
  });
  return out;
}

// ── opening and closing ─────────────────────────────────────────────────────────────────────────

export interface Built { transaction: string; simulation: { ok: boolean; error: string | null; logs: string[] } }
export interface OpenPreview { sizeUsd: number; collateralUsd: number; feeUsd: number; liquidation: number; price: number }

/** What an open would look like at today's price: size, fee, and about where it ends. */
export function previewOpen(side: Side, usd: number, leverage: number, price: number): OpenPreview {
  const sizeUsd = usd * leverage;
  const feeUsd = (sizeUsd * FEE_BPS) / 10_000;
  const collateralUsd = usd - feeUsd;
  return { sizeUsd, collateralUsd, feeUsd, liquidation: liquidationPrice(side, price, sizeUsd, collateralUsd), price };
}

function check(sym: unknown, side: unknown): { sym: Sym; side: Side } {
  if (!SYMS.includes(sym as Sym)) throw new PerpsError('Pick SOL, BTC or ETH.');
  if (side !== 'long' && side !== 'short') throw new PerpsError('Pick long or short.');
  return { sym: sym as Sym, side };
}

const counterNow = () => BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000));

async function finish(conn: Connection, owner: PublicKey, ixs: TransactionInstruction[]): Promise<Built> {
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
  const tx = new Transaction({ feePayer: owner, blockhash, lastValidBlockHeight }).add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 250_000 }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 50_000 }),
    ...ixs,
  );
  const sim = await conn.simulateTransaction(tx).catch((e: unknown) => ({ value: { err: String(e), logs: [] as string[] } }));
  const logs = sim.value.logs ?? [];
  return {
    transaction: Buffer.from(tx.serialize({ requireAllSignatures: false, verifySignatures: false })).toString('base64'),
    simulation: { ok: !sim.value.err, error: sim.value.err ? plainError(sim.value.err, logs) : null, logs: logs.slice(-16) },
  };
}

function plainError(err: unknown, logs: string[]): string {
  const all = `${JSON.stringify(err)} ${logs.join(' ')}`;
  if (/insufficient funds|0x1\b|custom program error: 0x1"/i.test(all)) return 'Not enough dollars in your balance.';
  if (/insufficient lamports|InsufficientFundsForRent/i.test(all)) return 'Add a little SOL for network fees.';
  return 'This trade would not go through right now. Nothing was sent.';
}

/** For the person to sign: a request to open (or add to) a position, paid in USDC. */
export async function buildOpen(owner: string, symIn: unknown, sideIn: unknown, usd: number, leverage: number, conn = rpc()): Promise<Built & OpenPreview> {
  const { sym, side } = check(symIn, sideIn);
  if (!(usd >= MIN_USD && usd <= 10_000)) throw new PerpsError(`Put in between $${MIN_USD} and $10,000.`);
  if (!(LEVERAGES as readonly number[]).includes(leverage)) throw new PerpsError('Pick 2×, 5×, 10× or 20×.');
  const price = (await prices())[sym].price;
  const ownerPk = new PublicKey(owner);
  const m = MARKETS[sym];
  const position = positionPda(ownerPk, sym, side);
  const counter = counterNow();
  const positionRequest = requestPda(position, counter, true);
  const pv = previewOpen(side, usd, leverage, price);
  const data = coder.instruction.encode('createIncreasePositionMarketRequest', {
    params: {
      sizeUsdDelta: usd6(pv.sizeUsd),
      collateralTokenDelta: usd6(usd),
      side: side === 'long' ? { long: {} } : { short: {} },
      priceSlippage: usd6(side === 'long' ? price * (1 + SLIPPAGE) : price * (1 - SLIPPAGE)),
      jupiterMinimumOut: side === 'long' ? LONG_SWAP_MIN_OUT : null,
      counter: new BN(counter.toString()),
    },
  });
  const w = (pubkey: PublicKey, isSigner = false) => ({ pubkey, isSigner, isWritable: true });
  const r = (pubkey: PublicKey) => ({ pubkey, isSigner: false, isWritable: false });
  const ix = new TransactionInstruction({
    programId: PERPS_PROGRAM, data,
    keys: [
      w(ownerPk, true), w(getAssociatedTokenAddressSync(USDC_MINT, ownerPk)), r(PERPETUALS), r(POOL), w(position), w(positionRequest),
      w(getAssociatedTokenAddressSync(USDC_MINT, positionRequest, true)), r(m.custody), r(side === 'long' ? m.custody : USDC_CUSTODY),
      r(USDC_MINT), r(PERPS_PROGRAM), r(TOKEN_PROGRAM_ID), r(ASSOCIATED_TOKEN_PROGRAM_ID), r(SystemProgram.programId), r(EVENT_AUTHORITY), r(PERPS_PROGRAM),
    ],
  });
  return { ...(await finish(conn, ownerPk, [ix])), ...pv };
}

/** For the person to sign: a request to close a whole position, paid back in USDC. */
export async function buildClose(owner: string, symIn: unknown, sideIn: unknown, conn = rpc()): Promise<Built> {
  const { sym, side } = check(symIn, sideIn);
  const ownerPk = new PublicKey(owner);
  const position = positionPda(ownerPk, sym, side);
  const info = await conn.getAccountInfo(position, 'confirmed');
  if (!info || !info.owner.equals(PERPS_PROGRAM) || !(num6(coder.accounts.decode('Position', info.data).sizeUsd) > 0)) throw new PerpsError('There is no open position to close.');
  const price = (await prices())[sym].price;
  const m = MARKETS[sym];
  const counter = counterNow();
  const positionRequest = requestPda(position, counter, false);
  const receiving = getAssociatedTokenAddressSync(USDC_MINT, ownerPk);
  const data = coder.instruction.encode('createDecreasePositionMarketRequest', {
    params: {
      collateralUsdDelta: new BN(0),
      sizeUsdDelta: new BN(0),
      priceSlippage: usd6(side === 'long' ? price * (1 - SLIPPAGE) : price * (1 + SLIPPAGE)),
      jupiterMinimumOut: side === 'long' ? LONG_SWAP_MIN_OUT : null,
      entirePosition: true,
      counter: new BN(counter.toString()),
    },
  });
  const w = (pubkey: PublicKey, isSigner = false) => ({ pubkey, isSigner, isWritable: true });
  const r = (pubkey: PublicKey) => ({ pubkey, isSigner: false, isWritable: false });
  const ix = new TransactionInstruction({
    programId: PERPS_PROGRAM, data,
    keys: [
      w(ownerPk, true), w(receiving), r(PERPETUALS), r(POOL), r(position), w(positionRequest),
      w(getAssociatedTokenAddressSync(USDC_MINT, positionRequest, true)), r(m.custody), r(side === 'long' ? m.custody : USDC_CUSTODY),
      r(USDC_MINT), r(PERPS_PROGRAM), r(TOKEN_PROGRAM_ID), r(ASSOCIATED_TOKEN_PROGRAM_ID), r(SystemProgram.programId), r(EVENT_AUTHORITY), r(PERPS_PROGRAM),
    ],
  });
  return finish(conn, ownerPk, [createAssociatedTokenAccountIdempotentInstruction(ownerPk, receiving, ownerPk, USDC_MINT), ix]);
}
