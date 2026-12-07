'use client';

// Demo mode ("Demo mode, no real money"): live games and live prices, a pretend $100, and pretend
// bets kept in this browser only. Nothing here calls a venue, a wallet or a real book: a practice
// bet records the live price it was placed at, and cashing out reads the live price again. It is
// never a route to a real bet and never gets around a country block.

import { useSyncExternalStore } from 'react';
import type { Mkt } from './types';

const KEY = 'sesame.demo';
export const DEMO_CASH = 100;

export interface DemoBet {
  id: string; eventId: string; marketId: string; isYes: boolean;
  label: string; amount: number; price: number; shares: number; at: number;
  status: 'open' | 'cashed'; cashedValue?: number; cashedAt?: number;
  /** 'market' for a question or a round (no game to follow); a game when absent. */
  kind?: 'game' | 'market';
}
export interface DemoState { on: boolean; cash: number; bets: DemoBet[] }
const EMPTY: DemoState = { on: false, cash: DEMO_CASH, bets: [] };

let state: DemoState = EMPTY;
let loaded = false;
const subs = new Set<() => void>();

function load() {
  if (loaded || typeof window === 'undefined') return;
  loaded = true;
  try { const v = window.localStorage.getItem(KEY); if (v) state = { ...EMPTY, ...(JSON.parse(v) as DemoState) }; } catch { /* private mode: start fresh */ }
}
function set(next: DemoState) {
  state = next;
  try { window.localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* kept for this visit */ }
  subs.forEach((f) => f());
}

export function useDemo(): DemoState {
  return useSyncExternalStore(
    (cb) => { load(); subs.add(cb); return () => { subs.delete(cb); }; },
    () => { load(); return state; },
    () => EMPTY,
  );
}

export const startDemo = () => { load(); set({ ...state, on: true }); };
export const stopDemo = () => { load(); set({ ...state, on: false }); };
export const resetDemo = () => set({ on: true, cash: DEMO_CASH, bets: [] });

/** Places a practice bet at the live price. Returns why not, or null when placed. */
export function placeDemo(m: Mkt, isYes: boolean, label: string, amount: number, price: number, kind: 'game' | 'market' = 'game'): string | null {
  load();
  if (!(amount >= 1)) return 'The smallest practice bet is $1.';
  if (amount > state.cash + 1e-9) return `You have $${state.cash.toFixed(2)} of practice money.`;
  if (!(price > 0 && price < 1)) return 'No live price on this side right now.';
  const bet: DemoBet = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, eventId: m.eventId, marketId: m.id, isYes, label, amount, price, shares: amount / price, at: Date.now(), status: 'open', kind };
  set({ ...state, cash: Math.round((state.cash - amount) * 100) / 100, bets: [bet, ...state.bets] });
  return null;
}

export function cashOutDemo(id: string, value: number) {
  load();
  const b = state.bets.find((x) => x.id === id && x.status === 'open');
  if (!b) return;
  const v = Math.max(0, Math.round(value * 100) / 100);
  set({ ...state, cash: Math.round((state.cash + v) * 100) / 100, bets: state.bets.map((x) => (x.id === id ? { ...x, status: 'cashed', cashedValue: v, cashedAt: Date.now() } : x)) });
}

/** What one side is worth to sell now: the best bid, else one minus the other side's ask, else its
 *  own ask. A settled market pays $1 or $0 a share. */
export function demoSellPrice(m: Mkt, isYes: boolean): number | null {
  if (m.result) return (m.result.toLowerCase() === 'yes') === isYes ? 1 : 0;
  const p = m.price;
  return isYes ? p.sellYes ?? (p.buyNo != null ? 1 - p.buyNo : p.buyYes) : p.sellNo ?? (p.buyYes != null ? 1 - p.buyYes : p.buyNo);
}
