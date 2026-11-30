import { VenueError, walletRecord } from '@/lib/gd/venue';
import { fail, isAddress, ok } from '../_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

/** Any wallet's public record: Jupiter profile, recent activity, realized P&L over time. */
export async function GET(req: Request) {
  const u = new URL(req.url).searchParams;
  const owner = u.get('owner');
  if (!isAddress(owner)) return fail(new VenueError('That is not a Solana address.', 'bad_owner', 400));
  const start = Math.max(0, Math.min(5000, Number(u.get('start')) || 0));
  try { return ok(await walletRecord(owner, start - (start % 100))); } catch (e) { return fail(e); }
}
