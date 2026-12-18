import { NextResponse } from 'next/server';
import { linkOf, unpair } from '@/lib/badgePair';
import { logEvent, updateAgent } from '@/lib/agent/store';
import { ok, signed } from '../_badge';

export const dynamic = 'force-dynamic';
export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];

export async function POST(req: Request) {
  const s = await signed(req);
  if (s instanceof NextResponse) return s;
  const link = await linkOf(s.who);
  await unpair(s.who.user);
  if (link) await updateAgent(link.owner, (r) => { if (r.badge?.user === s.who.user) { logEvent(r, 'app', `Badge ${r.badge.id} unpaired from the badge`); r.badge = null; } });
  return ok({ paired: 0 });
}
