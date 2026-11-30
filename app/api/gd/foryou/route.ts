import { forYou, VenueError } from '@/lib/gd/venue';
import { fail, isMarketId, ok } from '../_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

/** GET ?held=<gameId,...>&followed=<gameId,...>&own=<marketId,...>
 *  Markets on the games a person holds or follows, minus the markets they already hold. Read only. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const list = (k: string) => (q.get(k) ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const heldGames = list('held'), followed = list('followed'), own = list('own');
  if ([...heldGames, ...followed, ...own].some((x) => !isMarketId(x))) return fail(new VenueError('Unknown game or market.', 'bad_id', 400));
  const seen = new Set<string>();
  const ids: { id: string; reason: 'held' | 'followed' }[] = [];
  for (const id of heldGames) if (!seen.has(id)) { seen.add(id); ids.push({ id, reason: 'held' }); }
  for (const id of followed) if (!seen.has(id)) { seen.add(id); ids.push({ id, reason: 'followed' }); }
  if (!ids.length) return ok({ games: [], next: [], now: Date.now() });
  try { return ok(await forYou(ids, new Set(own.slice(0, 200)))); } catch (e) { return fail(e); }
}
