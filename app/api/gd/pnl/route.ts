import { VenueError, walletPnl } from '@/lib/gd/venue';
import { fail, isAddress, ok } from '../_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

/** Any wallet's realized profit and loss over time. */
export async function GET(req: Request) {
  const owner = new URL(req.url).searchParams.get('owner');
  if (!isAddress(owner)) return fail(new VenueError('That is not a Solana address.', 'bad_owner', 400));
  try { return ok(await walletPnl(owner)); } catch (e) { return fail(e); }
}
