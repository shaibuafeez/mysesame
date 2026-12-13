import { crowd } from '@/lib/gd/venue';
import { fail, okShared } from '../_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

/** Fills on sports games from Jupiter's public trade feed; one game's with ?event=. Read only. */
export async function GET(req: Request) {
  const ev = new URL(req.url).searchParams.get('event');
  try { return okShared(await crowd(ev && /^[A-Za-z0-9_-]{3,80}$/.test(ev) ? ev : null), 4); } catch (e) { return fail(e); }
}
