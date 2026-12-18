import { NextResponse } from 'next/server';
import { ascii } from '@/lib/badge';
import { linkOf } from '@/lib/badgePair';
import { getAgent } from '@/lib/agent/store';
import { viewOf } from '@/lib/agent/view';
import { leftToday } from '@/lib/gd/agent';
import { ok, signed } from '../_badge';

// The badge's Agent tab: whether it is paired, the day's budget, and its latest bets. Small, whole
// numbers only (cents), for the badge's 3.5 KB answers and 32-bit Lua.
export const dynamic = 'force-dynamic';
export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];

const cents = (usd: number) => Math.round(usd * 100);

export async function POST(req: Request) {
  const s = await signed(req, true); // a read-only poll
  if (s instanceof NextResponse) return s;
  const link = await linkOf(s.who);
  if (!link) return ok({ paired: 0 });
  const r = await getAgent(link.owner);
  // Unpaired from the website since: the badge's link is stale.
  if (r.badge?.user !== s.who.user) return ok({ paired: 0 });
  const v = await viewOf(r, true);
  const orders = v.orders.filter((o) => o.via === 'badge').slice(0, 4).map((o) => ({
    p: ascii(o.pick, 20), a: cents(o.amount), s: o.status,
    o: o.price ? Math.round(1000 * o.price) : Math.round(1000 * o.below), n: ascii(o.note ?? '', 60),
  }));
  return ok({
    paired: 1, exp: Math.floor(link.until / 1000), status: v.status,
    daily: cents(v.rules.daily), perBet: cents(v.rules.perBet), used: cents(v.usedToday), left: cents(leftToday(v)),
    orders,
  });
}
