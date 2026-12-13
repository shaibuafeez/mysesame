// Practice money on X, settled. A practice bet is decided by the same result the real market gets:
// when its side wins, the stake comes back at the odds it was taken at; when it loses, nothing does.
// All of it is pretend. Nothing here touches a wallet, a venue or real money.
import 'server-only';
import { eventView } from '@/lib/gd/venue';
import { PLAY_CASH, type PlayWallet } from './card';
import { kvGet, kvSet } from './kv';

const key = (xId: string) => `x:play:${xId}`;
export const savePlay = (xId: string, w: PlayWallet) => kvSet(key(xId), w);

/** Marks each open bet won or lost from the market's result. Pure: the results are passed in. */
export function settle(w: PlayWallet, resultOf: (gameId: string, marketId: string) => string | null | undefined): { wallet: PlayWallet; changed: boolean } {
  let cash = w.cash, changed = false;
  const bets = w.bets.map((b) => {
    if (b.status && b.status !== 'open') return b;
    const r = resultOf(b.gameId, b.marketId);
    if (r !== 'yes' && r !== 'no') return b;
    changed = true;
    if (r === 'no') return { ...b, status: 'lost' as const, paid: 0 };
    const paid = Math.round((b.amount / b.price) * 100) / 100;
    cash = Math.round((cash + paid) * 100) / 100;
    return { ...b, status: 'won' as const, paid };
  });
  return { wallet: { cash, bets }, changed };
}

/** An X account's practice money, with finished games settled first. Null before their first bet. */
export async function playOf(xId: string): Promise<PlayWallet | null> {
  const w = await kvGet<PlayWallet>(key(xId));
  if (!w) return null;
  const games = [...new Set(w.bets.filter((b) => !b.status || b.status === 'open').map((b) => b.gameId))].slice(0, 12);
  if (!games.length) return w;
  const results = new Map<string, string | null>();
  await Promise.all(games.map(async (id) => {
    const g = (await eventView(id).catch(() => null))?.game;
    for (const m of g?.winner ?? []) results.set(`${id}:${m.id}`, m.result);
  }));
  const s = settle(w, (g, m) => results.get(`${g}:${m}`));
  if (s.changed) await savePlay(xId, s.wallet);
  return s.wallet;
}
export { PLAY_CASH };
