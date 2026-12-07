// Up or down rounds: the words and rules shared by the server, the card and the book.

import type { RoundPeriod } from './types';

export const PERIODS: RoundPeriod[] = ['5m', '15m', '1h'];
export const PERIOD_WORD: Record<RoundPeriod, string> = { '5m': '5 min', '15m': '15 min', '1h': '1 hour' };
/** Bets stop for the last minute: the result is the average price over exactly that minute. */
export const ROUND_LOCK_MS = 60_000;

const ASSET: Record<string, string> = { BTC: 'Bitcoin', ETH: 'Ethereum', SOL: 'Solana', XRP: 'XRP', HYPE: 'Hyperliquid' };
// World titles a round "BTC price up in next 5 mins?" (15 mins, 60 mins, 1 hour).
const UPDOWN = /^([A-Z]{2,5})\s+price\s+up\s+in\s+next\s+(\d+)\s*(mins?|minutes?|hours?|hrs?)\s*\??$/i;

/** "Bitcoin up, 5 min" or "Bitcoin down, 1 hour" for a round's market title; null for anything else. */
export function upDownSide(title: string | null | undefined, isYes: boolean): string | null {
  const m = UPDOWN.exec(String(title ?? '').trim());
  if (!m) return null;
  const name = ASSET[m[1].toUpperCase()] ?? m[1].toUpperCase();
  const mins = /^h/i.test(m[3]) ? Number(m[2]) * 60 : Number(m[2]);
  const span = mins % 60 === 0 ? `${mins / 60} hour${mins === 60 ? '' : 's'}` : `${mins} min`;
  return `${name} ${isYes ? 'up' : 'down'}, ${span}`;
}
export const isUpDown = (title: string | null | undefined) => UPDOWN.test(String(title ?? '').trim());

/** Seconds as "4:07", or "1:02:09" past an hour. */
export function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}
