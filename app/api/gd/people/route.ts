import { peopleFeed } from '@/lib/gd/venue';
import { fail, isAddress, ok } from '../_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

/** GET /api/gd/people?owners=a,b,c : the newest bets of the wallets you follow (public data). */
export async function GET(req: Request) {
  const owners = (new URL(req.url).searchParams.get('owners') ?? '').split(',').filter(isAddress).slice(0, 20);
  if (!owners.length) return ok({ items: [], now: Date.now() });
  try { return ok(await peopleFeed(owners)); } catch (e) { return fail(e); }
}
