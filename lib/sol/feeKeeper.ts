'use client';

// Keeps a little SOL in a signed-in account so its owner never has to think about network fees.
//
// Every bet needs some SOL (lib/sol/balance.ts). Instead of asking people to buy it, the account
// converts a couple of dollars of its own USDC into SOL when it runs low, through Jupiter's Swap
// API, signed silently by the account Privy keeps for them:
// - with some SOL already there, one small USDC → SOL swap tops it up;
// - with almost none, Jupiter pays the fee itself (its gasless mode, for swaps of about $10 and
//   up), so the account swaps $10, then swaps everything above the top-up back into USDC.
// Wallet-app users are left alone: their app would ask them to approve each swap.

import { useEffect, useRef } from 'react';
import { refreshBalances, SOL_PER_BET, SOL_TOP_UP, useBalances, type Balances } from './balance';

/** Below this, top up: two bets' worth. */
const LOW = SOL_PER_BET * 2;
/** Enough SOL to pay an ordinary swap's own fee and temporary account deposit. */
const CAN_PAY = 0.004;
/** Jupiter sponsors the fee for swaps of about $10 and up when an account has under 0.01 SOL. */
const GASLESS_USD = 10.5;
/** After an attempt, wait this long before trying again (also across reloads). */
const RETRY_MS = 10 * 60_000;

type Sign = (tx: Uint8Array) => Promise<Uint8Array>;

const toB64 = (u: Uint8Array) => { let s = ''; for (const b of u) s += String.fromCharCode(b); return btoa(s); };
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function post(body: unknown) {
  const r = await fetch('/api/gd/swap', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return r.json().catch(() => null);
}

async function swap(taker: string, direction: 'toSol' | 'toUsdc', amount: number, sign: Sign): Promise<boolean> {
  const o = await post({ action: 'order', taker, direction, amount: Math.floor(amount) });
  if (!o?.transaction || !o.requestId) return false;
  const signed = await sign(fromB64(o.transaction));
  const x = await post({ action: 'execute', signedTransaction: toB64(signed), requestId: o.requestId, lastValidBlockHeight: o.lastValidBlockHeight });
  return x?.status === 'Success';
}

async function fresh(address: string): Promise<Balances | null> {
  try {
    const j = await (await fetch(`/api/gd/balance?owner=${address}`, { cache: 'no-store' })).json();
    return { usdc: Number(j.usdc) || 0, cash: Number(j.cash) || 0, sol: Number(j.sol) || 0, solUsd: null, at: Date.now() };
  } catch { return null; }
}

/** One pass: returns true when the account ends up with enough SOL. */
export async function keepFees(address: string, bal: Balances, sign: Sign): Promise<boolean> {
  if (bal.sol >= LOW) return true;
  const price = bal.solUsd;
  if (!price) return false;
  if (bal.sol >= CAN_PAY) {
    const usd = (SOL_TOP_UP - bal.sol) * price * 1.03;
    if (bal.usdc < usd + 1) return false;
    return swap(address, 'toSol', usd * 1e6, sign);
  }
  if (bal.usdc < GASLESS_USD + 1) return false;
  if (!(await swap(address, 'toSol', GASLESS_USD * 1e6, sign))) return false;
  // Give the balance a moment to show the new SOL, then return the extra as dollars.
  let now: Balances | null = null;
  for (let i = 0; i < 6 && !(now && now.sol > SOL_TOP_UP); i++) { await new Promise((r) => setTimeout(r, 1500)); now = await fresh(address); }
  const extra = now ? now.sol - SOL_TOP_UP : 0;
  if (extra * price > 1) await swap(address, 'toUsdc', extra * 1e9, sign).catch(() => false);
  return true;
}

/** Runs keepFees whenever a signed-in account is low on SOL and has the dollars to cover it. */
export function useFeeKeeper(address: string | null, sign: Sign | null) {
  const { data } = useBalances(address);
  const busy = useRef(false);
  useEffect(() => {
    if (!address || !sign || !data || busy.current) return;
    if (data.sol >= LOW || !data.solUsd) return;
    const need = data.sol >= CAN_PAY ? (SOL_TOP_UP - data.sol) * data.solUsd + 1 : GASLESS_USD + 1;
    if (data.usdc < need) return;
    const key = `sesame.fees.${address}`;
    let last = 0;
    try { last = Number(localStorage.getItem(key)) || 0; } catch { /* storage blocked */ }
    if (Date.now() - last < RETRY_MS) return;
    try { localStorage.setItem(key, String(Date.now())); } catch { /* storage blocked */ }
    busy.current = true;
    void keepFees(address, data, sign).catch(() => false).finally(() => { busy.current = false; void refreshBalances(address); });
  }, [address, sign, data]);
}

/** Whether the account is covered for fees, or will be once the keeper runs. */
export const feesCovered = (bal: Balances | null) => !!bal && (bal.sol >= LOW || bal.usdc >= GASLESS_USD + 1);
