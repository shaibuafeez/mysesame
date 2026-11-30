import { NextResponse } from 'next/server';
import { getAgent } from '@/lib/agent/store';
import { ownerOf } from '@/lib/agent/auth';
import { viewOf } from '@/lib/agent/view';
import { tickAgent } from '@/lib/agent/engine';
import { isAddress, noStore } from '../_shared';

export const dynamic = 'force-dynamic';

/** GET /api/gd/agent?owner= : the agent's status for anyone (all of it is on Solana anyway);
 *  orders, activity and apps only for the owner's token. With a token and no owner, the token's. */
export async function GET(req: Request) {
  const who = await ownerOf(req);
  const q = new URL(req.url).searchParams.get('owner');
  const owner = q ?? who?.owner ?? null;
  if (!isAddress(owner)) return NextResponse.json({ error: 'Which wallet?' }, { status: 400, headers: noStore });
  // While the owner has Sesame open, their agent checks its waiting bets (at most every 10 s);
  // a schedule calling /api/gd/agent/tick covers the rest of the time.
  if (who?.owner === owner) void tickAgent(owner).catch((e) => console.error('[agent] tick', e));
  const r = await getAgent(owner);
  return NextResponse.json(await viewOf(r, who?.owner === owner), { headers: noStore });
}
