import { eventView, VenueError } from '@/lib/gd/venue';
import { fail, isMarketId, okShared } from '../../_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isMarketId(id)) return fail(new VenueError('Unknown game.', 'bad_id', 400));
  // The same for every visitor (prices and the score), so Vercel's edge keeps it for 2 seconds:
  // a busy game builds it once per beat instead of once per viewer. Orders always take a fresh quote.
  try { return okShared(await eventView(id), 2); } catch (e) { return fail(e); }
}
