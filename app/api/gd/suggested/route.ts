import { suggested, VenueError } from '@/lib/gd/venue';
import { fail, isAddress, ok } from '../_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const owner = new URL(req.url).searchParams.get('owner');
  if (!isAddress(owner)) return fail(new VenueError('That is not a Solana address.', 'bad_owner', 400));
  try { return ok(await suggested(owner)); } catch (e) { return fail(e); }
}
