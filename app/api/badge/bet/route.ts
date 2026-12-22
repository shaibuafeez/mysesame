import { after, NextResponse } from 'next/server';
import { isOver } from '@/lib/badge';
import { checkPin, unpair } from '@/lib/badgePair';
import { tickAgent } from '@/lib/agent/engine';
import { getAgent, logEvent, newId, updateAgent } from '@/lib/agent/store';
import { viewOf } from '@/lib/agent/view';
import { askSide, oddsWord, usd } from '@/lib/gd/agent';
import { eventView } from '@/lib/gd/venue';
import { isMarketId } from '../../gd/_shared';
import { ok, say, signed } from '../_badge';

// A real bet from the badge: { g: game, m: market, a: dollars, pin }. It becomes an order for the
// paired agent, checked by the same rules as any other (its sports, per-bet size, what is left
// today), and placed by the agent's engine: the stake moves through the agent's Swig wallet, which
// refuses anything over the daily budget on Solana. (No new pairings while REAL_AGENTS is off.) The badge holds no key.
//
// The country was checked when the badge was paired, on the person's own phone (requests from the
// badge arrive from the badge server, so they say nothing about where the person is). A pairing
// lasts 24 hours.
export const dynamic = 'force-dynamic';
export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];

export async function POST(req: Request) {
  const s = await signed(req);
  if (s instanceof NextResponse) return s;
  const { g, m, a, pin } = s.body;
  if (!isMarketId(g) || !isMarketId(m) || typeof a !== 'number' || !Number.isInteger(a)) return say('Bad bet.');

  const pc = await checkPin(s.who, pin);
  if (!pc.ok) return say(pc.why, 403, { ended: pc.ended ? 1 : 0 });
  const owner = pc.link.owner;

  const cur = await getAgent(owner);
  if (cur.badge?.user !== s.who.user) { await unpair(s.who.user); return say('This badge was unpaired. Pair it again from the Agent tab.', 403, { ended: 1 }); }

  try {
    const ev = await eventView(g);
    if (isOver(ev.score)) return say('This game has finished.');
    const res = askSide(m, a, ev.game, await viewOf(cur, true));
    if (!res.ok) return say(res.reply);
    const id = newId();
    await updateAgent(owner, (r) => {
      r.orders.unshift({ ...res.order, id, createdAt: Date.now(), status: 'waiting', via: 'badge' });
      r.orders = r.orders.slice(0, 100);
      logEvent(r, 'order', `From the badge: ${usd(res.order.amount)} on ${res.order.pick} at ${oddsWord(res.order.below)} or better`);
    });
    // Placed right after the answer goes back (the schedule's tick would also pick it up).
    after(() => tickAgent(owner, true).catch((e) => console.error('[badge] tick', e)));
    return ok({ ok: 1, id, msg: res.reply });
  } catch (e) {
    console.error('[badge] bet', e);
    return say('Something went wrong. Nothing was sent.', 500);
  }
}
