import { depth, VenueError } from '@/lib/gd/venue';
import { fail, isMarketId, ok } from '../_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const m = new URL(req.url).searchParams.get('market');
  if (!isMarketId(m)) return fail(new VenueError('That is not a market.', 'bad_market', 400));
  try { return ok(await depth(m)); } catch (e) { return fail(e); }
}
