import { eventMarkets, VenueError } from '@/lib/gd/venue';
import { fail, isMarketId, ok } from '../../_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

/** One event's markets, open or settled: how a practice bet outside a game finds its price and result. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isMarketId(id) || !/^WX/.test(id)) return fail(new VenueError('Unknown market.', 'bad_id', 400));
  try { return ok(await eventMarkets(id)); } catch (e) { return fail(e); }
}
