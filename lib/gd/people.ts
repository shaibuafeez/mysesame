// People you follow: shared by the website and the iPhone app (no React, no fetch).

import type { FeedBet } from './types';

/** Where "Same bet" goes: the game (or question) with this side already in the ticket, and who it
 *  came from, so the ticket can say "Same as …" with the price they got. */
export function tailHref(b: Pick<FeedBet, 'eventId' | 'marketId' | 'isYes' | 'owner' | 'price' | 'sports'>): string {
  const q = `m=${encodeURIComponent(b.marketId)}&side=${b.isYes ? 'yes' : 'no'}&from=${b.owner}&px=${b.price.toFixed(4)}`;
  return b.sports ? `/gameday/${encodeURIComponent(b.eventId)}?${q}` : `/gameday/q/${encodeURIComponent(b.eventId)}?${q}`;
}

/** "Same bet" arrives as ?from=<wallet>&px=<price>: the tail to show on the ticket, if valid. */
export function tailFrom(from: string | null, px: string | null): { owner: string; price: number } | null {
  const price = Number(px);
  return from && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(from) && price > 0 && price < 1 ? { owner: from, price } : null;
}

export const usd0 = (n: number) => (n >= 1000 ? `$${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : n >= 100 ? `$${Math.round(n)}` : `$${n.toFixed(n % 1 ? 2 : 0)}`);

export function agoShort(at: number, now: number): string {
  const m = Math.max(0, Math.round((now - at) / 60_000));
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h` : `${Math.round(h / 24)}d`;
}

/** Up, down or flat since they bet, for colouring "now 41¢". */
export const move = (b: Pick<FeedBet, 'price' | 'now'>) => (b.now == null ? 0 : b.now > b.price + 0.004 ? 1 : b.now < b.price - 0.004 ? -1 : 0);

// ── readable names ──────────────────────────────────────────────────────────────────────────────
// A wallet address means nothing to a person ("9nY6…XYro"). Each wallet gets a friendly name made
// from its address, always the same for the same wallet, with no lookup: an adjective and an
// animal. Its character face (Character.tsx) is drawn from the same address.

const ADJ = ['Brave', 'Calm', 'Clever', 'Swift', 'Lucky', 'Bold', 'Quiet', 'Sharp', 'Sunny', 'Steady', 'Witty', 'Keen', 'Gentle', 'Rapid', 'Merry', 'Noble',
  'Happy', 'Cosy', 'Crisp', 'Daring', 'Eager', 'Fancy', 'Golden', 'Jolly', 'Lively', 'Mellow', 'Nimble', 'Plucky', 'Proud', 'Royal', 'Silver', 'Spry',
  'Smart', 'Tidy', 'Vivid', 'Warm', 'Wise', 'Zesty', 'Breezy', 'Cheery', 'Cool', 'Dapper', 'Frosty', 'Grand', 'Hardy', 'Lunar', 'Misty', 'Rustic'];
const ANIMAL = ['Otter', 'Falcon', 'Fox', 'Panda', 'Tiger', 'Heron', 'Lynx', 'Badger', 'Koala', 'Raven', 'Bison', 'Gecko', 'Hare', 'Moose', 'Owl', 'Puffin',
  'Seal', 'Swan', 'Wolf', 'Yak', 'Bear', 'Crane', 'Dolphin', 'Eagle', 'Ferret', 'Goose', 'Ibis', 'Jaguar', 'Kestrel', 'Lemur', 'Marten', 'Newt',
  'Ocelot', 'Parrot', 'Quokka', 'Robin', 'Stork', 'Toucan', 'Viper', 'Walrus', 'Zebra', 'Beaver', 'Cobra', 'Dingo', 'Egret', 'Finch', 'Gull', 'Hornet'];

export function nameOf(owner: string): string {
  let h = 2166136261;
  for (let i = 0; i < owner.length; i++) { h ^= owner.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return `${ADJ[h % ADJ.length]} ${ANIMAL[(h >>> 8) % ANIMAL.length]}`;
}
