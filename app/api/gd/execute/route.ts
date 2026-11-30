import { execute, VenueError } from '@/lib/gd/venue';
import { fail, ok } from '../_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const b = await req.json().catch(() => null);
  if (typeof b?.signedTransaction !== 'string' || b.signedTransaction.length < 100) return fail(new VenueError('Nothing signed to send.', 'bad_tx', 400));
  try { return ok(await execute(b.signedTransaction, b.context ?? null)); } catch (e) { return fail(e); }
}
