import { quoteBuy, quoteSell, VenueError } from '@/lib/gd/venue';
import { betsBlocked, fail, isAddress, isMarketId, ok } from '../_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

const MIN = 5;
const CEILING = 1000; // a hard server ceiling; the person's own limits are tighter and checked first

/** Builds an unsigned buy or sell and simulates it. Nothing moves until the person's wallet signs. */
export async function POST(req: Request) {
  if (betsBlocked(req)) return fail(new VenueError('Betting is not available where you are.', 'geo', 403));
  const b = await req.json().catch(() => null);
  if (!isAddress(b?.owner)) return fail(new VenueError('Connect a Solana wallet first.', 'bad_owner', 400));
  try {
    if (b.kind === 'sell') {
      if (!isAddress(b.positionPubkey)) return fail(new VenueError('Unknown position.', 'bad_position', 400));
      return ok(await quoteSell(b.owner, b.positionPubkey));
    }
    const amount = Number(b?.amount);
    if (!isMarketId(b?.marketId)) return fail(new VenueError('Unknown market.', 'bad_market', 400));
    if (!(amount >= MIN)) return fail(new VenueError(`The smallest bet is $${MIN}.`, 'min', 400));
    if (amount > CEILING) return fail(new VenueError(`Orders here stop at $${CEILING}.`, 'max', 400));
    return ok(await quoteBuy(b.owner, b.marketId, b.isYes !== false, amount));
  } catch (e) { return fail(e); }
}
