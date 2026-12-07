'use client';

// What a person has to bet with: dollars (USDC, plus CASH that World pays winning bets in) and a
// little SOL for Solana's network fees.
//
// Every order on Jupiter Predict costs the bettor SOL as well as USDC: the network fee (under
// 0.0001 SOL) plus a refundable deposit for the order's accounts (about 0.006 to 0.0075 SOL per
// order, measured on real mainnet orders on 2026-11-24; most of it comes back when the bet ends).
// So an account with dollars and no SOL cannot bet, and the app has to say so in plain words.
//
// One shared reader per address: the header, the ticket and the add-money sheet all subscribe to
// the same poll instead of each asking the RPC.

import { useEffect, useSyncExternalStore } from 'react';

/** SOL one order needs: deposit plus fee, with a little headroom. */
export const SOL_PER_BET = 0.008;
/** What "add SOL for fees" tops up to: enough for a few open bets at once. */
export const SOL_TOP_UP = 0.03;

export interface Balances { usdc: number; cash: number; sol: number; solUsd: number | null; at: number }
/** Dollars to bet with: USDC plus CASH from payouts. */
export const dollarsOf = (b: Pick<Balances, 'usdc' | 'cash'>) => b.usdc + (b.cash ?? 0);
interface Entry { data: Balances | null; error: boolean; subs: Set<() => void>; timer: ReturnType<typeof setInterval> | null; inflight: boolean }

const store = new Map<string, Entry>();

let solUsd: { v: number | null; at: number } = { v: null, at: 0 };
async function solPrice(): Promise<number | null> {
  if (Date.now() - solUsd.at < 60_000) return solUsd.v;
  try {
    const j = await (await fetch('/api/gd/solusd', { cache: 'no-store' })).json();
    solUsd = { v: typeof j?.usd === 'number' ? j.usd : solUsd.v, at: Date.now() };
  } catch { solUsd = { v: solUsd.v, at: Date.now() }; }
  return solUsd.v;
}

async function read(address: string): Promise<Balances> {
  const [r, price] = await Promise.all([fetch(`/api/gd/balance?owner=${address}`, { cache: 'no-store' }), solPrice()]);
  const j = await r.json();
  if (!r.ok) throw new Error(j?.error ?? 'balance unavailable');
  return { usdc: Number(j.usdc) || 0, cash: Number(j.cash) || 0, sol: Number(j.sol) || 0, solUsd: price, at: Date.now() };
}

function entry(address: string): Entry {
  let e = store.get(address);
  if (!e) { e = { data: null, error: false, subs: new Set(), timer: null, inflight: false }; store.set(address, e); }
  return e;
}

/** Reads now and tells every subscriber. Safe to call often; overlapping calls are dropped. */
export async function refreshBalances(address: string | null) {
  if (!address) return;
  const e = entry(address);
  if (e.inflight) return;
  e.inflight = true;
  try { e.data = await read(address); e.error = false; } catch { e.error = true; }
  finally { e.inflight = false; e.subs.forEach((f) => f()); }
}

const EMPTY = { data: null, error: false };
const snaps = new Map<string, { data: Balances | null; error: boolean }>();

/** The balances of `address`, refreshed every 15 seconds while the tab is visible. */
export function useBalances(address: string | null): { data: Balances | null; error: boolean } {
  const snap = useSyncExternalStore(
    (cb) => {
      if (!address) return () => {};
      const e = entry(address);
      e.subs.add(cb);
      return () => { e.subs.delete(cb); };
    },
    () => {
      if (!address) return EMPTY;
      const e = store.get(address);
      if (!e) return EMPTY;
      const prev = snaps.get(address);
      if (prev && prev.data === e.data && prev.error === e.error) return prev;
      const next = { data: e.data, error: e.error };
      snaps.set(address, next);
      return next;
    },
    () => EMPTY,
  );

  useEffect(() => {
    if (!address) return;
    const e = entry(address);
    void refreshBalances(address);
    if (!e.timer) e.timer = setInterval(() => { if (document.visibilityState === 'visible') void refreshBalances(address); }, 15_000);
    const onVis = () => { if (document.visibilityState === 'visible') void refreshBalances(address); };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      if (e.subs.size === 0 && e.timer) { clearInterval(e.timer); e.timer = null; }
    };
  }, [address]);

  return snap;
}

/** Whether this account can place a bet of `amount` dollars right now, and if not, why. */
export function readiness(b: Balances | null, amount: number): 'unknown' | 'ready' | 'needs-dollars' | 'needs-fees' {
  if (!b) return 'unknown';
  if (dollarsOf(b) + 1e-9 < amount) return 'needs-dollars';
  if (b.sol < SOL_PER_BET) return 'needs-fees';
  return 'ready';
}
