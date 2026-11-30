import { waitUntil } from '@vercel/functions';
import { lastLiveBook, liveBookWallet } from '@/lib/gd/venue';
import { fail, ok } from '../_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

/** A public wallet with open bets on live games. Read only. Answers at once from the last one found
 *  (and refreshes it in the background); searches only when there is none yet. */
export async function GET() {
  try {
    const last = await lastLiveBook();
    if (last) { waitUntil(liveBookWallet().catch(() => null)); return ok({ owner: last }); }
    return ok({ owner: await liveBookWallet() });
  } catch (e) { return fail(e); }
}
