import { TOPIC_CATS, topics } from '@/lib/gd/venue';
import { VenueError } from '@/lib/gd/venue';
import { fail, ok } from '../_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const cat = TOPIC_CATS.find((c) => c === new URL(req.url).searchParams.get('cat'));
  if (!cat) return fail(new VenueError('No such category.', 'bad_cat', 404));
  try { return ok(await topics(cat)); } catch (e) { return fail(e); }
}
