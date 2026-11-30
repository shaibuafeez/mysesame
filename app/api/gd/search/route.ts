import { search } from '@/lib/gd/venue';
import { fail, ok } from '../_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get('q') ?? '').trim();
  if (q.length < 2) return ok({ hits: [] });
  try { return ok({ hits: await search(q) }); } catch (e) { return fail(e); }
}
