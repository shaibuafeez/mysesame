import { buildClaim, VenueError } from '@/lib/gd/venue';
import { fail, isAddress, ok } from '../_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const b = await req.json().catch(() => null);
  if (!isAddress(b?.owner) || !isAddress(b?.positionPubkey)) return fail(new VenueError('Unknown position.', 'bad_position', 400));
  try { return ok(await buildClaim(b.owner, b.positionPubkey)); } catch (e) { return fail(e); }
}
