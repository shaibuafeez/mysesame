import { cashOutAll, VenueError } from '@/lib/gd/venue';
import { betsBlocked, fail, isAddress, ok } from '../_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

/** Builds unsigned transactions that sell every open bet and collect every win. Nothing is signed here. */
export async function POST(req: Request) {
  if (betsBlocked(req)) return fail(new VenueError('Selling is not available where you are.', 'region', 451));
  const b = await req.json().catch(() => null);
  if (!isAddress(b?.owner)) return fail(new VenueError('That is not a Solana address.', 'bad_owner', 400));
  const bps = Math.max(50, Math.min(1000, Number(b?.slippageBps) || 300));
  try { return ok(await cashOutAll(b.owner, bps)); } catch (e) { return fail(e); }
}
