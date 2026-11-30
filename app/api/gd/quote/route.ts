import { quoteBuy, quoteSell, VenueError } from '@/lib/gd/venue';
import { NO_TRADE, countryOf, fail, isAddress, isMarketId, ok } from '../_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

const MIN = 5;
const CEILING = 1000; // a hard server ceiling; the person's own limits are tighter and checked first

/** Builds an unsigned buy or sell and simulates it. Nothing moves until the person's wallet signs. */
export async function POST(req: Request) {
  const c = countryOf(req);
  if (c && NO_TRADE.has(c)) return fail(new VenueError(`Jupiter Predict does not take orders from ${c}.`, 'geo', 403));
  const b = await req.json().catch(() => null);
  if (!isAddress(b?.owner)) return fail(new VenueError('Connect a Solana wallet first.', 'bad_owner', 400));
  try {
    if (b.kind === 'sell') {
      if (!isAddress(b.positionPubkey)) return fail(new VenueError('Unknown position.', 'bad_position', 400));
      return ok(await quoteSell(b.owner, b.positionPubkey));
    }
    const amount = Number(b?.amount);
    if (!isMarketId(b?.marketId)) return fail(new VenueError('Unknown market.', 'bad_market', 400));
    if (!(amount >= MIN)) return fail(new VenueError(`The smallest order Jupiter Predict takes is $${MIN}.`, 'min', 400));
    if (amount > CEILING) return fail(new VenueError(`Orders here stop at $${CEILING}.`, 'max', 400));
    return ok(await quoteBuy(b.owner, b.marketId, b.isYes !== false, amount));
  } catch (e) { return fail(e); }
}
