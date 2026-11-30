import { topicView, VenueError } from '@/lib/gd/venue';
import { fail, isMarketId, ok } from '../../_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isMarketId(id)) return fail(new VenueError('Unknown question.', 'bad_id', 400));
  try { return ok(await topicView(id)); } catch (e) { return fail(e); }
}
